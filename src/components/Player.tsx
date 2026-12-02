import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { fileUrl } from "../lib/data";
import { fmtTime } from "../lib/text";
import type { Track } from "../lib/types";
import TranscriptPanel from "./TranscriptPanel";

export interface PlayerApi {
  playList: (tracks: Track[], index: number, label?: string) => void;
  playClip: (rel: string | null | undefined) => void;
  current: Track | null;
  /** phat 1 doan [s, e] (giay, tinh theo file) roi tu dung */
  playSegment: (s: number, e: number) => void;
  seek: (t: number) => void;
  pause: () => void;
  getTime: () => number;
}

const Ctx = createContext<PlayerApi>({
  playList: () => {},
  playClip: () => {},
  current: null,
  playSegment: () => {},
  seek: () => {},
  pause: () => {},
  getTime: () => 0,
});
export const usePlayer = () => useContext(Ctx);

export function PlayerProvider({ root, children }: { root: string; children: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement>(new Audio());
  const clip = useRef<HTMLAudioElement>(new Audio());
  const [list, setList] = useState<Track[]>([]);
  const [idx, setIdx] = useState(-1);
  const [label, setLabel] = useState("");
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [rate, setRate] = useState(1);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [err, setErr] = useState("");
  const [showTr, setShowTr] = useState(false);
  const segLimit = useRef<number | null>(null);

  const cur = idx >= 0 ? list[idx] : null;
  const segStart = cur?.start ?? 0;
  const segEnd = cur?.end ?? null;

  // nap track
  useEffect(() => {
    if (!cur) return;
    const el = audio.current;
    const url = fileUrl(root, cur.src);
    setErr("");
    setA(null);
    setB(null);
    const startAt = cur.start ?? 0;
    const sameFile = el.dataset.src === url;
    if (!sameFile) {
      el.src = url;
      el.dataset.src = url;
    }
    const go = () => {
      try {
        el.currentTime = startAt;
      } catch {}
      el.playbackRate = rate;
      el.play().catch((e) => setErr(String(e?.message || e)));
    };
    if (sameFile && el.readyState >= 1) go();
    else el.addEventListener("loadedmetadata", go, { once: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, root]);

  useEffect(() => {
    const el = audio.current;
    const onTime = () => {
      const now = el.currentTime;
      setT(now);
      if (segLimit.current != null && now >= segLimit.current) {
        segLimit.current = null;
        el.pause();
        return;
      }
      if (a != null && b != null && now >= b) {
        el.currentTime = a;
        return;
      }
      if (segEnd != null && now >= segEnd) {
        if (repeat) el.currentTime = segStart;
        else next(true);
      }
    };
    const onMeta = () => setDur(el.duration);
    const onPlay = () => ((window as any).__nefPlaying = true, setPlaying(true));
    const onPause = () => ((window as any).__nefPlaying = false, setPlaying(false));
    const onEnd = () => (repeat ? ((el.currentTime = segStart), el.play()) : next(true));
    const onErr = () => setErr("Không phát được file này (file thiếu hoặc định dạng không hỗ trợ).");
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnd);
      el.removeEventListener("error", onErr);
    };
  });

  useEffect(() => {
    audio.current.playbackRate = rate;
  }, [rate]);

  // phim tat: Space = phat/dung, mui ten = tua 5s
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!cur) return;
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if (e.code === "ArrowLeft") seekRel(-5);
      else if (e.code === "ArrowRight") seekRel(5);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  function next(auto = false) {
    if (idx + 1 < list.length) setIdx(idx + 1);
    else if (auto) audio.current.pause();
  }
  function prev() {
    const el = audio.current;
    if (el.currentTime - segStart > 3 || idx === 0) el.currentTime = segStart;
    else setIdx(idx - 1);
  }
  function toggle() {
    const el = audio.current;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }
  function seekRel(d: number) {
    const el = audio.current;
    el.currentTime = Math.max(segStart, Math.min((segEnd ?? el.duration) || 0, el.currentTime + d));
  }
  function abClick() {
    const now = audio.current.currentTime;
    if (a == null) setA(now);
    else if (b == null && now > a) setB(now);
    else {
      setA(null);
      setB(null);
    }
  }

  const api = useMemo<PlayerApi>(
    () => ({
      playList: (tracks, index, lb) => {
        clip.current.pause();
        setList(tracks);
        setLabel(lb || "");
        if (tracks[index] === cur) {
          audio.current.currentTime = tracks[index].start ?? 0;
          audio.current.play().catch(() => {});
        }
        setIdx(index);
      },
      playClip: (rel) => {
        if (!rel) return;
        audio.current.pause();
        const c = clip.current;
        c.src = fileUrl(root, rel);
        c.playbackRate = rate;
        c.play().catch(() => {});
      },
      current: cur,
      playSegment: (s, e) => {
        const el = audio.current;
        clip.current.pause();
        el.currentTime = s;
        segLimit.current = e;
        el.play().catch(() => {});
      },
      seek: (x) => {
        segLimit.current = null;
        audio.current.currentTime = x;
      },
      pause: () => audio.current.pause(),
      getTime: () => audio.current.currentTime,
    }),
    [root, cur, rate]
  );

  const lo = segStart;
  const hi = segEnd ?? dur ?? 0;
  const pos = Math.max(0, t - lo);
  const len = Math.max(0.01, hi - lo);

  return (
    <Ctx.Provider value={api}>
      {children}
      {showTr && cur && <TranscriptPanel root={root} track={cur} time={t} onClose={() => setShowTr(false)} />}
      <div className={"player" + (cur ? "" : " player-empty")}>
        {cur ? (
          <>
            <div className="player-info">
              <div className="player-title">{cur.title}</div>
              <div className="player-sub">{label}{err ? <span className="err"> · {err}</span> : null}</div>
            </div>
            <div className="player-ctrl">
              <button className="icon" title="Bài trước" onClick={prev}>⏮</button>
              <button className="icon" title="Lùi 5 giây (←)" onClick={() => seekRel(-5)}>↺5</button>
              <button className="icon play" title="Phát / dừng (Space)" onClick={toggle}>{playing ? "⏸" : "▶"}</button>
              <button className="icon" title="Tới 5 giây (→)" onClick={() => seekRel(5)}>5↻</button>
              <button className="icon" title="Bài sau" onClick={() => next()}>⏭</button>
            </div>
            <div className="player-seek">
              <span>{fmtTime(pos)}</span>
              <div className="seekbar">
                <input
                  type="range"
                  min={0}
                  max={len}
                  step={0.1}
                  value={Math.min(pos, len)}
                  onChange={(e) => (audio.current.currentTime = lo + Number(e.target.value))}
                />
                {a != null && <i className="mark" style={{ left: `${((a - lo) / len) * 100}%` }} />}
                {b != null && <i className="mark" style={{ left: `${((b - lo) / len) * 100}%` }} />}
              </div>
              <span>{fmtTime(len)}</span>
            </div>
            <div className="player-opts">
              <button className={"chip" + (a != null ? " on" : "")} onClick={abClick} title="Bấm lần 1 đặt A, lần 2 đặt B, lần 3 xoá">
                {a == null ? "A–B" : b == null ? "đặt B" : "A–B ✕"}
              </button>
              <button className={"chip" + (repeat ? " on" : "")} onClick={() => setRepeat(!repeat)} title="Lặp lại bài này">
                🔁
              </button>
              <button className={"chip" + (showTr ? " on" : "")} onClick={() => setShowTr(!showTr)} title="Phụ đề · chép chính tả · nói đuổi">
                📝 Phụ đề
              </button>
              <select value={rate} onChange={(e) => setRate(Number(e.target.value))} title="Tốc độ">
                {[0.5, 0.6, 0.75, 0.85, 1, 1.1, 1.25, 1.5].map((r) => (
                  <option key={r} value={r}>{r}×</option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <div className="player-sub">Chọn một bài nghe để phát. Phím tắt: Space phát/dừng, ← → tua 5 giây.</div>
        )}
      </div>
    </Ctx.Provider>
  );
}
