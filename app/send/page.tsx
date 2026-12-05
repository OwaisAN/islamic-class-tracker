"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getRecentEntries, getSentIds, getSettings, getStudents, setSent } from "@/lib/data";
import { buildParentUpdate, daysAgoStr, priorEntries, prettyDate, sendQueue, todayStr } from "@/lib/logic";
import { renderParentCardImage } from "@/lib/parentImage";
import { copyImage, copyText } from "@/lib/share";
import type { ClassSettings, Entry, Student } from "@/lib/types";

// Enough history for each student's previous class, which the update compares against.
const HISTORY_DAYS = 90;

type RowState = "sent" | "next" | "skipped" | "waiting";
const ROW_LABEL: Record<RowState, string> = { sent: "Sent", next: "Next", skipped: "Skipped", waiting: "Waiting" };
const ROW_TONE: Record<RowState, string> = { sent: "g", next: "", skipped: "y", waiting: "w" };

/**
 * Sends today's parent updates one student at a time: copy the text and/or image, paste it into
 * that parent's ClassDojo chat, come back and mark it sent. Sent marks are saved per day, so the
 * queue picks up where it left off; skips only last until the page is left.
 */
export default function SendPage() {
  const today = todayStr();
  const [students, setStudents] = useState<Student[] | null>(null);
  const [settings, setSettings] = useState<ClassSettings | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [sentIds, setSentIds] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");
  const [img, setImg] = useState<{ id: string; file: File } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [s, st, en, sent] = await Promise.all([
          getStudents(), getSettings(), getRecentEntries(daysAgoStr(HISTORY_DAYS)), getSentIds(today),
        ]);
        setStudents(s); setSettings(st); setEntries(en); setSentIds(sent);
      } catch (e) {
        console.error(e);
        setErr("Couldn't reach the database. Check your connection.");
      }
    })();
  }, [today]);

  const queue = useMemo(() => (students ? sendQueue(students, entries, today) : []), [students, entries, today]);
  const isSent = (id: string) => sentIds.includes(id);
  const firstWaiting = queue.find((s) => !isSent(s.id) && !skipped.includes(s.id));
  const current = queue.find((s) => s.id === picked) ?? firstWaiting ?? null;

  const update = useMemo(() => {
    if (!current || !settings) return null;
    const mine = entries.filter((e) => e.studentId === current.id);
    const entry = mine.find((e) => e.date === today);
    if (!entry) return null;
    const prior = priorEntries(mine, today)[0];
    return buildParentUpdate(current.name, entry, prior, settings.duaList, settings.chapter, settings.nextChapter);
  }, [current, entries, settings, today]);

  // The image is drawn as soon as a student comes up, so "Copy image" can write it to the clipboard
  // straight away (some phones only allow that right inside the tap).
  useEffect(() => {
    if (!current || !update) return;
    let cancelled = false;
    setImgFailed(false);
    renderParentCardImage(current.name, `Session of ${prettyDate(today)}`, update.blocks)
      .then((blob) => {
        if (cancelled) return;
        setImg({ id: current.id, file: new File([blob], `${current.name.replace(/\s+/g, "-")}-${today}.png`, { type: "image/png" }) });
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setImgFailed(true);
      });
    return () => { cancelled = true; };
  }, [current, update, today]);

  function notify(message: string, ms = 2500) {
    setToast(message);
    setTimeout(() => setToast(""), ms);
  }

  async function onCopyText() {
    if (!update) return;
    await copyText(update.plain);
    notify("Text copied. Paste it in ClassDojo.");
  }

  async function onCopyImage() {
    if (!current || img?.id !== current.id) return;
    try {
      const how = await copyImage(img.file, `${current.name}'s update`);
      if (how === "copy") notify("Image copied. Paste it in ClassDojo.");
      else if (how === "download") notify("Image saved. Attach it in ClassDojo.");
    } catch (e) {
      console.error(e);
      notify("Couldn't copy the image on this phone. Use Copy text instead.", 3500);
    }
  }

  async function mark(s: Student, sent: boolean) {
    const before = sentIds;
    setSentIds((prev) => (sent ? [...prev.filter((x) => x !== s.id), s.id] : prev.filter((x) => x !== s.id)));
    setSkipped((prev) => prev.filter((x) => x !== s.id));
    setPicked(null); // back to the next one waiting
    window.scrollTo({ top: 0, behavior: "smooth" });
    try {
      await setSent(today, s.id, sent);
    } catch (e) {
      console.error(e);
      setSentIds(before);
      notify(`Couldn't save that for ${s.name}. Check your connection.`, 3500);
    }
  }

  function skip(s: Student) {
    setSkipped((prev) => [...prev.filter((x) => x !== s.id), s.id]);
    setPicked(null);
  }

  function rowState(s: Student): RowState {
    if (isSent(s.id)) return "sent";
    if (current?.id === s.id) return "next";
    if (skipped.includes(s.id)) return "skipped";
    return "waiting";
  }

  const sentCount = queue.filter((s) => isSent(s.id)).length;
  const imgReady = !!current && img?.id === current.id;

  return (
    <>
      <Link href="/" className="back">← Students</Link>
      <div className="topbar">
        <h1>Send to parents</h1>
      </div>

      {err && <div className="warn-box">{err}</div>}
      {!err && students === null && <p className="muted">Loading…</p>}

      {students && !queue.length && (
        <div className="card">
          <b>No updates to send yet</b>
          <p className="muted" style={{ margin: "4px 0 0" }}>Students show up here once something is recorded for them today.</p>
        </div>
      )}

      {queue.length > 0 && (
        <>
          <div className="muted">{sentCount} of {queue.length} sent · {prettyDate(today)}</div>
          <div className="progress"><div style={{ width: `${Math.round((sentCount / queue.length) * 100)}%` }} /></div>

          {current && update ? (
            <div className="card stack sendcard">
              <div>
                <div className="muted" style={{ fontSize: "0.8rem" }}>{isSent(current.id) ? "Already sent" : "Up next"}</div>
                <h2 style={{ fontSize: "1.25rem" }}>{current.name}</h2>
              </div>

              {update.blocks.map((b) => (
                <div key={b.title} className={`pblock ${b.kind}`}>
                  <span className="tone-badge">{b.tone === "good" ? "✅" : "🟠"}</span>
                  <h3>{b.title}</h3>
                  <p>{b.text}</p>
                </div>
              ))}

              <div className="row">
                <button className="ghost grow" onClick={onCopyText}>Copy text</button>
                <button className="ghost grow" onClick={onCopyImage}>
                  {imgReady ? "Copy image" : imgFailed ? "Image unavailable" : "Preparing image…"}
                </button>
              </div>
              {isSent(current.id) ? (
                <button className="danger" onClick={() => mark(current, false)}>Mark as not sent</button>
              ) : (
                <div className="row">
                  <button className="grow" onClick={() => mark(current, true)}>✓ Mark sent</button>
                  <button className="ghost" onClick={() => skip(current)}>Skip</button>
                </div>
              )}
            </div>
          ) : (
            <div className="ok-box">
              {skipped.some((id) => !isSent(id)) ? "All done except the ones you skipped. Tap one below to send it." : "All sent for today."}
            </div>
          )}

          <div className="stack" style={{ gap: 6, marginTop: 14 }}>
            {queue.map((s) => {
              const state = rowState(s);
              return (
                <button key={s.id} type="button" className={`plain sendrow${state === "next" ? " cur" : ""}`} onClick={() => setPicked(s.id)}>
                  <span>{s.name}</span>
                  <span className={`chipst ${ROW_TONE[state]}`}>{ROW_LABEL[state]}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
