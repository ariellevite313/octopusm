/** Ouvre la connexion depuis n'importe où. « x » : directement la connexion avec X ; sinon la fenêtre avec tous les choix. */
export function openSignIn(method?: "x") {
  window.dispatchEvent(new CustomEvent("open-wallet-connect", { detail: method ? { method } : undefined }));
}
