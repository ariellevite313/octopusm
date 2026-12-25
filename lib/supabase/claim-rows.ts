/**
 * Réserve des lignes avant un envoi d'argent, par lots de 100. Une seule requête avec des centaines d'identifiants fait une
 * adresse trop longue : la base la refuse, et la personne n'était alors jamais payée.
 * `free` ajoute la condition « encore libre ». Renvoie le nombre de lignes réellement réservées.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Q = any;
export async function claimRows(db: Q, table: string, ids: string[], patch: Record<string, unknown>, free: (q: Q) => Q): Promise<number> {
  let n = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await free(db.from(table).update(patch).in("id", ids.slice(i, i + 100))).select("id");
    if (error) return n;
    n += (data ?? []).length;
  }
  return n;
}
