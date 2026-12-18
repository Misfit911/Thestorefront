"use client";

/**
 * IntroSplash
 * -----------------------------------------------------------------------------
 * Full-screen soft-white overlay shown on first load:
 *   1. Green / red / black sticks fall from above the page (scattered, rotating)
 *   2. They land and assemble into the logo at the centre
 *   3. They scatter and fall out of the bottom of the page
 *   4. The white overlay slides away, revealing the homepage
 *
 * The homepage (`children`) is rendered and hydrated UNDERNEATH the overlay from
 * the very first frame, so it loads in the background while the animation plays.
 * The overlay will not lift until the animation is done AND the page has
 * finished loading (window "load" + fonts), with a safety timeout.
 *
 * Total runtime ~4.9s (see TIMING below).
 *
 * Usage (app/layout.tsx):
 *   import IntroSplash from "@/components/IntroSplash";
 *   <body><IntroSplash>{children}</IntroSplash></body>
 */

import { motion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";

/* ----------------------------- Tweak these ------------------------------ */

const TIMING = {
  outAt: 2700, // ms: sticks start scattering/falling out
  revealAt: 3850, // ms: earliest moment the overlay may lift
  revealDuration: 1.0, // s: overlay slide duration
  maxWait: 8000, // ms: never block longer than this waiting for page load
};

// "up"   = overlay slides up, like the page scrolling down to the homepage
// "down" = overlay slides down off the bottom
const REVEAL_DIRECTION: "up" | "down" = "up";

const BACKGROUND = "#f6f5f1"; // soft white
const SHOW_ONCE_PER_SESSION = true;
const STORAGE_KEY = "intro-seen";
const DROP = 1800; // how far (SVG units) sticks travel above / below the logo

/* ------------------------------ Logo geometry --------------------------- */
// Traced from the logo image. Each stick is a rounded capsule:
// centre (cx, cy), total length (incl. round caps), rotation in degrees.

const W = 28; // stick thickness
const VIEWBOX = "225 35 535 585";

type Color = "green" | "red" | "black";
type Stick = { c: Color; cx: number; cy: number; len: number; angle: number };

const STICKS: Stick[] = [
  // green verticals
  { c: "green", cx: 257, cy: 216, len: 63, angle: 90 },
  { c: "green", cx: 323, cy: 216, len: 153, angle: 90 },
  { c: "green", cx: 389, cy: 216, len: 235, angle: 90 },
  { c: "green", cx: 455, cy: 216, len: 321, angle: 90 },
  // red verticals
  { c: "red", cx: 514, cy: 442, len: 318, angle: 90 },
  { c: "red", cx: 583, cy: 443, len: 234, angle: 90 },
  { c: "red", cx: 652, cy: 444, len: 152, angle: 90 },
  { c: "red", cx: 726, cy: 441, len: 62, angle: 90 },
  // black diagonals, top right
  { c: "black", cx: 620, cy: 136, len: 266, angle: 32 },
  { c: "black", cx: 620, cy: 216, len: 266, angle: 32 },
  { c: "black", cx: 620, cy: 296, len: 266, angle: 32 },
  // black diagonals, bottom left
  { c: "black", cx: 358, cy: 366, len: 252, angle: 32 },
  { c: "black", cx: 358, cy: 445, len: 252, angle: 32 },
  { c: "black", cx: 358, cy: 523, len: 252, angle: 32 },
];

// top -> bottom: light edge, body, dark edge (gives the glossy 3D look)
const GRADIENTS: Record<Color, [string, string, string]> = {
  green: ["#3fd45a", "#0b9a2b", "#056a18"],
  red: ["#ff5a5a", "#e30000", "#9c0000"],
  black: ["#555555", "#0a0a0a", "#000000"],
};

/* ---------------------------- Deterministic RNG ------------------------- */
// Seeded so server and client render identical markup (no hydration mismatch).
function rng(seed: number) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function motionFor(i: number) {
  const r = (k: number) => rng(i * 17 + k);
  return {
    // scattered, above the page
    start: {
      x: (r(1) - 0.5) * 520,
      y: -DROP - r(2) * 500,
      rotate: (r(3) - 0.5) * 420,
    },
    inDelay: r(4) * 0.7,
    // scattered, below the page
    end: {
      x: (r(6) - 0.5) * 220,
      y: DROP + r(7) * 400,
      rotate: (r(8) - 0.5) * 520,
    },
    outDelay: r(5) * 0.35,
  };
}

/* -------------------------------- Component ----------------------------- */

export default function IntroSplash({ children }: { children: ReactNode }) {
  // Start active on both server and client to avoid hydration mismatch.
  // The mount effect skips the splash for returning visitors / reduced-motion.
  const [active, setActive] = useState(true);
  const [phase, setPhase] = useState<"in" | "out">("in");
  const [animDone, setAnimDone] = useState(false);
  const [pageReady, setPageReady] = useState(false);

  const revealed = animDone && pageReady;

  // Decide whether to play the splash, then schedule animation phases.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try {
      seen = SHOW_ONCE_PER_SESSION && sessionStorage.getItem(STORAGE_KEY) === "1";
    } catch {}
    if (reduce || seen) {
      setActive(false);
      return;
    }

    const t1 = setTimeout(() => setPhase("out"), TIMING.outAt);
    const t2 = setTimeout(() => setAnimDone(true), TIMING.revealAt);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  // Wait for the page underneath to finish loading (load event + fonts).
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const loaded = new Promise<void>((res) => {
      if (document.readyState === "complete") res();
      else window.addEventListener("load", () => res(), { once: true });
    });
    const fonts: Promise<unknown> = document.fonts?.ready ?? Promise.resolve();
    const timeout = new Promise<void>((res) => setTimeout(res, TIMING.maxWait));

    Promise.race([Promise.all([loaded, fonts]), timeout]).then(() => {
      if (!cancelled) setPageReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  // Lock scrolling while the overlay is up.
  useEffect(() => {
    if (!active) return;
    const el = document.documentElement;
    const prev = el.style.overflow;
    el.style.overflow = "hidden";
    return () => {
      el.style.overflow = prev;
    };
  }, [active]);

  const finish = () => {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {}
    setActive(false);
  };

  return (
    <>
      {/* Homepage renders & loads immediately, hidden behind the overlay */}
      {children}

      {active && (
        <motion.div
          aria-hidden
          initial={false}
          animate={{ y: revealed ? (REVEAL_DIRECTION === "up" ? "-100%" : "100%") : "0%" }}
          transition={{ duration: TIMING.revealDuration, ease: [0.76, 0, 0.24, 1] }}
          onAnimationComplete={() => {
            if (revealed) finish();
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            overflow: "hidden",
            background: BACKGROUND,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg
            viewBox={VIEWBOX}
            style={{
              height: "min(68vh, 600px)",
              width: "auto",
              maxWidth: "86vw",
              overflow: "visible",
              // one shadow for the whole logo (cheaper than per-stick filters)
              filter: "drop-shadow(6px 9px 7px rgba(0,0,0,0.22))",
            }}
          >
            <defs>
              {(Object.keys(GRADIENTS) as Color[]).map((c) => (
                <linearGradient key={c} id={`stick-${c}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={GRADIENTS[c][0]} />
                  <stop offset="0.5" stopColor={GRADIENTS[c][1]} />
                  <stop offset="1" stopColor={GRADIENTS[c][2]} />
                </linearGradient>
              ))}
            </defs>

            {STICKS.map((s, i) => {
              const m = motionFor(i);
              return (
                <motion.g
                  key={i}
                  initial={m.start}
                  animate={
                    phase === "in"
                      ? {
                          x: 0,
                          y: 0,
                          rotate: 0,
                          transition: {
                            type: "spring",
                            duration: 0.9,
                            bounce: 0.2,
                            delay: m.inDelay,
                          },
                        }
                      : {
                          x: m.end.x,
                          y: m.end.y,
                          rotate: m.end.rotate,
                          transition: {
                            duration: 0.75,
                            delay: m.outDelay,
                            ease: [0.6, 0, 1, 1], // accelerates like gravity
                          },
                        }
                  }
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                >
                  <g transform={`translate(${s.cx} ${s.cy}) rotate(${s.angle})`}>
                    <rect
                      x={-s.len / 2}
                      y={-W / 2}
                      width={s.len}
                      height={W}
                      rx={W / 2}
                      fill={`url(#stick-${s.c})`}
                    />
                    {/* glossy highlight */}
                    <rect
                      x={-s.len / 2 + W * 0.4}
                      y={-W / 2 + 4}
                      width={Math.max(s.len - W * 0.8, 0)}
                      height={5}
                      rx={2.5}
                      fill="#fff"
                      opacity={0.28}
                    />
                  </g>
                </motion.g>
              );
            })}
          </svg>
        </motion.div>
      )}
    </>
  );
}