/**
 * App partenaire de l'appel en cours, posée seulement par le serveur (routes /api/v1) : jamais lue depuis la requête,
 * donc un utilisateur ne peut pas se désigner lui-même comme partenaire pour récupérer une part des frais.
 */
import { AsyncLocalStorage } from "node:async_hooks";

const store = new AsyncLocalStorage<{ id: string; payout: string }>();
export const runAsPartner = <T,>(p: { id: string; payout: string }, fn: () => Promise<T>) => store.run(p, fn);
export const currentPartner = () => store.getStore() ?? null;
