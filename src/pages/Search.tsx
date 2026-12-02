import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Library } from "../lib/types";
import { loadJson } from "../lib/data";

interface PageText {
  level: string;
  levelName: string;
  role: string;
  label: string;
  page: number;
  text: string;
  low: string;
}

let indexCache: { root: string; pages: PageText[] } | null = null;

const ROLE_LABEL: Record<string, string> = {
  sb: "Student's Book",
  wb: "Workbook",
  wbkey: "Workbook Key",
  tb: "Teacher's Book",
  tests: "Test Booklet",
};

export default function Search({ root, lib, onBack, onOpen }: {
  root: string;
  lib: Library;
  onBack: () => void;
  onOpen: (level: string, role: string, page: number) => void;
}) {
  const [pages, setPages] = useState<PageText[] | null>(indexCache?.root === root ? indexCache.pages : null);
  const [progress, setProgress] = useState("");
  const [q, setQ] = useState("");
  const [lv, setLv] = useState("all");
  const [role, setRole] = useState("all");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    if (pages) return;
    let alive = true;
    (async () => {
      const out: PageText[] = [];
      const books = lib.levels.flatMap((l) => l.books.filter((b) => b.ocr).map((b) => ({ l, b })));
      let i = 0;
      for (const { l, b } of books) {
        i++;
        setProgress(`Đang nạp chữ của ${i}/${books.length} cuốn…`);
        const j = await loadJson<{ pages: Record<string, [number, number, number, number, string][]> }>(root, b.ocr!);
        if (!j) continue;
        for (const [p, ws] of Object.entries(j.pages)) {
          const sorted = [...ws].sort((a, c) => Math.round(a[1] * 120) - Math.round(c[1] * 120) || a[0] - c[0]);
          const text = sorted.map((w) => w[4]).join(" ");
          out.push({ level: l.id, levelName: l.name, role: b.role, label: ROLE_LABEL[b.role] || b.label, page: +p, text, low: text.toLowerCase() });
        }
      }
      if (!alive) return;
      indexCache = { root, pages: out };
      setPages(out);
      setProgress("");
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase().replace(/\s+/g, " ");
    if (!pages || term.length < 2) return [];
    const out: (PageText & { snip: [string, string, string]; n: number })[] = [];
    for (const pg of pages) {
      if (lv !== "all" && pg.level !== lv) continue;
      if (role !== "all" && pg.role !== role) continue;
      const idx = pg.low.indexOf(term);
      if (idx < 0) continue;
      let n = 0;
      for (let k = idx; k >= 0; k = pg.low.indexOf(term, k + 1)) n++;
      const a = Math.max(0, idx - 70);
      out.push({ ...pg, n, snip: [(a > 0 ? "…" : "") + pg.text.slice(a, idx), pg.text.slice(idx, idx + term.length), pg.text.slice(idx + term.length, idx + term.length + 90) + "…"] });
      if (out.length >= 400) break;
    }
    return out;
  }, [q, pages, lv, role]);

  return (
    <div className="level">
      <header className="level-head">
        <button className="btn ghost" onClick={onBack}>← Quay lại</button>
        <div className="lh-title">
          <h1>🔍 Tìm trong sách</h1>
          <div className="muted small">Tìm từ / cụm từ trong toàn bộ sách của 6 cấp (sách scan dùng chữ nhận dạng tự động nên có thể sót)</div>
        </div>
      </header>
      <div className="level-body scroll pad">
        <div className="row">
          <input ref={input} className="search big" placeholder='Ví dụ: used to, present perfect, phrasal verbs…' value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={lv} onChange={(e) => setLv(e.target.value)}>
            <option value="all">Tất cả cấp độ</option>
            {lib.levels.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="all">Tất cả sách</option>
            {Object.entries(ROLE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        {progress && <p className="muted">{progress}</p>}
        {pages && q.trim().length >= 2 && <p className="muted small">{results.length >= 400 ? "400+" : results.length} trang có kết quả</p>}
        <div className="results">
          {results.map((r, i) => (
            <button key={i} className="result" onClick={() => onOpen(r.level, r.role, r.page)}>
              <div className="r-head">
                <b>{r.levelName}</b> · {r.label} · trang {r.page}
                {r.n > 1 && <span className="badge">{r.n} lần</span>}
              </div>
              <div className="r-snip">
                {r.snip[0]}
                <mark>{r.snip[1]}</mark>
                {r.snip[2]}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
