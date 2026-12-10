import { Suspense } from "react";
import { FeedClient } from "@/components/social/feed-client";

/** Fil : la colonne centrale ; tendances, comptes à suivre et tokens en tendance sont ajoutés à droite par MainShell. */
export function FeedPage() {
  // Les colonnes de droite (recherche, tendances, tokens) viennent de la mise en page commune (MainShell)
  return (
    <div className="min-h-screen w-full min-w-0">
      <h1 className="sr-only">OMdotfun feed</h1>
      <Suspense fallback={null}><FeedClient /></Suspense>
    </div>
  );
}
