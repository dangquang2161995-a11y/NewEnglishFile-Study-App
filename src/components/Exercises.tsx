import React, { useEffect, useMemo, useState } from "react";
import type {
  DictationSet,
  GrammarSet,
  MultichoiceSet,
  PronounceSound,
  VocabSet,
  WordbuildSet,
  WordsSet,
} from "../lib/types";
import { same, speak, splitBrackets, wordDiff } from "../lib/text";
import { saveScore } from "../lib/store";
import { usePlayer } from "./Player";

type Mode = "doing" | "checked";

function ScoreBar({ right, total, onCheck, onReset, onReveal, mode }: {
  right: number;
  total: number;
  mode: Mode;
  onCheck: () => void;
  onReset: () => void;
  onReveal?: () => void;
}) {
  return (
    <div className="ex-actions">
      {mode === "doing" ? (
        <button className="btn primary" onClick={onCheck}>Chấm điểm</button>
      ) : (
        <>
          <span className={"score " + (right === total ? "good" : right / Math.max(total, 1) >= 0.6 ? "ok" : "bad")}>
            {right}/{total} đúng
          </span>
          {onReveal && <button className="btn" onClick={onReveal}>Xem đáp án</button>}
          <button className="btn" onClick={onReset}>Làm lại</button>
        </>
      )}
    </div>
  );
}

function SpeakBtn({ audio, text }: { audio?: string | null; text: string }) {
  const { playClip } = usePlayer();
  return (
    <button
      className="icon small"
      title={audio ? "Nghe" : "Nghe (giọng máy đọc)"}
      onClick={() => (audio ? playClip(audio) : speak(text))}
    >
      {audio ? "🔊" : "🗣"}
    </button>
  );
}

/** Cau co nhieu cho trong dang [..] */
function BracketLine({ text, values, setValue, mode, reveal }: {
  text: string;
  values: string[];
  setValue: (i: number, v: string) => void;
  mode: Mode;
  reveal: boolean;
}) {
  const parts = splitBrackets(text);
  let g = -1;
  return (
    <span className="bline">
      {parts.map((p, i) => {
        if (i % 2 === 0) return <span key={i}>{p}</span>;
        g++;
        const gi = g;
        const ok = same(values[gi] || "", p);
        const cls = mode === "checked" ? (ok ? "gap ok" : "gap bad") : "gap";
        return (
          <span key={i} className="gapwrap">
            <input
              className={cls}
              style={{ width: Math.max(4, p.length + 2) + "ch" }}
              value={reveal && !ok ? p : values[gi] || ""}
              readOnly={mode === "checked"}
              onChange={(e) => setValue(gi, e.target.value)}
              spellCheck={false}
            />
            {mode === "checked" && !ok && !reveal && <span className="ans">{p}</span>}
          </span>
        );
      })}
    </span>
  );
}

function countGaps(s: string) {
  return (s.match(/\[[^\]]*\]/g) || []).length;
}
function gapAnswers(s: string) {
  return splitBrackets(s).filter((_, i) => i % 2 === 1);
}

// ---------------------------------------------------------------- Ngu phap
export function GrammarEx({ set, level, exKey }: { set: GrammarSet; level: string; exKey: string }) {
  const [choice, setChoice] = useState<Record<number, number>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<Mode>("doing");
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    setChoice({});
    setTyped({});
    setMode("doing");
    setReveal(false);
  }, [set]);

  const result = useMemo(() => {
    let right = 0,
      total = 0;
    set.questions.forEach((q, qi) => {
      if (q.kind === "mc") {
        total++;
        if (choice[qi] === q.correct) right++;
      } else {
        const ans = gapAnswers(q.answer);
        total++;
        if (ans.every((a, gi) => same(typed[`${qi}.${gi}`] || "", a))) right++;
      }
    });
    return { right, total };
  }, [choice, typed, set]);

  const check = () => {
    setMode("checked");
    saveScore(level, exKey, result.right, result.total);
  };

  return (
    <div className="ex">
      <ol className="qlist">
        {set.questions.map((q, qi) => (
          <li key={qi}>
            {q.kind === "mc" ? (
              <div>
                <div className="qtext">{renderDialog(q.text)}</div>
                <div className="opts">
                  {q.options.map((o, oi) => {
                    let cls = "opt";
                    if (choice[qi] === oi) cls += " sel";
                    if (mode === "checked") {
                      if (oi === q.correct) cls += " ok";
                      else if (choice[qi] === oi) cls += " bad";
                    }
                    return (
                      <button key={oi} className={cls} disabled={mode === "checked"} onClick={() => setChoice({ ...choice, [qi]: oi })}>
                        {o}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div>
                <div className="qtext">
                  {q.text}
                  {q.keyword && <span className="kw">{q.keyword}</span>}
                </div>
                <div className="qans">
                  <BracketLine
                    text={q.answer}
                    values={gapAnswers(q.answer).map((_, gi) => typed[`${qi}.${gi}`] || "")}
                    setValue={(gi, v) => setTyped({ ...typed, [`${qi}.${gi}`]: v })}
                    mode={mode}
                    reveal={reveal}
                  />
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
      <ScoreBar {...result} mode={mode} onCheck={check} onReset={() => { setChoice({}); setTyped({}); setMode("doing"); setReveal(false); }} onReveal={set.questions.some((q) => q.kind === "transform") ? () => setReveal(true) : undefined} />
    </div>
  );
}

function renderDialog(t: string) {
  // [A]...[B]... -> hai dong hoi thoai; [gap] -> ___
  const s = t.replace(/\[gap\]/gi, "_____");
  if (!/\[A\]/.test(s)) return s;
  const parts = s.split(/\[(A|B)\]/).filter((x) => x !== "");
  const out: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    out.push(
      <div key={i}>
        <b>{parts[i]}:</b> {parts[i + 1]}
      </div>
    );
  }
  return <div>{out}</div>;
}

// ---------------------------------------------------------------- Tu vung
export function VocabEx({ set, level, exKey }: { set: VocabSet; level: string; exKey: string }) {
  const [vals, setVals] = useState<Record<number, string>>({});
  const [mode, setMode] = useState<Mode>("doing");
  const [reveal, setReveal] = useState(false);
  const [study, setStudy] = useState(false);
  useEffect(() => {
    setVals({});
    setMode("doing");
    setReveal(false);
  }, [set]);
  const right = set.items.filter((it, i) => same(vals[i] || "", it.answer)).length;
  return (
    <div className="ex">
      <div className="ex-tools">
        <label className="toggle">
          <input type="checkbox" checked={study} onChange={(e) => setStudy(e.target.checked)} /> Chế độ học (hiện sẵn đáp án)
        </label>
      </div>
      <ol className="qlist">
        {set.items.map((it, i) => {
          const ok = same(vals[i] || "", it.answer);
          const full = it.before + it.answer + it.after;
          return (
            <li key={i} className="vrow">
              <SpeakBtn audio={it.audio} text={full} />
              <span>{it.before}</span>
              {study ? (
                <b className="hl">{it.answer}</b>
              ) : (
                <span className="gapwrap">
                  <input
                    className={"gap" + (mode === "checked" ? (ok ? " ok" : " bad") : "")}
                    style={{ width: Math.max(5, it.answer.length + 2) + "ch" }}
                    value={reveal && !ok ? it.answer : vals[i] || ""}
                    readOnly={mode === "checked"}
                    onChange={(e) => setVals({ ...vals, [i]: e.target.value })}
                    spellCheck={false}
                  />
                  {mode === "checked" && !ok && !reveal && <span className="ans">{it.answer}</span>}
                </span>
              )}
              <span>{it.after}</span>
            </li>
          );
        })}
      </ol>
      {!study && (
        <ScoreBar right={right} total={set.items.length} mode={mode} onCheck={() => { setMode("checked"); saveScore(level, exKey, right, set.items.length); }} onReset={() => { setVals({}); setMode("doing"); setReveal(false); }} onReveal={() => setReveal(true)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Cau co cho trong [..] (Words & Phrases, Word building)
export function BracketEx({ lines, level, exKey, audios }: { lines: string[]; level: string; exKey: string; audios?: (string | null)[] }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<Mode>("doing");
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    setVals({});
    setMode("doing");
    setReveal(false);
  }, [lines]);
  let right = 0,
    total = 0;
  lines.forEach((l, li) =>
    gapAnswers(l).forEach((a, gi) => {
      total++;
      if (same(vals[`${li}.${gi}`] || "", a)) right++;
    })
  );
  return (
    <div className="ex">
      <ol className="qlist">
        {lines.map((l, li) => (
          <li key={li} className="vrow">
            {audios && <SpeakBtn audio={audios[li]} text={l} />}
            <BracketLine
              text={l}
              values={gapAnswers(l).map((_, gi) => vals[`${li}.${gi}`] || "")}
              setValue={(gi, v) => setVals({ ...vals, [`${li}.${gi}`]: v })}
              mode={mode}
              reveal={reveal}
            />
          </li>
        ))}
      </ol>
      <ScoreBar right={right} total={total} mode={mode} onCheck={() => { setMode("checked"); saveScore(level, exKey, right, total); }} onReset={() => { setVals({}); setMode("doing"); setReveal(false); }} onReveal={() => setReveal(true)} />
    </div>
  );
}

export function WordsEx({ set, level, exKey }: { set: WordsSet; level: string; exKey: string }) {
  const lines = useMemo(() => set.sentences.map((s) => s.text), [set]);
  return <BracketEx lines={lines} audios={set.sentences.map((s) => s.audio)} level={level} exKey={exKey} />;
}

export function WordbuildEx({ set, level, exKey }: { set: WordbuildSet; level: string; exKey: string }) {
  return <BracketEx lines={set.sentences} level={level} exKey={exKey} />;
}

// ---------------------------------------------------------------- Chep chinh ta
export function DictationEx({ set, level, exKey }: { set: DictationSet; level: string; exKey: string }) {
  const { playClip } = usePlayer();
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  useEffect(() => {
    setI(0);
    setTyped({});
    setChecked({});
  }, [set]);
  const s = set.sentences[i];
  const diff = checked[i] ? wordDiff(s.text, typed[i] || "") : null;
  const allDone = set.sentences.every((_, k) => checked[k]);
  useEffect(() => {
    if (allDone && set.sentences.length) {
      let r = 0,
        t = 0;
      set.sentences.forEach((x, k) => {
        const d = wordDiff(x.text, typed[k] || "");
        r += d.right;
        t += d.total;
      });
      saveScore(level, exKey, r, t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDone]);

  return (
    <div className="ex dict">
      <div className="dict-head">
        {set.full && <button className="btn" onClick={() => playClip(set.full)}>▶ Nghe cả bài</button>}
        <span className="muted">Câu {i + 1}/{set.sentences.length}</span>
        <div className="dots">
          {set.sentences.map((_, k) => (
            <button key={k} className={"dot" + (k === i ? " cur" : "") + (checked[k] ? " done" : "")} onClick={() => setI(k)} />
          ))}
        </div>
      </div>
      <div className="dict-body">
        <button className="btn big" onClick={() => (s.audio ? playClip(s.audio) : speak(s.text))}>
          {s.audio ? "🔊 Nghe câu này" : "🗣 Nghe (giọng máy)"}
        </button>
        <textarea
          rows={3}
          placeholder="Gõ những gì bạn nghe được… (Enter để chấm, Ctrl+Space để nghe lại)"
          value={typed[i] || ""}
          readOnly={!!checked[i]}
          onChange={(e) => setTyped({ ...typed, [i]: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (!checked[i]) setChecked({ ...checked, [i]: true });
              else if (i + 1 < set.sentences.length) setI(i + 1);
            }
            if (e.key === " " && e.ctrlKey) {
              e.preventDefault();
              s.audio ? playClip(s.audio) : speak(s.text);
            }
          }}
          spellCheck={false}
          autoFocus
        />
        {diff && (
          <div className="diff">
            {diff.words.map((w, k) => (
              <span key={k} className={w.ok ? "w ok" : "w bad"}>{w.w} </span>
            ))}
            <span className="muted"> — {diff.right}/{diff.total} từ đúng</span>
          </div>
        )}
        <div className="ex-actions">
          <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>‹ Câu trước</button>
          {!checked[i] ? (
            <button className="btn primary" onClick={() => setChecked({ ...checked, [i]: true })}>Kiểm tra</button>
          ) : (
            <button className="btn" onClick={() => { const c = { ...checked }; delete c[i]; setChecked(c); }}>Gõ lại</button>
          )}
          <button className="btn" disabled={i + 1 >= set.sentences.length} onClick={() => setI(i + 1)}>Câu sau ›</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Trac nghiem doan van
export function MultichoiceEx({ set, level, exKey }: { set: MultichoiceSet; level: string; exKey: string }) {
  const [sel, setSel] = useState<Record<number, number>>({});
  const [mode, setMode] = useState<Mode>("doing");
  useEffect(() => {
    setSel({});
    setMode("doing");
  }, [set]);
  const right = set.gaps.filter((g, i) => sel[i] === g.correct).length;
  return (
    <div className="ex">
      <h3 className="ex-title">{set.title}</h3>
      <p className="cloze">
        {set.segments.map((seg, i) => (
          <React.Fragment key={i}>
            {seg}
            {i < set.gaps.length && (
              <select
                className={"clz" + (mode === "checked" ? (sel[i] === set.gaps[i].correct ? " ok" : " bad") : "")}
                value={sel[i] ?? -1}
                disabled={mode === "checked"}
                onChange={(e) => setSel({ ...sel, [i]: Number(e.target.value) })}
              >
                <option value={-1}>({i + 1}) …</option>
                {set.gaps[i].options.map((o, oi) => (
                  <option key={oi} value={oi}>{o}</option>
                ))}
              </select>
            )}
            {mode === "checked" && i < set.gaps.length && sel[i] !== set.gaps[i].correct && (
              <span className="ans">{set.gaps[i].options[set.gaps[i].correct]}</span>
            )}
          </React.Fragment>
        ))}
      </p>
      <ScoreBar right={right} total={set.gaps.length} mode={mode} onCheck={() => { setMode("checked"); saveScore(level, exKey, right, set.gaps.length); }} onReset={() => { setSel({}); setMode("doing"); }} />
    </div>
  );
}

// ---------------------------------------------------------------- Phat am
export function PronounceEx({ sounds }: { sounds: PronounceSound[] }) {
  const { playClip } = usePlayer();
  const [q, setQ] = useState("");
  const list = q
    ? sounds
        .map((s) => ({ ...s, words: s.words.filter((w) => w.plain.toLowerCase().includes(q.toLowerCase())) }))
        .filter((s) => s.words.length)
    : sounds;
  return (
    <div className="ex">
      <div className="ex-tools">
        <input className="search" placeholder="Tìm từ…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted">Bấm vào từ để nghe phát âm chuẩn.</span>
      </div>
      <div className="sounds">
        {list.map((s, i) => (
          <div key={i} className="sound">
            <div className="sound-h">
              <b>{s.label?.replace(/[\[\]]/g, "")}</b>
              {s.ipa && <span className="ipa">{s.ipa.replace(/[\[\]]/g, "")}</span>}
            </div>
            <div className="sound-w">
              {s.words.map((w, k) => (
                <button key={k} className="word" onClick={() => (w.audio ? playClip(w.audio) : speak(w.plain))}>
                  {renderHi(w.text)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function renderHi(t: string) {
  return splitBrackets(t).map((p, i) => (i % 2 ? <u key={i}>{p}</u> : <span key={i}>{p}</span>));
}
