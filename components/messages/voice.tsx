"use client";

/** Notes vocales : bulle avec lecture, et barre d'enregistrement (micro, minuteur, annuler, envoyer). */
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, Pause, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { AUDIO_MAX_SECONDS, mmss, type ChatAudio } from "@/lib/chat-extras";

export function AudioBubble({ a, mine }: { a: ChatAudio; mine: boolean }) {
  const el = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const toggle = () => {
    const x = el.current; if (!x) return;
    if (playing) x.pause(); else void x.play().catch(() => setPlaying(false));
  };
  const total = a.dur || 1;
  return (
    <span className="flex min-w-[210px] items-center gap-2.5 py-1" onClick={(e) => e.stopPropagation()}>
      <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className={`flex size-10 shrink-0 items-center justify-center rounded-full ${mine ? "bg-white text-[#2b5278]" : "bg-[#34a4f1] text-white"}`}>
        {playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="size-5 translate-x-px" fill="currentColor" />}
      </button>
      <span className="min-w-0 flex-1">
        <span className={`relative block h-1.5 w-full overflow-hidden rounded-full ${mine ? "bg-white/25" : "bg-muted"}`}>
          <span className={`absolute inset-y-0 left-0 rounded-full ${mine ? "bg-white" : "bg-[#34a4f1]"}`} style={{ width: `${Math.min(100, (t / total) * 100)}%` }} />
        </span>
        <span className={`mt-1 block text-[12px] ${mine ? "text-white/70" : "text-muted-foreground"}`}>{mmss(playing || t ? t : a.dur)}</span>
      </span>
      <audio ref={el} src={a.url} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setT(0); }} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} />
    </span>
  );
}

/** Bouton micro : à la place du bouton envoyer quand la saisie est vide */
export function MicButton({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  const { tr } = useT();
  return <button onClick={onClick} aria-label={tr("Voice message")} className={`flex shrink-0 items-center justify-center rounded-full bg-[#34a4f1] text-white ${className}`}><Mic className="size-[22px]" /></button>;
}

/** Barre d'enregistrement : démarre dès l'ouverture, « envoyer » dépose le vocal puis le rend prêt à poster */
export function VoiceBar({ onSend, onCancel, size = "size-12" }: { onSend: (a: ChatAudio) => Promise<void> | void; onCancel: () => void; size?: string }) {
  const { tr } = useT();
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const t0 = useRef(0);
  const cancelled = useRef(false);
  const sendOnStop = useRef(false);

  const stopTracks = () => { stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null; };

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (off) { s.getTracks().forEach((x) => x.stop()); return; }
        stream.current = s;
        const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m));
        const r = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
        rec.current = r;
        r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
        r.onstop = async () => {
          stopTracks();
          if (cancelled.current || !sendOnStop.current) return;
          const dur = Math.max(1, Math.round((Date.now() - t0.current) / 1000));
          const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
          if (blob.size < 800) { setBusy(false); onCancel(); return; }
          const fd = new FormData();
          fd.append("audio", blob, "voice");
          const res = await fetch("/api/chat-audio", { method: "POST", body: fd }).catch(() => null);
          const j = await res?.json().catch(() => ({}));
          if (!res?.ok) { toast.error(tr(j?.error ?? "Could not upload right now")); setBusy(false); onCancel(); return; }
          await onSend({ url: j.url, dur });
        };
        t0.current = Date.now();
        r.start(1000);
      } catch {
        toast.error(tr("Allow the microphone to send a voice message"));
        onCancel();
      }
    })();
    const tick = setInterval(() => setSecs(Math.floor((Date.now() - t0.current) / 1000)), 250);
    return () => { off = true; clearInterval(tick); cancelled.current = true; try { if (rec.current?.state === "recording") rec.current.stop(); } catch { /* déjà arrêté */ } stopTracks(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => { if (busy) return; setBusy(true); sendOnStop.current = true; try { rec.current?.stop(); } catch { onCancel(); } };
  useEffect(() => { if (secs >= AUDIO_MAX_SECONDS) finish(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [secs]);

  return (
    <div className="flex items-center gap-1.5">
      <div className={`flex min-h-12 flex-1 items-center gap-3 rounded-[24px] border border-border bg-card px-3 shadow-sm`}>
        <button onClick={() => { cancelled.current = true; onCancel(); }} disabled={busy} aria-label={tr("Cancel")} className="flex size-9 items-center justify-center rounded-full text-down hover:bg-muted"><Trash2 className="size-5" /></button>
        <span className="size-2.5 animate-pulse rounded-full bg-[#ff4d4f]" />
        <span className="num text-[16px] font-semibold tabular-nums">{mmss(secs)}</span>
        <span className="truncate text-[13px] text-muted-foreground">{tr("Recording…")}</span>
      </div>
      <button onClick={finish} disabled={busy} aria-label={tr("Send")} className={`flex ${size} shrink-0 items-center justify-center rounded-full bg-[#34a4f1] text-white shadow-sm disabled:opacity-60`}>
        {busy ? <Mirage className="size-4" /> : <ArrowUp className="size-[22px]" strokeWidth={2.6} />}
      </button>
    </div>
  );
}
