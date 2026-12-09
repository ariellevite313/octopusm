import { HackathonNav } from "@/components/hackathon/hackathon-nav";
import { HackathonTicker } from "@/components/hackathon/hackathon-ticker";

export default function HackathonLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6">
      {/* Tokens du hackathon (retirés du fil) */}
      <div className="-mx-4 -mt-6 mb-4"><HackathonTicker /></div>
      <HackathonNav />
      {children}
    </div>
  );
}
