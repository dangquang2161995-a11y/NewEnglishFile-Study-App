import React, { useEffect, useRef, useState } from "react";
import { googleUrl, translate } from "../lib/translate";
import { speak } from "../lib/text";
import { store } from "../lib/store";
import { isTauri } from "../lib/data";
import { toast } from "./Toast";

export interface SavedWord {
  id: string;
  en: string;
  vi: string;
  where: string;
  at: number;
}
export const kWords = "words";

let currentWhere = "";
/** Cac man hinh goi ham nay de ghi "tu nay gap o dau" khi luu vao so tu. */
export function setTranslateContext(w: string) {
  currentWhere = w;
}

/** Bat su kien boi den chu o bat ky dau (sach, bai tap, de...) va hien o dich. */
export default function Translator() {
  const [sel, setSel] = useState<{ text: string; x: number; y: number } | null>(null);
  const [vi, setVi] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const onUp = (e: MouseEvent) => {
      if (box.current && box.current.contains(e.target as Node)) return;
      setTimeout(() => {
        const ae = document.activeElement as HTMLElement | null;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) return;
        const s = window.getSelection();
        const text = (s?.toString() || "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 400 || !/[a-zA-Z]/.test(text)) {
          setSel(null);
          return;
        }
        const r = s!.getRangeAt(0).getBoundingClientRect();
        const x = Math.min(window.innerWidth - 340, Math.max(10, r.left));
        const y = r.bottom + 8 > window.innerHeight - 260 ? Math.max(10, r.top - 210) : r.bottom + 8;
        setSel({ text, x, y });
      }, 10);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSel(null);
    document.addEventListener("mouseup", onUp);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!sel) return;
    const id = ++reqId.current;
    setVi("");
    setErr("");
    setLoading(true);
    translate(sel.text)
      .then((v) => id === reqId.current && setVi(v))
      .catch(() => id === reqId.current && setErr("Không dịch được — kiểm tra kết nối mạng."))
      .finally(() => id === reqId.current && setLoading(false));
  }, [sel]);

  if (!sel) return null;

  const save = () => {
    const all = store.read<SavedWord[]>(kWords, []);
    if (all.some((w) => w.en.toLowerCase() === sel.text.toLowerCase())) {
      toast("Từ này đã có trong sổ");
      return;
    }
    all.unshift({ id: String(Date.now()), en: sel.text, vi, where: currentWhere, at: Date.now() });
    store.write(kWords, all);
    toast("Đã lưu vào Sổ từ vựng");
  };

  const openGoogle = async () => {
    const url = googleUrl(sel.text);
    if (isTauri()) {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      openUrl(url);
    } else window.open(url, "_blank");
  };

  return (
    <div className="tr-pop" ref={box} style={{ left: sel.x, top: sel.y }} onMouseDown={(e) => e.preventDefault()}>
      <div className="tr-en">{sel.text}</div>
      <div className="tr-vi">{loading ? <span className="muted">Đang dịch…</span> : err ? <span className="err">{err}</span> : vi}</div>
      <div className="tr-actions">
        <button className="chip" onClick={() => speak(sel.text)} title="Nghe phát âm (giọng máy)">🔊 Nghe</button>
        <button className="chip" onClick={save} disabled={!vi}>⭐ Lưu từ</button>
        <button className="chip" onClick={openGoogle}>Google Dịch ↗</button>
        <span style={{ flex: 1 }} />
        <button className="icon small" onClick={() => setSel(null)} title="Đóng (Esc)">✕</button>
      </div>
    </div>
  );
}
