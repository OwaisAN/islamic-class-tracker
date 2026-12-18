"use client";

import HomeworkList from "@/components/HomeworkList";
import { duaItems, setDuaRecited, setSurahRecited, surahItems } from "@/lib/logic";
import { SURAH_TRACK, surahTrackName } from "@/lib/quran";
import type { Entry } from "@/lib/types";

/**
 * "What is the student reciting today": a list of surahs or duas, starting on last class's homework.
 * Tap × to drop one, or add another from the dropdown. One Complete / Working applies to all of them.
 * It changes the entry through `onChange(fn)`, where `fn` edits a copy of the entry, so the tabs (which
 * save straight away) and the student page (which edits a draft) can share it.
 */
export default function ItemPicker({
  kind, entry, duaList, onChange,
}: {
  kind: "surah" | "dua";
  entry: Entry;
  duaList: string[];
  onChange: (fn: (e: Entry) => void) => void;
}) {
  const items = kind === "surah" ? surahItems(entry.surah) : duaItems(entry.dua, duaList);
  return (
    <div>
      <label className="lbl">Reciting today</label>
      <HomeworkList
        kind={kind}
        items={items}
        auto={false}
        allowAuto={false}
        options={kind === "surah" ? SURAH_TRACK.map((_, i) => surahTrackName(i)) : duaList}
        onChange={(next) =>
          onChange((x) => (kind === "surah" ? setSurahRecited(x.surah, next ?? []) : setDuaRecited(x.dua, next ?? [], duaList)))
        }
      />
    </div>
  );
}
