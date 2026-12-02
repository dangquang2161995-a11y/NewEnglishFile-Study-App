import React, { useEffect, useRef, useState } from "react";
import type { Track } from "../lib/types";
import { fileUrl, isTauri } from "../lib/data";
import { transcriptKey } from "../lib/crc32";
import { fmtTime, wordDiff } from "../lib/text";
import { usePlayer } from "./Player";
import { saveScore, store } from "../lib/store";

interface Seg {
  s: number;
  e: number;
  t: string;
}
type Mode = "read" | "dict" | "shadow";

const cache = new Map<string, Promise<Seg[] | null>>();
function loadTranscript(root: string, track: Track) {
  const key = transcriptKey(track.src, track.start);
  const url = fileUrl(root, `_nef_data/transcripts/${key}.json`);
  if (!cache.has(url)) {
    cache.set(
      url,
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (j?.segments as Seg[]) || null)
        .catch(() => null)
    );
  }
  return cache.get(url)!;
}

/** Bang phu de phia tren thanh phat nhac: doc theo, chep chinh ta tung cau, noi duoi (thu am). */
export default function TranscriptPanel({ root, track, time, onClose }: { root: string; track: Track; time: number; onClose: () => void }) {
  const { playSegment, seek } = usePlayer();
  const [segs, setSegs] = useState<Seg[] | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>(() => store.read("tr.mode", "read"));
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [hide, setHide] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => store.write("tr.mode", mode), [mode]);
  useEffect(() => {
    setSegs(undefined);
    setI(0);
    setTyped({});
    setChecked({});
    loadTranscript(root, track).then((s) => {
      // chi giu cac cau thuoc doan nay (voi track la 1 doan cua file dai)
      if (s && track.end != null) s = s.filter((x) => x.s >= (track.start || 0) - 0.5 && x.s < track.end!);
      setSegs(s);
    });
  }, [root, track]);

  const curIdx = segs ? segs.findIndex((x) => time >= x.s && time < x.e + 0.15) : -1;
  useEffect(() => {
    if (mode !== "read" || curIdx < 0 || !list.current) return;
    const el = list.current.querySelector(`[data-i="${curIdx}"]`) as HTMLElement | null;
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [curIdx, mode]);

  const allChecked = segs && segs.length > 0 && segs.every((_, k) => checked[k]);
  useEffect(() => {
    if (!allChecked || !segs) return;
    let r = 0,
      t = 0;
    segs.forEach((x, k) => {
      const d = wordDiff(x.t, typed[k] || "");
      r += d.right;
      t += d.total;
    });
    saveScore("transcripts", transcriptKey(track.src, track.start), r, t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allChecked]);

  const seg = segs?.[i];
  const play = (k: number) => segs && playSegment(segs[k].s, segs[k].e + 0.1);

  return (
    <div className="trp">
      <div className="trp-head">
        <b className="ellipsis">📝 {track.title}</b>
        <div className="seg trp-modes">
          <button className={mode === "read" ? "on" : ""} onClick={() => setMode("read")}>👁 Đọc theo</button>
          <button className={mode === "dict" ? "on" : ""} onClick={() => setMode("dict")}>⌨️ Chép chính tả</button>
          <button className={mode === "shadow" ? "on" : ""} onClick={() => setMode("shadow")}>🎙 Nói đuổi</button>
        </div>
        <button className="icon" onClick={onClose} title="Đóng">✕</button>
      </div>
      {segs === undefined ? (
        <div className="muted pad-s">Đang tìm phụ đề…</div>
      ) : !segs || !segs.length ? (
        <div className="trp-empty">
          <p><b>Bài này chưa có phụ đề.</b> Phụ đề được tạo tự động (nhận dạng giọng nói) một lần cho toàn bộ audio.</p>
          <p className="muted">
            Trên máy tính, mở thư mục <code>Tiếng anh\_nef_data\tools</code> và chạy <code>tao_phu_de.bat</code> (cần cài Python 3). Máy có card NVIDIA sẽ chạy nhanh hơn. Có thể tắt giữa chừng, lần sau chạy tiếp
            từ chỗ dừng. Xong bấm "Tải lại thư viện" ở trang chủ.
          </p>
        </div>
      ) : mode === "read" ? (
        <div className="trp-list" ref={list}>
          {segs.map((x, k) => (
            <div key={k} data-i={k} className={"trp-line" + (k === curIdx ? " cur" : "")} onClick={() => seek(x.s)}>
              <span className="tm">{fmtTime(x.s - (track.start || 0))}</span>
              <span>{x.t}</span>
            </div>
          ))}
        </div>
      ) : mode === "dict" ? (
        <div className="trp-dict">
          <div className="row" style={{ marginBottom: 6 }}>
            <button className="btn" onClick={() => play(i)}>🔊 Nghe câu {i + 1}/{segs.length}</button>
            <span className="muted small">Enter: kiểm tra / câu tiếp · Ctrl+Space: nghe lại</span>
            <div className="dots">
              {segs.map((_, k) => (
                <button key={k} className={"dot" + (k === i ? " cur" : "") + (checked[k] ? " done" : "")} onClick={() => setI(k)} />
              ))}
            </div>
          </div>
          <textarea
            rows={2}
            autoFocus
            value={typed[i] || ""}
            readOnly={!!checked[i]}
            placeholder="Gõ câu bạn nghe được…"
            onChange={(e) => setTyped({ ...typed, [i]: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!checked[i]) setChecked({ ...checked, [i]: true });
                else if (i + 1 < segs.length) {
                  setI(i + 1);
                  setTimeout(() => play(i + 1), 50);
                }
              }
              if (e.key === " " && e.ctrlKey) {
                e.preventDefault();
                play(i);
              }
            }}
            spellCheck={false}
          />
          {checked[i] && seg && (
            <div className="diff">
              {wordDiff(seg.t, typed[i] || "").words.map((w, k) => (
                <span key={k} className={w.ok ? "w ok" : "w bad"}>{w.w} </span>
              ))}
            </div>
          )}
          <div className="row">
            <button className="btn small" disabled={i === 0} onClick={() => setI(i - 1)}>‹ Câu trước</button>
            {checked[i] ? (
              <button className="btn small" onClick={() => { const c = { ...checked }; delete c[i]; setChecked(c); }}>Gõ lại</button>
            ) : (
              <button className="btn small primary" onClick={() => setChecked({ ...checked, [i]: true })}>Kiểm tra</button>
            )}
            <button className="btn small" disabled={i + 1 >= segs.length} onClick={() => (setI(i + 1), setTimeout(() => play(i + 1), 50))}>Câu sau ›</button>
          </div>
        </div>
      ) : (
        <Shadow segs={segs} i={i} setI={setI} play={play} hide={hide} setHide={setHide} root={root} />
      )}
    </div>
  );
}

function Shadow({ segs, i, setI, play, hide, setHide }: {
  segs: Seg[];
  i: number;
  setI: (k: number) => void;
  play: (k: number) => void;
  hide: boolean;
  setHide: (v: boolean) => void;
  root: string;
}) {
  const [rec, setRec] = useState(false);
  const [mine, setMine] = useState<Record<number, string>>({});
  const mr = useRef<MediaRecorder | null>(null);
  const [err, setErr] = useState("");

  const start = async () => {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const url = URL.createObjectURL(new Blob(chunks, { type: r.mimeType || "audio/webm" }));
        setMine((m) => ({ ...m, [i]: url }));
        new Audio(url).play().catch(() => {});
      };
      r.start();
      mr.current = r;
      setRec(true);
      // tu dung sau do dai cau goc + 1.5s
      const dur = (segs[i].e - segs[i].s + 1.5) * 1000;
      setTimeout(() => r.state === "recording" && stop(), Math.min(30000, dur));
    } catch (e: any) {
      setErr("Không dùng được micro: " + (e?.message || e) + (isTauri() ? " (kiểm tra quyền micro của Windows)" : ""));
    }
  };
  const stop = () => {
    mr.current?.stop();
    setRec(false);
  };
  const seg = segs[i];
  return (
    <div className="trp-dict">
      <div className="row" style={{ marginBottom: 6 }}>
        <b>Câu {i + 1}/{segs.length}</b>
        <label className="toggle small">
          <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> Ẩn chữ (luyện nghe thuần)
        </label>
      </div>
      <div className={"shadow-text" + (hide ? " hidden" : "")}>{seg.t}</div>
      <div className="row">
        <button className="btn" onClick={() => play(i)}>🔊 1. Nghe mẫu</button>
        {!rec ? (
          <button className="btn primary" onClick={start}>🎙 2. Nói theo (thu âm)</button>
        ) : (
          <button className="btn rec" onClick={stop}>⏺ Đang thu… bấm để dừng</button>
        )}
        {mine[i] && <button className="btn" onClick={() => new Audio(mine[i]).play()}>▶ 3. Nghe lại giọng mình</button>}
      </div>
      {err && <div className="err small">{err}</div>}
      <div className="row">
        <button className="btn small" disabled={i === 0} onClick={() => setI(i - 1)}>‹ Câu trước</button>
        <button className="btn small" disabled={i + 1 >= segs.length} onClick={() => (setI(i + 1), setTimeout(() => play(i + 1), 50))}>Câu sau ›</button>
        <span className="muted small">Mẹo: nghe mẫu → nói theo đúng nhịp → nghe lại so sánh, lặp 3 lần mỗi câu.</span>
      </div>
    </div>
  );
}
