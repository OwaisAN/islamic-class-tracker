"use client";

import type { ReactNode } from "react";
import NoteInput from "@/components/NoteInput";
import { SURAHS, SURAH_TRACK, surahTrackName } from "@/lib/quran";
import type { Entry } from "@/lib/types";

/**
 * "Which surah / dua is the student on": the list, an "Other…" choice, and the follow-up box for it.
 * It changes the entry through `onChange(fn)`, where `fn` edits a copy of the entry, so the tabs (which
 * save straight away) and the student page (which edits a draft) can share it.
 */
export default function ItemPicker({
  kind, entry, duaList, onChange, labelled = false, textOnBlur = false,
}: {
  kind: "surah" | "dua";
  entry: Entry;
  duaList: string[];
  onChange: (fn: (e: Entry) => void) => void;
  labelled?: boolean; // wrap each field in a labelled block (the student page's look)
  textOnBlur?: boolean; // a custom dua's name is saved when you leave the box, not per keystroke
}) {
  const field = (label: string, control: ReactNode) =>
    labelled ? <div><label className="lbl">{label}</label>{control}</div> : control;

  if (kind === "surah") {
    const s = entry.surah;
    return (
      <>
        {field("Current surah", (
          <select
            aria-label="Current surah"
            value={s.custom ? "custom" : s.trackIndexAtEntry}
            onChange={(ev) => {
              const v = ev.target.value;
              onChange((x) => {
                if (v === "custom") { x.surah.custom = true; x.surah.customSurah = x.surah.customSurah ?? 0; }
                else { x.surah.custom = false; x.surah.customSurah = null; x.surah.trackIndexAtEntry = +v; }
              });
            }}
          >
            {SURAH_TRACK.map((_, i) => <option key={i} value={i}>{surahTrackName(i)}</option>)}
            <option value="custom">Other surah…</option>
          </select>
        ))}
        {s.custom && field("Which surah", (
          <select aria-label="Which surah" value={s.customSurah ?? 0} onChange={(ev) => onChange((x) => { x.surah.customSurah = +ev.target.value; })}>
            {SURAHS.map((sr, i) => <option key={i} value={i}>{i + 1}. {sr.name}</option>)}
          </select>
        ))}
      </>
    );
  }

  const d = entry.dua;
  return (
    <>
      {field("Current dua", (
        <select
          aria-label="Current dua"
          value={d.custom ? "custom" : d.duaIndexAtEntry}
          onChange={(ev) => {
            const v = ev.target.value;
            onChange((x) => {
              if (v === "custom") { x.dua.custom = true; x.dua.customDua = x.dua.customDua ?? ""; }
              else { x.dua.custom = false; x.dua.customDua = null; x.dua.duaIndexAtEntry = +v; }
            });
          }}
        >
          {duaList.map((n, i) => <option key={i} value={i}>{i + 1}. {n}</option>)}
          {!duaList.length && <option value={0}>No duas. Add some in Settings</option>}
          <option value="custom">Other…</option>
        </select>
      ))}
      {d.custom && field("Which dua", textOnBlur ? (
        <NoteInput value={d.customDua ?? ""} placeholder="Which dua?" onCommit={(v) => onChange((x) => { x.dua.customDua = v; })} />
      ) : (
        <input
          type="text"
          value={d.customDua ?? ""}
          autoFocus
          placeholder="e.g. Dua for parents"
          onChange={(ev) => onChange((x) => { x.dua.customDua = ev.target.value; })}
        />
      ))}
    </>
  );
}
