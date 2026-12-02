import React, { useEffect, useMemo, useState } from "react";
import { store, usePersist } from "../lib/store";
import { kWords, SavedWord } from "../components/Translator";
import { speak } from "../lib/text";
import { lookup } from "../lib/dict";

// On tu theo phuong phap lap lai ngat quang (SM-2, giong Anki)
export interface Srs {
  due: number;
  ivl: number; // ngay
  ease: number;
  reps: number;
  lapses: number;
}
export const kSrs = "srs";
const DAY = 86400000;
const NEW_PER_DAY = 15;

export function dueCount(): number {
  const words = store.read<SavedWord[]>(kWords, []);
  const srs = store.read<Record<string, Srs>>(kSrs, {});
  const now = Date.now();
  const due = words.filter((w) => srs[w.id] && srs[w.id].due <= now).length;
  const fresh = Math.min(NEW_PER_DAY, words.filter((w) => !srs[w.id]).length);
  return due + fresh;
}

function schedule(s: Srs | undefined, grade: 0 | 1 | 2 | 3): Srs {
  const cur: Srs = s || { due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0 };
  let { ivl, ease, reps, lapses } = cur;
  if (grade === 0) {
    reps = 0;
    lapses++;
    ivl = 0;
    ease = Math.max(1.3, ease - 0.2);
    return { due: Date.now() + 10 * 60000, ivl, ease, reps, lapses }; // hoi lai sau 10 phut
  }
  if (reps === 0) ivl = grade === 1 ? 1 : grade === 2 ? 1 : 3;
  else if (reps === 1) ivl = grade === 1 ? 3 : grade === 2 ? 4 : 6;
  else ivl = Math.round(ivl * (grade === 1 ? 1.2 : grade === 2 ? ease : ease * 1.3));
  ease = Math.max(1.3, ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0));
  reps++;
  return { due: Date.now() + ivl * DAY, ivl, ease, reps, lapses };
}

const fmtIvl = (d: number) => (d < 1 ? "10 phút" : d < 30 ? `${d} ngày` : `${Math.round(d / 30)} tháng`);

export default function Review({ onBack }: { onBack: () => void }) {
  const [words] = usePersist<SavedWord[]>(kWords, []);
  const [srs, setSrs] = usePersist<Record<string, Srs>>(kSrs, {});
  const [dir, setDir] = usePersist<"en" | "vi">("srs.dir", "en");
  const [show, setShow] = useState(false);
  const [doneN, setDoneN] = useState(0);
  const [ipa, setIpa] = useState("");

  const queue = useMemo(() => {
    const now = Date.now();
    const due = words.filter((w) => srs[w.id] && srs[w.id].due <= now).sort((a, b) => srs[a.id].due - srs[b.id].due);
    const fresh = words.filter((w) => !srs[w.id]).slice(-NEW_PER_DAY).reverse();
    return [...due, ...fresh];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, doneN]);
  const card = queue[0];

  useEffect(() => {
    setShow(false);
    setIpa("");
    if (card) {
      if (card.ipa) setIpa(card.ipa);
      else if (card.en.split(" ").length <= 2) lookup(card.en.split(" ")[0]).then((r) => r?.ipa && setIpa(r.ipa));
      if (dir === "en") speak(card.en);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, dir]);

  const grade = (g: 0 | 1 | 2 | 3) => {
    if (!card) return;
    setSrs({ ...srs, [card.id]: schedule(srs[card.id], g) });
    setDoneN((n) => n + 1);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.code === "Space") (e.preventDefault(), setShow(true));
      if (show && ["1", "2", "3", "4"].includes(e.key)) grade((+e.key - 1) as 0 | 1 | 2 | 3);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const learned = words.filter((w) => srs[w.id]?.reps >= 3).length;
  const preview = (g: 0 | 1 | 2 | 3) => (card ? fmtIvl(schedule(srs[card.id], g).ivl) : "");

  return (
    <div className="level">
      <header className="level-head">
        <button className="btn ghost" onClick={onBack}>← Quay lại</button>
        <div className="lh-title">
          <h1>🧠 Ôn từ vựng</h1>
          <div className="muted small">
            {words.length} từ trong sổ · {learned} từ đã thuộc · hôm nay đã ôn {doneN}
          </div>
        </div>
        <span style={{ flex: 1 }} />
        <select value={dir} onChange={(e) => setDir(e.target.value as any)}>
          <option value="en">Thấy tiếng Anh → nhớ nghĩa</option>
          <option value="vi">Thấy nghĩa → nhớ tiếng Anh</option>
        </select>
      </header>
      <div className="level-body review">
        {!words.length ? (
          <div className="empty">Sổ từ đang trống. Bôi đen từ trong sách rồi bấm ⭐ Lưu từ để có thẻ ôn.</div>
        ) : !card ? (
          <div className="empty">
            <p style={{ fontSize: "1.3rem" }}>🎉 Đã ôn xong hôm nay!</p>
            <p className="muted">Quay lại vào ngày mai — app sẽ hỏi lại đúng những từ sắp quên.</p>
          </div>
        ) : (
          <div className="flash">
            <div className="muted small">Còn {queue.length} thẻ · {srs[card.id] ? "đang ôn" : "từ mới"}</div>
            <div className="fc-front">
              {dir === "en" ? (
                <>
                  <div className="fc-en">{card.en}</div>
                  {ipa && <div className="fc-ipa">{ipa}</div>}
                </>
              ) : (
                <div className="fc-en">{card.vi}</div>
              )}
              <button className="icon" onClick={() => speak(card.en)} title="Nghe">🔊</button>
            </div>
            {show ? (
              <>
                <div className="fc-back">
                  {dir === "en" ? (
                    <div className="fc-vi">{card.vi}</div>
                  ) : (
                    <>
                      <div className="fc-en">{card.en}</div>
                      {ipa && <div className="fc-ipa">{ipa}</div>}
                    </>
                  )}
                  {card.where && <div className="muted small">Gặp ở: {card.where}</div>}
                </div>
                <div className="grades">
                  <button className="g0" onClick={() => grade(0)}>Quên<small>{preview(0)} · phím 1</small></button>
                  <button className="g1" onClick={() => grade(1)}>Khó<small>{preview(1)} · phím 2</small></button>
                  <button className="g2" onClick={() => grade(2)}>Nhớ<small>{preview(2)} · phím 3</small></button>
                  <button className="g3" onClick={() => grade(3)}>Dễ<small>{preview(3)} · phím 4</small></button>
                </div>
              </>
            ) : (
              <button className="btn primary big" onClick={() => setShow(true)}>Xem đáp án (Space)</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
