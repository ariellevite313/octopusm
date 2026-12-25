"use client";

/**
 * Brouillon de la levée de fonds avec coffre (OM Floor). Admin seulement, pas visible du public.
 * Aucune donnée en direct : le programme n'est pas déployé. C'est l'aperçu du design et l'état du projet.
 */
import { ShieldCheck, Lock, Clock, RotateCcw, AlertTriangle } from "lucide-react";
import { FLOOR } from "@/lib/floor/config";

const RULES = [
  { icon: Lock, t: "Aucune adresse libre", d: "L'argent ne va qu'au payeur (remboursement), au détenteur qui brûle ses tokens (rachat), ou au créateur validé avant la vente." },
  { icon: ShieldCheck, t: "Coffre vérifié à chaque fois", d: "Le solde réel est comparé au montant attendu avant et après chaque sortie. Un écart bloque tout." },
  { icon: RotateCcw, t: "Le plancher ne baisse jamais", d: "Après un rachat, le prix plancher par token ne peut que monter ou rester. Contrôle indépendant du calcul." },
  { icon: Clock, t: "10 % par 24 h", d: "Au plus 10 % du coffre peut sortir sur toute fenêtre de 24 h. Un délai laisse le temps de réagir." },
];

const TESTS = [
  ["Formules d'argent", "5 M+ de tirages, aucune faille"],
  ["Modèle de la comptabilité", "30 M d'opérations, aucune règle cassée"],
  ["Programme Solana réel", "pas encore attaqué"],
  ["Plancher par token", "207 000 contrôles, jamais de baisse"],
  ["Compilation Solana", "OK (cargo-build-sbf)"],
];

const TODO = [
  "Deux audits externes et une prime aux chercheurs de failles",
  "Tests réseau de test avec le vrai moteur Solana (couche comptes)",
  "Avis juridique sur la promesse de rachat",
  "Multisig réel, robot de surveillance, page publique de vérification",
  "Plafond global jamais au-dessus du fonds de secours",
];

export function FloorDraft() {
  return (
    <div className="space-y-8">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-foreground">Floor, levée de fonds avec coffre</h1>
          <span className="rounded-full border border-amber-400/50 bg-amber-50/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/20 dark:text-amber-300">
            Brouillon, pas en ligne
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Prévente à prix fixe, une part reste dans un coffre, chacun peut rendre ses tokens contre sa part à tout moment.
          Rien n&apos;est déployé : cette page est l&apos;aperçu du design et l&apos;état du travail.
        </p>
      </div>

      <section className="grid gap-3 sm:grid-cols-2">
        {RULES.map(({ icon: Icon, t, d }) => (
          <div key={t} className="flex gap-3 rounded-[22px] border border-border bg-card p-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted"><Icon className="size-4" /></span>
            <div>
              <p className="text-sm font-bold text-foreground">{t}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{d}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Aperçu de la carte publique (design du site, non fonctionnel) */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-[22px] border border-border bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Aperçu, prévente</p>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-[15px] font-bold text-foreground">Prix fixe</span>
            <span className="num text-[15px] font-bold text-foreground">0,001 $</span>
          </div>
          <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-muted">
            <div className="h-full w-2/3 bg-foreground" />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Objectif minimum requis, sinon tout le monde est remboursé.</p>
          <button type="button" disabled className="mt-4 w-full rounded-xl bg-foreground py-2.5 text-sm font-bold text-background opacity-60">
            Participer
          </button>
        </div>
        <div className="rounded-[22px] border border-border bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Aperçu, rachat</p>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-[15px] font-bold text-foreground">Prix plancher</span>
            <span className="num text-[15px] font-bold text-foreground">par token</span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Rends tes tokens, ils sont brûlés, tu reçois ta part du coffre sur ton propre wallet. Frais de rachat {FLOOR.redeemFeeBps / 100} %.
          </p>
          <button type="button" disabled className="mt-4 w-full rounded-xl border border-border py-2.5 text-sm font-bold text-foreground opacity-60">
            Racheter
          </button>
        </div>
      </section>

      <section className="rounded-[22px] border border-border bg-card p-5">
        <p className="text-sm font-bold text-foreground">Contrôles de sécurité déjà passés</p>
        <div className="mt-3 divide-y divide-border/60">
          {TESTS.map(([a, b]) => (
            <div key={a} className="flex items-center justify-between gap-4 py-2 text-sm">
              <span className="text-muted-foreground">{a}</span>
              <span className="text-right font-medium text-foreground">{b}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[22px] border border-amber-400/40 bg-amber-50/30 p-5 dark:bg-amber-950/10">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-amber-700 dark:text-amber-300" />
          <p className="text-sm font-bold text-foreground">Avant tout argent réel</p>
        </div>
        <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
          {TODO.map((x) => <li key={x} className="flex gap-2"><span className="text-amber-700 dark:text-amber-300">-</span>{x}</li>)}
        </ul>
      </section>
    </div>
  );
}
