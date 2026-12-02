import React, { useEffect, useState } from "react";
import { allowRoot, getRoot, loadLibrary, pickFolder, setRoot } from "./lib/data";
import type { Library } from "./lib/types";
import { PlayerProvider } from "./components/Player";
import LevelView from "./pages/LevelView";
import { kDone, kLast, store, usePersist } from "./lib/store";
import Translator, { kWords, SavedWord } from "./components/Translator";
import Toaster from "./components/Toast";
import Words from "./pages/Words";

type State =
  | { kind: "setup"; msg?: string }
  | { kind: "loading" }
  | { kind: "ready"; root: string; lib: Library };

export default function App() {
  const [st, setSt] = useState<State>({ kind: "loading" });
  const [levelId, setLevelId] = useState<string | null>(null);
  const [startFile, setStartFile] = useState<number | null>(null);
  const [showWords, setShowWords] = useState(false);

  async function open(root: string) {
    setSt({ kind: "loading" });
    try {
      const ok = await allowRoot(root);
      if (!ok) {
        setSt({
          kind: "setup",
          msg: `Không thấy "_nef_data/library.json" trong thư mục:\n${root}\nHãy chọn đúng thư mục "Tiếng anh" (thư mục chứa 1.BEGINNER … 6.ADVANCED).`,
        });
        return;
      }
      const lib = await loadLibrary(root);
      setRoot(root);
      setSt({ kind: "ready", root, lib });
    } catch (e: any) {
      setSt({ kind: "setup", msg: String(e?.message || e) });
    }
  }

  useEffect(() => {
    const r = getRoot();
    if (r) open(r);
    else setSt({ kind: "setup" });
  }, []);

  async function choose() {
    const p = await pickFolder();
    if (p) open(p);
  }

  if (st.kind === "loading") return <div className="center"><div className="spinner" /> Đang mở thư viện…</div>;

  if (st.kind === "setup") {
    return (
      <div className="setup">
        <div className="setup-card">
          <div className="logo">NEF</div>
          <h1>NewEnglishFile Study App</h1>
          <p>Chọn thư mục chứa bộ New English File của bạn (thư mục <b>Tiếng anh</b> có 1.BEGINNER … 6.ADVANCED và <code>_nef_data</code>).</p>
          {st.msg && <pre className="err-box">{st.msg}</pre>}
          <button className="btn primary big" onClick={choose}>Chọn thư mục…</button>
          <p className="muted small">
            Đổi máy hoặc đổi ổ đĩa? Chỉ cần chọn lại thư mục — tiến độ học vẫn giữ nguyên.
          </p>
        </div>
      </div>
    );
  }

  const { root, lib } = st;
  const level = lib.levels.find((l) => l.id === levelId);

  return (
    <PlayerProvider root={root}>
      <div className="app">
        {showWords ? (
          <Words onBack={() => setShowWords(false)} />
        ) : level ? (
          <LevelView key={level.id} root={root} level={level} initialFile={startFile} onBack={() => { setLevelId(null); setStartFile(null); }} onWords={() => setShowWords(true)} />
        ) : (
          <Home lib={lib} root={root} onOpen={(id, f) => { setLevelId(id); setStartFile(f ?? null); }} onChange={choose} onReload={() => open(root)} onWords={() => setShowWords(true)} />
        )}
      </div>
      <Translator />
      <Toaster />
    </PlayerProvider>
  );
}

function Home({ lib, root, onOpen, onChange, onReload, onWords }: {
  lib: Library;
  root: string;
  onOpen: (id: string, file?: number) => void;
  onChange: () => void;
  onReload: () => void;
  onWords: () => void;
}) {
  const [words] = usePersist<SavedWord[]>(kWords, []);
  const last = store.read<{ level: string; file: number } | null>(kLast, null);
  const lastLevel = last && lib.levels.find((l) => l.id === last.level);
  return (
    <div className="home scroll">
      <header className="home-head">
        <div>
          <h1>New English File</h1>
          <div className="muted">6 cấp độ · sách, audio, bài tập và đề kiểm tra</div>
        </div>
        <div className="row" style={{ marginBottom: 0 }}>
          <button className="btn" onClick={onWords}>⭐ Sổ từ vựng ({words.length})</button>
          {lastLevel && (
            <button className="btn primary big" onClick={() => onOpen(lastLevel.id, last!.file)}>
              ▶ Học tiếp: {lastLevel.name} · File {last!.file}
            </button>
          )}
        </div>
      </header>
      <div className="levels">
        {lib.levels.map((l, i) => {
          const done = store.read<Record<string, boolean>>(kDone(l.id), {});
          const n = Object.keys(done).filter((k) => done[k]).length;
          const pct = Math.round((n / Math.max(1, l.fileCount)) * 100);
          const missing: string[] = [];
          if (!l.classAudio.length) missing.push("audio sách học");
          if (!l.wbAudio.length) missing.push("audio workbook");
          if (!l.tests && !l.testsPending) missing.push("đề");
          return (
            <button key={l.id} className={"levelcard lv" + (i + 1)} disabled={!l.present} onClick={() => onOpen(l.id)}>
              <div className="lc-top">
                <span className="lc-n">{i + 1}</span>
                <span className="cefr">{l.cefr}</span>
              </div>
              <div className="lc-name">{l.name}</div>
              <div className="lc-meta">
                {l.books.length} sách · {l.classAudio.length + l.wbAudio.length} audio · {l.fileCount} File
              </div>
              <div className="progress"><i style={{ width: pct + "%" }} /></div>
              <div className="lc-foot">
                <span>{n}/{l.fileCount} File</span>
                {missing.length > 0 && <span className="warn" title={"Chưa có: " + missing.join(", ")}>thiếu {missing.join(", ")}</span>}
              </div>
            </button>
          );
        })}
      </div>
      <div className="tips">
        <div><b>📖 Đọc sách</b> Lăn chuột để cuộn, Ctrl + lăn để phóng to. Nút <span className="mk demo">▶ 1.2</span> trên trang phát đúng bài nghe đó.</div>
        <div><b>𝐓 Ghi chú</b> Chọn công cụ Gõ chữ rồi bấm lên trang để viết; kéo ✥ để di chuyển, 🗑 để xoá. 🖍 Tô để đánh dấu.</div>
        <div><b>🌐 Dịch</b> Bôi đen chữ ở bất kỳ đâu (sách, bài tập, đề) để xem nghĩa tiếng Việt và lưu vào Sổ từ.</div>
        <div><b>⌨️ Phím tắt</b> Space phát/dừng · ← → tua 5 giây · PageUp/PageDown lật trang · Esc thoát công cụ.</div>
      </div>
      <footer className="home-foot">
        <span className="muted small ellipsis" title={root}>Thư mục dữ liệu: {root}</span>
        <button className="btn ghost small" onClick={onChange}>Đổi thư mục…</button>
        <button className="btn ghost small" onClick={onReload}>Tải lại thư viện</button>
        <span className="muted small">Dữ liệu quét lúc {lib.generated.replace("T", " ")}</span>
      </footer>
    </div>
  );
}
