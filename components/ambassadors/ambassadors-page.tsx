"use client";

/** Page /ambassadors : le programme, les places restantes et le formulaire de candidature. */
import { PolicyNote } from "@/components/legal/policy-note";
import { useEffect, useState } from "react";
import Link from "next/link";
import { IconBadge, IconCommunity, IconFlag, IconGift, IconLink, IconSeek, IconShare, IconTiers, WorldDots } from "./amb-icons";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { AMBASSADOR_GRADES, AMBASSADOR_MAX_PCT, AMBASSADOR_MIN_FOLLOWERS, AMBASSADOR_NEW, AMBASSADOR_OPENS_AT, AMBASSADOR_SHARE_PCT, AMBASSADOR_WELCOME_OMERO, NORMAL_REFERRAL_PCT, ambassadorSession, earningsToReach } from "@/lib/ambassadors";
import { Mirage } from "@/components/shared/mirage";

type Status = { taken: number; max: number; places?: number; opens_at?: string | null; application: { status: string } | null; ambassador: boolean; apply_until: string | null; results_at: string | null };

export function AmbassadorsPage() {
  const { tr, lang } = useT();
  const { isAuthenticated } = useAuth();
  const [st, setSt] = useState<Status | null>(null);
  const [f, setF] = useState({ x_handle: "", telegram: "", other_links: "", followers: "", country: "", language: "", crypto_since: "", communities: "", events: "", content_links: "", other_programs: "", motivation: "", target_month: "" });
  const [accept, setAccept] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const [busy, setBusy] = useState(false);

  const load = () => fetch("/api/ambassadors", { cache: "no-store" }).then((r) => r.json()).then(setSt).catch(() => {});
  useEffect(() => { load(); }, [isAuthenticated]);

  async function apply() {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setBusy(true);
    const r = await fetch("/api/ambassadors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, followers: Number(f.followers) || 0, target_month: Number(f.target_month) || 0, accept }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(tr(j.error ?? "Something went wrong")); return; }
    toast.success(tr("Application sent. We will get back to you."));
    load();
  }

  const places = st?.places ?? AMBASSADOR_NEW;
  const left = st ? Math.min(places, Math.max(0, st.max - st.taken)) : places;
  const opensAt = st?.opens_at ?? AMBASSADOR_OPENS_AT;
  const { state, until } = ambassadorSession(st?.apply_until, now, st?.opens_at);
  const open = state === "open";
  const daysLeft = until ? Math.max(0, Math.ceil((until - now) / 86_400_000)) : null;
  // Dates dans la langue du site (celle du serveur au premier affichage), en heure UTC : jamais celle du téléphone, sinon React signale une erreur
  const opensOn = new Date(opensAt).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  // L'annonce des résultats de la session précédente n'est plus montrée
  const results = st?.results_at && Date.parse(st.results_at) > Date.parse(opensAt) ? st.results_at : null;
  const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(lang, { day: "numeric", month: "long", timeZone: "UTC" }) : "");
  const input = "w-full rounded-2xl border border-border bg-transparent px-3.5 py-3 text-[15px] outline-none focus:border-foreground/40";
  const perks = [
    { Icon: IconShare, title: tr("{min}% to {max}% of the fees", { min: AMBASSADOR_SHARE_PCT, max: AMBASSADOR_MAX_PCT }), text: tr("On every trade of the people you bring, instead of {n}% for a normal referral. Your share grows grade by grade. Credited automatically, trade by trade.", { n: NORMAL_REFERRAL_PCT }) },
    { Icon: IconGift, title: tr("{n} Omero for your referrals", { n: AMBASSADOR_WELCOME_OMERO }), text: tr("Each person who signs up with your link receives a welcome bonus and joins your community.") },
    { Icon: IconBadge, title: tr("Ambassador badge"), text: tr("Shown on your profile and on your posts, with early access to new features.") },
    { Icon: IconCommunity, title: tr("Your official community"), text: tr("Lead the OMdotfun community of your country or your language.") },
  ];
  const steps = [
    { Icon: IconFlag, title: tr("Independent partner"), text: tr("You lead your own community, your way. OMdotfun gives you the tools and the support.") },
    { Icon: IconTiers, title: tr("Rewards on real activity"), text: tr("The more active users you bring, the more you earn. Nothing is paid in advance.") },
    { Icon: IconLink, title: tr("Your own referral link"), text: tr("Use your OMdotfun referral link. Every trade of your community is tracked automatically.") },
  ];
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="text-[22px] font-bold tracking-tight text-foreground sm:text-[26px]">{children}</h2>;
  const cta = "inline-flex h-12 items-center justify-center rounded-full bg-foreground px-7 text-[15px] font-bold text-background transition-transform active:scale-[.98]";

  return (
    <main className="mx-auto max-w-3xl space-y-14 px-4 py-8 pb-24">
      {/* En-tête */}
      <section className="space-y-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ambassador-banner.jpg" alt="" width={1280} height={720} className="aspect-[16/9] w-full rounded-3xl object-cover" />
        <div className="space-y-3 text-center">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-foreground sm:text-[40px]">{tr("OMdotfun Ambassador Program")}</h1>
          <p className="mx-auto max-w-xl text-[16px] leading-relaxed text-muted-foreground">{tr("Turn your community into a rewarding partnership. Only {n} new ambassadors, and you earn only on real activity.", { n: places })}</p>
          <p className="text-[15px] font-semibold text-foreground">
            {tr("{n} places left", { n: left })}
            {open && daysLeft != null && <> · {daysLeft <= 1 ? tr("Last day to apply") : tr("{n} days left to apply", { n: daysLeft })}</>}
          </p>
          {state === "soon" && <p className="text-balance text-[20px] font-bold text-foreground">{tr("Applications open on {date}", { date: opensOn })}</p>}
          {results && <p className="text-[14px] text-muted-foreground">{tr("Selected ambassadors are announced on {date}.", { date: fmtDate(results) })}</p>}
          {open && left > 0 && <a href="#apply" className={cta}>{tr("Apply now")}</a>}
        </div>
      </section>

      {/* À propos + carte du monde */}
      <section className="space-y-4">
        <H>{tr("About the program")}</H>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{tr("You bring your network, OMdotfun brings the platform: prediction markets, token launches and a social feed in one place. Ambassadors lead the OMdotfun community in their language, wherever they are.")}</p>
        <div className="rounded-3xl border border-border bg-muted/30 px-4 py-6 sm:px-8"><WorldDots className="w-full text-foreground" /></div>
      </section>

      {/* Fonctionnement */}
      <section className="space-y-5">
        <H>{tr("How does the program work?")}</H>
        <div className="grid gap-3 sm:grid-cols-3">
          {steps.map(({ Icon, title, text }) => (
            <div key={title} className="rounded-3xl border border-border p-5">
              <Icon className="size-20 text-foreground" />
              <p className="mt-3 text-[16px] font-bold text-foreground">{title}</p>
              <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Avantages */}
      <section className="space-y-5">
        <H>{tr("The benefits that await you")}</H>
        <div className="grid gap-3 sm:grid-cols-2">
          {perks.map(({ Icon, title, text }) => (
            <div key={title} className="flex items-start gap-4 rounded-3xl border border-border p-5">
              <Icon className="size-24 shrink-0 text-foreground" />
              <div className="pt-2">
                <p className="text-[17px] font-bold text-foreground">{title}</p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Grades : la part des frais monte avec le volume des filleuls */}
      <section className="space-y-4">
        <H>{tr("Ambassador grades")}</H>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{tr("You start at {min}% of the fees. The more your referrals trade on OMdotfun, the higher your grade, up to {max}%.", { min: AMBASSADOR_SHARE_PCT, max: AMBASSADOR_MAX_PCT })}</p>
        <div className="overflow-hidden rounded-3xl border border-border">
          {AMBASSADOR_GRADES.map((g, i) => (
            <div key={g.key} className={`flex items-center justify-between gap-3 px-5 py-4 ${i ? "border-t border-border" : ""}`}>
              <div>
                <p className="text-[16px] font-bold text-foreground">{g.name}</p>
                <p className="text-[13px] text-muted-foreground">{g.minVolume ? tr("After about ${v} earned in total", { v: earningsToReach(g).toLocaleString("en-US") }) : tr("From the start")}</p>
              </div>
              <span className="num text-[22px] font-extrabold text-foreground">{g.pct}%</span>
            </div>
          ))}
        </div>
      </section>

      {/* Profil recherché */}
      <section className="flex flex-col gap-5 rounded-3xl border border-border p-6 sm:flex-row sm:items-start">
        <IconSeek className="size-24 shrink-0 text-foreground" />
        <div>
          <H>{tr("Who are we looking for?")}</H>
          <ul className="mt-3 space-y-2 text-[15px] text-muted-foreground">
            <li>{tr("At least {n} real followers on X or Telegram, with engagement.", { n: AMBASSADOR_MIN_FOLLOWERS.toLocaleString("en-US") })}</li>
            <li>{tr("You must be 18 or older.")}</li>
            <li>{tr("No self-referral, no fake volume, no promise of gains. Fraud removes the status and the rewards.")}</li>
            <li>{tr("An ambassador who brings no new person for 2 months loses the status and the share of the fees. The place goes to someone else at the next call. Earnings already received stay theirs.")}</li>
          </ul>
        </div>
      </section>

      {/* Candidature */}
      <section id="apply" className="scroll-mt-20 space-y-5">
        <div className="space-y-1 text-center">
          <H>{tr("Ready to be an OMdotfun ambassador?")}</H>
          <p className="text-[15px] text-muted-foreground">{state === "soon" ? tr("Come back on {date} to send your application.", { date: opensOn }) : tr("Apply below and we will get back to you.")}{open && until && st?.apply_until ? ` ${tr("until {date}", { date: fmtDate(st.apply_until) })}` : ""}</p>
        </div>
      {!st ? <div className="flex justify-center py-8"><Mirage className="size-6 text-muted-foreground" /></div>
        : st.ambassador ? (
          <div className="rounded-3xl bg-muted/50 p-5 text-center">
            <p className="text-[17px] font-bold text-foreground">{tr("You are an OMdotfun ambassador")}</p>
            <Link href="/dashboard/referrals" className="mt-3 inline-block rounded-full bg-foreground px-5 py-2.5 text-[14px] font-bold text-background">{tr("My referral link")}</Link>
          </div>
        ) : st.application?.status === "pending" ? (
          <div className="rounded-3xl bg-muted/50 p-5 text-center text-[15px] font-semibold text-foreground">{tr("Your application is being reviewed")}</div>
        ) : st.application && st.application.status !== "rejected" ? (
          <div className="rounded-3xl bg-muted/50 p-5 text-center text-[15px] text-muted-foreground">{tr("You already applied")}</div>
        ) : left === 0 ? (
          <div className="rounded-3xl bg-muted/50 p-5 text-center text-[15px] text-muted-foreground">{tr("All places are taken for now.")}</div>
        ) : state === "soon" ? (
          <div className="rounded-3xl bg-muted/50 p-5 text-balance text-center text-[17px] font-bold text-foreground">{tr("Applications open on {date}", { date: opensOn })}</div>
        ) : !open ? (
          <div className="rounded-3xl bg-muted/50 p-5 text-center text-[15px] text-muted-foreground">{tr("Applications are closed. Results soon.")}</div>
        ) : (
          <div className="space-y-3 rounded-3xl border border-border p-5">
                        <p className="pt-1 text-[14px] font-bold text-foreground">{tr("Your networks")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={f.x_handle} onChange={(e) => setF({ ...f, x_handle: e.target.value })} placeholder={tr("X account (@name)") + " *"} className={input} />
              <input value={f.telegram} onChange={(e) => setF({ ...f, telegram: e.target.value })} placeholder={tr("Telegram or Discord")} className={input} />
              <input value={f.other_links} onChange={(e) => setF({ ...f, other_links: e.target.value })} placeholder={tr("YouTube, TikTok or other links")} className={`${input} sm:col-span-2`} />
              <input value={f.followers} onChange={(e) => setF({ ...f, followers: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder={tr("Number of followers") + " *"} className={input} />
              <input value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} placeholder={tr("Country")} className={input} />
              <input value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} placeholder={tr("Language of your audience")} className={`${input} sm:col-span-2`} />
            </div>
            <p className="pt-1 text-[14px] font-bold text-foreground">{tr("Your experience")}</p>
            <div className="grid gap-3">
              <input value={f.crypto_since} onChange={(e) => setF({ ...f, crypto_since: e.target.value })} placeholder={tr("In crypto since (year)")} className={input} />
              <textarea value={f.communities} onChange={(e) => setF({ ...f, communities: e.target.value.slice(0, 800) })} rows={2} placeholder={tr("Communities you run or moderate")} className={`${input} resize-none`} />
              <textarea value={f.events} onChange={(e) => setF({ ...f, events: e.target.value.slice(0, 800) })} rows={2} placeholder={tr("Events you organized (AMA, spaces, meetups)")} className={`${input} resize-none`} />
              <textarea value={f.content_links} onChange={(e) => setF({ ...f, content_links: e.target.value.slice(0, 800) })} rows={2} placeholder={tr("Links to content you created")} className={`${input} resize-none`} />
              <input value={f.other_programs} onChange={(e) => setF({ ...f, other_programs: e.target.value.slice(0, 500) })} placeholder={tr("Other ambassador programs you joined")} className={input} />
            </div>
            <p className="pt-1 text-[14px] font-bold text-foreground">{tr("Your plan")}</p>
            <textarea value={f.motivation} onChange={(e) => setF({ ...f, motivation: e.target.value.slice(0, 1000) })} rows={4} placeholder={tr("How will you bring users to OMdotfun?") + " *"} className={`${input} resize-none`} />
            <input value={f.target_month} onChange={(e) => setF({ ...f, target_month: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder={tr("New users you aim for each month")} className={input} />
            <label className="flex items-start gap-3 text-[14px] text-foreground">
              <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-1 size-4 accent-current" />
              <span>{tr("I am 18 or older. I will not promise gains, create fake volume or refer myself, and I follow the OMdotfun policy.")}</span>
            </label>
            <button onClick={apply} disabled={busy || (isAuthenticated && !accept)} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-50">
              {busy && <Mirage className="size-4" />}{isAuthenticated ? tr("Send my application") : tr("Connect to apply")}
            </button>
          </div>
        )}
      </section>

      <p className="text-[12px] leading-relaxed text-muted-foreground/80">{tr("The program, its rewards and its conditions can change at any time. Ambassadors act independently: being an ambassador creates no employment or partnership relationship with OMdotfun. Rewards depend only on the real activity of the users you bring.")}</p>
      <PolicyNote />
    </main>
  );
}
