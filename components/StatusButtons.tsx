"use client";

import type { CSSProperties } from "react";
import { HOMEWORK_STATUS_LABEL, statusLabel, textbookLabel } from "@/lib/logic";

export type Tone = "g" | "y" | "r";
export interface StatusOption { v: string; label: string; tone: Tone }

// The choices each section offers, written once for every screen that shows them.
export const QURAN_STATUS_OPTIONS: StatusOption[] = [
  { v: "completed", label: HOMEWORK_STATUS_LABEL.completed, tone: "g" },
  { v: "almost", label: HOMEWORK_STATUS_LABEL.almost, tone: "y" },
  { v: "not_done", label: HOMEWORK_STATUS_LABEL.not_done, tone: "r" },
];
export const TEXTBOOK_STATUS_OPTIONS: StatusOption[] = [
  { v: "done", label: textbookLabel("done"), tone: "g" },
  { v: "partial", label: textbookLabel("partial"), tone: "y" },
  { v: "not_done", label: textbookLabel("not_done"), tone: "r" },
];
export const ITEM_STATUS_OPTIONS: StatusOption[] = [
  { v: "mastered", label: statusLabel("mastered"), tone: "g" },
  { v: "working", label: statusLabel("working"), tone: "y" },
];

/**
 * A row of result buttons. `pill` is the compact colour-coded look of the home tabs; `seg` and
 * `seg-warn` are the full-width segmented control of the student page (`seg-warn` also turns the
 * selected "good" option green and any other selection red).
 */
export default function StatusButtons({
  options, value, onPick, variant = "pill", style,
}: {
  options: StatusOption[];
  value: string | null | undefined;
  onPick: (v: string) => void;
  variant?: "pill" | "seg" | "seg-warn";
  style?: CSSProperties;
}) {
  if (variant === "pill") {
    return (
      <div className="stbtns" style={style}>
        {options.map((o) => (
          <button key={o.v} type="button" className={`st ${o.tone}${value === o.v ? " on" : ""}`} aria-pressed={value === o.v} onClick={() => onPick(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className={variant === "seg-warn" ? "seg warn" : "seg"} style={style}>
      {options.map((o) => {
        const on = value === o.v;
        return (
          <button
            key={o.v}
            type="button"
            className={on ? "on" : ""}
            aria-pressed={on}
            style={on && o.tone === "g" && variant === "seg-warn" ? { background: "var(--green)" } : undefined}
            onClick={() => onPick(o.v)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
