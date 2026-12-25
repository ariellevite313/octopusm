//! Modèle de la comptabilité d'argent, écrit pour suivre les handlers de lib.rs (qui ne l'appelle pas : tout changement
//! dans l'un doit être reporté dans l'autre). Les formules, elles, sont les mêmes (math.rs).
//! Tout est en u64 avec checked_*, comme à la chaîne. Rien ici ne touche Solana : testable par millions.

use crate::math::*;

/// Les champs d'argent d'un projet (mêmes noms que le compte Project à la chaîne).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ledger {
    pub state: St,
    pub recovered: bool,
    pub price: u64,
    pub min_raise: u64,
    pub max_raise: u64,
    pub floor_bps: u16,
    pub raised: u64,
    pub held: u64,
    pub owed: u64,
    pub floor: u64,
    pub tokens: u64,
    pub minted: u64, // tokens réellement frappés (<= tokens attendus)
    pub project_total: u64,
    pub project_paid: u64,
    pub out_amounts: [u64; SLOTS],
    pub out_hours: [i64; SLOTS],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum St { Sale, Failed, Live }

#[derive(Debug, PartialEq, Eq)]
pub enum E { Stop }
type R<T> = Result<T, E>;
fn add(a: u64, b: u64) -> R<u64> { a.checked_add(b).ok_or(E::Stop) }
fn sub(a: u64, b: u64) -> R<u64> { a.checked_sub(b).ok_or(E::Stop) }

impl Ledger {
    pub fn new(price: u64, min_raise: u64, max_raise: u64, floor_bps: u16) -> Self {
        Ledger { state: St::Sale, recovered: false, price, min_raise, max_raise, floor_bps,
            raised: 0, held: 0, owed: 0, floor: 0, tokens: 0, minted: 0, project_total: 0, project_paid: 0,
            out_amounts: [0; SLOTS], out_hours: [i64::MIN; SLOTS] }
    }

    /// Dépôt (prévente). `wallet_before` = ce que ce wallet avait déjà déposé.
    pub fn deposit(&mut self, amount: u64, wallet_before: u64, wallet_cap: u64) -> R<()> {
        if self.state != St::Sale { return Err(E::Stop); }
        if amount < MIN_DEPOSIT_SIM || amount % self.price != 0 { return Err(E::Stop); }
        if add(wallet_before, amount)? > wallet_cap { return Err(E::Stop); }
        self.raised = add(self.raised, amount)?;
        if self.raised > self.max_raise { return Err(E::Stop); }
        self.held = add(self.held, amount)?;
        Ok(())
    }

    pub fn finalize(&mut self) -> R<()> {
        if self.state != St::Sale { return Err(E::Stop); }
        if self.raised < self.min_raise {
            self.state = St::Failed;
            self.owed = self.raised;
        } else {
            self.state = St::Live;
            self.project_total = mul_div(self.raised, BPS - self.floor_bps as u64, BPS).ok_or(E::Stop)?;
            self.floor = sub(self.raised, self.project_total)?;
            self.tokens = tokens_for(self.raised, self.price).ok_or(E::Stop)?;
        }
        Ok(())
    }

    pub fn refund(&mut self, deposit: u64) -> R<u64> {
        if self.state != St::Failed { return Err(E::Stop); }
        let paid = refund_for(deposit, self.held, self.owed).ok_or(E::Stop)?;
        if paid == 0 { return Err(E::Stop); }
        self.owed = sub(self.owed, deposit)?;
        self.held = sub(self.held, paid)?;
        Ok(paid)
    }

    pub fn claim(&mut self, deposit: u64) -> R<u64> {
        if self.state != St::Live { return Err(E::Stop); }
        let t = tokens_for(deposit, self.price).ok_or(E::Stop)?;
        self.minted = add(self.minted, t)?;
        if self.minted > self.tokens { return Err(E::Stop); }
        Ok(t)
    }

    pub fn redeem(&mut self, tokens: u64, now: i64) -> R<u64> {
        if self.state != St::Live { return Err(E::Stop); }
        let paid = redeem_for(tokens, self.floor, self.tokens, self.recovered).ok_or(E::Stop)?;
        if paid == 0 { return Err(E::Stop); }
        if paid > out_left(&self.out_amounts, &self.out_hours, now, self.floor) { return Err(E::Stop); }
        let (floor0, tokens0) = (self.floor, self.tokens);
        note_out(&mut self.out_amounts, &mut self.out_hours, now, paid).ok_or(E::Stop)?;
        self.tokens = sub(self.tokens, tokens)?;
        self.floor = sub(self.floor, paid)?;
        self.held = sub(self.held, paid)?;
        self.minted = self.minted.saturating_sub(tokens);
        // Double contrôle, identique à lib.rs : le plancher par token ne baisse pas
        if (self.floor as u128) * (tokens0 as u128) < (floor0 as u128) * (self.tokens as u128) { return Err(E::Stop); }
        Ok(paid)
    }

    pub fn release(&mut self, start: i64, now: i64) -> R<u64> {
        if self.state != St::Live || self.recovered { return Err(E::Stop); }
        let due = sub(vested(self.project_total, start, now, VEST_SIM), self.project_paid)?;
        if due == 0 { return Err(E::Stop); }
        self.project_paid = add(self.project_paid, due)?;
        self.held = sub(self.held, due)?;
        Ok(due)
    }

    pub fn donate(&mut self, amount: u64, global_room: u64) -> R<()> {
        if amount == 0 || amount > global_room { return Err(E::Stop); }
        match self.state {
            St::Live => { if self.tokens == 0 { return Err(E::Stop); } self.floor = add(self.floor, amount)?; }
            St::Failed => { if add(self.held, amount)? > self.owed { return Err(E::Stop); } }
            _ => return Err(E::Stop),
        }
        self.held = add(self.held, amount)?;
        Ok(())
    }

    /// Mode remboursement : recale sur l'argent réel (`real` = solde réel du coffre), sans jamais rendre à qui que ce soit.
    pub fn recover(&mut self, real: u64) -> R<u64> {
        let real = real.min(self.held);
        match self.state {
            St::Sale => { self.state = St::Failed; self.owed = self.raised; }
            St::Failed => {}
            St::Live => { self.floor = real; }
        }
        let lost = sub(self.held, real)?;
        self.held = real;
        self.recovered = true;
        Ok(lost)
    }
}

pub const MIN_DEPOSIT_SIM: u64 = 1_000_000;
pub const VEST_SIM: i64 = 180 * 86_400;
