import type { ClassSettings, Entry, Student } from "./types.ts";
import {
  NOTHING_RECORDED, defaultRecited, defaultStart, priorEntries, priorWith, setDuaRecited, setSurahRecited,
} from "./logic.ts";
import { SURAH_TRACK, surahTrackName } from "./quran.ts";

/**
 * Today's entry for a student: the saved one if it exists, otherwise a fresh draft whose
 * defaults come from their history. A fresh draft starts with nothing recorded, so a section the
 * teacher never touches is never mistaken for real data (see `Entry.recorded`).
 */
export function buildDraft(
  studentId: string,
  date: string,
  entries: Entry[],
  student: Student,
  settings: ClassSettings,
): Entry {
  const existing = entries.find((e) => e.date === date);
  if (existing) return structuredClone(existing);
  const start = defaultStart(priorWith(priorEntries(entries, date), "quran"), student.mode);
  const { duaList } = settings;
  const clamp = (i: number, n: number) => Math.min(Math.max(i, 0), Math.max(n - 1, 0));
  const draft: Entry = {
    studentId,
    date,
    recorded: { ...NOTHING_RECORDED },
    quran: { start, end: { ...start }, letters: [], issues: [], hesitation: false, note: "", homework: null, homeworkStatus: null },
    dua: { duaIndexAtEntry: 0, duaNameAtEntry: null, custom: false, customDua: null, status: "working", homework: null },
    surah: { trackIndexAtEntry: 0, custom: false, customSurah: null, status: "working", homework: null },
    textbook: { status: "done", note: "", chapter: settings.chapter, homework: null },
  };
  // Today starts on last class's homework. A student with no history starts at their stored position.
  const firstSurah = [{ name: surahTrackName(clamp(student.surahTrackIndex, SURAH_TRACK.length)), custom: false }];
  const firstDua = duaList.length ? [{ name: duaList[clamp(student.duaIndex, duaList.length)], custom: false }] : [];
  setSurahRecited(draft.surah, defaultRecited(entries, date, "surah", duaList, firstSurah));
  setDuaRecited(draft.dua, defaultRecited(entries, date, "dua", duaList, firstDua), duaList);
  return draft;
}
