import React, { useEffect, useMemo, useRef, useState } from "react";
import { googleUrl, translate } from "../lib/translate";
import { speak } from "../lib/text";
import { store } from "../lib/store";
import { isTauri } from "../lib/data";
import { analyze } from "../lib/analyze";
import { checkGrammar, GrammarIssue, lookup, WordInfo } from "../lib/dict";
import { toast } from "./Toast";

export interface SavedWord {
  id: string;
  en: string;
  vi: string;
  where: string;
  at: number;
  ipa?: string;
}
export const kWords = "words";

let currentWhere = "";
/** Cac man hinh goi ham nay de ghi "tu nay gap o dau" khi luu vao so tu. */
export function setTranslateContext(w: string) {
  currentWhere = w;
}

type TTab = "vi" | "ipa" | "grammar" | "struct";

/** Bat su kien boi den chu o bat ky dau (sach, bai tap, de, ghi chu) va hien o dich / phan tich. */
export default function Translator() {
  const [sel, setSel] = useState<{ text: string; x: number; y: number; maxH: number } | null>(null);
  const [tab, setTab] = useState<TTab>(() => store.read("tr.tab", "vi"));
  const [vi, setVi] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  useEffect(() => store.write("tr.tab", tab), [tab]);

  useEffect(() => {
    const onUp = (e: MouseEvent) => {
      if (box.current && box.current.contains(e.target as Node)) return;
      if (document.body.classList.contains("drawing")) return;
      setTimeout(() => {
        const ae = document.activeElement as HTMLElement | null;
        const inNote = ae?.classList?.contains("note-text");
        if (ae && !inNote && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) return;
        const s = window.getSelection();
        const text = (s?.toString() || "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 500 || !/[a-zA-Z]/.test(text)) {
          setSel(null);
          return;
        }
        const r = s!.getRangeAt(0).getBoundingClientRect();
        const W = 420;
        const bottomLimit = window.innerHeight - 86; // chua cho thanh phat audio
        const x = Math.min(window.innerWidth - W - 10, Math.max(10, r.left));
        const below = bottomLimit - (r.bottom + 8);
        const above = r.top - 18;
        let y: number, maxH: number;
        if (below >= 380 || below >= above) {
          y = r.bottom + 8;
          maxH = below;
        } else {
          maxH = Math.min(560, above);
          y = r.top - 8 - maxH;
        }
        setSel({ text, x, y: Math.max(10, y), maxH: Math.max(220, maxH) });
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

  const save = async () => {
    const all = store.read<SavedWord[]>(kWords, []);
    if (all.some((w) => w.en.toLowerCase() === sel.text.toLowerCase())) {
      toast("Từ này đã có trong sổ");
      return;
    }
    let ipa: string | undefined;
    if (sel.text.split(" ").length <= 3) ipa = (await lookup(sel.text.split(" ")[0]))?.ipa;
    all.unshift({ id: String(Date.now()), en: sel.text, vi, where: currentWhere, at: Date.now(), ipa });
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
    <div className="tr-pop" ref={box} style={{ left: sel.x, top: sel.y, maxHeight: sel.maxH }} onMouseDown={(e) => (e.target as HTMLElement).tagName !== "SELECT" && e.preventDefault()}>
      <div className="tr-head">
        <div className="tr-en">{sel.text}</div>
        <button className="icon small" onClick={() => setSel(null)} title="Đóng (Esc)">✕</button>
      </div>
      <div className="tr-tabs">
        {(
          [
            ["vi", "🌐 Dịch"],
            ["ipa", "🔤 Phiên âm"],
            ["grammar", "✔ Ngữ pháp"],
            ["struct", "🧩 Cấu trúc"],
          ] as [TTab, string][]
        ).map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <div className="tr-body">
        {tab === "vi" && (
          <div className="tr-vi">{loading ? <span className="muted">Đang dịch…</span> : err ? <span className="err">{err}</span> : vi}</div>
        )}
        {tab === "ipa" && <IpaTab text={sel.text} />}
        {tab === "grammar" && <GrammarTab text={sel.text} />}
        {tab === "struct" && <StructTab text={sel.text} />}
      </div>
      <div className="tr-actions">
        <button className="chip" onClick={() => speak(sel.text)} title="Nghe (giọng máy đọc)">🔊 Nghe</button>
        <button className="chip" onClick={save} disabled={!vi}>⭐ Lưu từ</button>
        <button className="chip" onClick={openGoogle}>Google Dịch ↗</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- phien am
function IpaTab({ text }: { text: string }) {
  const words = useMemo(() => {
    const ws = text.match(/[A-Za-z][A-Za-z'-]*/g) || [];
    const uniq: string[] = [];
    ws.forEach((w) => !uniq.some((u) => u.toLowerCase() === w.toLowerCase()) && uniq.push(w));
    return uniq.slice(0, 14);
  }, [text]);
  const [info, setInfo] = useState<Record<string, WordInfo | null | undefined>>({});
  useEffect(() => {
    setInfo({});
    words.forEach((w) => lookup(w).then((r) => setInfo((o) => ({ ...o, [w]: r }))));
  }, [words]);
  const play = (wi: WordInfo | null | undefined, w: string) => {
    if (wi?.audio) new Audio(wi.audio).play().catch(() => speak(w));
    else speak(w);
  };
  const single = words.length === 1 ? info[words[0]] : null;
  return (
    <div>
      <div className="ipa-line">
        {words.map((w) => {
          const r = info[w];
          return (
            <button key={w} className="ipa-w" onClick={() => play(r, w)} title="Bấm để nghe">
              <span className="w">{w}</span>
              <span className="p">{r === undefined ? "…" : r?.ipa || "—"}</span>
            </button>
          );
        })}
      </div>
      {single && single.meanings.length > 0 && (
        <div className="defs">
          {single.meanings.map((m, i) => (
            <div key={i}>
              <i className="pos">{m.pos}</i>
              {m.defs.map((d, k) => (
                <div key={k} className="def">
                  • {d.d}
                  {d.ex && <div className="ex">“{d.ex}”</div>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {words.length > 1 && <div className="muted small">Bấm vào từng từ để nghe phát âm (giọng Anh – Anh nếu có).</div>}
    </div>
  );
}

// ---------------------------------------------------------------- ngu phap
function GrammarTab({ text }: { text: string }) {
  const [res, setRes] = useState<GrammarIssue[] | null>(null);
  const [err, setErr] = useState("");
  const [vi, setVi] = useState<Record<number, string>>({});
  useEffect(() => {
    setRes(null);
    setErr("");
    setVi({});
    checkGrammar(text)
      .then((r) => {
        setRes(r);
        r.slice(0, 6).forEach((m, i) => translate(m.message).then((v) => setVi((o) => ({ ...o, [i]: v }))).catch(() => {}));
      })
      .catch(() => setErr("Không kiểm tra được — cần kết nối mạng."));
  }, [text]);
  if (err) return <div className="err">{err}</div>;
  if (!res) return <div className="muted">Đang kiểm tra ngữ pháp…</div>;
  if (!res.length) return <div className="ok-msg">✓ Không phát hiện lỗi ngữ pháp / chính tả.</div>;
  // to sang cac doan loi
  const parts: React.ReactNode[] = [];
  let pos = 0;
  res.forEach((m, i) => {
    parts.push(text.slice(pos, m.offset));
    parts.push(<mark key={i} title={m.message}>{text.slice(m.offset, m.offset + m.length)}<sup>{i + 1}</sup></mark>);
    pos = m.offset + m.length;
  });
  parts.push(text.slice(pos));
  return (
    <div>
      <div className="g-text">{parts}</div>
      <ol className="g-list">
        {res.map((m, i) => (
          <li key={i}>
            <div>{vi[i] || m.message}</div>
            {vi[i] && <div className="muted small">{m.message}</div>}
            {m.replacements.length > 0 && (
              <div className="small">Gợi ý: {m.replacements.map((r) => <b key={r} className="sugg">{r}</b>)}</div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- cau truc cau
function StructTab({ text }: { text: string }) {
  const a = useMemo(() => {
    try {
      return analyze(text);
    } catch {
      return null;
    }
  }, [text]);
  if (!a) return <div className="muted">Không phân tích được đoạn này.</div>;
  return (
    <div className="struct">
      <div className="toks">
        {a.tokens.map((t, i) => (
          <span key={i} className={"tok " + t.cls} title={t.pos}>
            {t.text}
            {t.pos && <small>{t.pos}</small>}
          </span>
        ))}
      </div>
      {a.sentences.map((s, i) => (
        <div key={i} className="s-box">
          <div className="s-kind">{s.kind}</div>
          {(s.subject || s.verb) && (
            <div className="svo">
              {s.subject && <span><em>Chủ ngữ</em> {s.subject}</span>}
              {s.verb && <span><em>Động từ</em> {s.verb}</span>}
              {s.rest && <span><em>Phần còn lại</em> {s.rest}</span>}
            </div>
          )}
        </div>
      ))}
      {a.verbs.length > 0 && (
        <div className="s-sec">
          <div className="s-h">Thì / dạng động từ</div>
          {a.verbs.map((v, i) => (
            <div key={i} className="verb">
              <b>{v.text}</b> → {v.tense}
              {v.note && <span className="muted"> ({v.note})</span>}
              {v.formula && <div className="formula">{v.formula}</div>}
            </div>
          ))}
        </div>
      )}
      {a.patterns.length > 0 && (
        <div className="s-sec">
          <div className="s-h">Cấu trúc nhận ra</div>
          {a.patterns.map((p, i) => (
            <div key={i} className="verb">
              <b>{p.name}</b>
              <div className="formula">{p.formula}</div>
            </div>
          ))}
        </div>
      )}
      <div className="muted small">Phân tích tự động, có thể chưa chính xác với câu phức tạp.</div>
    </div>
  );
}
