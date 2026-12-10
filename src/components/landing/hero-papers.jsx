import { CheckCircle2 } from "lucide-react";
import { Tilt } from "./motion";

/*
 * Decorative hero scene: loose task papers drift in from a messy pile and
 * settle into an organized three-column board, then loosen again (CSS loop).
 * Coordinates are on a 520 × 380 design grid and scale with the container
 * (--k = 1 design unit). Illustrative only; marked aria-hidden.
 */
const COLS = [
  { name: "To do", x: 16 },
  { name: "In progress", x: 186 },
  { name: "Done", x: 356 },
];
const ROW_Y = [74, 150, 226];

// [title, tag, column, row, scatteredX, scatteredY, scatteredZ, rotation]
const PAPERS = [
  ["Design login flow", "UI", 0, 0, -30, 10, 80, "-18deg"],
  ["API rate limits", "Backend", 0, 1, 70, 250, 40, "14deg"],
  ["Write test plan", "QA", 0, 2, 200, 300, 110, "-9deg"],
  ["Checkout page", "Frontend", 1, 0, 300, -10, 60, "22deg"],
  ["Invoice PDF", "Finance", 1, 1, 150, 120, 140, "-26deg"],
  ["Release notes", "Docs", 1, 2, 400, 230, 30, "11deg"],
  ["Onboarding", "Product", 2, 0, 390, 60, 120, "-14deg"],
  ["Sprint review", "Team", 2, 1, -10, 170, 70, "28deg"],
  ["Client sign-off", "Milestone", 2, 2, 270, 150, 100, "-6deg"],
];
const TAG = { 0: "bg-[#fdecef] text-primary", 1: "bg-[#fff4dc] text-[#8a5a00]", 2: "bg-[#e3f6e7] text-[#0b7a24]" };

export function HeroPapers() {
  return (
    <Tilt max={10} base={{ x: 10, y: -14 }} className="mx-auto w-full max-w-[560px]">
      <div className="relative [container-type:inline-size] [transform-style:preserve-3d]" aria-hidden>
        <div className="relative aspect-[520/380] w-full [transform-style:preserve-3d]" style={{ "--k": "calc(100cqw / 520)" }}>
          {/* Glow behind */}
          <div className="absolute inset-8 rounded-[2rem] bg-primary/40 blur-3xl [transform:translateZ(-60px)]" />

          {/* The board that appears as papers settle */}
          <div className="lp-board-in absolute inset-0 rounded-[1.6rem] border border-white/15 bg-white/[0.08] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.7)] backdrop-blur-sm">
            {COLS.map((c) => (
              <div key={c.name} className="absolute font-semibold text-white/80" style={{ left: `calc(${c.x + 6} * var(--k))`, top: `calc(28 * var(--k))`, fontSize: "calc(13 * var(--k))" }}>
                {c.name}
              </div>
            ))}
            {COLS.slice(0, 2).map((c) => (
              <div key={c.name} className="absolute w-px bg-white/10" style={{ left: `calc(${c.x + 162} * var(--k))`, top: `calc(24 * var(--k))`, bottom: `calc(24 * var(--k))` }} />
            ))}
          </div>

          {/* Papers */}
          {PAPERS.map(([title, tag, col, row, sx, sy, sz, sr], i) => (
            <div
              key={title}
              className="lp-paper absolute left-0 top-0 rounded-xl bg-white text-navy shadow-[0_14px_30px_-12px_rgba(0,0,0,0.55)]"
              style={{
                width: "calc(148 * var(--k))", height: "calc(64 * var(--k))", padding: "calc(10 * var(--k)) calc(12 * var(--k))",
                "--ox": COLS[col].x, "--oy": ROW_Y[row], "--sx": sx, "--sy": sy, "--sz": sz, "--sr": sr, "--d": `${i * 0.07}s`,
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate font-semibold" style={{ fontSize: "calc(12.5 * var(--k))" }}>{title}</span>
                {col === 2 && <CheckCircle2 className="shrink-0 text-[#0aac23]" style={{ width: "calc(14 * var(--k))", height: "calc(14 * var(--k))" }} />}
              </div>
              <div className="flex items-center justify-between" style={{ marginTop: "calc(8 * var(--k))" }}>
                <span className={`rounded-full font-medium ${TAG[col]}`} style={{ fontSize: "calc(10 * var(--k))", padding: "calc(2 * var(--k)) calc(7 * var(--k))" }}>{tag}</span>
                <span className="rounded-full bg-muted" style={{ width: "calc(18 * var(--k))", height: "calc(18 * var(--k))" }} />
              </div>
            </div>
          ))}

          {/* Badge that pops in once everything is organized */}
          <div className="lp-badge-in absolute flex items-center gap-2 rounded-2xl bg-navy font-semibold text-white shadow-2xl ring-1 ring-white/10" style={{ right: "calc(-12 * var(--k))", bottom: "calc(-22 * var(--k))", padding: "calc(10 * var(--k)) calc(14 * var(--k))", fontSize: "calc(13 * var(--k))", transform: "translateZ(80px)" }}>
            <span className="grid place-items-center rounded-full bg-[#0aac23]" style={{ width: "calc(26 * var(--k))", height: "calc(26 * var(--k))" }}><CheckCircle2 style={{ width: "calc(15 * var(--k))", height: "calc(15 * var(--k))" }} /></span>
            Everything in its place
          </div>
        </div>
      </div>
    </Tilt>
  );
}
