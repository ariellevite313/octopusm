import { sectionOg } from "@/lib/og/section";

export const alt = "OMdotfun janus";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 86400;

export default function Image() {
  return sectionOg("janus");
}
