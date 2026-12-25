"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Circle } from "lucide-react";
import { useT } from "@/lib/i18n";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import type { TaskWithCompletion } from "@/lib/supabase/types";

const DOMAIN_LOGOS: Record<string, string> = {
  "x.com":           "/x-logo.png",
  "twitter.com":     "/x-logo.png",
  "t.me":            "/telegram-logo.png",
  "telegram.org":    "/telegram-logo.png",
  "discord.com":     "/discord.png",
  "discord.gg":      "/discord.png",
  "dexscreener.com": "/dexscreener-badge.png",
  "clawdtrust.com":  "/clawdtrust-coin.png",
};

function getTaskLogo(task: TaskWithCompletion): string | null {
  // Only use task.icon if it's a valid path/URL (not a label like "X" or "Discord")
  if (task.icon && (task.icon.startsWith("/") || task.icon.startsWith("http"))) return task.icon;
  if (!task.external_link) return null;
  try {
    const host = new URL(task.external_link).hostname.replace("www.", "");
    return DOMAIN_LOGOS[host] ?? null;
  } catch {
    return null;
  }
}

/** Compte X d'une tâche x_post, tiré de son lien (ex. https://x.com/omdotfun -> omdotfun). */
function handleFromLink(link: string | null): string | null {
  if (!link) return null;
  const m = link.match(/(?:x|twitter)\.com\/([^/?#]+)/i);
  return m ? m[1].toLowerCase() : null;
}

/** Le lien collé est-il bien un post de ce compte (…/handle/status/123) ? */
function isValidPostLink(link: string, handle: string): boolean {
  return new RegExp(`^https?://(www\\.)?(x|twitter)\\.com/${handle}/status/\\d+`, "i").test(link.trim());
}

async function claimTaskClient(taskId: string, proofLink?: string): Promise<{ error?: string }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: "Not authenticated" };

  const res = await fetch(`${supabaseUrl}/functions/v1/complete-task`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ task_id: taskId, proof_link: proofLink }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    return { error: body.error ?? "Failed to claim task" };
  }
  return {};
}

export function TasksSection({ tasks }: { tasks: TaskWithCompletion[] }) {
  const { t, tr } = useT();
  const [claiming, setClaiming]   = useState<Set<string>>(new Set());
  const [localDone, setLocalDone] = useState<Set<string>>(new Set());
  const [visited, setVisited]     = useState<Set<string>>(new Set());
  const [proofs, setProofs]       = useState<Record<string, string>>({});

  const isDone      = (t: TaskWithCompletion) => t.completed || localDone.has(t.id);
  const isClaiming  = (id: string) => claiming.has(id);
  const hasVisited  = (id: string) => visited.has(id);

  function handleFollow(task: TaskWithCompletion) {
    window.open(task.external_link!, "_blank", "noopener,noreferrer");
    setVisited((prev) => new Set(prev).add(task.id));
  }

  async function handleClaim(task: TaskWithCompletion) {
    if (isDone(task) || isClaiming(task.id)) return;

    let proofLink: string | undefined;
    if (task.task_type === "x_post") {
      const handle = handleFromLink(task.external_link);
      const link = (proofs[task.id] ?? "").trim();
      if (!handle || !isValidPostLink(link, handle)) {
        toast.error(tr("This must be a link to an @omdotfun post"));
        return;
      }
      proofLink = link;
    }

    setClaiming((prev) => new Set(prev).add(task.id));
    const { error } = await claimTaskClient(task.id, proofLink);
    setClaiming((prev) => { const s = new Set(prev); s.delete(task.id); return s; });
    if (error) { toast.error(tr(error)); return; }
    setLocalDone((prev) => new Set(prev).add(task.id));
    toast.success(t.omeroEarned(task.reward_octo));
  }

  const active    = tasks.filter((t) => !isDone(t));
  const completed = tasks.filter((t) => isDone(t));

  return (
    <section>
      <div className="rounded-[22px] border border-border bg-card overflow-hidden divide-y divide-border">

        {active.map((task) => {
          const logo       = getTaskLogo(task);
          const needFollow = !!task.external_link && !hasVisited(task.id);
          const claiming_  = isClaiming(task.id);
          const isXPost    = task.task_type === "x_post";

          return (
            <div key={task.id} className="px-4 py-3.5">
              <div className="flex items-center gap-3">
                {logo ? (
                  <Image src={logo} alt="" width={20} height={20} className="size-5 shrink-0 rounded-xl object-contain" unoptimized />
                ) : (
                  <Circle className="size-5 shrink-0 text-muted-foreground/40" />
                )}

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{task.title}</p>
                  {task.description && (
                    <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">{task.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 rounded-full bg-muted dark:bg-muted px-2 py-0.5 border border-border">
                    <Image src="/octo-coin.png" alt="OMERO" width={12} height={12} className="rounded-full" />
                    <span className="text-xs font-semibold text-foreground dark:text-foreground">
                      +{task.reward_octo}
                    </span>
                  </div>

                  {needFollow ? (
                    <button
                      type="button"
                      onClick={() => handleFollow(task)}
                      className="rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700 transition-colors dark:bg-zinc-700 dark:hover:bg-zinc-600"
                    >
                      {tr("Follow")}
                    </button>
                  ) : !isXPost ? (
                    <button
                      type="button"
                      disabled={claiming_}
                      onClick={() => void handleClaim(task)}
                      className="rounded-xl bg-foreground px-3 py-1.5 text-xs font-bold text-background hover:opacity-90 disabled:opacity-50 transition-colors btn-primary"
                    >
                      {claiming_ ? tr("Claiming...") : tr("Claim")}
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Tâche X : coller le lien d'un post @omdotfun, puis réclamer */}
              {isXPost && !needFollow && (
                <div className="mt-3 flex gap-2">
                  <input
                    type="url"
                    inputMode="url"
                    value={proofs[task.id] ?? ""}
                    onChange={(e) => setProofs((p) => ({ ...p, [task.id]: e.target.value }))}
                    placeholder={tr("Paste the link of an @omdotfun post")}
                    className="flex-1 min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground outline-none focus:border-muted-foreground/40"
                  />
                  <button
                    type="button"
                    disabled={claiming_}
                    onClick={() => void handleClaim(task)}
                    className="shrink-0 rounded-xl bg-foreground px-3 py-2 text-xs font-bold text-background hover:opacity-90 disabled:opacity-50 transition-colors btn-primary"
                  >
                    {claiming_ ? tr("Claiming...") : tr("Claim")}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {completed.map((task) => {
          const logo = getTaskLogo(task);
          return (
            <div key={task.id} className="flex items-center gap-3 px-4 py-3 opacity-60">
              {logo ? (
                <Image src={logo} alt="" width={20} height={20} className="size-5 shrink-0 rounded-xl object-contain" unoptimized />
              ) : (
                <CheckCircle2 className="size-5 shrink-0 text-up" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-muted-foreground line-through truncate">{task.title}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Image src="/octo-coin.png" alt="OMERO" width={12} height={12} className="rounded-full" />
                <span className="text-xs text-muted-foreground">+{task.reward_octo}</span>
              </div>
            </div>
          );
        })}

        {tasks.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            {tr("No tasks available at the moment.")}
          </div>
        )}
      </div>
    </section>
  );
}
