"use client";

import { useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";
import { HACKATHON, MAX_TEAM } from "@/lib/hackathon/config";
import { RULES } from "@/lib/hackathon/rules";

type Tab = "rules" | "pool" | "ranking" | "vote" | "bonus" | "apply";
const TABS: { id: Tab; label: string }[] = [
  { id: "rules", label: T("Rules") }, { id: "pool", label: T("The reward") }, { id: "ranking", label: T("Ranking") },
  { id: "vote", label: T("Vote") }, { id: "bonus", label: T("Bonus") }, { id: "apply", label: T("Apply") },
];

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mt-6"><h3 className="text-[17px] font-bold text-foreground">{title}</h3><div className="mt-1 space-y-1.5 text-[15px] leading-relaxed text-muted-foreground">{children}</div></div>;
}

export function InfosView() {
  const { tr } = useT();
  const [tab, setTab] = useState<Tab>("rules");
  return (
    <div>
      <div className="flex gap-5 overflow-x-auto text-[15px] [scrollbar-width:none]">
        {TABS.map((x) => (
          <button key={x.id} onClick={() => setTab(x.id)} className={`shrink-0 ${tab === x.id ? "font-bold text-foreground" : "font-medium text-muted-foreground hover:text-foreground"}`}>{tr(x.label)}</button>
        ))}
      </div>

      {tab === "rules" && (<>
        <Block title={tr("Dates")}><p>{tr("At any time. The hackathon has no end date.")}</p><p>{tr("Purchases made on OM since November 24 already count.")}</p></Block>
        <Block title={tr("Who can join")}><p>{tr("Anyone can join. A team has {n} members at most, and there is no limit on the number of projects.", { n: MAX_TEAM })}</p></Block>
        <Block title={tr("Your token")}><p>{tr("Your token must already exist on OM before you apply. To earn the reward it must graduate and be healthy: at least 100 real holders, no heavy concentration, no bundle, some volume in the last 7 days, and frozen team tokens left untouched.")}</p></Block>
        <Block title={tr("The team")}>
          <p>{tr("The team can hold {pct}% of the supply at most, and must freeze it for at least a year, checkable on-chain. Selling frozen tokens means exclusion and loss of the reward.", { pct: RULES.team.maxSupplyPct })}</p>
        </Block>
        <Block title={tr("Fair play")}><p>{tr("Fake volume, bundles, wallets linked to the team and organized sniping lead to exclusion. OM decides and the reason is shown on the page.")}</p></Block>
        <Block title={tr("Good to know")}><p>{tr("A token is not an investment and can lose all its value. OM can change the rules and publishes every change on this page.")}</p></Block>
      </>)}

      {tab === "pool" && (<>
        <Block title={tr("The reward")}><p>{tr("Half of the fees your token brought to OM come back to your project, in USDC, when it graduates.")}</p><p>{tr("The amount is set once, the day your token is graduated and healthy. Trades made by the team do not count.")}</p></Block>
        <Block title={tr("Payment")}><p>{tr("OM checks the project, then sends the USDC to the wallet that applied. No amount is promised: it depends on the real volume of your token.")}</p></Block>
        <Block title={tr("Voters")}><p>{tr("{pct}% of the reward goes to the voters, shared in proportion to their votes that day. The team keeps the rest.", { pct: RULES.voterShare * 100 })}</p></Block>
      </>)}

      {tab === "ranking" && (<>
        <Block title={tr("How the ranking works")}><p>{tr("Score = {h}% real holders, {v}% net volume, {o}% votes. Each one is measured against the best project. Activity counts since November 24, 2026.", { h: RULES.weights.holders * 100, v: RULES.weights.volume * 100, o: RULES.weights.votes * 100 })}</p></Block>
        <Block title={tr("What is not counted")}><p>{tr("Team wallets do not count in volume or votes of their own token. Dust wallets are not real holders.")}</p></Block>
        <Block title={tr("Live")}><p>{tr("The leaderboard updates every few minutes and shows who is eligible.")}</p></Block>
      </>)}

      {tab === "vote" && (<>
        <Block title={tr("How to vote")}><p>{tr("$1 invested = 1 vote. You vote by buying the token of the project.")}</p></Block>
        <Block title={tr("What counts")}><p>{tr("Only purchases made on OM since November 24, 2026 give votes. Use the Vote button or the token page.")}</p></Block>
        <Block title={tr("What does not count")}><p>{tr("A purchase made elsewhere (Meteora, Jupiter, another app) gives no vote. A token received by transfer neither.")}</p></Block>
        <Block title={tr("If you sell")}><p>{tr("Your votes go down in the same proportion. Sell on OM: a sale made elsewhere is not seen, and your votes do not update.")}</p></Block>
        <Block title={tr("The rest")}><p>{tr("You can vote for several projects, $1 minimum per project, up to {cap} votes per wallet. The token price going up or down does not change your votes.", { cap: RULES.voteCapPerWallet })}</p></Block>
      </>)}

      {tab === "bonus" && (<>
        <Block title={tr("For graduated projects")}><p>{tr("A verified Hackathon winner badge, a promotion on OM (home and feed), and a post from Omero.")}</p></Block>
        <Block title={tr("For voters")}><p>{tr("A voter badge, and a share of the reward of the projects you backed when they graduate.")}</p></Block>
        <Block title={tr("Community")}>
          <p><Link href={HACKATHON.discord} target="_blank" rel="noopener noreferrer" className="font-semibold text-foreground">Discord</Link> · <Link href={HACKATHON.telegram} target="_blank" rel="noopener noreferrer" className="font-semibold text-foreground">Telegram</Link></p>
        </Block>
      </>)}

      {tab === "apply" && (<>
        <Block title={tr("Before you apply")}><p>{tr("Launch your token on OM first. You need its contract address, a website that works over https, and your X profile. GitHub and a video are optional.")}</p></Block>
        <Block title={tr("Checks")}><p>{tr("OM checks on-chain that the token was launched on OM and that your connected wallet is its creator. You sign a message with your wallet to confirm.")}</p></Block>
        <div className="mt-6 flex gap-3">
          <Link href="/hackathon/candidater" className="flex h-12 items-center justify-center rounded-2xl bg-foreground px-6 text-[15px] font-bold text-background">{tr("Apply")}</Link>
          <Link href="/launchpad/create" className="flex h-12 items-center justify-center rounded-2xl bg-muted px-6 text-[15px] font-bold text-foreground hover:bg-muted/70">{tr("Launch my token on OM")}</Link>
        </div>
      </>)}
    </div>
  );
}
