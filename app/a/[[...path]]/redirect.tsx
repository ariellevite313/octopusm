"use client";
import { useEffect } from "react";
import Link from "next/link";

/** Envoie le visiteur sur la vraie page tout de suite */
export function AnimRedirect({ to }: { to: string }) {
  useEffect(() => { window.location.replace(to); }, [to]);
  return <div className="flex min-h-[60vh] items-center justify-center"><Link href={to} className="text-[15px] font-bold underline">omdot.fun</Link></div>;
}
