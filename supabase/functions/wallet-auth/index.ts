/**
 * Supabase Edge Function : wallet-auth
 *
 * Flow :
 *   1. Vérifie la signature ed25519 du wallet
 *   2. Sign-in rapide (fast path pour les users existants)
 *   3. Si échec → createUser (nouveau) ou updateUserById (password obsolète)
 *   4. Upsert dans la table `wallets` (création ou mise à jour last_connected_at)
 *   5. Si nouveau user + ref_code → enregistre le parrainage + crédite OCTO
 *   6. Returns { access_token, refresh_token }
 *
 * Déploiement :
 *   supabase functions deploy wallet-auth --no-verify-jwt
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import nacl from "https://esm.sh/tweetnacl@1.0.3";
import bs58 from "https://esm.sh/bs58@5.0.0";
import { ethers } from "https://esm.sh/ethers@6.13.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Password déterministe : HMAC-SHA256(walletAddress, SERVICE_ROLE_KEY) → base64url
async function derivePassword(walletAddress: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(walletAddress));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { signature, nonce, message, ref_code, chain } = body;
    let walletAddress: string = body.walletAddress;

    // ── Validation ────────────────────────────────────────────────────────
    if (!walletAddress || !signature || !nonce || !message) {
      return new Response(
        JSON.stringify({ error: "Missing parameters." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const isEvm = chain === "evm" || (typeof walletAddress === "string" && walletAddress.startsWith("0x"));

    // ── Vérification signature ────────────────────────────────────────────
    let decoded: string;

    if (isEvm) {
      // EVM: personal_sign ECDSA — message was base64(plaintext), signature is 0x hex
      decoded = atob(message); // plaintext message
      let recovered: string;
      try {
        recovered = ethers.verifyMessage(decoded, signature);
      } catch {
        return new Response(
          JSON.stringify({ error: "Invalid EVM signature." }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (recovered.toLowerCase() !== walletAddress.toLowerCase()) {
        return new Response(
          JSON.stringify({ error: "Signature does not match address." }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    } else {
      // Solana: ed25519
      const signatureBytes = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
      const messageBytes   = Uint8Array.from(atob(message),   (c) => c.charCodeAt(0));
      const publicKeyBytes = bs58.decode(walletAddress);

      if (!nacl.sign.detached.verify(messageBytes, signatureBytes, publicKeyBytes)) {
        return new Response(
          JSON.stringify({ error: "Invalid signature." }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      decoded = new TextDecoder().decode(messageBytes);
    }

    // ── Message strict : lié au site, frais, à usage unique ───────────────
    // Format exact : "Sign in to OMdotfun\nAddress: <w>\nNonce: <32 hex>\nTimestamp: <ISO>\nDomain: <host>"
    const m = decoded.match(/^Sign in to OMdotfun\nAddress: (\S+)\nNonce: ([0-9a-f]{32})\nTimestamp: (\S+)\nDomain: (\S+)$/);
    const fail = (error: string) =>
      new Response(JSON.stringify({ error }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!m) return fail("Invalid sign-in message.");
    const [, msgAddress, msgNonce, msgTimestamp, msgDomain] = m;
    const sameAddress = isEvm ? msgAddress.toLowerCase() === walletAddress.toLowerCase() : msgAddress === walletAddress;
    if (!sameAddress) return fail("Message address does not match.");
    if (msgNonce !== nonce) return fail("Nonce does not match.");
    const msgTime = new Date(msgTimestamp).getTime();
    const skew = Date.now() - msgTime;
    if (isNaN(msgTime) || skew > 5 * 60 * 1000 || skew < -60 * 1000) {
      return fail("Message expired. Please sign in again.");
    }
    const allowedHosts = (Deno.env.get("WALLET_AUTH_HOSTS") ?? "omdot.fun,www.omdot.fun,localhost")
      .split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
    if (!allowedHosts.includes(msgDomain.toLowerCase().replace(/:\d+$/, ""))) return fail("Unknown sign-in domain.");

    // ── Clients Supabase ──────────────────────────────────────────────────
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey     = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const anon = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Adresse EVM : une seule écriture par wallet, quelle que soit la casse envoyée. On garde celle déjà enregistrée
    // (pour ne pas séparer l'historique d'un compte existant), sinon les minuscules.
    if (isEvm) {
      const { data: known } = await admin.from("wallets").select("address").ilike("address", walletAddress).limit(1).maybeSingle();
      walletAddress = known?.address ?? walletAddress.toLowerCase();
    }

    // Compte banni : aucune session (adresse EVM comparée en minuscules)
    {
      const banKey = isEvm ? walletAddress.toLowerCase() : walletAddress;
      const { data: ban } = await admin.from("banned_wallets").select("wallet").eq("wallet", banKey).maybeSingle();
      if (ban) return fail("This account has been suspended.");
    }

    // Adresse IP du visiteur : bloquée → refus ; sinon notée (bannissement en chaîne)
    const clientIp = (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim().replace(/^::ffff:/i, "") || "unknown";
    {
      const { data: blk } = await admin.from("blocked_ips").select("ip").eq("ip", clientIp).maybeSingle();
      if (blk) return fail("This network is blocked.");
      if (clientIp !== "unknown") await admin.rpc("note_wallet_ip", { p_wallet: walletAddress, p_ip: clientIp }).then(() => {}, () => {});
    }

    // Création de comptes en série (script) : au plus 5 nouveaux wallets par IP et par heure
    {
      const ip = clientIp;
      const { data: exists } = await admin.from("wallets").select("address").eq("address", walletAddress).maybeSingle();
      if (!exists) {
        const { data: ok } = await admin.rpc("rl_hit", { p_key: `signup-ip:${ip}`, p_max: 5, p_window_ms: 3_600_000 });
        if (ok === false) {
          await admin.from("security_events").insert({ kind: "signup_flood", wallet: walletAddress, ip }).then(() => {}, () => {});
          return fail("Too many new accounts from this network. Try again later.");
        }
      }
    }

    // Nonce à usage unique : un message signé ne peut ouvrir qu'une session
    const { error: nonceErr } = await admin.from("wallet_auth_nonces").insert({ nonce: msgNonce, wallet_address: walletAddress });
    if (nonceErr) {
      return fail(nonceErr.code === "23505" ? "This sign-in message was already used." : "Could not record the sign-in nonce.");
    }
    await admin.from("wallet_auth_nonces").delete().lt("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());

    const fakeEmail = `${walletAddress.toLowerCase()}@octopus-market.wallet`;
    const password  = await derivePassword(walletAddress, serviceKey);

    // ── Auth : fast path → new user → password reset ──────────────────────
    let isNewUser = false;
    let { data: session } = await anon.auth.signInWithPassword({ email: fakeEmail, password });

    if (!session?.session) {
      const { data: created } = await admin.auth.admin.createUser({
        email: fakeEmail,
        password,
        email_confirm: true,
        user_metadata: { wallet_address: walletAddress },
        // app_metadata n'est modifiable que côté serveur : c'est l'identité de confiance
        app_metadata: { wallet_address: walletAddress },
      });

      if (created?.user?.id) {
        isNewUser = true;
        const r = await anon.auth.signInWithPassword({ email: fakeEmail, password });
        if (!r.data?.session) throw new Error(`Sign in failed: ${r.error?.message}`);
        session = r.data;
      } else {
        // Existing user with old password — find and update
        // Recherche page par page (au-delà de 1000 comptes, la première page ne suffisait plus)
        // deno-lint-ignore no-explicit-any
        let match: any = null;
        for (let page = 1; page <= 100 && !match; page++) {
          const { data: found } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
          // deno-lint-ignore no-explicit-any
          match = found?.users?.find((u: any) => u.email === fakeEmail) ?? null;
          if (!found?.users?.length || found.users.length < 1000) break;
        }
        if (!match) throw new Error("User not found.");
        // Compte au nom de ce wallet que nous n'avons pas lié nous-mêmes (ex. e-mail changé par quelqu'un) :
        // on coupe toutes ses sessions avant de le reprendre, sinon son créateur garderait l'accès au wallet
        if (match.app_metadata?.wallet_address !== walletAddress) {
          // Sans coupure des sessions, on ne reprend pas le compte (son créateur garderait l'accès)
          const { error: revokeErr } = await admin.rpc("auth_revoke_user_sessions", { p_user: match.id });
          if (revokeErr) throw new Error(`Could not revoke foreign sessions: ${revokeErr.message}`);
          await admin.from("security_events").insert({ kind: "auth_user_adopted", wallet: walletAddress, ip: clientIp }).then(() => {}, () => {});
        }
        await admin.auth.admin.updateUserById(match.id, { password });
        const r = await anon.auth.signInWithPassword({ email: fakeEmail, password });
        if (!r.data?.session) throw new Error(`Sign in failed after update: ${r.error?.message}`);
        session = r.data;
      }
    }

    // Identité de confiance (app_metadata) : posée ou corrigée à chaque connexion
    if (session.session!.user?.app_metadata?.wallet_address !== walletAddress) {
      await admin.auth.admin.updateUserById(session.session!.user.id, { app_metadata: { wallet_address: walletAddress } });
      const again = await anon.auth.signInWithPassword({ email: fakeEmail, password });
      if (again.data?.session) session = again.data;
    }

    const { access_token, refresh_token } = session.session!;
    const now = new Date().toISOString();

    // ── Upsert wallet row ─────────────────────────────────────────────────
    // Critical: all FK constraints on payments/bets reference wallets.address
    try {
      const { data: existingWallet } = await admin
        .from("wallets")
        .select("address, connection_count")
        .eq("address", walletAddress)
        .maybeSingle();

      if (!existingWallet) {
        // New wallet row — insert with all required defaults
        await admin.from("wallets").insert({
          address: walletAddress,
          role: "user",
          status: "active",
          first_connected_at: now,
          last_connected_at: now,
          connection_count: 1,
          latest_activity_at: now,
          latest_activity_label: "First connection",
          payment_count: 0,
          approved_payment_count: 0,
          pending_payment_count: 0,
          rejected_payment_count: 0,
          total_paid_usdc: 0,
          total_won_usdc: 0,
          total_lost_usdc: 0,
          total_claimed_usdc: 0,
        });
      } else {
        // Existing wallet — update connection tracking only
        await admin.from("wallets").update({
          last_connected_at: now,
          connection_count: (existingWallet.connection_count ?? 0) + 1,
          latest_activity_at: now,
          latest_activity_label: "Connected",
        }).eq("address", walletAddress);
      }
    } catch (walletErr) {
      // Log but never block auth
      console.error("[wallet-auth] wallets upsert error:", walletErr);
    }

    // ── New user only : generate referral code + handle parrainage ────────
    if (isNewUser) {
      // Generate unique referral code
      try {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(6)))
          .map((b) => b.toString(36).toUpperCase().padStart(2, "0"))
          .join("")
          .slice(0, 8);
        await admin.from("referral_codes").upsert(
          { wallet_address: walletAddress, code },
          { onConflict: "wallet_address" },
        );
      } catch (codeErr) {
        console.error("[wallet-auth] referral code generation error:", codeErr);
      }

      // Handle referral if ref_code provided
      if (ref_code && typeof ref_code === "string") {
        try {
          // Resolve code → referrer wallet
          const { data: codeRow } = await admin
            .from("referral_codes")
            .select("wallet_address")
            .eq("code", ref_code)
            .maybeSingle();

          const referrerWallet: string | null = codeRow?.wallet_address ?? null;

          if (referrerWallet && referrerWallet !== walletAddress) {
            // Idempotency check
            const { data: existing } = await admin
              .from("referrals")
              .select("id")
              .eq("referrer_wallet", referrerWallet)
              .eq("referred_wallet", walletAddress)
              .maybeSingle();

            if (!existing) {
              // Record the referral relationship
              const { error: refErr } = await admin.from("referrals").insert({
                referrer_wallet: referrerWallet,
                referred_wallet: walletAddress,
              });

              // 23505 = race condition, already inserted — still credit OCTO
              if (!refErr || refErr.code === "23505") {
                if (!refErr) {
                  // +20 OMERO to referrer, +5 OMERO to new user
                  await admin.from("octo_transactions").insert([
                    {
                      wallet_address: referrerWallet,
                      type: "referral",
                      amount: 20,
                      ref_wallet: walletAddress,
                    },
                    {
                      wallet_address: walletAddress,
                      type: "referral",
                      amount: 5,
                      ref_wallet: referrerWallet,
                    },
                  ]);

                  // Sync leaderboard_octo for both wallets
                  const syncLeaderboard = async (wallet: string, delta: number) => {
                    const { data: lb } = await admin
                      .from("leaderboard_octo")
                      .select("total_octo")
                      .eq("wallet_address", wallet)
                      .maybeSingle();
                    const current = Number(lb?.total_octo ?? 0);
                    await admin.from("leaderboard_octo").upsert(
                      { wallet_address: wallet, total_octo: current + delta },
                      { onConflict: "wallet_address" },
                    );
                  };
                  await Promise.all([
                    syncLeaderboard(referrerWallet, 20),
                    syncLeaderboard(walletAddress, 5),
                  ]);
                }
              }
            }
          }
        } catch (refErr) {
          console.error("[wallet-auth] referral error:", refErr);
        }
      }
    }

    return new Response(
      JSON.stringify({ access_token, refresh_token, wallet_address: walletAddress }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[wallet-auth]", err);
    return new Response(
      JSON.stringify({ error: "Sign-in failed. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
