//! Tous les calculs d'argent, sans dépendance à Solana : on peut les tester seuls, par millions.
//! Règle unique : chaque arrondi est en faveur du coffre.

pub const BPS: u64 = 10_000;
/// Un token entier = 1_000_000 unités (6 décimales), comme l'USDC.
pub const TOKEN_UNIT: u64 = 1_000_000;
/// Part du rachat qui reste dans le coffre : 2 %.
pub const REDEEM_FEE_BPS: u64 = 200;
/// Sortie maximale du coffre sur n'importe quelle période de 24 h : 10 %.
pub const DAILY_OUT_BPS: u64 = 1_000;
/// Toujours autorisé chaque jour, pour que les derniers détenteurs ne restent pas bloqués : 100 USDC.
pub const DAILY_OUT_MIN: u64 = 100_000_000;
pub const HOUR: i64 = 3_600;
/// 25 cases d'une heure : la somme couvre toujours au moins 24 h pleines.
pub const SLOTS: usize = 25;

/// a * b / c, arrondi vers le bas. None si c = 0 ou si le résultat dépasse u64.
pub fn mul_div(a: u64, b: u64, c: u64) -> Option<u64> {
    if c == 0 {
        return None;
    }
    u64::try_from((a as u128) * (b as u128) / (c as u128)).ok()
}

/// Tokens reçus pour un dépôt. `price` = unités d'USDC pour un token entier (0,001 $ = 1000).
pub fn tokens_for(usdc: u64, price: u64) -> Option<u64> {
    mul_div(usdc, TOKEN_UNIT, price)
}

/// Remboursement : la part du dépôt dans ce qui reste vraiment. Sans perte, c'est exactement le dépôt.
pub fn refund_for(deposit: u64, held: u64, outstanding: u64) -> Option<u64> {
    if deposit > outstanding {
        return None;
    }
    mul_div(deposit, held.min(outstanding), outstanding)
}

/// Rachat : part du coffre moins 2 %. Le tout dernier détenteur ne paie pas de frais (sinon ils resteraient bloqués).
pub fn redeem_for(tokens: u64, floor: u64, outstanding: u64, no_fee: bool) -> Option<u64> {
    if tokens == 0 || tokens > outstanding {
        return None;
    }
    let gross = mul_div(tokens, floor, outstanding)?;
    if no_fee || tokens == outstanding {
        return Some(gross);
    }
    mul_div(gross, BPS - REDEEM_FEE_BPS, BPS)
}

/// Part du projet déjà disponible : versement régulier sur `vest_secs`.
pub fn vested(total: u64, start: i64, now: i64, vest_secs: i64) -> u64 {
    if vest_secs <= 0 || now <= start {
        return 0;
    }
    let dt = now.saturating_sub(start);
    if dt >= vest_secs {
        return total;
    }
    mul_div(total, dt as u64, vest_secs as u64).unwrap_or(0)
}

/// Somme sortie pendant les 24 dernières heures (et au plus 25 h, jamais moins de 24 h).
pub fn out_last_day(amounts: &[u64; SLOTS], hours: &[i64; SLOTS], now: i64) -> u64 {
    let h = now.div_euclid(HOUR);
    let mut sum = 0u64;
    for i in 0..SLOTS {
        // « > h » : horloge revenue en arrière, on compte quand même (prudent)
        if hours[i] > h - SLOTS as i64 {
            sum = sum.saturating_add(amounts[i]);
        }
    }
    sum
}

/// Ce qui peut encore sortir maintenant.
pub fn out_left(amounts: &[u64; SLOTS], hours: &[i64; SLOTS], now: i64, floor: u64) -> u64 {
    let used = out_last_day(amounts, hours, now);
    let base = floor.saturating_add(used);
    let cap = mul_div(base, DAILY_OUT_BPS, BPS).unwrap_or(0).max(DAILY_OUT_MIN);
    cap.saturating_sub(used)
}

/// Note une sortie dans la case de l'heure.
pub fn note_out(amounts: &mut [u64; SLOTS], hours: &mut [i64; SLOTS], now: i64, amount: u64) -> Option<()> {
    let h = now.div_euclid(HOUR);
    let i = h.rem_euclid(SLOTS as i64) as usize;
    if hours[i] < h {
        hours[i] = h;
        amounts[i] = 0;
    }
    amounts[i] = amounts[i].checked_add(amount)?;
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Rng(u64);
    impl Rng {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }
        /// Toutes les tailles de nombres, y compris les extrêmes
        fn any(&mut self) -> u64 {
            let s = self.next() % 64;
            match self.next() % 20 {
                0 => 0,
                1 => 1,
                2 => u64::MAX,
                _ => self.next() >> s,
            }
        }
    }

    #[test]
    fn exemples() {
        assert_eq!(tokens_for(1_000_000, 1_000), Some(1_000 * TOKEN_UNIT)); // 1 $ à 0,001 $ = 1000 tokens
        assert_eq!(refund_for(5, 100, 100), Some(5));
        assert_eq!(refund_for(50, 50, 100), Some(25));
        assert_eq!(redeem_for(10, 1_000, 100, false), Some(98));
        assert_eq!(redeem_for(100, 1_000, 100, false), Some(1_000));
        assert_eq!(redeem_for(101, 1_000, 100, false), None);
        assert_eq!(vested(100, 0, 50, 100), 50);
        assert_eq!(vested(100, 0, 500, 100), 100);
    }

    /// 5 millions de rachats : jamais plus que la part due, et le prix plancher ne baisse jamais.
    #[test]
    fn rachat_ne_baisse_jamais_le_plancher() {
        let mut r = Rng(0x9E37_79B9_7F4A_7C15);
        for _ in 0..5_000_000 {
            let (t, f, o) = (r.any(), r.any(), r.any());
            let nf = r.next() % 2 == 0;
            if let Some(p) = redeem_for(t, f, o, nf) {
                assert!(p <= f);
                assert!((p as u128) * (o as u128) <= (t as u128) * (f as u128));
                // (f - p) / (o - t) >= f / o
                assert!(((f - p) as u128) * (o as u128) >= (f as u128) * ((o - t) as u128));
            }
        }
    }

    /// Couper un rachat en morceaux ne rapporte jamais plus... que la hausse du plancher due à ses propres frais.
    #[test]
    fn remboursements_jamais_plus_que_le_coffre() {
        let mut r = Rng(77);
        for _ in 0..200_000 {
            let n = 1 + (r.next() % 12) as usize;
            let dep: Vec<u64> = (0..n).map(|_| 1 + r.next() % 1_000_000_000).collect();
            let mut out: u64 = dep.iter().sum();
            let mut held = r.next() % (out + 1);
            for d in dep {
                let p = refund_for(d, held, out).unwrap();
                assert!(p <= held && p <= d);
                held -= p;
                out -= d;
            }
            assert_eq!((out, held), (0, 0));
        }
    }

    /// Sur n'importe quelles 24 h, jamais plus de 10 % (ou 100 USDC pour les petits coffres).
    #[test]
    fn limite_de_24_h() {
        let mut r = Rng(4242);
        for _ in 0..3_000 {
            let (mut a, mut h) = ([0u64; SLOTS], [i64::MIN; SLOTS]);
            let mut now = 1_800_000_000 + (r.next() % 100_000) as i64;
            let mut floor = r.next() % 1_000_000_000_000;
            let mut log: Vec<(i64, u64, u64)> = vec![];
            for _ in 0..200 {
                now += (r.next() % [30, 4_000, 90_000][(r.next() % 3) as usize]) as i64;
                let left = out_left(&a, &h, now, floor).min(floor);
                let amt = if r.next() % 2 == 0 { left } else { r.next() % (left + 1) };
                let before = floor;
                note_out(&mut a, &mut h, now, amt).unwrap();
                floor -= amt;
                log.push((now, amt, before));
                let win: Vec<_> = log.iter().filter(|x| x.0 > now - 86_400).collect();
                let sum: u64 = win.iter().map(|x| x.1).sum();
                assert!(sum <= (win[0].2 / 10 + 1).max(DAILY_OUT_MIN), "{sum} sur {}", win[0].2);
            }
        }
    }
}
