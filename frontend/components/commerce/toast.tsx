"use client";

import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";
import { useEffect, useRef } from "react";

export function Toast({ kind, message, onClose }: { kind: "success" | "error" | "warning"; message: string; onClose?: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [kind, message]);
  const Icon = kind === "success" ? CheckCircle2 : kind === "warning" ? AlertTriangle : XCircle;
  return (
    <p ref={ref} role="status" className="flex items-start gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{message}</span>
      {onClose ? (
        <button type="button" className="grid h-6 w-6 shrink-0 place-items-center" onClick={onClose} aria-label="Dismiss">
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </p>
  );
}
