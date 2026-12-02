import React, { useEffect, useMemo, useState } from "react";
import type { Book, Level, SyncData, TestItem, Track } from "../lib/types";
import PdfView, { Marker } from "../components/PdfView";
import { usePlayer } from "../components/Player";
import { setTranslateContext } from "../components/Translator";
import { kDone, kFilePage, kLast, kPage, kScore, Score, store, usePersist } from "../lib/store";
import { loadJson, openExternal } from "../lib/data";
import Practice, { ExSel, EX_LABEL, ExerciseBody, exKey, exTitle, useExercises } from "./Practice";
import { toast } from "../components/Toast";

type Tab = "files" | "books" | "listen" | "practice" | "tests";

const ROLE_ORDER = ["sb", "wb", "wbkey", "tb", "tests", "level", "extra"];
const ROLE_SHORT: Record<string, string> = {
  sb: "Student's Book",
  wb: "Workbook",
  wbkey: "Workbook Key",
  tb: "Teacher's Book",
  tests: "Test Booklet",
  level: "Level Tests",
  extra: "Tài liệu thêm",
};

export function fileOfTrack(t: Track): number | null {
  if (!t.id) return null;
  return parseInt(t.id.split(".")[0]);
}

function sortBooks(b: Book[]) {
  return [...b].sort((x, y) => ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role));
}

export function useSync(root: string, level: Level) {
  const [sync, setSync] = useState<SyncData | null>(null);
  useEffect(() => {
    setSync(null);
    if (level.sync) loadJson<SyncData>(root, level.sync).then(setSync);
  }, [root, level]);
  return sync;
}

export type UserSync = Record<string, { page: number; x: number; y: number } | null>;
export const kUserSync = (level: string, role = "sb") => (role === "sb" ? `usersync.${level}` : `usersync.${level}.${role}`);

/** Audio Workbook co id gia "W1".."Wn" de gan vao trang sach bai tap. */
export function wbTracksOf(level: Level): Track[] {
  return level.wbAudio.map((t, i) => ({ ...t, id: "W" + (i + 1), title: `Workbook · track ${i + 1}` }));
}
function wbMarkers(level: Level, user: UserSync): Marker[] {
  const n = level.wbAudio.length;
  return Object.entries(user)
    .filter(([id, v]) => v && /^W\d+$/.test(id) && parseInt(id.slice(1)) <= n)
    .map(([id, v]) => ({ id, page: v!.page, x: v!.x, y: v!.y, user: true, label: "WB " + id.slice(1) }));
}

/** Danh sach marker (vi tri bai nghe) cua 1 cuon sach: tu dong + nguoi dung tu gan. */
function markersFor(sync: SyncData | null, role: string, level: Level, user?: UserSync): Marker[] {
  const ids = new Set(level.classAudio.map((t) => t.id).filter(Boolean));
  const auto = (sync?.[role]?.markers || []).filter((x) => ids.has(x.id) && !(user && x.id in user)) as Marker[];
  if (role !== "sb" || !user) return auto;
  const mine: Marker[] = Object.entries(user)
    .filter(([id, v]) => v && ids.has(id))
    .map(([id, v]) => ({ id, page: v!.page, x: v!.x, y: v!.y, user: true }));
  return [...auto, ...mine];
}

export default function LevelView({ root, level, initialFile, onBack, onWords }: {
  root: string;
  level: Level;
  initialFile?: number | null;
  onBack: () => void;
  onWords: () => void;
}) {
  const [tab, setTab] = usePersist<Tab>(`tab.${level.id}`, "files");
  const [file, setFile] = useState<number | null>(initialFile ?? null);
  const [exSel, setExSel] = useState<ExSel | null>(null);
  const [done] = usePersist<Record<string, boolean>>(kDone(level.id), {});
  const nDone = Array.from({ length: level.fileCount }, (_, i) => done[`file-${i + 1}`]).filter(Boolean).length;
  const sync = useSync(root, level);

  useEffect(() => {
    if (initialFile) setTab("files");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (file) store.write(kLast, { level: level.id, file });
  }, [file, level.id]);

  const tabs: [Tab, string][] = [
    ["files", "📚 Học theo File"],
    ["books", "📖 Sách"],
    ["listen", "🎧 Nghe"],
    ["practice", "✍️ Luyện tập"],
    ["tests", "📝 Đề kiểm tra"],
  ];

  return (
    <div className="level">
      <header className="level-head">
        <button className="btn ghost" onClick={onBack}>← Trang chủ</button>
        <div className="lh-title">
          <h1>{level.name} <span className="cefr">{level.cefr}</span></h1>
          <div className="mini-progress">
            <div className="progress"><i style={{ width: `${(nDone / Math.max(1, level.fileCount)) * 100}%` }} /></div>
            <span className="muted small">{nDone}/{level.fileCount} File</span>
          </div>
        </div>
        <nav className="tabs">
          {tabs.map(([id, label]) => (
            <button key={id} className={"tab" + (tab === id ? " on" : "")} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
        <button className="btn ghost small" onClick={onWords} title="Sổ từ vựng đã lưu">⭐ Sổ từ</button>
      </header>
      <div className="level-body">
        {tab === "files" &&
          (file ? (
            <FileView root={root} level={level} sync={sync} file={file} setFile={setFile} />
          ) : (
            <FileGrid level={level} done={done} onOpen={setFile} />
          ))}
        {tab === "books" && <BooksTab root={root} level={level} sync={sync} />}
        {tab === "listen" && <ListenTab level={level} sync={sync} />}
        {tab === "practice" && <Practice root={root} level={level} sel={exSel} setSel={setExSel} />}
        {tab === "tests" && <TestsTab root={root} level={level} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- luoi File
function FileGrid({ level, done, onOpen }: { level: Level; done: Record<string, boolean>; onOpen: (n: number) => void }) {
  const [scores] = usePersist<Record<string, Score>>(kScore(level.id), {});
  const counts = useMemo(() => {
    const c: Record<number, number> = {};
    level.classAudio.forEach((t) => {
      const f = fileOfTrack(t);
      if (f) c[f] = (c[f] || 0) + 1;
    });
    return c;
  }, [level]);
  const nScores = Object.keys(scores).length;
  return (
    <div className="scroll pad">
      <div className="filegrid">
        {Array.from({ length: level.fileCount }, (_, i) => i + 1).map((n) => (
          <button key={n} className={"filecard" + (done[`file-${n}`] ? " done" : "")} onClick={() => onOpen(n)}>
            <div className="fc-num">File {n}</div>
            <div className="fc-sub">{counts[n] ? `${counts[n]} bài nghe` : "Sách · bài tập · đề"}</div>
            <div className="fc-done">{done[`file-${n}`] ? "✓ Đã học xong" : "Mở để học →"}</div>
          </button>
        ))}
      </div>
      <div className="howto">
        <b>Cách học gợi ý cho mỗi File:</b> đọc sách bên trái → bấm nút <span className="mk demo">▶ 1.1</span> trên trang để nghe đúng bài → làm bài
        tập ở cột phải → làm Quick test cuối File → đánh dấu đã học xong.
        {nScores > 0 && <span className="muted"> · Bạn đã làm {nScores} bài luyện tập ở cấp này.</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 1 File
type Side = "listen" | "practice" | "tests";

function FileView({ root, level, sync, file, setFile }: {
  root: string;
  level: Level;
  sync: SyncData | null;
  file: number;
  setFile: (n: number | null) => void;
}) {
  const { playList, current } = usePlayer();
  const books = sortBooks(level.books);
  const [role, setRole] = usePersist<string>(`role.${level.id}`, books[0]?.role || "sb");
  const book = books.find((b) => b.role === role) || books[0];
  const [filePages, setFilePages] = usePersist<Record<string, number>>(kFilePage(level.id, book?.role || "x"), {});
  const [page, setPage] = usePersist<number>(kPage(level.id, book?.role || "x"), 1);
  const [jump, setJump] = useState(0);
  const [done, setDone] = usePersist<Record<string, boolean>>(kDone(level.id), {});
  const [scores] = usePersist<Record<string, Score>>(kScore(level.id), {});
  const [follow, setFollow] = usePersist<boolean>("followAudio", true);
  const [side, setSide] = usePersist<Side>("fileSide", "listen");
  const { ex } = useExercises(root, level);
  const [testDoc, setTestDoc] = useState<TestItem | null>(null);
  const [inlineEx, setInlineEx] = useState<ExSel | null>(null);

  const [userSync, setUserSync] = usePersist<UserSync>(kUserSync(level.id), {});
  const [wbSync, setWbSync] = usePersist<UserSync>(kUserSync(level.id, "wb"), {});
  const [placing, setPlacing] = useState<string | null>(null);
  const isWB = book?.role === "wb" || book?.role === "wbkey";
  const wbTracks = useMemo(() => wbTracksOf(level), [level]);
  const sbMarkers = useMemo(() => markersFor(sync, "sb", level, userSync), [sync, level, userSync]);
  const wbMk = useMemo(() => wbMarkers(level, wbSync), [level, wbSync]);
  const markers = book?.role === "sb" ? sbMarkers : isWB ? wbMk : [];
  const markerById = useMemo(() => Object.fromEntries(sbMarkers.map((m) => [m.id, m])), [sbMarkers]);
  const fileStart = filePages[String(file)] || (book?.role === "sb" ? sync?.sb?.fileStart?.[String(file)] : undefined);

  const goPage = (p: number) => {
    setPage(p);
    setJump((j) => j + 1);
  };

  useEffect(() => setPlacing(null), [book?.role]);

  // doi File / doi sach -> nhay toi trang dau File
  useEffect(() => {
    if (fileStart) goPage(fileStart);
    setTestDoc(null);
    setInlineEx(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, book?.role, !!sync]);

  useEffect(() => {
    if (book) setTranslateContext(`${level.name} · ${ROLE_SHORT[book.role] || book.label} · tr.${page}`);
  }, [level.name, book, page]);

  const tracks = level.classAudio.filter((t) => fileOfTrack(t) === file);
  const allTracks = level.classAudio;
  const unmapped = allTracks.length > 0 && allTracks.every((t) => !t.id);
  const onPageIds = markers.filter((m) => m.page === page).map((m) => m.id);
  const pageTracks = allTracks.filter((t) => t.id && onPageIds.includes(t.id));

  // sach chay theo audio
  useEffect(() => {
    if (!follow || !current?.id || testDoc || placing) return;
    const m = current.id.startsWith("W") ? wbMk.find((x) => x.id === current.id) : markerById[current.id];
    if (!m) return;
    if (current.id.startsWith("W") ? !isWB : book?.role !== "sb") return;
    if (m.page !== page) goPage(m.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const playTrack = (t: Track) => {
    const list = fileOfTrack(t) === file ? tracks : allTracks;
    playList(list, list.indexOf(t), `${level.name} · File ${fileOfTrack(t) ?? ""}`);
    const m = t.id ? markerById[t.id] : null;
    if (m && !testDoc) {
      if (book?.role !== "sb") setRole("sb");
      goPage(m.page);
    }
  };
  const playId = (id: string) => {
    if (id.startsWith("W")) {
      const i = wbTracks.findIndex((x) => x.id === id);
      if (i >= 0) playList(wbTracks, i, `${level.name} · Workbook`);
      return;
    }
    const t = allTracks.find((x) => x.id === id);
    if (t) {
      const list = allTracks.filter((x) => fileOfTrack(x) === fileOfTrack(t));
      playList(list, list.indexOf(t), `${level.name} · File ${fileOfTrack(t)}`);
    }
  };

  const exItems: { sel: ExSel; label: string }[] = [];
  if (ex) {
    ex.dictation.forEach((g, i) => g.file === file && exItems.push({ sel: { type: "dictation", index: i }, label: `${EX_LABEL.dictation}: ${g.title || ""}` }));
    ex.grammar.forEach((g, i) => g.file === file && exItems.push({ sel: { type: "grammar", index: i }, label: EX_LABEL.grammar }));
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
    <div className={"split file-split" + (inlineEx ? " ex-open" : "")}>
      <section className="main-pane">
        {testDoc ? (
          <PdfView
            root={root}
            src={testDoc.src}
            page={1}
            onPage={() => {}}
            toolbarExtra={<button className="chip slim on" onClick={() => setTestDoc(null)}>← Quay lại sách</button>}
          />
        ) : book ? (
          <PdfView
            root={root}
            src={book.src}
            ocr={book.ocr}
            page={page}
            jump={jump}
            onPage={setPage}
            markers={markers}
            activeMarker={current?.id}
            onMarker={playId}
            placing={book.role === "sb" || isWB ? placing : null}
            onPlace={(p, x, y) => {
              if (p > 0 && placing) {
                const isW = placing.startsWith("W");
                if (isW) setWbSync({ ...wbSync, [placing]: { page: p, x, y } });
                else setUserSync({ ...userSync, [placing]: { page: p, x, y } });
                // gan lien tiep: tu chuyen sang bai ke tiep chua co vi tri
                const list = isW ? wbTracks : tracks;
                const done = new Set([...(isW ? wbMk : sbMarkers).filter((m) => !m.approx).map((m) => m.id), placing]);
                const idx = list.findIndex((t) => t.id === placing);
                const nxt = list.slice(idx + 1).find((t) => t.id && !done.has(t.id));
                toast(`Đã gắn ${isW ? "WB " + placing.slice(1) : "bài " + placing} vào trang ${p}` + (nxt ? ` · tiếp: ${isW ? "WB " + nxt.id!.slice(1) : nxt.id} (Esc để dừng)` : ""));
                setPlacing(nxt?.id || null);
                return;
              }
              setPlacing(null);
            }}
            onMarkerMenu={(m) => {
              if (window.confirm(`Gỡ nút ${m.label || "bài " + m.id} khỏi trang ${m.page}?\n(Có thể gắn lại bằng nút 📍 ở cột Nghe.)`)) {
                if (m.id.startsWith("W")) setWbSync({ ...wbSync, [m.id]: null });
                else setUserSync({ ...userSync, [m.id]: null });
              }
            }}
            toolbarExtra={
              <>
                <select value={book.role} onChange={(e) => setRole(e.target.value)} title="Đổi sách">
                  {books.map((b) => (
                    <option key={b.role} value={b.role}>{ROLE_SHORT[b.role] || b.label}</option>
                  ))}
                </select>
                <button
                  className={"chip slim" + (filePages[String(file)] === page ? " on" : "")}
                  title="Ghi nhớ trang này là trang mở đầu File (khi app tự đoán chưa đúng)"
                  onClick={() => {
                    setFilePages({ ...filePages, [String(file)]: page });
                    toast(`Đã ghi nhớ trang ${page} là đầu File ${file}`);
                  }}
                >
                  📌 Đầu File {file}
                </button>
                {fileStart && fileStart !== page && (
                  <button className="chip slim" onClick={() => goPage(fileStart)} title="Về trang đầu File">⤒ Về đầu File</button>
                )}
              </>
            }
          />
        ) : (
          <div className="empty">Cấp độ này chưa có sách PDF.</div>
        )}
      </section>

      <aside className="side right">
        <div className="filenav">
          <button className="icon" disabled={file <= 1} onClick={() => setFile(file - 1)} title="File trước">‹</button>
          <b>File {file}</b>
          <button className="icon" disabled={file >= level.fileCount} onClick={() => setFile(file + 1)} title="File sau">›</button>
          <span style={{ flex: 1 }} />
          <button className="btn ghost small" onClick={() => setFile(null)}>☰ Tất cả File</button>
        </div>

        {inlineEx && ex ? (
          <div className="side-ex">
            <div className="row">
              <button className="btn ghost small" onClick={() => setInlineEx(null)}>← Danh sách</button>
              <b className="ellipsis">{exTitle(ex, inlineEx)}</b>
            </div>
            <ExerciseBody ex={ex} sel={inlineEx} level={level.id} />
          </div>
        ) : (
          <>
            <div className="seg">
              <button className={side === "listen" ? "on" : ""} onClick={() => setSide("listen")}>🎧 Nghe <span className="badge">{isWB ? wbTracks.length : tracks.length}</span></button>
              <button className={side === "practice" ? "on" : ""} onClick={() => setSide("practice")}>✍️ Bài tập <span className="badge">{exItems.length}</span></button>
              <button className={side === "tests" ? "on" : ""} onClick={() => setSide("tests")}>📝 Đề <span className="badge">{testItems.length}</span></button>
            </div>

            {side === "listen" && isWB && (
              <WbListen
                tracks={wbTracks}
                markers={wbMk}
                page={page}
                current={current}
                placing={placing}
                setPlacing={setPlacing}
                play={(i) => {
                  playList(wbTracks, i, `${level.name} · Workbook`);
                  const m = wbMk.find((x) => x.id === wbTracks[i].id);
                  if (m) goPage(m.page);
                }}
                follow={follow}
                setFollow={setFollow}
              />
            )}

            {side === "listen" && !isWB && (
              <div className="side-body">
                {tracks.length > 0 && (() => {
                  const placed = new Set(sbMarkers.filter((m) => !m.approx && m.x != null).map((m) => m.id));
                  const free = tracks.find((t) => t.id && !placed.has(t.id));
                  return (
                    <div className="pad-s">
                      <p className="muted small" style={{ margin: "0 0 6px" }}>
                        Trang chưa có nút ▶? Bấm <b>Gắn lần lượt</b> rồi bấm vào số bài trên trang theo thứ tự — app tự chuyển sang bài kế. Chuột phải vào nút để gỡ.
                      </p>
                      {free && (
                        <button className={"btn small" + (placing ? " primary" : "")} onClick={() => setPlacing(placing ? null : free.id!)}>
                          {placing ? "■ Dừng gắn" : `📍 Gắn lần lượt (từ bài ${free.id})`}
                        </button>
                      )}
                    </div>
                  );
                })()}
                {sbMarkers.length > 0 && (
                  <label className="toggle">
                    <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Sách tự lật theo bài đang nghe
                  </label>
                )}
                {pageTracks.length > 0 && (
                  <div className="side-group">
                    <div className="side-h">Trên trang {page}</div>
                    {pageTracks.map((t) => (
                      <button key={t.src + t.start} className={"side-item hot" + (current === t ? " active" : "")} onClick={() => playTrack(t)}>
                        <span>▶ {t.title}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="side-group">
                  <div className="side-h">
                    Tất cả bài nghe File {file}
                    {tracks.length > 0 && <button className="link" onClick={() => playList(tracks, 0, `${level.name} · File ${file}`)}>Phát hết</button>}
                  </div>
                  {tracks.length ? (
                    tracks.map((t, i) => {
                      const m = t.id ? markerById[t.id] : null;
                      return (
                        <div key={i} className={"side-item track-row" + (current === t ? " active" : "") + (placing === t.id ? " placing" : "")} onClick={() => playTrack(t)}>
                          <span className="ellipsis">{current === t ? "🔊 " : ""}{t.title}</span>
                          {m && <span className={"badge" + (m.approx ? " approx" : "")} title={m.approx ? "Trang ước đoán" : "Trang trong Student's Book"}>tr.{m.page}{m.approx ? "?" : ""}</span>}
                          {t.id && (
                            <button
                              className="icon small pin"
                              title="Gắn bài này vào vị trí trên trang sách đang xem"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (book?.role !== "sb") setRole("sb");
                                setPlacing(placing === t.id ? null : t.id!);
                              }}
                            >
                              📍
                            </button>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="muted small pad-s">
                      {unmapped ? "Audio cấp này chưa ghép với số bài — mở tab 🎧 Nghe để nghe theo CD." : "Không có bài nghe cho File này."}
                    </div>
                  )}
                </div>
              </div>
            )}

            {side === "practice" && (
              <div className="side-body">
                {exItems.length ? (
                  exItems.map((it) => {
                    const s = scores[exKey(it.sel)];
                    return (
                      <button key={exKey(it.sel)} className="side-item card" onClick={() => setInlineEx(it.sel)}>
                        <span className="ellipsis">{it.label}</span>
                        {s ? <span className={"badge " + (s.right === s.total ? "good" : "")}>{s.right}/{s.total}</span> : <span className="badge">Làm →</span>}
                      </button>
                    );
                  })
                ) : (
                  <div className="muted small pad-s">Không có bài tập riêng cho File này. Xem tab ✍️ Luyện tập.</div>
                )}
                <p className="muted small pad-s">Bài tập mở ngay cạnh sách để vừa nhìn sách vừa làm.</p>
              </div>
            )}

            {side === "tests" && (
              <div className="side-body">
                {testItems.length ? (
                  testItems.map((it) => (
                    <button key={it.src} className="side-item" onClick={() => (it.ext === "pdf" ? setTestDoc(it) : openExternal(root, it.src))}>
                      <span className="ellipsis">{testLabel(it)}</span>
                      {it.ext !== "pdf" && <span className="badge">Word ↗</span>}
                    </button>
                  ))
                ) : (
                  <div className="muted small pad-s">Không có đề riêng cho File này. Xem tab 📝 Đề kiểm tra.</div>
                )}
                {level.tests?.audio.length ? <p className="muted small pad-s">Audio phần nghe của đề ở tab 📝 Đề kiểm tra.</p> : null}
              </div>
            )}

            <button className={"btn block " + (isDone ? "" : "primary")} onClick={() => setDone({ ...done, [`file-${file}`]: !isDone })}>
              {isDone ? "✓ Đã học xong File " + file : "Đánh dấu đã học xong File " + file}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}

function WbListen({ tracks, markers, page, current, placing, setPlacing, play, follow, setFollow }: {
  tracks: Track[];
  markers: Marker[];
  page: number;
  current: Track | null;
  placing: string | null;
  setPlacing: (id: string | null) => void;
  play: (i: number) => void;
  follow: boolean;
  setFollow: (v: boolean) => void;
}) {
  const byId = Object.fromEntries(markers.map((m) => [m.id, m]));
  const onPage = tracks.filter((t) => byId[t.id!]?.page === page);
  const firstFree = tracks.find((t) => !byId[t.id!]);
  if (!tracks.length) return <div className="side-body"><div className="muted small pad-s">Cấp độ này chưa có audio Workbook.</div></div>;
  return (
    <div className="side-body">
      <div className="hint">
        Audio Workbook đánh số theo thứ tự trong sách (track 1, 2, 3…). Lần đầu: bấm <b>Gắn lần lượt</b> rồi lật sách, bấm vào từng bài nghe theo
        thứ tự — app tự chuyển sang track kế tiếp. Esc để dừng.
      </div>
      <div className="row" style={{ margin: "4px 0" }}>
        {firstFree && (
          <button className={"btn small" + (placing ? " primary" : "")} onClick={() => setPlacing(placing ? null : firstFree.id!)}>
            {placing ? "■ Dừng gắn" : `📍 Gắn lần lượt (từ track ${firstFree.id!.slice(1)})`}
          </button>
        )}
        <label className="toggle">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Sách tự lật
        </label>
      </div>
      {onPage.length > 0 && (
        <div className="side-group">
          <div className="side-h">Trên trang {page}</div>
          {onPage.map((t) => (
            <button key={t.id} className={"side-item hot" + (current?.id === t.id ? " active" : "")} onClick={() => play(tracks.indexOf(t))}>
              ▶ {t.title}
            </button>
          ))}
        </div>
      )}
      <div className="side-group">
        <div className="side-h">Tất cả audio Workbook</div>
        {tracks.map((t, i) => {
          const m = byId[t.id!];
          return (
            <div key={t.id} className={"side-item track-row" + (current?.id === t.id ? " active" : "") + (placing === t.id ? " placing" : "")} onClick={() => play(i)}>
              <span className="ellipsis">{current?.id === t.id ? "🔊 " : ""}{t.title}</span>
              {m && <span className="badge">tr.{m.page}</span>}
              <button
                className="icon small pin"
                title="Gắn track này vào vị trí trên trang đang xem"
                onClick={(e) => {
                  e.stopPropagation();
                  setPlacing(placing === t.id ? null : t.id!);
                }}
              >
                📍
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function testLabel(it: TestItem) {
  const kind = { test: "Đề", answers: "Đáp án", sheet: "Phiếu trả lời", overlay: "Tấm chấm điểm" }[it.kind] || "";
  const base = it.name.replace(/\.(pdf|doc)$/i, "").replace(/^nef_[a-z]+_/i, "").replace(/_/g, " ");
  return `${kind}${it.version ? " " + it.version : ""} · ${base}`;
}

// ---------------------------------------------------------------- Sach
function BooksTab({ root, level, sync }: { root: string; level: Level; sync: SyncData | null }) {
  const { playList, current } = usePlayer();
  const books = sortBooks(level.books);
  const [role, setRole] = usePersist<string>(`role.${level.id}`, books[0]?.role || "sb");
  const book = books.find((b) => b.role === role) || books[0];
  const [page, setPage] = usePersist<number>(kPage(level.id, book?.role || "x"), 1);
  const [userSync, setUserSync] = usePersist<UserSync>(kUserSync(level.id), {});
  const [wbSync, setWbSync] = usePersist<UserSync>(kUserSync(level.id, "wb"), {});
  const wbTracks = useMemo(() => wbTracksOf(level), [level]);
  const markers = useMemo(
    () => (book?.role === "wb" || book?.role === "wbkey" ? wbMarkers(level, wbSync) : markersFor(sync, book?.role || "", level, userSync)),
    [sync, book, level, userSync, wbSync]
  );
  useEffect(() => {
    if (book) setTranslateContext(`${level.name} · ${book.label} · tr.${page}`);
  }, [book, page, level.name]);
  if (!book) return <div className="empty">Chưa có sách.</div>;
  const playId = (id: string) => {
    if (id.startsWith("W")) {
      const i = wbTracks.findIndex((x) => x.id === id);
      if (i >= 0) playList(wbTracks, i, `${level.name} · Workbook`);
      return;
    }
    const t = level.classAudio.find((x) => x.id === id);
    if (!t) return;
    const list = level.classAudio.filter((x) => fileOfTrack(x) === fileOfTrack(t));
    playList(list, list.indexOf(t), `${level.name} · File ${fileOfTrack(t)}`);
  };
  return (
    <div className="split">
      <aside className="side">
        <div className="side-h">Sách</div>
        {books.map((b) => (
          <button key={b.role} className={"side-item" + (b.role === book.role ? " active" : "")} onClick={() => setRole(b.role)}>
            {b.label}
          </button>
        ))}
        <p className="muted small pad-s">Lăn chuột để cuộn trang, Ctrl + lăn để phóng to. App nhớ trang đang đọc và ghi chú của từng cuốn.</p>
      </aside>
      <section className="main-pane">
        <PdfView
          root={root}
          src={book.src}
          ocr={book.ocr}
          page={page}
          onPage={setPage}
          markers={markers}
          activeMarker={current?.id}
          onMarker={playId}
          onMarkerMenu={(m) =>
            window.confirm(`Gỡ nút ${m.label || "bài " + m.id}?`) &&
            (m.id.startsWith("W") ? setWbSync({ ...wbSync, [m.id]: null }) : setUserSync({ ...userSync, [m.id]: null }))
          }
        />
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Nghe
function ListenTab({ level, sync }: { level: Level; sync: SyncData | null }) {
  const { playList, current } = usePlayer();
  const [userSync] = usePersist<UserSync>(kUserSync(level.id), {});
  const pageOf = useMemo(() => Object.fromEntries(markersFor(sync, "sb", level, userSync).map((m) => [m.id, m.page])), [sync, level, userSync]);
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
        <div className="tracklist">
          {cur.tracks.map((t, i) => (
            <button key={i} className={"track" + (current === t ? " active" : "")} onClick={() => playList(cur.tracks, i, `${level.name} · ${cur.title}`)}>
              <span className="tn">{current === t ? "🔊" : i + 1}</span>
              <span className="ellipsis">{t.title}</span>
              {t.id && pageOf[t.id] && <span className="badge">Student's Book tr.{pageOf[t.id]}</span>}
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
  useEffect(() => {
    if (sel) setTranslateContext(`${level.name} · ${sel.name}`);
  }, [sel, level.name]);
  if (!t) {
    return (
      <div className="empty">
        {level.testsPending ? (
          <>
            <p>Đề của cấp này còn nằm trong file <code>{level.testsPending}</code>.</p>
            <p className="muted">Chạy: <code>python _nef_data/tools/build_library.py "thư mục Tiếng anh" --extract</code> rồi bấm Tải lại thư viện.</p>
          </>
        ) : (
          <p>Cấp độ này chưa có bộ đề kiểm tra.</p>
        )}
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
                <span className="ellipsis">{current === a ? "🔊 " : ""}{a.title}</span>
              </button>
            ))}
          </div>
        )}
      </aside>
      <aside className="side mid">
        {g.items.map((it) => (
          <button key={it.src} className={"side-item" + (sel?.src === it.src ? " active" : "")} onClick={() => (it.ext === "pdf" ? setSel(it) : openExternal(root, it.src))}>
            <span className="ellipsis">{testLabel(it)}</span>
            {it.ext !== "pdf" && <span className="badge">Word ↗</span>}
          </button>
        ))}
      </aside>
      <section className="main-pane">
        {sel ? <PdfView root={root} src={sel.src} page={page} onPage={setPage} /> : <div className="empty">Chọn một đề để xem. Có thể gõ đáp án trực tiếp lên đề bằng công cụ 𝐓 Gõ chữ.</div>}
      </section>
    </div>
  );
}
