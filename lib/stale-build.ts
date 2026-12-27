/**
 * Page restée ouverte pendant une mise en ligne : elle demande des fichiers qui n'existent plus (404) et ses boutons ne répondent plus.
 * Ce petit script, placé dans la page, vérifie que le fichier a bien disparu (et que ce n'est pas une coupure du réseau),
 * puis recharge la page, une fois par minute au plus.
 */
export const STALE_BUILD_BOOT = `addEventListener("error",function(e){var t=e.target,u=t&&(t.src||t.href);if(!u||!/^(SCRIPT|LINK)$/.test(t.tagName)||u.indexOf("/_next/static/")<0)return;fetch(u,{method:"HEAD",cache:"no-store"}).then(function(r){if(r.status!==404)return;var k="om-stale",n=Date.now();try{if(n-Number(sessionStorage.getItem(k)||0)<60000)return;sessionStorage.setItem(k,String(n))}catch(x){return}location.reload()}).catch(function(){})},true)`;
