"use client";

import Link from "next/link";
import Image from "next/image";
import { AppIcon } from "@/components/shared/app-icon";
import { useT, Rich } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";

const CLT_CA = "DjdyfQGdtiejPhaSgraS1qaiWVhgrEFTSnd9bVnYBAGS";

export function Footer() {
  const { tr } = useT();
  return (
    <footer className="mt-12 px-4 pb-6">
      <div className="mx-auto max-w-7xl rounded-3xl border border-border/60 px-6 py-10 bg-card">

        {/* Main grid */}
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 mb-9">

          {/* Brand col */}
          <div className="col-span-2 sm:col-span-1">
            <div className="mb-4 flex items-center gap-2.5">
              <Image
                src="/omdot-icon.png"
                alt="OMdotfun"
                width={18}
                height={18}
                className="logo-bounce"
              />
              <p className="text-lg font-semibold leading-none text-foreground">OMdotfun</p>
            </div>
            <p className="mb-5 text-sm leading-relaxed text-muted-foreground" style={{ maxWidth: 200 }}>
              {tr("Where knowledge meets prediction on-chain.")}
            </p>
            <div className="flex gap-2">
              {[
                { href: "https://x.com/omdotfun", icon: "ti-brand-x" },
                { href: "https://t.me/Omdotfun",  icon: "ti-brand-telegram" },
              ].map((s) => (
                <Link
                  key={s.href}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex size-8 items-center justify-center rounded-lg transition-colors bg-background border border-border text-muted-foreground hover:text-foreground"
                >
                  <AppIcon name={s.icon} className="size-4" />
                </Link>
              ))}
            </div>
          </div>

          {/* Platform */}
          <div>
            <p className="mb-3.5 text-[13px] font-semibold text-muted-foreground">
              {tr("Platform")}
            </p>
            <ul className="space-y-1">
              {[
                { href: "/prediction",    icon: "ti-chart-bar",    label: T("Markets"),     internal: true },
                { href: "/launchpad", icon: "ti-rocket",   label: T("Launchpad"),   internal: true },
                { href: "/leaderboard",   icon: "ti-trophy",       label: T("Leaderboard"), internal: true },
                { href: "/faq",           icon: "ti-help-circle",  label: T("FAQ"),         internal: true },
                { href: "https://t.me/Omdotfun",     icon: "ti-brand-telegram", label: T("News & Updates"), internal: false },
                { href: "https://t.me/OmdotfunTuto", icon: "ti-brand-telegram", label: T("Tutorials"),      internal: false },
              ].map((l) => (
                <li key={l.href + l.label}>
                  <Link
                    href={l.href}
                    target={l.internal ? undefined : "_blank"}
                    rel={l.internal ? undefined : "noopener noreferrer"}
                    className="flex items-center gap-2 py-0.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <AppIcon name={l.icon} className="size-3.5" />
                    {tr(l.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* ClawdTrust */}
          <div>
            <p className="mb-3.5 text-[13px] font-semibold text-muted-foreground">
              ClawdTrust <span className="normal-case tracking-normal font-normal opacity-60">{tr("Partner")}</span>
            </p>
            <ul className="space-y-1">
              {[
                { href: "https://x.com/clawdtrust", icon: "ti-brand-x", label: "@clawdtrust" },
                { href: "https://clawdtrust.com",    icon: "ti-world",   label: "clawdtrust.com" },
              ].map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 py-0.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <AppIcon name={l.icon} className="size-3.5" />
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="https://dexscreener.com/solana/egi97rat7zrxrqvvv7edb5tvxzzxwgdh8vwvkgpfzdfc"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 py-0.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Image src="/dexscreener-badge.png" alt="Dexscreener" width={14} height={14} className="rounded-full" />
                  Dexscreener
                </Link>
              </li>
            </ul>
            <div className="mt-3 inline-block rounded-xl px-2 py-1 font-mono text-[10px] bg-muted border border-border text-muted-foreground">
              {CLT_CA.slice(0, 6)}…{CLT_CA.slice(-4)}
            </div>
          </div>

          {/* Team */}
          <div>
            <p className="mb-3.5 text-[13px] font-semibold text-muted-foreground">
              {tr("Team")}
            </p>
            <ul className="space-y-1">
              {[
                { href: "https://x.com/cyrdoge",    label: "CyrDOGE" },
                { href: "https://x.com/0xadamback", label: "Adam" },
              ].map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 py-0.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <AppIcon name="ti-brand-x" className="size-3.5" />
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

        </div>

        {/* Disclaimer */}
        <p className="mb-4 text-[11px] text-muted-foreground/60 leading-relaxed border-t border-border pt-4">
          <Rich linkClass="underline underline-offset-2 hover:text-muted-foreground transition-colors">{tr("Tokens and prediction markets carry a risk of loss. Nothing here is advice, an investment offer or a promise of money. Each person follows the laws of their country. Read [our policy](/policy) before acting.")}</Rich>
        </p>

        {/* Bottom bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <p className="text-[11px] text-muted-foreground">
              {tr("© {year} OMdotfun, All rights reserved", { year: new Date().getFullYear() })}
            </p>
            <Link
              href="/privacy"
              className="text-[11px] text-muted-foreground/60 hover:text-muted-foreground transition-colors underline underline-offset-2"
            >
              {tr("Privacy Policy")}
            </Link>
            <Link
              href="/policy"
              className="text-[11px] text-muted-foreground/60 hover:text-muted-foreground transition-colors underline underline-offset-2"
            >
              {tr("ŌM Policy")}
            </Link>
          </div>
          <div className="flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-violet-500 border border-violet-500/20">
            <AppIcon name="ti-circle-filled" className="size-2" />
            {tr("Built on Solana")}
          </div>
        </div>

      </div>
    </footer>
  );
}
