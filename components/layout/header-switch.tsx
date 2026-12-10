"use client";

import { usePathname } from "next/navigation";
import { Header } from "./header";
import { LaunchpadHeader } from "@/components/launchpad/launchpad-header";

// Le leaderboard des créateurs garde la page Leaderboard commune (sans barre du haut sur téléphone)
const LAUNCHPAD_PATHS = ["/launchpad", "/dashboard/launchpad"];

export function HeaderSwitch() {
  const pathname = usePathname();
  const isLaunchpad = LAUNCHPAD_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/"),
  );
  if (isLaunchpad) return <LaunchpadHeader />;
  return <Header />;
}
