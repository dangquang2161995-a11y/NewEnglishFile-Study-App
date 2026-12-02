import React, { useEffect, useMemo, useState } from "react";
import type { Exercises, Level } from "../lib/types";
import { loadExercises } from "../lib/data";
import { kScore, Score, usePersist } from "../lib/store";
import { setTranslateContext } from "../components/Translator";
import {
  DictationEx,
  GrammarEx,
  MultichoiceEx,
  PronounceEx,
  VocabEx,
  WordbuildEx,
  WordsEx,
} from "../components/Exercises";

export interface ExSel {
  type: "grammar" | "vocab" | "words" | "dictation" | "multichoice" | "wordbuild" | "pronounce";
  index: number;
}

export const EX_LABEL: Record<ExSel["type"], string> = {
  grammar: "Ngữ pháp",
  vocab: "Từ vựng",
  words: "Words & Phrases",
  dictation: "Chép chính tả",
  multichoice: "Trắc nghiệm đọc hiểu",
  wordbuild: "Cấu tạo từ",
  pronounce: "Phát âm",
};

export function useExercises(root: string, level: Level) {
  const [ex, setEx] = useState<Exercises | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setEx(null);
    setErr("");
    if (!level.exercises) return;
    loadExercises(root, level.exercises).then(setEx).catch((e) => setErr(String(e?.message || e)));
  }, [root, level]);
  return { ex, err };
}

export function exTitle(ex: Exercises, s: ExSel): string {
  switch (s.type) {
    case "grammar":
      return `Ngữ pháp – File ${ex.grammar[s.index]?.file}`;
    case "vocab":
      return `Từ vựng – ${ex.vocab[s.index]?.title || "Bài " + (s.index + 1)}`;
    case "words":
      return `Words & Phrases – ${ex.words[s.index]?.lesson}`;
    case "dictation":
      return `Chép chính tả – File ${ex.dictation[s.index]?.file}: ${ex.dictation[s.index]?.title || ""}`;
    case "multichoice":
      return `Đọc hiểu – File ${ex.multichoice[s.index]?.file}: ${ex.multichoice[s.index]?.title || ""}`;
    case "wordbuild":
      return `Cấu tạo từ – File ${ex.wordbuild[s.index]?.file}`;
    case "pronounce":
      return "Bảng phát âm";
  }
}

export const exKey = (s: ExSel) => `${s.type}.${s.index}`;

export function ExerciseBody({ ex, sel, level }: { ex: Exercises; sel: ExSel; level: string }) {
  const k = exKey(sel);
  switch (sel.type) {
    case "grammar":
      return <GrammarEx set={ex.grammar[sel.index]} level={level} exKey={k} />;
    case "vocab":
      return <VocabEx set={ex.vocab[sel.index]} level={level} exKey={k} />;
    case "words":
      return <WordsEx set={ex.words[sel.index]} level={level} exKey={k} />;
    case "dictation":
      return <DictationEx set={ex.dictation[sel.index]} level={level} exKey={k} />;
    case "multichoice":
      return <MultichoiceEx set={ex.multichoice[sel.index]} level={level} exKey={k} />;
    case "wordbuild":
      return <WordbuildEx set={ex.wordbuild[sel.index]} level={level} exKey={k} />;
    case "pronounce":
      return <PronounceEx sounds={ex.pronounce} />;
  }
}

export default function Practice({ root, level, sel, setSel }: {
  root: string;
  level: Level;
  sel: ExSel | null;
  setSel: (s: ExSel | null) => void;
}) {
  const { ex, err } = useExercises(root, level);
  const [scores] = usePersist<Record<string, Score>>(kScore(level.id), {});

  const groups = useMemo(() => {
    if (!ex) return [];
    const g: { type: ExSel["type"]; items: { label: string; index: number }[] }[] = [];
    const add = (type: ExSel["type"], items: { label: string; index: number }[]) => items.length && g.push({ type, items });
    add("dictation", ex.dictation.map((d, i) => ({ label: `File ${d.file}: ${d.title || ""}`, index: i })));
    add("grammar", ex.grammar.map((d, i) => ({ label: `File ${d.file}`, index: i })));
    add("words", ex.words.map((d, i) => ({ label: d.lesson, index: i })));
    add("vocab", ex.vocab.map((d, i) => ({ label: d.title || `Bài ${i + 1}`, index: i })));
    add("multichoice", ex.multichoice.map((d, i) => ({ label: `File ${d.file}: ${d.title}`, index: i })));
    add("wordbuild", ex.wordbuild.map((d, i) => ({ label: `File ${d.file}`, index: i })));
    if (ex.pronounce.length) add("pronounce", [{ label: "Bảng âm & từ", index: 0 }]);
    return g;
  }, [ex]);

  useEffect(() => {
    if (ex && sel) setTranslateContext(`${level.name} · ${exTitle(ex, sel)}`);
  }, [ex, sel, level.name]);

  if (!level.exercises) return <div className="empty">Cấp độ này chưa có dữ liệu bài tập CD-ROM.</div>;
  if (err) return <div className="empty">{err}</div>;
  if (!ex) return <div className="empty">Đang tải bài tập…</div>;

  return (
    <div className="split">
      <aside className="side">
        {groups.map((g) => (
          <div key={g.type} className="side-group">
            <div className="side-h">{EX_LABEL[g.type]}</div>
            {g.items.map((it) => {
              const s = scores[`${g.type}.${it.index}`];
              const active = sel?.type === g.type && sel.index === it.index;
              return (
                <button key={it.index} className={"side-item" + (active ? " active" : "")} onClick={() => setSel({ type: g.type, index: it.index })}>
                  <span className="ellipsis">{it.label}</span>
                  {s && <span className={"badge " + (s.right === s.total ? "good" : "")}>{s.right}/{s.total}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </aside>
      <section className="main-pane scroll">
        {sel ? (
          <>
            <h2 className="pane-title">{exTitle(ex, sel)}</h2>
            <ExerciseBody ex={ex} sel={sel} level={level.id} />
          </>
        ) : (
          <div className="empty">
            <p>Chọn một bài ở cột bên trái.</p>
            <p className="muted">Bài tập lấy từ CD-ROM đi kèm sách. Điểm cao nhất của mỗi bài được lưu lại.</p>
          </div>
        )}
      </section>
    </div>
  );
}
