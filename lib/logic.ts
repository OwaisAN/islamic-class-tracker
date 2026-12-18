import type { Entry, Group, GroupSection, HomeworkStatus, Mode, NamedHomework, Position, QuranHomework, Recorded, Section, Student } from "./types.ts";
import { SURAHS, SURAH_TRACK, emptyPosition, issueLabel, letterName, surahTrackName } from "./quran.ts";

// ---------- dates ----------
export function todayStr(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** The date `days` before `from`, as YYYY-MM-DD. */
export function daysAgoStr(days: number, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() - days);
  return todayStr(d);
}

export function prettyDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
  });
}

export const entryId = (studentId: string, date: string) => `${studentId}_${date}`;

// ---------- entry shape normalization ----------
// Applied to every Entry read from ANYWHERE (Firestore, localStorage drafts) so that an older
// shape lingering in one place (e.g. a draft cached before a field's shape changed) never slips
// past the others and reaches a component expecting the current shape.
// Dua/surah homework used to be a single item (or an even older plain string); it's now a list.
// null still means "automatic", so only an actual value is converted.
function normalizeNamedList(h: unknown): NamedHomework[] | null {
  if (h === null || h === undefined) return null;
  if (Array.isArray(h)) return h as NamedHomework[];
  if (typeof h === "string") return h ? [{ name: h, custom: true }] : null;
  return [h as NamedHomework];
}

const SECTIONS: Section[] = ["quran", "surah", "dua", "textbook"];

/** Whether `section` of this entry holds real data (entries saved before this existed are all real). */
export const isRec = (e: Entry, section: Section) => e.recorded?.[section] !== false;

/** The recorded flags with any missing ones filled in as true. */
export const fullRecorded = (e: Entry): Recorded =>
  Object.fromEntries(SECTIONS.map((sec) => [sec, isRec(e, sec)])) as Recorded;

export const NOTHING_RECORDED: Recorded = { quran: false, surah: false, dua: false, textbook: false };

function normalizeQuranHomework(h: unknown): QuranHomework | null {
  if (!h) return null;
  if (typeof h === "object" && h !== null && "from" in h && "to" in h && h.from && h.to) return h as QuranHomework;
  // Pre-range shape (a single target Position) — treat that single point as both ends.
  // Also recovers a partially-formed { from, to } (e.g. a stale draft missing one side).
  const anyH = h as Partial<QuranHomework> & Position;
  const point = (anyH.from ?? anyH.to ?? anyH) as Position;
  return { from: anyH.from ?? point, to: anyH.to ?? point };
}

export function normalizeEntry(e: Entry): Entry {
  const out: Entry = {
    ...e,
    quran: { ...e.quran, homework: normalizeQuranHomework(e.quran.homework), homeworkStatus: e.quran.homeworkStatus ?? null },
    dua: {
      ...e.dua,
      custom: e.dua.custom ?? false,
      customDua: e.dua.customDua ?? null,
      duaNameAtEntry: e.dua.duaNameAtEntry ?? null,
      homework: normalizeNamedList(e.dua.homework),
    },
    surah: e.surah
      ? { ...e.surah, homework: normalizeNamedList(e.surah.homework) }
      : { trackIndexAtEntry: 0, custom: false, customSurah: null, status: "working", homework: null },
    textbook: { ...e.textbook, homework: e.textbook.homework ?? null },
  };
  // Firestore rejects `undefined`, so a legacy entry gets no `recorded` key at all.
  if (e.recorded) out.recorded = fullRecorded(e);
  else delete out.recorded;
  return out;
}

// ---------- entry ordering ----------
/** Entries sorted newest first. */
export function sortDesc(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Prior entries (strictly before `date`), newest first. */
export function priorEntries(entries: Entry[], date: string): Entry[] {
  return sortDesc(entries.filter((e) => e.date < date));
}

// ---------- positions ----------
/** Returns <0 if a is behind b, 0 if equal, >0 if ahead. Only meaningful for same mode. */
export function comparePos(a: Position, b: Position): number {
  if (a.mode === "qaida") {
    return (a.page ?? 0) - (b.page ?? 0) || (a.line ?? 0) - (b.line ?? 0);
  }
  return (a.surah ?? 0) - (b.surah ?? 0) || (a.ayah ?? 0) - (b.ayah ?? 0);
}

export function fmtPos(p: Position): string {
  if (p.mode === "qaida") return `Page ${p.page}, line ${p.line}`;
  const s = SURAHS[p.surah ?? 0];
  return `${s?.name ?? "?"} ${p.ayah}`;
}

/** Default starting position for a new session: prior end if same mode, else the mode's beginning. */
export function defaultStart(prior: Entry | undefined, mode: Mode): Position {
  if (prior && prior.quran.end.mode === mode) return { ...prior.quran.end };
  return emptyPosition(mode);
}

/**
 * Which sections of `draft` count as recorded, and whether anything is still unsaved compared with
 * `base` (the last saved version). A section counts once it was already recorded, has been edited,
 * or has been tapped — even if the tap matched the default — so defaults nobody touched never turn
 * into real data on the parent update.
 */
export function reviewDraft(draft: Entry, base: Entry, touched: Section[]): { recorded: Recorded; dirty: boolean } {
  const changed = (sec: Section) => JSON.stringify(draft[sec]) !== JSON.stringify(base[sec]);
  const recorded = Object.fromEntries(
    SECTIONS.map((sec) => [sec, isRec(base, sec) || touched.includes(sec) || changed(sec)]),
  ) as Recorded;
  const dirty = SECTIONS.some((sec) => changed(sec) || (touched.includes(sec) && !isRec(base, sec)));
  return { recorded, dirty };
}

/** The most recent prior entry in which `section` was actually recorded. */
export function priorWith(priors: Entry[], section: Section): Entry | undefined {
  return priors.find((e) => isRec(e, section));
}

/** "Qaida" or "Qur'an" — whichever track a student is actually on, used anywhere the section is labeled. */
export const trackLabel = (mode: Mode) => (mode === "qaida" ? "Qaida" : "Qur'an");

/** The displayed status word — "Complete" reads better to parents than the internal "mastered" value. */
export const statusLabel = (status: "mastered" | "working") => (status === "mastered" ? "Complete" : "Working");

// ---------- stuck detection ----------
export function quranStuck(end: Position, prior: Entry | undefined): boolean {
  if (!prior) return false;
  if (prior.quran.end.mode !== end.mode) return false; // mode switch resets the streak
  return comparePos(end, prior.quran.end) <= 0;
}

// ---------- homework ----------
/** The homework range set at the prior session, if any and still comparable (same mode). */
export function homeworkRange(prior: Entry | undefined, mode: Mode): QuranHomework | null {
  const hw = prior?.quran.homework;
  if (!hw || hw.to.mode !== mode) return null;
  return hw;
}

export const fmtRange = (r: QuranHomework) => `${fmtPos(r.from)} → ${fmtPos(r.to)}`;

export const HOMEWORK_STATUS_LABEL: Record<HomeworkStatus, string> = {
  completed: "Complete",
  almost: "Partial",
  not_done: "Incomplete",
};

/**
 * Where a student is taken to have ended, when only "did they finish last homework?" is recorded:
 * complete = they reached its end; incomplete = they made no progress; partial = they stopped
 * wherever the teacher set the next homework to start (the From picker), else no progress.
 */
export function deriveQuranEnd(
  status: HomeworkStatus | null,
  start: Position,
  prevRange: QuranHomework | null,
  nextHomework: QuranHomework | null,
): Position {
  if (status === "completed" && prevRange) return { ...prevRange.to };
  if (status === "almost" && nextHomework) return { ...nextHomework.from };
  return { ...start };
}

/** Still working on exactly the same duas as last session. */
export function duaStuck(dua: Entry["dua"], prior: Entry | undefined, duaList: string[]): boolean {
  if (!prior) return false;
  return dua.status === "working" && prior.dua.status === "working" && sameItems(duaItems(dua, duaList), duaItems(prior.dua, duaList));
}

/** priors = prior entries, newest first. Falling behind if the two most recent priors were not_done. */
export function textbookBehind(allPriors: Entry[]): boolean {
  const priors = allPriors.filter((e) => isRec(e, "textbook"));
  return priors.length >= 2 && priors[0].textbook.status === "not_done" && priors[1].textbook.status === "not_done";
}

// ---------- chapter rollover ----------
export interface ChapterState { chapter: number; nextChapter: number | null; lastSessionDate: string | null }

/**
 * Decides whether "Up next" should become "current" for `date`. It only promotes once a
 * genuinely NEW date is seen (never retroactively mid-session), so changing "Up next" at any
 * point during today's class can never relabel today's own entries.
 */
export function rollChapterForDate(settings: ChapterState, date: string): ChapterState {
  if (!settings.lastSessionDate || date > settings.lastSessionDate) {
    return { chapter: settings.nextChapter ?? settings.chapter, nextChapter: null, lastSessionDate: date };
  }
  return settings;
}

// ---------- what's recited: lists, defaults and the stored position ----------
// A student recites one or more surahs/duas each session, all marked with one status. Next session
// starts from the homework set this session; with no homework, from the same items again. Nothing
// moves a student on by itself: the teacher does that by choosing the homework.

const namesOf = (items: NamedHomework[]) => items.map((i) => i.name);
const sameItems = (a: NamedHomework[], b: NamedHomework[]) =>
  a.length > 0 && a.length === b.length && namesOf(a).every((n) => namesOf(b).includes(n));
/** "An-Nasr, Al-Masad", or "None". */
export const itemsLabel = (items: NamedHomework[]) => namesOf(items).join(", ") || "None";

/** The surahs recited in this session (one, on entries saved before lists existed). */
export function surahItems(surah: Entry["surah"]): NamedHomework[] {
  if (surah.recited) return surah.recited;
  return [{ name: surah.custom ? SURAHS[surah.customSurah ?? 0]?.name ?? "?" : surahTrackName(surah.trackIndexAtEntry), custom: surah.custom }];
}

/** The duas recited in this session (one, on entries saved before lists existed). */
export function duaItems(dua: Entry["dua"], duaList: string[]): NamedHomework[] {
  if (dua.recited) return dua.recited;
  const name = dua.custom ? dua.customDua ?? "?" : dua.duaNameAtEntry ?? duaList[dua.duaIndexAtEntry] ?? "the current dua";
  return [{ name, custom: dua.custom }];
}

/** Sets the surahs recited and mirrors the first into the single fields older code reads. */
export function setSurahRecited(surah: Entry["surah"], items: NamedHomework[]) {
  surah.recited = items.map((i) => ({ ...i }));
  const first = items[0];
  if (!first) return;
  const t = SURAH_TRACK.findIndex((_, i) => surahTrackName(i) === first.name);
  if (t >= 0) { surah.custom = false; surah.customSurah = null; surah.trackIndexAtEntry = t; return; }
  const n = SURAHS.findIndex((x) => x.name === first.name);
  surah.custom = true;
  surah.customSurah = n >= 0 ? n : 0;
}

/** Sets the duas recited and mirrors the first into the single fields older code reads. */
export function setDuaRecited(dua: Entry["dua"], items: NamedHomework[], duaList: string[]) {
  dua.recited = items.map((i) => ({ ...i }));
  const first = items[0];
  if (!first) return;
  const i = duaList.indexOf(first.name);
  if (i >= 0) { dua.custom = false; dua.customDua = null; dua.duaIndexAtEntry = i; dua.duaNameAtEntry = first.name; return; }
  dua.custom = true;
  dua.customDua = first.name;
}

/** What comes up after this session: its homework, or with none set, the same items again. */
function nextItems(e: Entry, section: "surah" | "dua", duaList: string[]): NamedHomework[] {
  const hw = section === "surah" ? effectiveSurahHomework(e) : effectiveDuaHomework(e, duaList);
  const items = hw.length ? hw : section === "surah" ? surahItems(e.surah) : duaItems(e.dua, duaList);
  return items.map((i) => ({ ...i }));
}

/**
 * Today's starting list for `section`: the homework from the last session it was recorded in (or
 * what was recited then, if no homework was set). `fallback` covers a student with no such session.
 */
export function defaultRecited(
  entries: Entry[], date: string, section: "surah" | "dua", duaList: string[], fallback: NamedHomework[],
): NamedHomework[] {
  const prior = priorWith(priorEntries(entries, date), section);
  return prior ? nextItems(prior, section, duaList) : fallback;
}

/** Student's stored dua position: the first dua coming up next, if it's on the list. */
export function computeDuaIndex(entries: Entry[], duaList: string[]): number | null {
  const latest = sortDesc(entries).find((e) => isRec(e, "dua"));
  if (!latest) return null;
  const i = duaList.indexOf(nextItems(latest, "dua", duaList)[0]?.name ?? "");
  return i >= 0 ? i : null;
}

// Prefers the name snapshot taken when the entry was saved, so editing the dua
// list later doesn't relabel history (see duaNameAtEntry in types.ts). Older
// entries saved before that snapshot existed fall back to a live list lookup.
export function duaEntryName(dua: Entry["dua"], duaList: string[]): string {
  return itemsLabel(duaItems(dua, duaList));
}

/**
 * The dua homework for this session. An explicit list (even an empty one) always wins; with no
 * list set, a dua that isn't complete yet is its own homework — "still working on it" IS the
 * homework by default. An unrecorded dua has no homework at all.
 */
export function effectiveDuaHomework(entry: Entry, duaList: string[]): NamedHomework[] {
  if (!isRec(entry, "dua")) return [];
  const { dua } = entry;
  if (dua.homework) return dua.homework;
  if (dua.status === "working") return duaItems(dua, duaList);
  return [];
}

// ---------- surahs: stored position, stuck, names ----------

/** Student's stored surah position: the first surah coming up next, if it's on the track. */
export function computeSurahTrackIndex(entries: Entry[]): number | null {
  const latest = sortDesc(entries).find((e) => isRec(e, "surah"));
  if (!latest) return null;
  const first = nextItems(latest, "surah", [])[0]?.name;
  const t = SURAH_TRACK.findIndex((_, i) => surahTrackName(i) === first);
  return t >= 0 ? t : null;
}

/** Still working on exactly the same surahs as last session. */
export function surahStuck(surah: Entry["surah"], prior: Entry | undefined): boolean {
  if (!prior) return false;
  return surah.status === "working" && prior.surah.status === "working" && sameItems(surahItems(surah), surahItems(prior.surah));
}

export function surahEntryName(surah: Entry["surah"]): string {
  return itemsLabel(surahItems(surah));
}

/** Same idea as effectiveDuaHomework: a not-yet-complete surah IS its own homework by default. */
export function effectiveSurahHomework(entry: Entry): NamedHomework[] {
  if (!isRec(entry, "surah")) return [];
  const { surah } = entry;
  if (surah.homework) return surah.homework;
  if (surah.status === "working") return surahItems(surah);
  return [];
}

// ---------- summaries ----------
export function quranRange(e: Entry): string {
  return `${fmtPos(e.quran.start)} → ${fmtPos(e.quran.end)}`;
}

const TEXTBOOK_LABEL = { done: "Complete", partial: "Partial", not_done: "Incomplete" } as const;
export const textbookLabel = (s: Entry["textbook"]["status"]) => TEXTBOOK_LABEL[s];

// ---------- parent update ----------
export type BlockKind = "quran" | "surah" | "dua" | "textbook" | "homework";

export interface ParentBlock {
  kind: BlockKind;
  title: string;
  tone: "good" | "attention";
  text: string;
}

// Kept short on purpose: color/tone already signals good-vs-needs-attention (✅/🟠),
// so the text only needs to state facts and call out exceptions, not restate the obvious.
export function buildParentUpdate(
  name: string,
  entry: Entry,
  prior: Entry | undefined,
  duaList: string[],
  chapter: number,
  nextChapter: number | null = null,
): { blocks: ParentBlock[]; plain: string } {
  const q = entry.quran;
  const rec = fullRecorded(entry);
  const track = trackLabel(q.end.mode);
  const blocks: ParentBlock[] = [];
  const hwLines: string[] = [];

  if (rec.quran) {
    const pq = prior && isRec(prior, "quran") ? prior : undefined;
    const moved = q.end.mode === q.start.mode ? comparePos(q.end, q.start) > 0 : true;
    const stuck = quranStuck(q.end, pq);
    const qTags: string[] = [];
    if (q.letters.length) qTags.push(`Needs: ${q.letters.map(letterName).join(", ")}`);
    if (q.issues.length) qTags.push(q.issues.map((i) => issueLabel(i)).join(", "));
    if (q.hesitation) qTags.push("Hesitant");
    if (stuck) qTags.push("No progress");
    if (q.note.trim()) qTags.push(q.note.trim());
    let qLine = moved ? `${fmtPos(q.start)} → ${fmtPos(q.end)}` : `Revised ${fmtPos(q.end)}`;
    if (qTags.length) qLine += ` · ${qTags.join(" · ")}`;
    if (q.homeworkStatus === "almost") qLine = `Nearly finished homework · ${qLine}`;
    else if (q.homeworkStatus === "not_done") qLine = `⚠️ Missed homework · ${qLine}`;
    const qAttention = qTags.length > 0 || q.homeworkStatus === "not_done" || q.homeworkStatus === "almost";
    blocks.push({ kind: "quran", title: `📖 ${track}`, tone: qAttention ? "attention" : "good", text: qLine });
    if (q.homework) hwLines.push(`${track}: read from ${fmtPos(q.homework.from)} to ${fmtPos(q.homework.to)}`);
  }

  if (rec.surah) {
    const ps = prior && isRec(prior, "surah") ? prior : undefined;
    const sStuck = surahStuck(entry.surah, ps);
    const sLine = `${surahEntryName(entry.surah)} — ${statusLabel(entry.surah.status)}${sStuck ? " · No progress" : ""}`;
    blocks.push({ kind: "surah", title: "🌙 Surah", tone: entry.surah.status === "mastered" ? "good" : "attention", text: sLine });
    const surahHw = effectiveSurahHomework(entry);
    if (surahHw.length) hwLines.push(`Surah: ${surahHw.map((h) => h.name).join(", ")}`);
  }

  if (rec.dua) {
    const pd = prior && isRec(prior, "dua") ? prior : undefined;
    const dStuck = duaStuck(entry.dua, pd, duaList);
    const dLine = `${duaEntryName(entry.dua, duaList)} — ${statusLabel(entry.dua.status)}${dStuck ? " · No progress" : ""}`;
    blocks.push({ kind: "dua", title: "🤲 Dua", tone: entry.dua.status === "mastered" ? "good" : "attention", text: dLine });
    const duaHw = effectiveDuaHomework(entry, duaList);
    if (duaHw.length) hwLines.push(`Dua: ${duaHw.map((h) => h.name).join(", ")}`);
  }

  if (rec.textbook) {
    const tb = entry.textbook;
    let tLine = `Ch. ${tb.chapter ?? chapter} — ${textbookLabel(tb.status)}`;
    if (tb.note.trim()) tLine += ` · ${tb.note.trim()}`;
    blocks.push({ kind: "textbook", title: "📝 Textbook", tone: tb.status === "done" ? "good" : "attention", text: tLine });
    // The chapter move is classwide and applies no matter whether this student finished today's
    // chapter — it's about what's next, not a reward for completion. A per-student note (if any)
    // rides alongside it.
    const tbHwParts: string[] = [];
    if (nextChapter !== null) tbHwParts.push(`Move to Chapter ${nextChapter}`);
    if (tb.homework) tbHwParts.push(tb.homework);
    if (tbHwParts.length) hwLines.push(`Textbook: ${tbHwParts.join(" · ")}`);
  }

  // All the tracks' homework in one bubble, so parents see the full to-do list at a glance.
  if (hwLines.length) blocks.push({ kind: "homework", title: "🌟 Homework for next class", tone: "attention", text: hwLines.join("\n") });

  const plain = [
    `Assalamu alaikum! ${name}'s update from ${prettyDate(entry.date)}:`,
    "",
    ...blocks.flatMap((b) => [`${b.tone === "good" ? "✅" : "🟠"} *${b.title}*\n${b.text}`, ""]),
    "JazakAllahu khairan.",
  ].join("\n");

  return { blocks, plain };
}

// ----- teaching groups (surahs and duas) -----

/**
 * Splits students into the section's groups, in the order the groups were made. A student whose group
 * was deleted (or who never had one) is ungrouped. Order within each list follows `students`.
 */
export function groupStudents(students: Student[], groups: Group[], section: GroupSection) {
  const known = new Set(groups.map((g) => g.id));
  return {
    groups: groups.map((group) => ({ group, members: students.filter((s) => s.groups?.[section] === group.id) })),
    ungrouped: students.filter((s) => !known.has(s.groups?.[section] ?? "")),
  };
}

/**
 * Splits a list for recording: students still to record first, then those already recorded, each
 * part alphabetical. `heldId` is the student whose panel is open: they keep the place they had when
 * opened (`heldWasRecorded`), so recording someone never makes their row jump away mid-edit.
 */
export function splitByRecorded(
  students: Student[],
  isRecorded: (s: Student) => boolean,
  heldId: string | null = null,
  heldWasRecorded = false,
): { todo: Student[]; done: Student[] } {
  const byName = [...students].sort((a, b) => a.name.localeCompare(b.name));
  const done = (s: Student) => (s.id === heldId ? heldWasRecorded : isRecorded(s));
  return { todo: byName.filter((s) => !done(s)), done: byName.filter(done) };
}

/** "Group 1", "Group 2"… the first number not already used as a name. */
export function nextGroupName(groups: Group[]): string {
  const names = new Set(groups.map((g) => g.name));
  let n = groups.length + 1;
  while (names.has(`Group ${n}`)) n++;
  return `Group ${n}`;
}

// ----- send to parents -----

/**
 * The students whose parent update can go out for `date`: active, with at least one section
 * actually recorded that day, in the same alphabetical order as the student list.
 */
export function sendQueue(students: Student[], entries: Entry[], date: string): Student[] {
  const recordedToday = new Set(
    entries.filter((e) => e.date === date && SECTIONS.some((sec) => isRec(e, sec))).map((e) => e.studentId),
  );
  return students.filter((s) => s.active && recordedToday.has(s.id)).sort((a, b) => a.name.localeCompare(b.name));
}

/** How many of the queue still haven't been sent. */
export const unsentCount = (queue: Student[], sentIds: string[]) => queue.filter((s) => !sentIds.includes(s.id)).length;
