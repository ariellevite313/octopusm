/** Lien de parrainage court : omdot.fun/r/CODE mène à l'accueil avec le code enregistré. */
import { NextResponse } from "next/server";

export function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return params.then(({ code }) => {
    const u = new URL("/", req.url);
    if (/^[A-Za-z0-9_-]{2,40}$/.test(code)) u.searchParams.set("ref", code);
    return NextResponse.redirect(u, 302);
  });
}
