/**
 * Lit toutes les lignes d'une requête, page par page. Sans ça, la base s'arrête à 1 000 lignes sans prévenir :
 * des mises, des gains ou des retraits manqueraient dans un calcul d'argent. Lève une erreur si une page échoue.
 * La requête doit être triée par une colonne unique (id).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function allRows<T>(query: () => any, page = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await query().range(from, from + page - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < page) return out;
  }
}
