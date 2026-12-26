/**
 * Icône du lancement de token : une pile de pièces en noir et blanc qui scintille (petite étoile qui s'allume et reflet qui passe).
 * Même usage qu'une icône lucide (className pour la taille) ; strokeWidth est ignoré.
 */
export function CoinsIcon({ className = "size-5" }: { className?: string; strokeWidth?: number }) {
  return (
    <span aria-hidden className={`coins-ico relative inline-block shrink-0 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/coins-bw.png" alt="" className="absolute inset-0 size-full object-contain" />
      <i className="coins-shine" style={{ WebkitMaskImage: "url(/coins-bw.png)", maskImage: "url(/coins-bw.png)" }} />
      <i className="coins-spark coins-spark1" /><i className="coins-spark coins-spark2" />
    </span>
  );
}
