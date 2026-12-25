/** Petite base en mémoire qui imite les requêtes Supabase utilisées par les calculs d'argent (filtres et verrous réels). */
type Row = Record<string, unknown>;
export class FakeDb {
  fail: Record<string, string> = {}; // table:action -> message d'erreur
  rpcs: { fn: string; args: unknown }[] = [];
  constructor(public t: Record<string, Row[]>) {}
  rpc(fn: string, args: unknown) { this.rpcs.push({ fn, args }); return Promise.resolve({ data: null, error: null }); }
  from(name: string) {
    const rows = (this.t[name] ??= []);
    const f: ((r: Row) => boolean)[] = [];
    let act = "select", patch: Row | Row[] = {}, range: [number, number] = [0, 999], by: string | null = null;
    const run = () => {
      const err = this.fail[`${name}:${act}`];
      if (err) return { data: null, error: { message: err } };
      if (act === "insert") { const add = (Array.isArray(patch) ? patch : [patch]).map((r) => ({ ...r })); rows.push(...add); return { data: add, error: null }; }
      const hit = rows.filter((r) => f.every((x) => x(r)));
      if (act === "update") { hit.forEach((r) => Object.assign(r, patch)); return { data: hit.map((r) => ({ ...r })), error: null }; }
      const k = by;
      if (k) hit.sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : 1));
      return { data: hit.slice(range[0], range[1] + 1).map((r) => ({ ...r })), error: null };
    };
    const one = () => { const r = run(); return Promise.resolve({ data: (r.data as Row[] | null)?.[0] ?? null, error: r.error }); };
    const q = {
      select: () => q, insert: (p: Row | Row[]) => { act = "insert"; patch = p; return q; }, update: (p: Row) => { act = "update"; patch = p; return q; },
      eq: (c: string, v: unknown) => { f.push((r) => r[c] === v); return q; }, neq: (c: string, v: unknown) => { f.push((r) => r[c] !== v); return q; },
      in: (c: string, v: unknown[]) => { f.push((r) => v.includes(r[c])); return q; }, not: (c: string) => { f.push((r) => r[c] != null); return q; },
      ilike: (c: string, v: string) => { f.push((r) => String(r[c]).toLowerCase() === v.toLowerCase()); return q; },
      is: (c: string, v: unknown) => { f.push((r) => (r[c] ?? null) === v); return q; }, lte: (c: string, v: string) => { f.push((r) => String(r[c]) <= v); return q; },
      order: (c: string) => { by = c; return q; }, limit: (n: number) => { range = [0, Math.min(n, 1000) - 1]; return q; }, range: (a: number, b: number) => { range = [a, Math.min(b, a + 999)]; return q; },
      single: one, maybeSingle: one, then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    };
    return q;
  }
}
