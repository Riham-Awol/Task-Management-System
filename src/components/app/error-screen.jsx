"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, RotateCcw, TriangleAlert } from "lucide-react";
import { NightScreen, nightPrimaryBtn, nightGhostBtn } from "@/components/app/night-screen";

/** Error screen shared by app/error.jsx and app/global-error.jsx. */
export function ErrorScreen({ error, retry }) {
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const ref = error?.digest;

  useEffect(() => { document.title = "Something went wrong · TaskFlow"; }, []);

  // retry() re-fetches and re-renders the failed segment; a passing hiccup clears on its own.
  const tryAgain = () => start(() => retry());
  const copy = async () => {
    try { await navigator.clipboard.writeText(ref); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard unavailable */ }
  };

  return (
    <NightScreen
      big={
        <div className="mx-auto mt-8 grid size-24 place-items-center rounded-[1.75rem] border border-white/10 bg-white/[0.06] shadow-[0_24px_50px_-20px_rgba(166,46,88,0.7)] backdrop-blur-sm sm:size-28" aria-hidden>
          <TriangleAlert className="size-10 text-[#e58aa4] sm:size-12" />
        </div>
      }
      eyebrow="Unexpected error"
      title="Something went"
      highlight="sideways."
      description="This page hit a problem on our side. Your data is safe. A retry usually fixes it; if it keeps happening, send the reference below to your administrator."
    >
      {ref && (
        <button type="button" onClick={copy} className="mx-auto mt-5 inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-1.5 font-mono text-xs text-white/75 transition hover:bg-white/10" title="Copy reference">
          <span className="truncate">Reference {ref}</span>
          {copied ? <Check className="size-3.5 shrink-0 text-[#7be08c]" /> : <Copy className="size-3.5 shrink-0" />}
        </button>
      )}
      <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <button type="button" onClick={tryAgain} disabled={pending} className={nightPrimaryBtn}>
          <RotateCcw className={`size-4 ${pending ? "animate-spin" : ""}`} /> {pending ? "Retrying…" : "Try again"}
        </button>
        <Link href="/orgs" className={nightGhostBtn}><ArrowLeft className="size-4" /> Your workspaces</Link>
      </div>
    </NightScreen>
  );
}
