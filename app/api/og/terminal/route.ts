import { sectionOg } from "@/lib/og/section";

/** Image d'aperçu du Terminal quand le lien ne montre pas un token précis (avant : app/terminal/opengraph-image.tsx). */
export const revalidate = 86400;
export function GET() {
  return sectionOg("terminal");
}
