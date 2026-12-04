/** Appelle une route du site depuis l'API développeurs (même code, mêmes contrôles), avec un résultat JSON. */
export async function forward(handler: (req: Request, ctx?: never) => Promise<Response>, url: string, init?: RequestInit, ctx?: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await (handler as (r: Request, c?: unknown) => Promise<Response>)(new Request(`http://internal${url}`, init), ctx);
  return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}
