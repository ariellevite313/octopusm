import Link from "next/link";
import { ArrowUpRight, BarChart3, Bot, CheckSquare, CreditCard, Layers, Rocket, ShieldCheck, TrendingUp, UserPlus, Users, Activity } from "lucide-react";
import { getAdminStats } from "@/services/admin-service";
import { getUserStats } from "@/lib/admin-users";

const fmt = (n: number) => n.toLocaleString("en-US");

/** Courbe des inscriptions par jour (SVG, sans bibliothèque) */
function Spark({ data }: { data: { day: string; n: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  const w = 300, h = 64, step = w / Math.max(1, data.length - 1);
  const pts = data.map((d, i) => [i * step, h - 4 - (d.n / max) * (h - 10)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-16 w-full" aria-hidden>
      <defs><linearGradient id="spark" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".25" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="url(#spark)" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export async function AdminOverview() {
  const [stats, users] = await Promise.all([getAdminStats(), getUserStats()]);

  // À traiter : orange quand il y a quelque chose en attente, vert sinon
  const todo = [
    { label: "Pending payments", value: stats.pendingPayments, sub: "Pool winnings waiting to be sent", href: "/admin/payments", icon: CreditCard },
    { label: "Pending launches", value: stats.pendingLaunches, sub: "Token launch requests", href: "/admin/launches", icon: Rocket },
    { label: "Predictions to validate", value: stats.pendingBets + stats.pendingPools, sub: `${stats.pendingBets} markets · ${stats.pendingPools} pools`, href: "/admin/bets", icon: Layers },
    { label: "Active markets", value: stats.activeMarkets, sub: `${stats.totalMarkets} total, ${stats.resolvedMarkets} resolved`, href: "/admin/markets", icon: BarChart3, neutral: true },
  ];
  const minis = [
    { label: "New today", value: users.newToday, icon: UserPlus },
    { label: "New (7 days)", value: users.new7d, icon: UserPlus },
    { label: "Active (24 h)", value: users.active24h, icon: Activity },
    { label: "Active (7 days)", value: users.active7d, icon: Activity },
    { label: "Verified (1,000+ Omero)", value: users.verified, icon: ShieldCheck },
    { label: "Linked to X", value: users.xLinked, icon: Users },
    { label: "AI wallets (Janus)", value: users.aiWallets, icon: Bot },
    { label: "New (30 days)", value: users.new30d, icon: UserPlus },
  ];

  return (
    <div className="space-y-6">
      {/* Utilisateurs : le total en grand, l'évolution sur 30 jours */}
      <section className="overflow-hidden rounded-3xl border border-border bg-card">
        <div className="grid gap-6 p-6 md:grid-cols-[1fr_1.2fr] md:items-end">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Users className="size-4" />Total users</p>
            <p className="num mt-2 text-5xl font-extrabold tracking-tight">{fmt(users.total)}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              <span className="font-semibold text-up">+{fmt(users.new7d)}</span> this week · <span className="font-semibold text-foreground">{fmt(users.active24h)}</span> active today
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Human accounts only (AI wallets are counted apart).</p>
          </div>
          <div className="text-up">
            <Spark data={users.daily} />
            <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>30 days ago</span><span>Sign-ups per day</span><span>Today</span></div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
          {minis.map(({ label, value, icon: Icon }) => (
            <div key={label} className="bg-card p-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</p>
              <p className="num mt-1 text-xl font-bold">{fmt(value)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* À traiter */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">To do</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {todo.map(({ label, value, sub, href, icon: Icon, neutral }) => {
            const hot = !neutral && value > 0;
            return (
              <Link key={href} href={href} className={`group rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:shadow-md ${hot ? "border-orange-400/60" : "border-border"}`}>
                <div className="flex items-center justify-between">
                  <span className={`flex size-9 items-center justify-center rounded-xl ${hot ? "bg-orange-500/15 text-orange-500" : neutral ? "bg-muted text-foreground" : "bg-emerald-500/15 text-emerald-500"}`}><Icon className="size-[18px]" /></span>
                  <ArrowUpRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <p className="num mt-3 text-3xl font-bold">{fmt(value)}</p>
                <p className="mt-0.5 text-sm font-medium">{label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Raccourcis */}
      <section className="grid gap-3 sm:grid-cols-3">
        {[
          { href: "/admin/wallets", label: "Wallets", sub: "Every account, search and actions", icon: Users, c: "text-[#34a4f1]" },
          { href: "/admin/tasks", label: "Task management", sub: "Create, enable, disable tasks", icon: CheckSquare, c: "text-purple-500" },
          { href: "/archive", label: "Public archive", sub: "View resolved markets", icon: TrendingUp, c: "text-emerald-500" },
        ].map(({ href, label, sub, icon: Icon, c }) => (
          <Link key={href} href={href} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-muted/50">
            <Icon className={`size-5 ${c}`} />
            <div className="min-w-0">
              <p className="font-medium">{label}</p>
              <p className="truncate text-sm text-muted-foreground">{sub}</p>
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}
