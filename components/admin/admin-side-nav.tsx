"use client";

/** Menu de l'admin sur ordinateur : rubriques groupées, la page ouverte en surbrillance. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowDownToLine, Award, BarChart3, CheckSquare, Coins, CreditCard, Flag, Gamepad2, Gavel, Gift, LayoutDashboard, Layers, Plug, Rocket,
  ShieldAlert, TestTube, TrendingUp, Trophy, User, Users,
} from "lucide-react";

const GROUPS = [
  { title: null, items: [{ href: "/admin", label: "Overview", icon: LayoutDashboard }] },
  { title: "Predictions", items: [
    { href: "/admin/markets", label: "Markets", icon: BarChart3 },
    { href: "/admin/pools", label: "Pools", icon: Layers },
    { href: "/admin/bets", label: "Predicts", icon: Gavel },
    { href: "/admin/updown", label: "Up/Down", icon: TrendingUp },
    { href: "/admin/payments", label: "Payments", icon: CreditCard },
    { href: "/admin/withdrawals", label: "Withdrawals", icon: ArrowDownToLine },
  ] },
  { title: "Launchpad", items: [
    { href: "/admin/launches", label: "Launches", icon: Rocket },
    { href: "/admin/launchpad", label: "Launchpad", icon: Coins },
    { href: "/admin/tickers", label: "Reserved tickers", icon: Coins },
  ] },
  { title: "Community", items: [
    { href: "/admin/wallets", label: "Users", icon: Users },
    { href: "/admin/reports", label: "Reports", icon: Flag },
    { href: "/admin/moderation", label: "Moderation", icon: ShieldAlert },
    { href: "/admin/ambassadors", label: "Ambassadors", icon: Award },
    { href: "/admin/games", label: "Games", icon: Gamepad2 },
    { href: "/admin/leaderboards", label: "Leaderboards", icon: Trophy },
  ] },
  { title: "Rewards", items: [
    { href: "/admin/tasks", label: "Tasks", icon: CheckSquare },
    { href: "/admin/rewards", label: "Rewards", icon: Gift },
    { href: "/admin/levels", label: "Levels", icon: Trophy },
    { href: "/admin/weekly-box", label: "Weekly box", icon: Gift },
  ] },
  { title: "Labs", items: [
    { href: "/admin/floor", label: "Floor (brouillon)", icon: TestTube },
  ] },
  { title: "Settings", items: [
    { href: "/admin/apps", label: "Connected apps", icon: Plug },
    { href: "/admin/account", label: "My account", icon: User },
  ] },
];

export function AdminSideNav() {
  const path = usePathname();
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`));
  return (
    <nav className="flex flex-col gap-4 overflow-y-auto p-3">
      {GROUPS.map((g) => (
        <div key={g.title ?? "top"}>
          {g.title && <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">{g.title}</p>}
          <div className="flex flex-col gap-0.5">
            {g.items.map(({ href, label, icon: Icon }) => {
              const on = active(href);
              return (
                <Link key={href} href={href} aria-current={on ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors ${on ? "bg-foreground font-semibold text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                  <Icon className="size-4" />{label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
