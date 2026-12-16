/**
 * Logo Fomo (deux ovales) : à la place du mot « Fomo » pour les traders passés par l'app Fomo.
 * Les formes intérieures sont noires en mode clair et bleues en mode sombre.
 */
export function FomoMark({ h = 12, className = "" }: { h?: number; className?: string }) {
  const m = (src: string) => ({ WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`, WebkitMaskSize: "100% 100%", maskSize: "100% 100%" });
  return (
    <span role="img" aria-label="Fomo" className={`relative inline-block shrink-0 align-middle ${className}`} style={{ height: h, width: Math.round((h * 256) / 159) }}>
      <span aria-hidden className="absolute inset-0 bg-[#cfd5fb] dark:bg-[#e9edff]" style={m("/fomo/mark-outer.png")} />
      <span aria-hidden className="absolute inset-0 bg-black dark:bg-[#516af6]" style={m("/fomo/mark-inner.png")} />
    </span>
  );
}
