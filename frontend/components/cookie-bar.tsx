"use client";

import { useEffect, useState } from "react";
import { COOKIE_POLICY_BLURB, PRIVACY_POLICY } from "@/lib/customs-content";

const KEY = "ck-cookies";

export function CookieBar() {
  const [choice, setChoice] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<"choice" | "preferences" | "policy">("choice");
  const [optional, setOptional] = useState(false);

  useEffect(() => {
    try {
      setChoice(window.localStorage.getItem(KEY));
    } catch {
      // Storage is blocked by browser settings; fall back to "necessary" so the banner closes cleanly
      setChoice("necessary");
    } finally {
      setReady(true);
    }
  }, []);

  if (!ready || choice) return null;

  function save(value: "all" | "necessary") {
    try {
      window.localStorage.setItem(KEY, value);
    } catch {
      // Ignore write failure when storage is blocked
    }
    setChoice(value);
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 px-4">
      <div className="w-full max-w-md rounded-[28px] bg-white px-6 py-7 text-ink shadow-2xl">
        {view === "policy" ? (
          <>
            <button type="button" className="text-sm underline underline-offset-4" onClick={() => setView("choice")}>
              Back
            </button>
            <h2 className="mt-4 text-2xl font-semibold">Cookie policy</h2>
            <div className="mt-4 max-h-[50vh] space-y-3 overflow-y-auto text-sm leading-6">
              {PRIVACY_POLICY.split("\n\n").map((paragraph) => (
                <p key={paragraph.slice(0, 48)} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </>
        ) : view === "preferences" ? (
          <>
            <h2 className="text-2xl font-semibold tracking-tight">Your privacy</h2>
            <div className="mt-4 space-y-3 text-sm leading-6">
              <label className="flex items-start gap-3">
                <input type="checkbox" checked disabled className="mt-1" />
                <span>Necessary cookies stay on so you can remain signed in.</span>
              </label>
              <label className="flex items-start gap-3">
                <input type="checkbox" checked={optional} onChange={(event) => setOptional(event.target.checked)} className="mt-1" />
                <span>Optional cookies remember preferences and help us understand how the shop is used.</span>
              </label>
            </div>
            <button type="button" className="mt-6 w-full rounded-full bg-black py-3.5 text-base text-canvas" onClick={() => save(optional ? "all" : "necessary")}>
              Save preferences
            </button>
          </>
        ) : (
          <>
            <h2 className="text-[28px] font-semibold tracking-tight">Your privacy</h2>
            <p className="mt-4 text-[17px] leading-7">
              {COOKIE_POLICY_BLURB.replace(" See our cookie policy.", " See our ")}
              <button type="button" className="text-[#5b4bff] underline underline-offset-2" onClick={() => setView("policy")}>
                cookie policy
              </button>
              .
            </p>
            <div className="mt-6 space-y-3">
              <button type="button" className="w-full rounded-full border border-[#d9d9d9] py-3.5 text-base" onClick={() => setView("preferences")}>
                Preferences
              </button>
              <button type="button" className="w-full rounded-full bg-ink py-3.5 text-base text-canvas" onClick={() => save("necessary")}>
                Only necessary
              </button>
              <button type="button" className="w-full rounded-full bg-ink py-3.5 text-base text-canvas" onClick={() => save("all")}>
                Accept all
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
