import React, { useEffect, useMemo, useState } from "react";
import type { Book, Level, TestItem, Track } from "../lib/types";
import PdfView from "../components/PdfView";
import { usePlayer } from "../components/Player";
import { kDone, kFilePage, kLast, kPage, kScore, Score, store, usePersist } from "../lib/store";
import { openExternal } from "../lib/data";
import Practice, { ExSel, EX_LABEL, ExerciseBody, exKey, exTitle, useExercises } from "./Practice";

type Tab = "files" | "books" | "listen" | "practice" | "tests";

const ROLE_ORDER = ["sb", "wb", "wbkey", "tb", "tests", "level", "extra"];
const ROLE_SHORT: Record<string, string> = {
  sb: "Student's Book",
  wb: "Workbook",
  wbkey: "WB Key",
  tb: "Teacher's Book",
  tests: "Test Booklet",
  level: "Level Tests",
  extra: "Tài liệu thêm",
};

export function fileOfTrack(t: Track): number | null {
  if (!t.id) return null;
  return parseInt(t.id.split(".")[0]);
}

export default function LevelView({ root, level, initialFile, onBack }: {
  root: string;
  level: Level;
  initialFile?: number | null;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<Tab>(initialFile ? "files" : "files");
  const [file, setFile] = useState<number | null>(initialFile ?? null);
  const [exSel, setExSel] = useState<ExSel | null>(null);
  const [done] = usePersist<Record<string, boolean>>(kDone(level.id), {});
  const nDone = Array.from({ length: level.fileCount }, (_, i) => done[`file-${i + 1}`]).filter(Boolean).length;

  useEffect(() => {
    if (file) store.write(kLast, { level: level.id, file });
  }, [file, level.id]);

  const tabs: [Tab, string][] = [
    ["files", "Bài học theo File"],
    ["books", "Sách"],
    ["listen", "Nghe"],
    ["practice", "Luyện tập"],
    ["tests", "Đề kiểm tra"],
  ];

  return (
    <div className="level">
      <header className="level-head">
        <button className="btn ghost" onClick={onBack}>← Cấp độ</button>
        <div>
          <h1>{level.name} <span className="cefr">{level.cefr}</span></h1>
          <div className="muted">{nDone}/{level.fileCount} File đã học xong</div>
        </div>
        <nav className="tabs">
          {tabs.map(([id, label]) => (
            <button key={id} className={"tab" + (tab === id ? " on" : "")} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
      </header>
      <div className="level-body">
        {tab === "files" && (
          file ? (
            <FileView root={root} level={level} file={file} setFile={setFile} openEx={(s) => { setExSel(s); setTab("practice"); }} />
          ) : (
            <FileGrid level={level} done={done} onOpen={setFile} />
          )
        )}
        {tab === "books" && <BooksTab root={root} level={level} />}
        {tab === "listen" && <ListenTab level={level} />}
        {tab === "practice" && <Practice root={root} level={level} sel={exSel} setSel={setExSel} />}
        {tab === "tests" && <TestsTab root={root} level={level} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- luoi File
function FileGrid({ level, done, onOpen }: { level: Level; done: Record<string, boolean>; onOpen: (n: number) => void }) {
  const counts = useMemo(() => {
    const c: Record<number, number> = {};
    level.classAudio.forEach((t) => {
      const f = fileOfTrack(t);
      if (f) c[f] = (c[f] || 0) + 1;
    });
    return c;
  }, [level]);
  return (
    <div className="scroll pad">
      <div className="filegrid">
        {Array.from({ length: level.fileCount }, (_, i) => i + 1).map((n) => (
          <button key={n} className={"filecard" + (done[`file-${n}`] ? " done" : "")} onClick={() => onOpen(n)}>
            <div className="fc-num">File {n}</div>
            <div className="fc-sub">
              {counts[n] ? `${counts[n]} bài nghe` : "Sách · bài tập · đề"}
            </div>
            {done[`file-${n}`] && <div className="fc-done">✓ Đã học</div>}
          </button>
        ))}
      </div>
      <p className="muted note">
        Mỗi File gồm các bài A, B, C (và Practical English / Revise & Check). Mở một File để xem sách, nghe audio, làm bài tập và đề của File đó.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- 1 File
function FileView({ root, level, file, setFile, openEx }: {
  root: string;
  level: Level;
  file: number;
  setFile: (n: number | null) => void;
  openEx: (s: ExSel) => void;
}) {
  const { playList, current } = usePlayer();
  const books = sortBooks(level.books);
  const [role, setRole] = usePersist<string>(`role.${level.id}`, books[0]?.role || "sb");
  const book = books.find((b) => b.role === role) || books[0];
  const [filePages, setFilePages] = usePersist<Record<string, number>>(kFilePage(level.id, book?.role || "x"), {});
  const [page, setPage] = usePersist<number>(kPage(level.id, book?.role || "x"), 1);
  const [done, setDone] = usePersist<Record<string, boolean>>(kDone(level.id), {});
  const [scores] = usePersist<Record<string, Score>>(kScore(level.id), {});
  const { ex } = useExercises(root, level);
  const [testDoc, setTestDoc] = useState<TestItem | null>(null);
  const [inlineEx, setInlineEx] = useState<ExSel | null>(null);

  // nhay toi trang dau File khi doi File / doi sach
  useEffect(() => {
    const p = filePages[String(file)];
    if (p) setPage(p);
    setTestDoc(null);
    setInlineEx(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, book?.role]);

  const tracks = level.classAudio.filter((t) => fileOfTrack(t) === file);
  const unmapped = level.classAudio.length > 0 && level.classAudio.every((t) => !t.id);

  const exItems: { sel: ExSel; label: string }[] = [];
  if (ex) {
    ex.grammar.forEach((g, i) => g.file === file && exItems.push({ sel: { type: "grammar", index: i }, label: EX_LABEL.grammar }));
    ex.dictation.forEach((g, i) => g.file === file && exItems.push({ sel: { type: "dictation", index: i }, label: `${EX_LABEL.dictation}: ${g.title || ""}` }));
    ex.words.forEach((g, i) => parseInt(g.lesson) === file && exItems.push({ sel: { type: "words", index: i }, label: `Words & Phrases ${g.lesson}` }));
    ex.multichoice.forEach((g, i) => g.file === file && exItems.push({ sel: { type: "multichoice", index: i }, label: `${EX_LABEL.multichoice}: ${g.title}` }));
    ex.wordbuild.forEach((g, i) => g.file === file && exItems.push({ sel: { type: "wordbuild", index: i }, label: EX_LABEL.wordbuild }));
  }
  const testItems: TestItem[] = [];
  level.tests?.groups.forEach((g) => {
    if (["quick", "file", "scripts"].includes(g.id)) g.items.forEach((it) => it.file === file && testItems.push(it));
  });

  const isDone = !!done[`file-${file}`];

  return (
    <div className="split wide-left">
      <section className="main-pane">
        {inlineEx && ex ? (
          <div className="scroll pad">
            <div className="row">
              <button className="btn ghost" onClick={() => setInlineEx(null)}>← Quay lại sách</button>
              <h2 className="pane-title">{exTitle(ex, inlineEx)}</h2>
            </div>
            <ExerciseBody ex={ex} sel={inlineEx} level={level.id} />
          </div>
        ) : testDoc ? (
          <PdfView
            root={root}
            src={testDoc.src}
            page={1}
            onPage={() => {}}
            toolbarExtra={<button className="chip" onClick={() => setTestDoc(null)}>← Quay lại sách</button>}
          />
        ) : book ? (
          <PdfView
            root={root}
            src={book.src}
            page={page}
            onPage={setPage}
            toolbarExtra={
              <>
                <select value={book.role} onChange={(e) => setRole(e.target.value)}>
                  {books.map((b) => (
                    <option key={b.role} value={b.role}>{ROLE_SHORT[b.role] || b.label}</option>
                  ))}
                </select>
                <button
                  className={"chip" + (filePages[String(file)] === page ? " on" : "")}
                  title="Lưu trang này làm trang mở đầu của File, lần sau mở File sẽ nhảy thẳng tới đây"
                  onClick={() => setFilePages({ ...filePages, [String(file)]: page })}
                >
                  📌 Trang đầu File {file}
                </button>
              </>
            }
          />
        ) : (
          <div className="empty">Cấp độ này chưa có sách PDF.</div>
        )}
      </section>
      <aside className="side right">
        <div className="filenav">
          <button className="icon" disabled={file <= 1} onClick={() => setFile(file - 1)}>‹</button>
          <b>File {file}</b>
          <button className="icon" disabled={file >= level.fileCount} onClick={() => setFile(file + 1)}>›</button>
          <span style={{ flex: 1 }} />
          <button className="btn ghost small" onClick={() => setFile(null)}>Tất cả File</button>
        </div>
        {!filePages[String(file)] && book && (
          <div className="hint">Mẹo: lật tới trang đầu của File {file} rồi bấm 📌 để app nhớ.</div>
        )}

        <div className="side-group tracks">
          <div className="side-h">🎧 Bài nghe ({tracks.length})</div>
          {tracks.length ? (
            <>
              <button className="side-item" onClick={() => playList(tracks, 0, `${level.name} · File ${file}`)}>▶ Phát tất cả</button>
              {tracks.map((t, i) => (
                <button key={i} className={"side-item" + (current === t ? " active" : "")} onClick={() => playList(tracks, i, `${level.name} · File ${file}`)}>
                  <span className="ellipsis">{t.title}</span>
                </button>
              ))}
            </>
          ) : (
            <div className="muted small pad-s">
              {unmapped ? "Audio cấp này chưa ghép với số bài — mở tab Nghe để nghe theo CD." : "Không có bài nghe cho File này."}
            </div>
          )}
        </div>

        <div className="side-group">
          <div className="side-h">✍️ Luyện tập</div>
          {exItems.length ? (
            exItems.map((it) => {
              const s = scores[exKey(it.sel)];
              return (
                <button key={exKey(it.sel)} className="side-item" onClick={() => setInlineEx(it.sel)}>
                  <span className="ellipsis">{it.label}</span>
                  {s && <span className={"badge " + (s.right === s.total ? "good" : "")}>{s.right}/{s.total}</span>}
                </button>
              );
            })
          ) : (
            <div className="muted small pad-s">Không có bài tập riêng cho File này. Xem tab Luyện tập.</div>
          )}
        </div>

        <div className="side-group">
          <div className="side-h">📝 Đề kiểm tra</div>
          {testItems.length ? (
            testItems.map((it) => (
              <button
                key={it.src}
                className="side-item"
                onClick={() => (it.ext === "pdf" ? setTestDoc(it) : openExternal(root, it.src))}
              >
                <span className="ellipsis">{testLabel(it)}</span>
                {it.ext !== "pdf" && <span className="badge">Word ↗</span>}
              </button>
            ))
          ) : (
            <div className="muted small pad-s">{level.testsPending ? "Đề còn nằm trong file .nrg, chạy bộ quét với --extract." : "Không có đề riêng cho File này."}</div>
          )}
        </div>

        <button className={"btn block " + (isDone ? "" : "primary")} onClick={() => setDone({ ...done, [`file-${file}`]: !isDone })}>
          {isDone ? "✓ Đã học xong File " + file + " (bấm để bỏ)" : "Đánh dấu đã học xong File " + file}
        </button>
      </aside>
    </div>
  );
}

export function testLabel(it: TestItem) {
  const kind = { test: "Đề", answers: "Đáp án", sheet: "Phiếu trả lời", overlay: "Tấm chấm điểm" }[it.kind] || "";
  const base = it.name.replace(/\.(pdf|doc)$/i, "").replace(/^nef_[a-z]+_/i, "").replace(/_/g, " ");
  return `${kind}${it.version ? " " + it.version : ""} · ${base}`;
}

function sortBooks(b: Book[]) {
  return [...b].sort((x, y) => ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role));
}

// ---------------------------------------------------------------- Sach
function BooksTab({ root, level }: { root: string; level: Level }) {
  const books = sortBooks(level.books);
  const [role, setRole] = usePersist<string>(`role.${level.id}`, books[0]?.role || "sb");
  const book = books.find((b) => b.role === role) || books[0];
  const [page, setPage] = usePersist<number>(kPage(level.id, book?.role || "x"), 1);
  if (!book) return <div className="empty">Chưa có sách.</div>;
  return (
    <div className="split">
      <aside className="side">
        <div className="side-h">Sách</div>
        {books.map((b) => (
          <button key={b.role} className={"side-item" + (b.role === book.role ? " active" : "")} onClick={() => setRole(b.role)}>
            {b.label}
          </button>
        ))}
        <p className="muted small pad-s">App nhớ trang bạn đang đọc của từng cuốn.</p>
      </aside>
      <section className="main-pane">
        <PdfView root={root} src={book.src} page={page} onPage={setPage} />
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Nghe
function ListenTab({ level }: { level: Level }) {
  const { playList, current } = usePlayer();
  const groups = useMemo(() => {
    const g: { title: string; tracks: Track[] }[] = [];
    const hasIds = level.classAudio.some((t) => t.id);
    if (hasIds) {
      const by: Record<string, Track[]> = {};
      level.classAudio.forEach((t) => {
        const f = fileOfTrack(t);
        const k = f ? `File ${f}` : "Khác";
        (by[k] = by[k] || []).push(t);
      });
      Object.keys(by)
        .sort((a, b) => (parseInt(a.slice(5)) || 99) - (parseInt(b.slice(5)) || 99))
        .forEach((k) => g.push({ title: `Sách học · ${k}`, tracks: by[k] }));
    } else {
      const by: Record<number, Track[]> = {};
      level.classAudio.forEach((t) => (by[t.cd || 1] = by[t.cd || 1] || []).push(t));
      Object.keys(by).forEach((k) => g.push({ title: `Sách học · CD${k}`, tracks: by[Number(k)] }));
    }
    if (level.wbAudio.length) g.push({ title: "Sách bài tập (Workbook)", tracks: level.wbAudio });
    if (level.tests?.audio.length) g.push({ title: "Đề kiểm tra", tracks: level.tests.audio });
    return g;
  }, [level]);
  const [open, setOpen] = useState(0);
  if (!groups.length) return <div className="empty">Cấp độ này chưa có audio.</div>;
  const cur = groups[Math.min(open, groups.length - 1)];
  return (
    <div className="split">
      <aside className="side">
        {groups.map((g, i) => (
          <button key={i} className={"side-item" + (i === open ? " active" : "")} onClick={() => setOpen(i)}>
            <span className="ellipsis">{g.title}</span>
            <span className="badge">{g.tracks.length}</span>
          </button>
        ))}
      </aside>
      <section className="main-pane scroll pad">
        <div className="row">
          <h2 className="pane-title">{cur.title}</h2>
          <button className="btn" onClick={() => playList(cur.tracks, 0, `${level.name} · ${cur.title}`)}>▶ Phát tất cả</button>
        </div>
        {level.id === "preint" && cur.title.startsWith("Sách học") && (
          <p className="hint">Audio sách học Pre-Intermediate là 1 file dài cho mỗi CD. Dùng thanh tua và A–B để nghe lại từng đoạn.</p>
        )}
        {level.id === "intermediate" && cur.title.startsWith("Sách học") && (
          <p className="hint">Track Intermediate chưa ghi số bài. Số bài nghe trong sách (vd 1.5) thường tương ứng track kế tiếp trong CD.</p>
        )}
        <div className="tracklist">
          {cur.tracks.map((t, i) => (
            <button key={i} className={"track" + (current === t ? " active" : "")} onClick={() => playList(cur.tracks, i, `${level.name} · ${cur.title}`)}>
              <span className="tn">{i + 1}</span>
              <span className="ellipsis">{t.title}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- De kiem tra
function TestsTab({ root, level }: { root: string; level: Level }) {
  const { playList, current } = usePlayer();
  const t = level.tests;
  const [sel, setSel] = useState<TestItem | null>(null);
  const [page, setPage] = useState(1);
  const [gid, setGid] = useState<string>(t?.groups[0]?.id || "");
  useEffect(() => setPage(1), [sel]);
  if (!t) {
    return (
      <div className="empty">
        {level.testsPending ? (
          <>
            <p>Đề của cấp này còn nằm trong file <code>{level.testsPending}</code>.</p>
            <p className="muted">Chạy: <code>python _nef_data/tools/build_library.py "thư mục Tiếng anh" --extract</code> rồi mở lại app.</p>
          </>
        ) : (
          <p>Cấp độ này chưa có bộ đề kiểm tra.</p>
        )}
        {level.books.filter((b) => b.role === "tests").map((b) => (
          <p key={b.src} className="muted">Có thể dùng cuốn <b>{b.label}</b> trong tab Sách.</p>
        ))}
      </div>
    );
  }
  const g = t.groups.find((x) => x.id === gid) || t.groups[0];
  return (
    <div className="split three">
      <aside className="side">
        {t.groups.map((x) => (
          <button key={x.id} className={"side-item" + (x.id === g.id ? " active" : "")} onClick={() => setGid(x.id)}>
            <span>{x.label}</span>
            <span className="badge">{x.items.length}</span>
          </button>
        ))}
        {t.audio.length > 0 && (
          <div className="side-group">
            <div className="side-h">🎧 Audio đề ({t.audio.length})</div>
            {t.audio.map((a, i) => (
              <button key={i} className={"side-item" + (current === a ? " active" : "")} onClick={() => playList(t.audio, i, `${level.name} · Đề kiểm tra`)}>
                <span className="ellipsis">{a.title}</span>
              </button>
            ))}
          </div>
        )}
      </aside>
      <aside className="side mid">
        {g.items.map((it) => (
          <button
            key={it.src}
            className={"side-item" + (sel?.src === it.src ? " active" : "")}
            onClick={() => (it.ext === "pdf" ? setSel(it) : openExternal(root, it.src))}
          >
            <span className="ellipsis">{testLabel(it)}</span>
            {it.ext !== "pdf" && <span className="badge">Word ↗</span>}
          </button>
        ))}
      </aside>
      <section className="main-pane">
        {sel ? <PdfView root={root} src={sel.src} page={page} onPage={setPage} /> : <div className="empty">Chọn một đề để xem. File .doc sẽ mở bằng Word.</div>}
      </section>
    </div>
  );
}
