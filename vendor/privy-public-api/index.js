"use strict";
/**
 * Seule fonction utilisée par @privy-io/server-auth (recherche par téléphone, pas utilisée sur OM).
 * La vérification du jeton et la lecture du compte sont dans server-auth, qui n'est pas modifié.
 * À retirer le jour où le site passe à @privy-io/node.
 */
const { parsePhoneNumber } = require("libphonenumber-js/max");

function normalizePhoneNumber(number) {
  const p = parsePhoneNumber(number, "US");
  if (p?.isPossible()) return p.formatInternational();
}
exports.normalizePhoneNumber = normalizePhoneNumber;
