import React, { useEffect, useState } from "react";
import { allowRoot, getRoot, loadLibrary, pickFolder, setRoot } from "./lib/data";
import type { Library } from "./lib/types";
import { PlayerProvider } from "./components/Player";
import LevelView from "./pages/LevelView";
import { flush, initUserStore, kActivity, kDone, kLast, kLessonDone, store, today, usePersist } from "./lib/store";
import Translator, { kWords, SavedWord } from "./components/Translator";
import Toaster from "./components/Toast";
import Words from "./pages/Words";
import Review, { dueCount } from "./pages/Review";
import Search from "./pages/Search";

type State =
  | { kind: "setup"; msg?: string }
  | { kind: "loading" }
  | { kind: "ready"; root: string; lib: Library };

type View = { v: "home" } | { v: "level"; id: string; file?: number | null } | { v: "words" } | { v: "review" } | { v: "search" };

export default function App() {
  const [st, setSt] = useState<State>({ kind: "loading" });
  const [view, setViewState] = useState<View>({ v: "home" });
  const [prev, setPrev] = useState<View>({ v: "home" });
  const setView = (v: View) => {
    setPrev(view);
    setViewState(v);
  };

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
      flush();
      await initUserStore(root);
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
          <p className="muted small">Tiến độ, ghi chú và sổ từ được lưu ngay trong thư mục dữ liệu (_nef_data/user) — chép thư mục sang máy khác là mang theo hết.</p>
        </div>
      </div>
    );
  }

  const { root, lib } = st;
  const back = () => setViewState(prev.v === view.v ? { v: "home" } : prev);
  const openAt = (level: string, role: string, page: number) => {
    store.write(`role.${level}`, role);
    store.write(`page.${level}.${role}`, page);
    store.write(`tab.${level}`, "books");
    setView({ v: "level", id: level });
  };

  let body: React.ReactNode;
  if (view.v === "words") body = <Words onBack={back} />;
  else if (view.v === "review") body = <Review onBack={back} />;
  else if (view.v === "search") body = <Search root={root} lib={lib} onBack={back} onOpen={openAt} />;
  else if (view.v === "level") {
    const level = lib.levels.find((l) => l.id === view.id)!;
    body = (
      <LevelView
        key={level.id}
        root={root}
        level={level}
        initialFile={view.file}
        onBack={() => setViewState({ v: "home" })}
        onWords={() => setView({ v: "words" })}
        onSearch={() => setView({ v: "search" })}
      />
    );
  } else
    body = (
      <Home
        lib={lib}
        root={root}
        onOpen={(id, f) => setView({ v: "level", id, file: f ?? null })}
        onChange={choose}
        onReload={() => open(root)}
        go={(v) => setView({ v } as View)}
      />
    );

  return (
    <PlayerProvider root={root}>
      <div className="app">{body}</div>
      <Translator />
      <Toaster />
    </PlayerProvider>
  );
}

function streakOf(act: Record<string, number>) {
  let n = 0;
  const d = new Date();
  // hom nay chua hoc thi van tinh chuoi tu hom qua
  const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  if (!(act[key(d)] >= 1)) d.setDate(d.getDate() - 1);
  while (act[key(d)] >= 1) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

function Home({ lib, root, onOpen, onChange, onReload, go }: {
  lib: Library;
  root: string;
  onOpen: (id: string, file?: number) => void;
  onChange: () => void;
  onReload: () => void;
  go: (v: "words" | "review" | "search") => void;
}) {
  const [words] = usePersist<SavedWord[]>(kWords, []);
  const [act] = usePersist<Record<string, number>>(kActivity, {});
  const last = store.read<{ level: string; file: number } | null>(kLast, null);
  const lastLevel = last && lib.levels.find((l) => l.id === last.level);
  const due = dueCount();
  const mins = act[today()] || 0;
  const streak = streakOf(act);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { k, m: act[k] || 0, label: ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d.getDay()] };
  });
  const maxM = Math.max(30, ...days.map((d) => d.m));
  const totalH = Math.round(Object.values(act).reduce((a, b) => a + b, 0) / 6) / 10;

  return (
    <div className="home scroll">
      <header className="home-head">
        <div>
          <h1>New English File</h1>
          <div className="muted">6 cấp độ · sách, audio, bài tập và đề kiểm tra</div>
        </div>
        <div className="row" style={{ marginBottom: 0 }}>
          <button className="btn" onClick={() => go("search")}>🔍 Tìm trong sách</button>
          <button className="btn" onClick={() => go("words")}>⭐ Sổ từ ({words.length})</button>
        </div>
      </header>

      <section className="today">
        <div className="t-card main">
          <div className="t-h">Hôm nay</div>
          {lastLevel ? (
            <button className="btn primary big" onClick={() => onOpen(lastLevel.id, last!.file)}>
              ▶ Học tiếp: {lastLevel.name} · File {last!.file}
            </button>
          ) : (
            <div className="muted">Chọn một cấp độ bên dưới để bắt đầu.</div>
          )}
          <button className={"btn" + (due ? " warnbtn" : "")} onClick={() => go("review")} disabled={!words.length}>
            🧠 Ôn từ vựng {due ? `(${due} thẻ cần ôn)` : words.length ? "(đã ôn xong)" : ""}
          </button>
        </div>
        <div className="t-card">
          <div className="t-h">Thời gian học</div>
          <div className="t-big">{mins} <small>phút hôm nay</small></div>
          <div className="bars">
            {days.map((d) => (
              <div key={d.k} className="bar" title={`${d.k}: ${d.m} phút`}>
                <i style={{ height: `${(d.m / maxM) * 100}%` }} className={d.k === today() ? "now" : ""} />
                <span>{d.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="t-card">
          <div className="t-h">Chuỗi ngày học</div>
          <div className="t-big">🔥 {streak} <small>ngày liên tiếp</small></div>
          <div className="muted small">Tổng cộng {totalH} giờ. Học ít nhất 1 phút mỗi ngày để giữ chuỗi.</div>
        </div>
      </section>

      <div className="levels">
        {lib.levels.map((l, i) => {
          const done = store.read<Record<string, boolean>>(kDone(l.id), {});
          const ld = store.read<Record<string, boolean>>(kLessonDone(l.id), {});
          const n = Object.keys(done).filter((k) => done[k]).length;
          const nl = Object.keys(ld).filter((k) => ld[k]).length;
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
                <span>{n}/{l.fileCount} File{nl ? ` · ${nl} bài` : ""}</span>
                {missing.length > 0 && <span className="warn" title={"Chưa có: " + missing.join(", ")}>thiếu {missing.join(", ")}</span>}
              </div>
            </button>
          );
        })}
      </div>
      <div className="tips">
        <div><b>📖 Đọc sách</b> Lăn chuột để cuộn, Ctrl + lăn để phóng to. Nút <span className="mk demo">▶ 1.2</span> trên trang phát đúng bài nghe. Nút ◫ để xem kèm Teacher's Book / Key.</div>
        <div><b>✍️ Ghi chú</b> Nháy đúp để gõ chữ, giữ chuột 0,5s rồi kéo để vẽ / tích ô. 🖍 Tô, 🧽 Tẩy.</div>
        <div><b>🎧 Luyện nghe</b> Bấm 📝 trên thanh phát nhạc để xem phụ đề, chép chính tả từng câu hoặc nói đuổi (cần tạo phụ đề 1 lần).</div>
        <div><b>🌐 Bôi đen</b> Dịch, phiên âm, kiểm tra ngữ pháp, phân tích cấu trúc câu. ⭐ lưu từ để ôn kiểu Anki.</div>
      </div>
      <footer className="home-foot">
        <span className="muted small ellipsis" title={root}>Thư mục dữ liệu: {root} · tiến độ lưu trong _nef_data\user</span>
        <button className="btn ghost small" onClick={onChange}>Đổi thư mục…</button>
        <button className="btn ghost small" onClick={onReload}>Tải lại thư viện</button>
        <span className="muted small">Dữ liệu quét lúc {lib.generated.replace("T", " ")}</span>
      </footer>
    </div>
  );
}
