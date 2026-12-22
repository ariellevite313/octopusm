import { NextResponse } from "next/server";

export const SERVER_ERROR = "Something went wrong on our side, please try again";

/** Erreur technique (base, stockage, réseau) : le détail va dans les logs du serveur, la personne reçoit une phrase simple. */
export function serverError(where: string, err: unknown, status = 500): NextResponse {
  const m = err instanceof Error ? err.message : (err as { message?: string } | null)?.message ?? String(err);
  console.error(`[${where}]`, m);
  return NextResponse.json({ error: SERVER_ERROR }, { status });
}
