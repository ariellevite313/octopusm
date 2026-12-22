//! OM Floor : levée de fonds avec coffre.
//!
//! Règles que ce programme fait respecter, sans exception pour personne (OM compris) :
//! 1. Aucune instruction ne reçoit d'adresse de destination. L'argent va au payeur (remboursement), au détenteur qui
//!    brûle ses tokens (rachat), ou au créateur validé avant la vente (sa part, versée peu à peu).
//! 2. Le coffre réel est comparé au montant attendu avant et après chaque sortie. Un écart bloque tout.
//! 3. Sur 24 h, pas plus de 10 % du coffre ne peut sortir par les rachats.
//! 4. La pause ne déplace jamais d'argent et se termine toute seule.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

pub mod math;
pub mod sim;
use math::*;

// Garde-fou : la comptabilité de test (sim.rs) partage les constantes de la chaine. Toute divergence casse la compilation.
const _: () = assert!(sim::MIN_DEPOSIT_SIM == MIN_DEPOSIT && sim::VEST_SIM == VEST_SECS);

declare_id!("7XKdSHmAng5uFzCg2av4nmYiJsrRuTcBv1r3N6wvmpHB");

pub const DAY: i64 = 86_400;
/// Pause du robot : 3 jours, puis 7 jours avant de pouvoir recommencer (une clé volée ne bloque pas l'argent pour toujours).
pub const ROBOT_PAUSE: i64 = 3 * DAY;
pub const ROBOT_COOLDOWN: i64 = 7 * DAY;
/// Pause décidée par le multisig.
pub const AUTHORITY_PAUSE: i64 = 14 * DAY;
/// La part du projet est versée régulièrement sur 180 jours.
pub const VEST_SECS: i64 = 180 * DAY;
pub const MIN_FLOOR_BPS: u16 = 5_000;
pub const MIN_DEPOSIT: u64 = 1_000_000;
pub const MIN_DURATION: i64 = 3_600;
pub const MAX_DURATION: i64 = 30 * DAY;
pub const MAX_PRICE: u64 = 1_000_000_000;

#[program]
pub mod om_floor {
    use super::*;

    /// Une seule fois, par la clé qui a déployé le programme. Les plafonds ne sont plus modifiables ensuite.
    pub fn init_config(ctx: Context<InitConfig>, a: ConfigArgs) -> Result<()> {
        require!(a.authority != Pubkey::default() && a.pauser != Pubkey::default() && a.authority != a.pauser, FloorError::BadParams);
        require!(a.wallet_cap >= MIN_DEPOSIT && a.wallet_cap <= a.project_cap && a.project_cap <= a.global_cap, FloorError::BadParams);
        require!(ctx.accounts.usdc_mint.decimals == 6, FloorError::BadParams);
        ctx.accounts.config.set_inner(Config {
            authority: a.authority,
            pauser: a.pauser,
            usdc_mint: ctx.accounts.usdc_mint.key(),
            project_cap: a.project_cap,
            wallet_cap: a.wallet_cap,
            global_cap: a.global_cap,
            total_held: 0,
            paused_until: 0,
            robot_ready_at: 0,
            bump: ctx.bumps.config,
        });
        Ok(())
    }

    /// Remplace la clé du robot (perdue ou volée).
    pub fn set_pauser(ctx: Context<AuthorityOnly>, pauser: Pubkey) -> Result<()> {
        require!(pauser != Pubkey::default() && pauser != ctx.accounts.config.authority, FloorError::BadParams);
        ctx.accounts.config.pauser = pauser;
        emit!(PauserChanged { pauser });
        Ok(())
    }

    pub fn pause(ctx: Context<Pause>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.config;
        let who = ctx.accounts.signer.key();
        let until = if who == c.authority {
            now + AUTHORITY_PAUSE
        } else {
            require_keys_eq!(who, c.pauser, FloorError::NotAllowed);
            require!(now >= c.robot_ready_at, FloorError::PauseCooldown);
            c.robot_ready_at = now + ROBOT_PAUSE + ROBOT_COOLDOWN;
            now + ROBOT_PAUSE
        };
        // Le robot ne raccourcit jamais une pause du multisig
        c.paused_until = c.paused_until.max(until);
        emit!(Paused { by: who, until: c.paused_until });
        Ok(())
    }

    pub fn unpause(ctx: Context<AuthorityOnly>) -> Result<()> {
        ctx.accounts.config.paused_until = 0;
        emit!(Paused { by: ctx.accounts.authority.key(), until: 0 });
        Ok(())
    }

    /// Le créateur propose son projet. Rien n'est ouvert tant que le multisig ne l'a pas validé.
    pub fn propose(ctx: Context<Propose>, a: ProposeArgs) -> Result<()> {
        let c = &ctx.accounts.config;
        require!(!a.name.is_empty() && a.name.len() <= 32 && !a.name.chars().any(|x| x.is_control()), FloorError::BadParams);
        require!((2..=10).contains(&a.symbol.len()) && a.symbol.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit()), FloorError::BadParams);
        require!(a.price > 0 && a.price <= MAX_PRICE, FloorError::BadParams);
        require!(a.min_raise >= MIN_DEPOSIT && a.min_raise <= a.max_raise && a.max_raise <= c.project_cap, FloorError::BadParams);
        require!((MIN_DURATION..=MAX_DURATION).contains(&a.duration), FloorError::BadParams);
        require!(a.floor_bps >= MIN_FLOOR_BPS && a.floor_bps as u64 <= BPS, FloorError::BadParams);
        // Le nombre de tokens doit tenir dans u64 même si la vente est pleine
        tokens_for(a.max_raise, a.price).ok_or(FloorError::Overflow)?;
        let p = &mut ctx.accounts.project;
        p.creator = ctx.accounts.creator.key();
        p.id = a.id;
        p.mint = ctx.accounts.mint.key();
        p.vault = ctx.accounts.vault.key();
        p.name = a.name;
        p.symbol = a.symbol;
        p.price = a.price;
        p.min_raise = a.min_raise;
        p.max_raise = a.max_raise;
        p.duration = a.duration;
        p.floor_bps = a.floor_bps;
        p.state = State::Proposed;
        p.bump = ctx.bumps.project;
        emit!(Proposed { project: p.key(), creator: p.creator });
        Ok(())
    }

    pub fn approve(ctx: Context<Approve>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &mut ctx.accounts.project;
        require!(p.state == State::Proposed, FloorError::WrongState);
        p.state = State::Sale;
        p.end_ts = now + p.duration;
        emit!(Opened { project: p.key(), end_ts: p.end_ts });
        Ok(())
    }

    /// Dépôt pendant la prévente : le programme note qui a payé et combien.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (c, p, r) = (&mut ctx.accounts.config, &mut ctx.accounts.project, &mut ctx.accounts.receipt);
        c.open(now)?;
        require!(p.state == State::Sale && now < p.end_ts, FloorError::WrongState);
        // Multiple du prix : le nombre de tokens tombe toujours juste
        require!(amount >= MIN_DEPOSIT && amount % p.price == 0, FloorError::BadAmount);
        p.check_vault(&ctx.accounts.vault)?;
        r.owner = ctx.accounts.owner.key();
        r.project = p.key();
        r.amount = add(r.amount, amount)?;
        require!(r.amount <= c.wallet_cap, FloorError::WalletCap);
        p.raised = add(p.raised, amount)?;
        require!(p.raised <= p.max_raise, FloorError::SaleFull);
        p.held = add(p.held, amount)?;
        c.total_held = add(c.total_held, amount)?;
        require!(c.total_held <= c.global_cap, FloorError::GlobalCap);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer { from: ctx.accounts.owner_usdc.to_account_info(), to: ctx.accounts.vault.to_account_info(), authority: ctx.accounts.owner.to_account_info() },
            ),
            amount,
        )?;
        ctx.accounts.vault.reload()?;
        p.check_vault(&ctx.accounts.vault)?;
        emit!(Deposited { project: p.key(), owner: r.owner, amount, total: p.raised });
        Ok(())
    }

    /// Fin de la vente, par n'importe qui : réussie si le minimum est atteint, sinon tout le monde est remboursé.
    pub fn finalize(ctx: Context<Finalize>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        ctx.accounts.config.open(now)?;
        let p = &mut ctx.accounts.project;
        require!(p.state == State::Sale && (now >= p.end_ts || p.raised == p.max_raise), FloorError::WrongState);
        p.check_vault(&ctx.accounts.vault)?;
        if p.raised < p.min_raise {
            p.state = State::Failed;
            p.owed = p.raised;
        } else {
            p.state = State::Live;
            p.live_ts = now;
            p.project_total = mul_div(p.raised, BPS - p.floor_bps as u64, BPS).ok_or(FloorError::Overflow)?;
            p.floor = sub(p.raised, p.project_total)?;
            p.tokens = tokens_for(p.raised, p.price).ok_or(FloorError::Overflow)?;
        }
        emit!(Finalized { project: p.key(), success: p.state == State::Live, raised: p.raised, floor: p.floor });
        Ok(())
    }

    /// Remboursement. N'importe qui peut le lancer, mais l'argent va toujours au wallet qui a payé.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (c, p) = (&mut ctx.accounts.config, &mut ctx.accounts.project);
        c.open(now)?;
        require!(p.state == State::Failed, FloorError::WrongState);
        p.check_vault(&ctx.accounts.vault)?;
        let deposit = ctx.accounts.receipt.amount;
        let paid = refund_for(deposit, p.held, p.owed).ok_or(FloorError::Overflow)?;
        require!(paid > 0, FloorError::NothingToDo);
        p.owed = sub(p.owed, deposit)?;
        p.held = sub(p.held, paid)?;
        c.total_held = sub(c.total_held, paid)?;
        p.pay(&ctx.accounts.vault, &ctx.accounts.owner_usdc, &ctx.accounts.token_program, paid)?;
        ctx.accounts.vault.reload()?;
        p.check_vault(&ctx.accounts.vault)?;
        emit!(Refunded { project: p.key(), owner: ctx.accounts.receipt.owner, deposit, paid });
        Ok(())
    }

    /// Tokens de la prévente, toujours envoyés au wallet qui a payé. C'est la seule création de tokens du programme.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        ctx.accounts.config.open(now)?;
        let p = &ctx.accounts.project;
        require!(p.state == State::Live, FloorError::WrongState);
        let amount = tokens_for(ctx.accounts.receipt.amount, p.price).ok_or(FloorError::Overflow)?;
        let id = p.id.to_le_bytes();
        let seeds: &[&[u8]] = &[b"project", p.creator.as_ref(), &id, &[p.bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo { mint: ctx.accounts.mint.to_account_info(), to: ctx.accounts.owner_tokens.to_account_info(), authority: p.to_account_info() },
                &[seeds],
            ),
            amount,
        )?;
        ctx.accounts.mint.reload()?;
        require!(ctx.accounts.mint.supply <= p.tokens, FloorError::BrokenAccounting);
        emit!(Claimed { project: p.key(), owner: ctx.accounts.receipt.owner, tokens: amount });
        Ok(())
    }

    /// Rachat : le détenteur signe, ses tokens sont brûlés, il reçoit sa part du coffre sur son propre compte.
    pub fn redeem(ctx: Context<Redeem>, tokens: u64, min_out: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (c, p) = (&mut ctx.accounts.config, &mut ctx.accounts.project);
        c.open(now)?;
        require!(p.state == State::Live, FloorError::WrongState);
        p.check_vault(&ctx.accounts.vault)?;
        let paid = redeem_for(tokens, p.floor, p.tokens, p.recovered).ok_or(FloorError::BadAmount)?;
        require!(paid > 0, FloorError::BadAmount);
        require!(paid >= min_out, FloorError::Slippage);
        require!(paid <= out_left(&p.out_amounts, &p.out_hours, now, p.floor), FloorError::DailyLimit);
        let (floor0, tokens0) = (p.floor, p.tokens);

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn { mint: ctx.accounts.mint.to_account_info(), from: ctx.accounts.owner_tokens.to_account_info(), authority: ctx.accounts.owner.to_account_info() },
            ),
            tokens,
        )?;
        let (mut amounts, mut hours) = (p.out_amounts, p.out_hours);
        note_out(&mut amounts, &mut hours, now, paid).ok_or(FloorError::Overflow)?;
        p.out_amounts = amounts;
        p.out_hours = hours;
        p.tokens = sub(p.tokens, tokens)?;
        p.floor = sub(p.floor, paid)?;
        p.held = sub(p.held, paid)?;
        c.total_held = sub(c.total_held, paid)?;
        // Contrôle indépendant du calcul ci-dessus : le prix plancher ne baisse jamais après un rachat
        require!((p.floor as u128) * (tokens0 as u128) >= (floor0 as u128) * (p.tokens as u128), FloorError::BrokenAccounting);
        p.pay(&ctx.accounts.vault, &ctx.accounts.owner_usdc, &ctx.accounts.token_program, paid)?;
        ctx.accounts.vault.reload()?;
        ctx.accounts.mint.reload()?;
        p.check_vault(&ctx.accounts.vault)?;
        require!(ctx.accounts.mint.supply <= p.tokens, FloorError::BrokenAccounting);
        emit!(Redeemed { project: p.key(), owner: ctx.accounts.owner.key(), tokens, paid, floor: p.floor });
        Ok(())
    }

    /// Part du projet, versée peu à peu, toujours sur le compte du créateur validé avant la vente.
    pub fn release(ctx: Context<Release>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (c, p) = (&mut ctx.accounts.config, &mut ctx.accounts.project);
        c.open(now)?;
        require!(p.state == State::Live && !p.recovered, FloorError::WrongState);
        p.check_vault(&ctx.accounts.vault)?;
        let due = sub(vested(p.project_total, p.live_ts, now, VEST_SECS), p.project_paid)?;
        require!(due > 0, FloorError::NothingToDo);
        p.project_paid = add(p.project_paid, due)?;
        p.held = sub(p.held, due)?;
        c.total_held = sub(c.total_held, due)?;
        p.pay(&ctx.accounts.vault, &ctx.accounts.creator_usdc, &ctx.accounts.token_program, due)?;
        ctx.accounts.vault.reload()?;
        p.check_vault(&ctx.accounts.vault)?;
        emit!(Released { project: p.key(), amount: due });
        Ok(())
    }

    /// Ajoute de l'argent au coffre (frais de trading, fonds de secours). Ne donne aucun droit à celui qui paie.
    pub fn donate(ctx: Context<Donate>, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (c, p) = (&mut ctx.accounts.config, &mut ctx.accounts.project);
        c.open(now)?;
        require!(amount > 0, FloorError::BadAmount);
        p.check_vault(&ctx.accounts.vault)?;
        match p.state {
            State::Live => {
                require!(p.tokens > 0, FloorError::WrongState);
                p.floor = add(p.floor, amount)?;
            }
            // Vente échouée après une perte : on peut seulement combler ce qui manque aux participants
            State::Failed => require!(add(p.held, amount)? <= p.owed, FloorError::BadAmount),
            _ => return err!(FloorError::WrongState),
        }
        p.held = add(p.held, amount)?;
        c.total_held = add(c.total_held, amount)?;
        require!(c.total_held <= c.global_cap, FloorError::GlobalCap);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer { from: ctx.accounts.from.to_account_info(), to: ctx.accounts.vault.to_account_info(), authority: ctx.accounts.payer.to_account_info() },
            ),
            amount,
        )?;
        ctx.accounts.vault.reload()?;
        p.check_vault(&ctx.accounts.vault)?;
        emit!(Donated { project: p.key(), amount, floor: p.floor });
        Ok(())
    }

    /// Mode remboursement, décidé par le multisig après une attaque. Ne paie personne : il recale les comptes sur
    /// l'argent vraiment présent et rend aux détenteurs la part du projet pas encore versée. Sans retour en arrière.
    pub fn recover(ctx: Context<Recover>) -> Result<()> {
        let (c, p) = (&mut ctx.accounts.config, &mut ctx.accounts.project);
        let real = ctx.accounts.vault.amount.min(p.held);
        match p.state {
            State::Sale => {
                p.state = State::Failed;
                p.owed = p.raised;
            }
            State::Failed => {}
            State::Live => p.floor = real,
            State::Proposed => return err!(FloorError::WrongState),
        }
        let lost = sub(p.held, real)?;
        c.total_held = sub(c.total_held, lost)?;
        p.held = real;
        p.recovered = true;
        emit!(Recovered { project: p.key(), lost, held: real });
        Ok(())
    }
}

fn add(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b).ok_or_else(|| error!(FloorError::Overflow))
}
fn sub(a: u64, b: u64) -> Result<u64> {
    a.checked_sub(b).ok_or_else(|| error!(FloorError::Overflow))
}

// ── Comptes ──────────────────────────────────────────────────────────────────

#[account]
#[derive(InitSpace)]
pub struct Config {
    /// Multisig (Squads, 3 signatures sur 5) : valide les projets, pause, mode remboursement. Ne peut pas sortir d'argent.
    pub authority: Pubkey,
    /// Robot : peut seulement mettre en pause.
    pub pauser: Pubkey,
    pub usdc_mint: Pubkey,
    pub project_cap: u64,
    pub wallet_cap: u64,
    pub global_cap: u64,
    /// Argent attendu dans tous les coffres réunis
    pub total_held: u64,
    pub paused_until: i64,
    pub robot_ready_at: i64,
    pub bump: u8,
}

impl Config {
    fn open(&self, now: i64) -> Result<()> {
        require!(now >= self.paused_until, FloorError::IsPaused);
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum State {
    Proposed,
    Sale,
    Failed,
    Live,
}

#[account]
#[derive(InitSpace)]
pub struct Project {
    pub creator: Pubkey,
    pub id: u64,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub state: State,
    pub recovered: bool,
    pub bump: u8,
    pub floor_bps: u16,
    pub price: u64,
    pub min_raise: u64,
    pub max_raise: u64,
    pub duration: i64,
    pub end_ts: i64,
    pub live_ts: i64,
    pub raised: u64,
    /// Argent attendu dans le coffre
    pub held: u64,
    /// Vente échouée : dépôts pas encore remboursés
    pub owed: u64,
    /// Vente réussie : part des détenteurs
    pub floor: u64,
    /// Tokens vendus et pas encore rachetés (réclamés ou non)
    pub tokens: u64,
    pub project_total: u64,
    pub project_paid: u64,
    pub out_amounts: [u64; SLOTS],
    pub out_hours: [i64; SLOTS],
    #[max_len(32)]
    pub name: String,
    #[max_len(10)]
    pub symbol: String,
}

impl Project {
    /// Le coffre réel contient au moins ce que les comptes annoncent. Sinon : attaque ou bug, rien ne sort.
    fn check_vault(&self, vault: &Account<TokenAccount>) -> Result<()> {
        require!(vault.amount >= self.held, FloorError::BrokenAccounting);
        Ok(())
    }
}

trait Payer<'info> {
    fn pay(&self, vault: &Account<'info, TokenAccount>, to: &Account<'info, TokenAccount>, program: &Program<'info, Token>, amount: u64) -> Result<()>;
}
impl<'info> Payer<'info> for Account<'info, Project> {
    fn pay(&self, vault: &Account<'info, TokenAccount>, to: &Account<'info, TokenAccount>, program: &Program<'info, Token>, amount: u64) -> Result<()> {
        let id = self.id.to_le_bytes();
        let seeds: &[&[u8]] = &[b"project", self.creator.as_ref(), &id, &[self.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                program.to_account_info(),
                Transfer { from: vault.to_account_info(), to: to.to_account_info(), authority: self.to_account_info() },
                &[seeds],
            ),
            amount,
        )
    }
}

/// Reçu de dépôt : qui a payé, combien. Fermé au remboursement ou au retrait des tokens.
#[account]
#[derive(InitSpace)]
pub struct Receipt {
    pub owner: Pubkey,
    pub project: Pubkey,
    pub amount: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct ConfigArgs {
    pub authority: Pubkey,
    pub pauser: Pubkey,
    pub project_cap: u64,
    pub wallet_cap: u64,
    pub global_cap: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct ProposeArgs {
    pub id: u64,
    pub name: String,
    pub symbol: String,
    pub price: u64,
    pub min_raise: u64,
    pub max_raise: u64,
    pub duration: i64,
    pub floor_bps: u16,
}

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub deployer: Signer<'info>,
    #[account(init, payer = deployer, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ FloorError::NotAllowed)]
    pub program: Program<'info, crate::program::OmFloor>,
    #[account(constraint = program_data.upgrade_authority_address == Some(deployer.key()) @ FloorError::NotAllowed)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AuthorityOnly<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = authority @ FloorError::NotAllowed)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct Pause<'info> {
    pub signer: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
#[instruction(a: ProposeArgs)]
pub struct Propose<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = creator, space = 8 + Project::INIT_SPACE, seeds = [b"project", creator.key().as_ref(), &a.id.to_le_bytes()], bump)]
    pub project: Box<Account<'info, Project>>,
    /// Pas de clé de gel : personne ne peut bloquer les tokens d'un détenteur
    #[account(init, payer = creator, seeds = [b"mint", project.key().as_ref()], bump, mint::decimals = 6, mint::authority = project)]
    pub mint: Box<Account<'info, Mint>>,
    #[account(init, payer = creator, seeds = [b"vault", project.key().as_ref()], bump, token::mint = usdc_mint, token::authority = project)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Approve<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = authority @ FloorError::NotAllowed)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub project: Box<Account<'info, Project>>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, has_one = vault)]
    pub project: Box<Account<'info, Project>>,
    #[account(init_if_needed, payer = owner, space = 8 + Receipt::INIT_SPACE, seeds = [b"receipt", project.key().as_ref(), owner.key().as_ref()], bump)]
    pub receipt: Box<Account<'info, Receipt>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Finalize<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, has_one = vault)]
    pub project: Box<Account<'info, Project>>,
    pub vault: Box<Account<'info, TokenAccount>>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    /// Paie les frais réseau, ne reçoit rien
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: adresse imposée par le reçu (has_one)
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, has_one = vault)]
    pub project: Box<Account<'info, Project>>,
    #[account(mut, close = owner, has_one = owner, has_one = project, seeds = [b"receipt", project.key().as_ref(), owner.key().as_ref()], bump)]
    pub receipt: Box<Account<'info, Receipt>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: adresse imposée par le reçu (has_one)
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(has_one = mint)]
    pub project: Box<Account<'info, Project>>,
    #[account(mut, close = owner, has_one = owner, has_one = project, seeds = [b"receipt", project.key().as_ref(), owner.key().as_ref()], bump)]
    pub receipt: Box<Account<'info, Receipt>>,
    #[account(mut)]
    pub mint: Box<Account<'info, Mint>>,
    #[account(mut, token::mint = mint, token::authority = owner)]
    pub owner_tokens: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Redeem<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, has_one = vault, has_one = mint)]
    pub project: Box<Account<'info, Project>>,
    #[account(mut)]
    pub mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint, token::authority = owner)]
    pub owner_tokens: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Release<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: adresse imposée par le projet (has_one)
    pub creator: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, has_one = vault, has_one = creator)]
    pub project: Box<Account<'info, Project>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = creator)]
    pub creator_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Donate<'info> {
    pub payer: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, has_one = vault)]
    pub project: Box<Account<'info, Project>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = payer)]
    pub from: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Recover<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = authority @ FloorError::NotAllowed)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, has_one = vault)]
    pub project: Box<Account<'info, Project>>,
    pub vault: Box<Account<'info, TokenAccount>>,
}

// ── Journal public (lu par le robot et la page de vérification) ───────────────

#[event]
pub struct PauserChanged { pub pauser: Pubkey }
#[event]
pub struct Paused { pub by: Pubkey, pub until: i64 }
#[event]
pub struct Proposed { pub project: Pubkey, pub creator: Pubkey }
#[event]
pub struct Opened { pub project: Pubkey, pub end_ts: i64 }
#[event]
pub struct Deposited { pub project: Pubkey, pub owner: Pubkey, pub amount: u64, pub total: u64 }
#[event]
pub struct Finalized { pub project: Pubkey, pub success: bool, pub raised: u64, pub floor: u64 }
#[event]
pub struct Refunded { pub project: Pubkey, pub owner: Pubkey, pub deposit: u64, pub paid: u64 }
#[event]
pub struct Claimed { pub project: Pubkey, pub owner: Pubkey, pub tokens: u64 }
#[event]
pub struct Redeemed { pub project: Pubkey, pub owner: Pubkey, pub tokens: u64, pub paid: u64, pub floor: u64 }
#[event]
pub struct Released { pub project: Pubkey, pub amount: u64 }
#[event]
pub struct Donated { pub project: Pubkey, pub amount: u64, pub floor: u64 }
#[event]
pub struct Recovered { pub project: Pubkey, pub lost: u64, pub held: u64 }

#[error_code]
pub enum FloorError {
    #[msg("Not allowed")]
    NotAllowed,
    #[msg("Invalid settings")]
    BadParams,
    #[msg("Invalid amount")]
    BadAmount,
    #[msg("Not possible at this stage")]
    WrongState,
    #[msg("Paused for safety")]
    IsPaused,
    #[msg("The robot can not pause again yet")]
    PauseCooldown,
    #[msg("Wallet limit reached")]
    WalletCap,
    #[msg("The sale is full")]
    SaleFull,
    #[msg("Global limit reached")]
    GlobalCap,
    #[msg("Daily limit reached, try a smaller amount or come back later")]
    DailyLimit,
    #[msg("The price moved, try again")]
    Slippage,
    #[msg("Nothing to do")]
    NothingToDo,
    #[msg("Vault check failed, everything is blocked")]
    BrokenAccounting,
    #[msg("Overflow")]
    Overflow,
}
