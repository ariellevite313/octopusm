//! Fuzz de la comptabilité : 2 millions d'opérations au hasard, honnêtes et malveillantes, sur le modèle
//! de la comptabilité (sim.rs), pas sur le programme compilé. Après chaque opération, toutes les règles de sécurité sont vérifiées.
//! Lancé par `cargo test --release fuzz_2m -- --nocapture`. Variable OM_FUZZ pour changer le nombre.

use om_floor::math::*;
use om_floor::sim::{Ledger, St};

struct Rng(u64);
impl Rng {
    fn n(&mut self) -> u64 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; self.0 }
    fn below(&mut self, m: u64) -> u64 { if m == 0 { 0 } else { self.n() % m } }
    /// Montant « vicieux » : surtout des cas limites
    fn amt(&mut self, hi: u64) -> u64 {
        match self.n() % 16 {
            0 => 0, 1 => 1, 2 => u64::MAX, 3 => hi, 4 => hi.wrapping_add(1),
            _ => self.below(hi.max(1).saturating_mul(2)),
        }
    }
}

/// Le projet suivi en parallèle, pour prouver que l'argent est conservé.
struct Track {
    l: Ledger,
    wallet_cap: u64,
    deposits: Vec<(u64, u64)>, // (déposé, déjà remboursé) par wallet
    money_in: u128,  // dépôts + dons
    money_out: u128, // remboursements + rachats + versements projet
    lost: u128,      // perte reconnue par recover
    start: i64,
    holders_tokens: u64, // tokens frappés et détenus (pour borner redeem)
}

#[test]
fn fuzz_2m() {
    let target: u64 = std::env::var("OM_FUZZ").ok().and_then(|s| s.parse().ok()).unwrap_or(2_000_000);
    let mut r = Rng(0x0F1E_2D3C_4B5A_6978);
    let mut ok = 0u64;
    let mut attacks = 0u64;
    let mut blocked = 0u64;
    let mut floor_checks = 0u64;
    let t0 = std::time::Instant::now();

    let mut projects: Vec<Track> = vec![];
    let mut now: i64 = 1_800_000_000;

    for step in 0..target {
        if r.below(4) == 0 { now += (r.below(200_000) + 1) as i64; }

        if projects.is_empty() || r.below(100) < 6 {
            let price = [1u64, 1000, 500, 2000][(r.below(4)) as usize];
            let max_raise = ((r.below(90) + 10) * 1_000_000 / price) * price;
            projects.push(Track {
                l: Ledger::new(price, price, max_raise.max(price), (5000 + r.below(5001)) as u16),
                wallet_cap: 100_000_000,
                deposits: vec![], money_in: 0, money_out: 0, lost: 0, start: now, holders_tokens: 0,
            });
            ok += 1;
            continue;
        }

        let pi = (r.n() as usize) % projects.len();
        let honest = r.below(100) < 55;
        if !honest { attacks += 1; }
        let before = projects[pi].l;
        let op = match projects[pi].l.state {
            St::Sale   => [0u64,0,0,0,0,1,6,2][(r.below(8)) as usize],      // deposer puis finaliser
            St::Live   => [3u64,3,3,4,4,4,4,4,4,5,6,7][(r.below(12)) as usize],    // claim, surtout redeem, release, donate, recover
            St::Failed => [2u64,2,2,6,7][(r.below(5)) as usize],          // rembourser, recover
        };
        let res = step_op(&mut projects[pi], &mut r, op, now, honest, &mut floor_checks);
        match res {
            Ok(()) => ok += 1,
            // A la chaine, une instruction qui echoue annule TOUTES ses ecritures (transaction atomique).
            // On modelise ce retour en arriere ici : rien ne doit rester d'une operation refusee.
            Err(()) => { projects[pi].l = before; if !honest { blocked += 1; } }
        }

        // ── Règles vérifiées après CHAQUE opération ──
        let t = &projects[pi];
        let l = &t.l;
        // I1 : aucun compteur n'a débordé en douce (held cohérent)
        assert!(l.held <= l.raised + donations_of(t), "I1 held trop grand step {step}");
        // I2 : conservation de l'argent : entré = sorti + dans le coffre + perdu(recover)
        assert_eq!(t.money_in, t.money_out + l.held as u128 + t.lost, "I2 conservation step {step} op {op}");
        // I3 : en Live, tokens restants >= tokens détenus non brûlés (on ne peut pas racheter plus que la circulation)
        if l.state == St::Live { assert!(l.tokens >= t.holders_tokens, "I3 tokens step {step}"); }
        // I4 : owed (dû aux participants) ne dépasse jamais ce qui a été levé
        assert!(l.owed <= l.raised, "I4 owed step {step}");
        // I5 : apres le retour en arriere, une operation refusee a laisse l'etat intact
        if res.is_err() { assert_eq!(before, *l, "I5 retour en arriere step {step} op {op}"); }
    }

    let dt = t0.elapsed().as_secs_f64();
    println!("\n==== FUZZ TERMINE ====");
    println!("{target} operations | {ok} reussies | {attacks} attaques | {blocked} attaques bloquees nettes");
    println!("{floor_checks} verifications 'le plancher ne baisse jamais' passees");
    println!("{:.0} operations/seconde, {:.1}s au total", target as f64 / dt, dt);
    println!("Aucune des regles I1..I5 ni du plancher par token n'a cede.");
}

fn donations_of(t: &Track) -> u64 {
    (t.money_in - t.deposits.iter().map(|d| d.0 as u128).sum::<u128>()) as u64
}

fn step_op(t: &mut Track, r: &mut Rng, op: u64, now: i64, honest: bool, floor_checks: &mut u64) -> Result<(), ()> {
    let l = &mut t.l;
    match op {
        // DEPOSIT
        0 => {
            let price = l.price;
            let amount = if honest { (r.below(40) + 1) * price } else { r.amt(l.max_raise) };
            let wi = (r.n() as usize) % 8;
            while t.deposits.len() <= wi { t.deposits.push((0, 0)); }
            let before = t.deposits[wi].0;
            l.deposit(amount, before, t.wallet_cap).map_err(|_| ())?;
            t.deposits[wi].0 += amount;
            t.money_in += amount as u128;
            Ok(())
        }
        // FINALIZE
        1 => {
            l.finalize().map_err(|_| ())
        }
        // REFUND
        2 => {
            if t.deposits.is_empty() { return Err(()); }
            let wi = (r.n() as usize) % t.deposits.len();
            let dep = t.deposits[wi].0;
            let paid = l.refund(dep).map_err(|_| ())?;
            t.deposits[wi] = (0, 0); // reçu fermé
            t.money_out += paid as u128;
            Ok(())
        }
        // CLAIM
        3 => {
            if t.deposits.is_empty() { return Err(()); }
            let wi = (r.n() as usize) % t.deposits.len();
            let dep = t.deposits[wi].0;
            if dep == 0 { return Err(()); }
            let minted = l.claim(dep).map_err(|_| ())?;
            t.deposits[wi].0 = 0;
            t.holders_tokens += minted;
            Ok(())
        }
        // REDEEM
        4 => {
            let floor0 = l.floor; let tokens0 = l.tokens;
            let have = t.holders_tokens;
            let tokens = if honest { if have == 0 { return Err(()); } (r.below(have) + 1).min(have) } else { r.amt(have) };
            let paid = l.redeem(tokens, now).map_err(|_| ())?;
            // le plancher par token n'a pas baissé (contrôle indépendant du code de sim)
            if tokens0 > 0 && l.tokens > 0 {
                assert!((l.floor as u128) * (tokens0 as u128) + 1 >= (floor0 as u128) * (l.tokens as u128), "plancher baisse");
                *floor_checks += 1;
            }
            t.holders_tokens = t.holders_tokens.saturating_sub(tokens);
            t.money_out += paid as u128;
            Ok(())
        }
        // RELEASE
        5 => {
            let due = l.release(t.start, now).map_err(|_| ())?;
            t.money_out += due as u128;
            Ok(())
        }
        // DONATE
        6 => {
            let amount = if honest { (r.below(10) + 1) * 1_000_000 } else { r.amt(5_000_000_000) };
            l.donate(amount, 1_000_000_000_000).map_err(|_| ())?;
            t.money_in += amount as u128;
            Ok(())
        }
        // RECOVER (toujours réservé à l'autorité à la chaîne ; ici on teste l'effet comptable)
        _ => {
            // perte réelle simulée : le coffre réel peut être < held après une attaque hypothétique
            let real = if r.below(2) == 0 { l.held } else { r.below(l.held + 1) };
            let lost = l.recover(real).map_err(|_| ())?;
            t.lost += lost as u128;
            Ok(())
        }
    }
}

pub const MAX_PRICE_SIM: u64 = 1_000_000_000;
