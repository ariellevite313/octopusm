"use strict";
/**
 * Mêmes 4 fonctions et mêmes résultats que la version JavaScript de bigint-buffer 1.1.5.
 * La faille est dans son module natif (C) : il n'y en a plus aucun ici.
 */
Object.defineProperty(exports, "__esModule", { value: true });

const toHex = (buf) => { let s = ""; for (let i = 0; i < buf.length; i++) s += buf[i].toString(16).padStart(2, "0"); return s; };

function toBigIntBE(buf) { return buf.length === 0 ? BigInt(0) : BigInt("0x" + toHex(buf)); }
function toBigIntLE(buf) { return toBigIntBE(Uint8Array.from(buf).reverse()); }
function toBufferBE(num, width) {
  const hex = num.toString(16);
  return Buffer.from(hex.padStart(width * 2, "0").slice(0, width * 2), "hex");
}
function toBufferLE(num, width) { const b = toBufferBE(num, width); b.reverse(); return b; }

exports.toBigIntLE = toBigIntLE;
exports.toBigIntBE = toBigIntBE;
exports.toBufferLE = toBufferLE;
exports.toBufferBE = toBufferBE;
