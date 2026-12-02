import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { fileUrl, openExternal } from "../lib/data";
import { store } from "../lib/store";
import { toast } from "./Toast";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// ---------------------------------------------------------------- cache
const docCache = new Map<string, Promise<pdfjs.PDFDocumentProxy>>();
function getDoc(url: string) {
  if (!docCache.has(url)) {
    const p = pdfjs.getDocument({ url, disableAutoFetch: true }).promise;
    p.catch(() => docCache.delete(url));
    docCache.set(url, p);
  }
  return docCache.get(url)!;
}
type OcrWords = Record<string, [number, number, number, number, string][]>;
const ocrCache = new Map<string, Promise<OcrWords | null>>();
function getOcr(url: string) {
  if (!ocrCache.has(url)) {
    ocrCache.set(
      url,
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (j ? (j.pages as OcrWords) : null))
        .catch(() => null)
    );
  }
  return ocrCache.get(url)!;
}

// ---------------------------------------------------------------- ghi chu
export interface Annot {
  id: string;
  page: number;
  type: "text" | "hl" | "ink";
  x: number; // 0..1 theo chieu rong trang
  y: number; // 0..1 theo chieu cao trang
  w?: number;
  h?: number;
  text?: string;
  size?: number; // co chu, theo phan nghin chieu rong trang
  color?: string;
  points?: number[]; // net ve: x1,y1,x2,y2... (0..1)
  width?: number; // do day net ve, phan nghin chieu rong trang
}
const annKey = (src: string) => `ann.${src}`;
const COLORS = ["#c0262d", "#1d4ed8", "#15803d", "#111827"];
const HL = ["rgba(250,204,21,.38)", "rgba(74,222,128,.35)", "rgba(96,165,250,.35)", "rgba(244,114,182,.35)"];

export interface Marker {
  id: string;
  page: number;
  x: number | null;
  y: number | null;
  approx?: boolean;
  guess?: boolean;
  user?: boolean;
  label?: string;
}

type Tool = "select" | "text" | "hl" | "pen" | "erase" | "place";
const PEN_W = [2.2, 4, 7];

interface Props {
  root: string;
  src: string;
  ocr?: string;
  page: number; // trang can nhay toi
  jump?: number; // tang so nay de buoc nhay lai cung trang
  onPage: (p: number) => void;
  markers?: Marker[];
  activeMarker?: string | null;
  onMarker?: (id: string) => void;
  onMarkerMenu?: (m: Marker) => void;
  placing?: string | null; // dang gan bai nghe nay vao trang
  onPlace?: (page: number, x: number, y: number) => void;
  toolbarExtra?: React.ReactNode;
}

export default function PdfView({ root, src, ocr, page, jump, onPage, markers, activeMarker, onMarker, onMarkerMenu, placing, onPlace, toolbarExtra }: Props) {
  const url = fileUrl(root, src);
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [base, setBase] = useState<{ w: number; h: number }>({ w: 600, h: 800 });
  const [err, setErr] = useState("");
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState<"page" | "width">(() => store.read("pdf.fit", "width"));
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [cur, setCur] = useState(page);
  const [input, setInput] = useState(String(page));
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState(0);
  const [penW, setPenW] = useState(1);
  const [guide, setGuide] = useState<boolean>(() => !store.read("guide.seen", false));
  const [ocrWords, setOcrWords] = useState<OcrWords | null>(null);
  const [annots, setAnnotsState] = useState<Annot[]>(() => store.read(annKey(src), []));
  const [selAnn, setSelAnn] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const reported = useRef(page);
  const pendingJump = useRef<number | null>(page);

  useEffect(() => store.write("pdf.fit", fit), [fit]);

  // nap tai lieu
  useEffect(() => {
    let alive = true;
    setDoc(null);
    setErr("");
    getDoc(url)
      .then(async (d) => {
        const p1 = await d.getPage(Math.min(3, d.numPages));
        const vp = p1.getViewport({ scale: 1 });
        if (!alive) return;
        setBase({ w: vp.width, h: vp.height });
        setDoc(d);
      })
      .catch((e) => alive && setErr("Không mở được PDF: " + (e?.message || e)));
    setAnnotsState(store.read(annKey(src), []));
    pendingJump.current = page;
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    setOcrWords(null);
    if (ocr) getOcr(fileUrl(root, ocr)).then(setOcrWords);
  }, [root, ocr]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = useMemo(() => {
    const sw = (box.w - 40) / base.w;
    const sh = (box.h - 24) / base.h;
    return Math.max(0.2, (fit === "width" ? sw : Math.min(sw, sh)) * zoom);
  }, [box, base, fit, zoom]);
  const pw = Math.round(base.w * scale);
  const ph = Math.round(base.h * scale);
  const GAP = 14;
  const total = doc?.numPages ?? 0;

  const scrollToPage = useCallback(
    (p: number, smooth = false) => {
      const el = scroller.current;
      if (!el || !total) return;
      const target = Math.min(Math.max(1, p), total);
      el.scrollTo({ top: (target - 1) * (ph + GAP), behavior: smooth ? "smooth" : "auto" });
      if (!smooth) {
        reported.current = target;
        setCur(target);
        setInput(String(target));
      }
    },
    [ph, total]
  );

  // nhay trang khi ben ngoai yeu cau (doi page/jump), hoac khi tai lieu vua mo
  const lastReq = useRef({ page, jump });
  useLayoutEffect(() => {
    const changed = page !== lastReq.current.page || jump !== lastReq.current.jump;
    if (changed && (page !== reported.current || jump !== lastReq.current.jump)) pendingJump.current = page;
    lastReq.current = { page, jump };
    if (pendingJump.current != null && total) {
      scrollToPage(pendingJump.current);
      pendingJump.current = null;
    }
  });

  // giu dung trang khi doi zoom
  const lastScale = useRef(scale);
  useLayoutEffect(() => {
    if (lastScale.current !== scale && total) {
      scrollToPage(reported.current);
      lastScale.current = scale;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el || !total) return;
    const p = Math.min(total, Math.max(1, Math.floor((el.scrollTop + el.clientHeight * 0.35) / (ph + GAP)) + 1));
    if (p !== cur) {
      setCur(p);
      setInput(String(p));
    }
    if (p !== reported.current) {
      reported.current = p;
      onPage(p);
    }
  };

  // Ctrl + lan chuot = phong to
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom((z) => Math.min(4, Math.max(0.3, +(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)).toFixed(2))));
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  // ---- ghi chu
  const setAnnots = (fn: (a: Annot[]) => Annot[]) => {
    setAnnotsState((old) => {
      const nv = fn(old);
      store.write(annKey(src), nv);
      return nv;
    });
  };
  const addAnn = (a: Annot) => setAnnots((x) => [...x, a]);
  const updAnn = (id: string, patch: Partial<Annot>) => setAnnots((x) => x.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const removeAnn = (id: string) => {
    setAnnots((x) => x.filter((a) => a.id !== id));
    setSelAnn(null);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t?.tagName === "INPUT" || t?.tagName === "TEXTAREA" || t?.isContentEditable) return;
      if (e.code === "PageDown") (e.preventDefault(), scrollToPage(cur + 1, true));
      if (e.code === "PageUp") (e.preventDefault(), scrollToPage(cur - 1, true));
      if (e.code === "Escape") (setTool("select"), setSelAnn(null), placing && onPlace?.(-1, 0, 0));
      if ((e.key === "Delete" || e.key === "Backspace") && selAnn) removeAnn(selAnn);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const annByPage = useMemo(() => {
    const m: Record<number, Annot[]> = {};
    annots.forEach((a) => (m[a.page] = m[a.page] || []).push(a));
    return m;
  }, [annots]);
  const markByPage = useMemo(() => {
    const m: Record<number, Marker[]> = {};
    (markers || []).forEach((k) => (m[k.page] = m[k.page] || []).push(k));
    return m;
  }, [markers]);

  const nAnn = annots.length;
  const clearPage = () => {
    const n = (annByPage[cur] || []).length;
    if (!n) return;
    if (window.confirm(`Xoá ${n} ghi chú trên trang ${cur}?`)) {
      setAnnots((x) => x.filter((a) => a.page !== cur));
      toast("Đã xoá ghi chú trang " + cur);
    }
  };

  const visibleFrom = Math.max(1, cur - 2);
  const visibleTo = Math.min(total, cur + 3);

  return (
    <div className="pdf">
      <div className="pdf-bar">
        <div className="grp">
          <button className="icon" onClick={() => scrollToPage(cur - 1, true)} title="Trang trước (PageUp)">‹</button>
          <input
            className="pg"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && scrollToPage(parseInt(input) || 1)}
            onBlur={() => setInput(String(cur))}
          />
          <span className="muted small">/ {total || "…"}</span>
          <button className="icon" onClick={() => scrollToPage(cur + 1, true)} title="Trang sau (PageDown)">›</button>
        </div>
        <div className="grp">
          <button className="icon" onClick={() => setZoom((z) => Math.max(0.3, +(z / 1.15).toFixed(2)))} title="Thu nhỏ (Ctrl + lăn chuột)">−</button>
          <button className="chip slim" onClick={() => setZoom(1)} title="Về 100%">{Math.round(zoom * 100)}%</button>
          <button className="icon" onClick={() => setZoom((z) => Math.min(4, +(z * 1.15).toFixed(2)))} title="Phóng to (Ctrl + lăn chuột)">+</button>
          <button className="chip slim" onClick={() => (setFit(fit === "width" ? "page" : "width"), setZoom(1))} title="Đổi chế độ vừa khung">
            {fit === "width" ? "↔ Vừa ngang" : "⤢ Vừa trang"}
          </button>
        </div>
        <div className="grp tools">
          <button className={"tool" + (tool === "select" ? " on" : "")} onClick={() => setTool("select")} title="Chọn: bôi đen chữ để dịch · nháy đúp để gõ chữ · giữ chuột 0,5s rồi kéo để vẽ">
            🖱 <span className="tl">Chọn</span>
          </button>
          <button className={"tool" + (tool === "pen" ? " on" : "")} onClick={() => setTool(tool === "pen" ? "select" : "pen")} title="Bút vẽ: kéo chuột để vẽ, tích ô, khoanh đáp án">
            ✏️ <span className="tl">Bút</span>
          </button>
          <button className={"tool" + (tool === "text" ? " on" : "")} onClick={() => setTool(tool === "text" ? "select" : "text")} title="Bấm vào chỗ bất kỳ trên trang để gõ chữ (hoặc nháy đúp ở chế độ Chọn)">
            𝐓 <span className="tl">Gõ chữ</span>
          </button>
          <button className={"tool" + (tool === "hl" ? " on" : "")} onClick={() => setTool(tool === "hl" ? "select" : "hl")} title="Kéo chuột để tô vùng">
            🖍 <span className="tl">Tô</span>
          </button>
          <button className={"tool" + (tool === "erase" ? " on" : "")} onClick={() => setTool(tool === "erase" ? "select" : "erase")} title="Tẩy: bấm hoặc kéo qua nét vẽ / chữ / vùng tô để xoá">
            🧽 <span className="tl">Tẩy</span>
          </button>
          {tool !== "erase" && (
            <span className="swatches">
              {(tool === "hl" ? HL : COLORS).map((c, i) => (
                <button key={i} className={"sw" + (i === color ? " on" : "")} style={{ background: c }} onClick={() => setColor(i)} title="Màu" />
              ))}
              {(tool === "pen" || tool === "select") &&
                PEN_W.map((_, i) => (
                  <button key={"w" + i} className={"pw" + (i === penW ? " on" : "")} onClick={() => setPenW(i)} title="Độ dày nét vẽ">
                    <i style={{ height: 2 + i * 2 }} />
                  </button>
                ))}
            </span>
          )}
          {(annByPage[cur] || []).length > 0 && (
            <button className="icon small" onClick={clearPage} title={`Xoá mọi ghi chú trên trang này (${nAnn} ghi chú trong cả sách)`}>🗑</button>
          )}
        </div>
        {toolbarExtra && <div className="grp">{toolbarExtra}</div>}
        <span style={{ flex: 1 }} />
        <button className="chip slim" onClick={() => setGuide(true)} title="Hướng dẫn dùng phần sách">❓ <span className="tl">Hướng dẫn</span></button>
        <button className="chip slim" onClick={() => openExternal(root, src)} title="Mở bằng app đọc PDF của máy"><span className="tl">Mở ngoài </span>↗</button>
      </div>
      {guide && <Guide onClose={() => (setGuide(false), store.write("guide.seen", true))} />}
      {placing && <div className="pdf-hint place">📍 Bấm vào chỗ có số bài <b>{placing}</b> trên trang để gắn nút nghe. Esc để huỷ.</div>}
      {tool === "text" && <div className="pdf-hint">Bấm vào vị trí muốn gõ chữ trên trang. Esc để thoát.</div>}
      {tool === "hl" && <div className="pdf-hint">Kéo chuột để tô vùng cần đánh dấu. Esc để thoát.</div>}
      {tool === "pen" && <div className="pdf-hint">Kéo chuột để vẽ (tích ô, khoanh đáp án…). Esc để thoát. Dùng 🧽 Tẩy để xoá nét.</div>}
      {tool === "erase" && <div className="pdf-hint">Bấm hoặc kéo chuột qua nét vẽ, chữ, vùng tô để xoá. Esc để thoát.</div>}
      <div className={"pdf-scroll tool-" + (placing ? "place" : tool)} ref={scroller} onScroll={onScroll} onMouseDown={(e) => e.target === e.currentTarget && setSelAnn(null)}>
        {err ? (
          <div className="empty">{err}</div>
        ) : !doc ? (
          <div className="empty">Đang mở sách…</div>
        ) : (
          <div className="pdf-pages" style={{ height: total * (ph + GAP), width: pw }}>
            {Array.from({ length: Math.max(0, visibleTo - visibleFrom + 1) }, (_, i) => visibleFrom + i).map((p) => (
              <PageView
                key={p}
                doc={doc}
                n={p}
                top={(p - 1) * (ph + GAP)}
                w={pw}
                h={ph}
                ocr={ocrWords?.[String(p)]}
                tool={placing ? "place" : tool}
                onPlace={onPlace}
                onMarkerMenu={onMarkerMenu}
                penW={PEN_W[penW]}
                color={color}
                annots={annByPage[p] || []}
                selAnn={selAnn}
                setSelAnn={setSelAnn}
                addAnn={(a) => {
                  addAnn(a);
                  if (a.type === "text" && tool === "text") setTool("select");
                }}
                updAnn={updAnn}
                removeAnn={removeAnn}
                markers={markByPage[p] || []}
                activeMarker={activeMarker}
                onMarker={onMarker}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 1 trang
function PageView(props: {
  doc: pdfjs.PDFDocumentProxy;
  n: number;
  top: number;
  w: number;
  h: number;
  ocr?: [number, number, number, number, string][];
  tool: Tool;
  color: number;
  penW: number;
  annots: Annot[];
  selAnn: string | null;
  setSelAnn: (id: string | null) => void;
  addAnn: (a: Annot) => void;
  updAnn: (id: string, p: Partial<Annot>) => void;
  removeAnn: (id: string) => void;
  markers: Marker[];
  activeMarker?: string | null;
  onMarker?: (id: string) => void;
  onMarkerMenu?: (m: Marker) => void;
  onPlace?: (page: number, x: number, y: number) => void;
}) {
  const { doc, n, top, w, h, ocr, tool, color, annots } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const textDiv = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [hasText, setHasText] = useState<boolean | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [ink, setInk] = useState<number[] | null>(null); // net dang ve
  const press = useRef<{ t: number; x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let task: pdfjs.RenderTask | null = null;
    let tl: any = null;
    const timer = setTimeout(() => {
      doc.getPage(n).then(async (pg) => {
        if (cancelled || !canvas.current) return;
        const base = pg.getViewport({ scale: 1 });
        const s = w / base.width;
        const dpr = window.devicePixelRatio || 1;
        const vp = pg.getViewport({ scale: s * dpr });
        const c = canvas.current;
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        task = pg.render({ canvasContext: c.getContext("2d")!, viewport: vp });
        task.promise.catch(() => {});
        try {
          const tc = await pg.getTextContent();
          if (cancelled) return;
          const any = tc.items.some((it: any) => (it.str || "").trim());
          setHasText(any);
          if (any && textDiv.current) {
            textDiv.current.innerHTML = "";
            const vp1 = pg.getViewport({ scale: s });
            textDiv.current.style.setProperty("--scale-factor", String(s));
            tl = new (pdfjs as any).TextLayer({ textContentSource: tc, container: textDiv.current, viewport: vp1 });
            await tl.render();
          }
        } catch {
          setHasText(false);
        }
      });
    }, 30);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
      tl?.cancel?.();
    };
  }, [doc, n, w]);

  const relXY = (cx: number, cy: number) => {
    const r = pageRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (cx - r.left) / r.width)), y: Math.min(1, Math.max(0, (cy - r.top) / r.height)) };
  };
  const rel = (e: React.MouseEvent) => relXY(e.clientX, e.clientY);
  const isAnnTarget = (e: { target: EventTarget | null }) => !!(e.target as HTMLElement)?.closest?.(".ann, .mk, .note-bar");

  /** Bat dau ve 1 net, theo doi chuot tren ca cua so cho muot. */
  const startInk = (x: number, y: number) => {
    const pts = [x, y];
    setInk([...pts]);
    document.body.classList.add("drawing");
    window.getSelection()?.removeAllRanges();
    const mv = (ev: MouseEvent) => {
      const p = relXY(ev.clientX, ev.clientY);
      const lx = pts[pts.length - 2];
      const ly = pts[pts.length - 1];
      if (Math.hypot((p.x - lx) * w, (p.y - ly) * h) < 1.5) return;
      pts.push(+p.x.toFixed(4), +p.y.toFixed(4));
      setInk([...pts]);
      window.getSelection()?.removeAllRanges();
    };
    const up = () => {
      window.removeEventListener("mousemove", mv);
      window.removeEventListener("mouseup", up);
      document.body.classList.remove("drawing");
      setInk(null);
      if (pts.length === 2) pts.push(pts[0] + 0.002, pts[1] + 0.002); // 1 cham
      props.addAnn({ id: String(Date.now()), page: n, type: "ink", x: pts[0], y: pts[1], points: pts, color: COLORS[color], width: props.penW });
    };
    window.addEventListener("mousemove", mv);
    window.addEventListener("mouseup", up);
  };

  /** Tay: xoa moi ghi chu nam duoi con tro. */
  const eraseAt = (cx: number, cy: number) => {
    const ids = new Set<string>();
    document.elementsFromPoint(cx, cy).forEach((el) => {
      const a = (el as HTMLElement).closest?.("[data-ann]") as HTMLElement | null;
      if (a && pageRef.current?.contains(a)) ids.add(a.getAttribute("data-ann")!);
    });
    ids.forEach((id) => props.removeAnn(id));
  };
  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (tool === "erase") {
      e.preventDefault();
      eraseAt(e.clientX, e.clientY);
      return;
    }
    if (isAnnTarget(e)) return;
    const p = rel(e);
    if (tool === "place") {
      props.onPlace?.(n, Math.max(0, p.x - 0.02), Math.max(0, p.y - 0.008));
      e.preventDefault();
    } else if (tool === "text") {
      props.addAnn({ id: String(Date.now()), page: n, type: "text", x: p.x, y: p.y, text: "", size: 18, color: COLORS[color] });
      e.preventDefault();
    } else if (tool === "hl") {
      setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      e.preventDefault();
    } else if (tool === "pen") {
      e.preventDefault();
      startInk(p.x, p.y);
    } else {
      // che do Chon: giu chuot 0,5s khong di chuyen -> bat dau ve
      props.setSelAnn(null);
      const t = window.setTimeout(() => {
        if (!press.current) return;
        const st = press.current;
        press.current = null;
        startInk(st.x, st.y);
      }, 500);
      press.current = { t, x: p.x, y: p.y };
    }
  };
  const cancelPress = () => {
    if (press.current) {
      clearTimeout(press.current.t);
      press.current = null;
    }
  };
  const onMove = (e: React.MouseEvent) => {
    if (tool === "erase" && e.buttons === 1) eraseAt(e.clientX, e.clientY);
    if (press.current) {
      const p = rel(e);
      if (Math.hypot((p.x - press.current.x) * w, (p.y - press.current.y) * h) > 6) cancelPress();
    }
    if (!drag) return;
    const p = rel(e);
    setDrag({ ...drag, x1: p.x, y1: p.y });
  };
  const onUp = () => {
    cancelPress();
    if (!drag) return;
    const x = Math.min(drag.x0, drag.x1);
    const y = Math.min(drag.y0, drag.y1);
    const ww = Math.abs(drag.x1 - drag.x0);
    const hh = Math.abs(drag.y1 - drag.y0);
    if (ww > 0.005 && hh > 0.004) props.addAnn({ id: String(Date.now()), page: n, type: "hl", x, y, w: ww, h: hh, color: HL[color] });
    setDrag(null);
  };
  const onDbl = (e: React.MouseEvent) => {
    if (tool !== "select" && tool !== "pen") return;
    if (isAnnTarget(e)) return;
    cancelPress();
    window.getSelection()?.removeAllRanges();
    const p = rel(e);
    props.addAnn({ id: String(Date.now()), page: n, type: "text", x: p.x, y: p.y, text: "", size: 18, color: COLORS[color] });
  };
  // tay: bam hoac keo qua
  const eraseHandlers = (id: string) =>
    tool === "erase"
      ? {
          onMouseDown: (e: React.MouseEvent) => (e.stopPropagation(), e.preventDefault(), props.removeAnn(id)),
          onMouseEnter: (e: React.MouseEvent) => e.buttons === 1 && props.removeAnn(id),
        }
      : {};

  const H = (1000 * h) / w;
  const toPath = (pts: number[]) => {
    let d = "";
    for (let i = 0; i < pts.length; i += 2) d += (i ? "L" : "M") + (pts[i] * 1000).toFixed(1) + " " + (pts[i + 1] * H).toFixed(1);
    return d;
  };
  const inks = annots.filter((a) => a.type === "ink");

  return (
    <div
      ref={pageRef}
      className="pdf-page"
      style={{ top, width: w, height: h }}
      onMouseDown={onDown}
      onMouseMove={onMove}
      onMouseUp={onUp}
      onMouseLeave={onUp}
      onDoubleClick={onDbl}
    >
      <canvas ref={canvas} style={{ width: w, height: h }} />
      <div ref={textDiv} className="textLayer" style={{ display: hasText ? "block" : "none" }} />
      {hasText === false && ocr && ocr.length > 0 && (
        <svg className="ocrLayer" viewBox={`0 0 1000 ${Math.round(H)}`} preserveAspectRatio="none">
          {ocr.map((wd, i) => (
            <text key={i} x={wd[0] * 1000} y={(wd[1] + wd[3] * 0.82) * H} fontSize={wd[3] * H} textLength={Math.max(1, wd[2] * 1000)} lengthAdjust="spacingAndGlyphs">
              {wd[4] + " "}
            </text>
          ))}
        </svg>
      )}
      {annots
        .filter((a) => a.type === "hl")
        .map((a) => (
          <div
            key={a.id}
            className={"ann hl" + (props.selAnn === a.id ? " sel" : "")}
            data-ann={a.id}
            style={{ left: a.x * w, top: a.y * h, width: (a.w || 0) * w, height: (a.h || 0) * h, background: a.color }}
            onMouseDown={(e) => (e.stopPropagation(), props.setSelAnn(a.id))}
            {...eraseHandlers(a.id)}
          >
            {props.selAnn === a.id && tool !== "erase" && (
              <button className="ann-x" onMouseDown={(e) => (e.stopPropagation(), props.removeAnn(a.id))} title="Xoá">✕</button>
            )}
          </div>
        ))}
      {(inks.length > 0 || ink) && (
        <svg className={"inkLayer" + (tool === "select" || tool === "erase" ? " hit" : "")} viewBox={`0 0 1000 ${Math.round(H)}`} preserveAspectRatio="none">
          {inks.map((a) => (
            <g key={a.id} className={"ann ink" + (props.selAnn === a.id ? " sel" : "")}>
              <path data-ann={a.id} d={toPath(a.points || [])} stroke="transparent" strokeWidth={Math.max(14, (a.width || 3) * 4)} fill="none" strokeLinecap="round" strokeLinejoin="round"
                onMouseDown={(e) => {
                  if (tool === "erase") return;
                  e.stopPropagation();
                  props.setSelAnn(a.id);
                }}
                {...(eraseHandlers(a.id) as any)}
              />
              <path d={toPath(a.points || [])} stroke={a.color} strokeWidth={a.width || 3} fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
            </g>
          ))}
          {ink && <path d={toPath(ink)} stroke={COLORS[color]} strokeWidth={props.penW} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
      )}
      {inks
        .filter((a) => a.id === props.selAnn && tool !== "erase")
        .map((a) => {
          const xs = (a.points || []).filter((_, i) => i % 2 === 0);
          const ys = (a.points || []).filter((_, i) => i % 2 === 1);
          return (
            <button
              key={"x" + a.id}
              className="ann-x floating"
              style={{ left: Math.max(...xs) * w + 4, top: Math.min(...ys) * h - 12 }}
              onMouseDown={(e) => (e.stopPropagation(), props.removeAnn(a.id))}
              title="Xoá nét vẽ (Delete)"
            >
              ✕
            </button>
          );
        })}
      {annots
        .filter((a) => a.type === "text")
        .map((a) => (
          <TextNote key={a.id} a={a} w={w} h={h} sel={props.selAnn === a.id} setSel={props.setSelAnn} upd={props.updAnn} remove={props.removeAnn} erase={tool === "erase"} />
        ))}
      {props.markers
        .filter((m) => m.x != null && m.y != null && !m.approx)
        .map((m) => (
          <button
            key={m.id}
            className={"mk" + (props.activeMarker === m.id ? " on" : "") + (m.user ? " user" : "") + (m.guess ? " guess" : "")}
            style={{ left: Math.max(0, (m.x as number) * w - 2), top: Math.max(0, (m.y as number) * h - 2) }}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => props.onMarker?.(m.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              props.onMarkerMenu?.(m);
            }}
            title={"Nghe bài " + m.id + " · chuột phải để gỡ / sửa"}
          >
            ▶ {m.label || m.id}
          </button>
        ))}
      {(() => {
        const rest = props.markers.filter((m) => m.x == null || m.y == null || m.approx);
        if (!rest.length) return null;
        return (
          <div className="mk-stack" onMouseDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} title="Bài nghe thuộc trang này nhưng chưa xác định vị trí chính xác. Bấm để nghe; dùng 📍 để gắn đúng chỗ.">
            {rest.map((m) => (
              <button
                key={m.id}
                className={"mk side" + (props.activeMarker === m.id ? " on" : "")}
                onClick={() => props.onMarker?.(m.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  props.onMarkerMenu?.(m);
                }}
              >
                ▶ {m.label || m.id}
              </button>
            ))}
          </div>
        );
      })()}
      {drag && (
        <div
          className="ann hl drawing"
          style={{
            left: Math.min(drag.x0, drag.x1) * w,
            top: Math.min(drag.y0, drag.y1) * h,
            width: Math.abs(drag.x1 - drag.x0) * w,
            height: Math.abs(drag.y1 - drag.y0) * h,
            background: HL[color],
          }}
        />
      )}
      <div className="pg-num">{n}</div>
    </div>
  );
}

// ---------------------------------------------------------------- huong dan
function Guide({ onClose }: { onClose: () => void }) {
  const rows: [string, string, string][] = [
    ["📚", "Chọn sách", "Ô chọn trên thanh công cụ: Student's Book, Workbook, Teacher's Book, Key… Mỗi cuốn nhớ trang đang đọc."],
    ["🖱", "Cuộn & phóng to", "Lăn chuột để cuộn trang. Ctrl + lăn chuột để phóng to/thu nhỏ. PageUp / PageDown lật trang. Gõ số trang rồi Enter để nhảy tới."],
    ["▶", "Nghe đúng bài", "Nút ▶ 1.12 nằm ngay trên trang: bấm để phát bài đó. Cột phải (🎧 Nghe) có danh sách bài của File và mục \"Trên trang này\"."],
    ["📍", "Gắn nút nghe", "Trang chưa có nút ▶? Ở cột 🎧 Nghe bấm 📍 cạnh tên bài, rồi bấm lên chỗ có số bài trên trang. Chỉ cần làm 1 lần. Chuột phải vào nút để gỡ."],
    ["𝐓", "Gõ chữ", "Nháy đúp chuột trái vào chỗ bất kỳ trên trang (hoặc chọn 𝐓 Gõ chữ) rồi gõ. Bấm vào ô chữ để đổi màu, cỡ chữ, kéo ✥ để di chuyển."],
    ["✏️", "Vẽ / tích ô", "Giữ chuột trái 0,5 giây rồi kéo để vẽ (không cần đổi công cụ). Hoặc chọn ✏️ Bút để vẽ liên tục. Chọn màu và độ dày ở thanh công cụ."],
    ["🖍", "Tô & tẩy", "🖍 Tô: kéo để tô vùng. 🧽 Tẩy: bấm hoặc kéo qua nét vẽ / chữ / vùng tô để xoá. Hoặc bấm chọn rồi nhấn Delete."],
    ["🌐", "Bôi đen chữ", "Kéo chuột bôi đen chữ trên sách → hiện ô Dịch, Phiên âm, Ngữ pháp, Cấu trúc câu. ⭐ lưu vào Sổ từ vựng."],
    ["⌨️", "Phím tắt", "Space phát/dừng audio · ← → tua 5 giây · Esc thoát công cụ · Delete xoá ghi chú đang chọn."],
  ];
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Cách dùng phần sách</h2>
          <button className="icon" onClick={onClose}>✕</button>
        </div>
        <div className="guide">
          {rows.map(([i, t, d]) => (
            <div key={t} className="g-row">
              <div className="g-ic">{i}</div>
              <div>
                <b>{t}</b>
                <div className="muted">{d}</div>
              </div>
            </div>
          ))}
        </div>
        <p className="muted small">Ghi chú, nét vẽ và nút nghe bạn gắn đều lưu trong app trên máy này — file PDF gốc không bị thay đổi.</p>
        <button className="btn primary" onClick={onClose}>Đã hiểu</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- o chu go tren trang
function TextNote({ a, w, h, sel, setSel, upd, remove, erase }: {
  erase?: boolean;
  a: Annot;
  w: number;
  h: number;
  sel: boolean;
  setSel: (id: string | null) => void;
  upd: (id: string, p: Partial<Annot>) => void;
  remove: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fs = ((a.size || 18) / 1000) * w;
  useEffect(() => {
    if (ref.current) ref.current.innerText = a.text || "";
    if (!a.text && ref.current) {
      ref.current.focus();
      setSel(a.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    const ox = a.x;
    const oy = a.y;
    const mv = (ev: MouseEvent) =>
      upd(a.id, { x: Math.min(0.98, Math.max(0, ox + (ev.clientX - sx) / w)), y: Math.min(0.99, Math.max(0.01, oy + (ev.clientY - sy) / h)) });
    const up = () => {
      window.removeEventListener("mousemove", mv);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", mv);
    window.addEventListener("mouseup", up);
  };

  return (
    <div
      data-ann={a.id}
      className={"ann note" + (sel ? " sel" : "")}
      style={{ left: a.x * w, top: a.y * h - fs * 0.7 }}
      onMouseDown={(e) => {
        e.stopPropagation();
        if (erase) {
          e.preventDefault();
          remove(a.id);
        } else setSel(a.id);
      }}
      onMouseEnter={(e) => erase && e.buttons === 1 && remove(a.id)}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {sel && (
        <div className="note-bar" onMouseDown={(e) => e.preventDefault()}>
          <span className="handle" onMouseDown={startDrag} title="Kéo để di chuyển">✥</span>
          {COLORS.map((c) => (
            <button key={c} className={"sw small" + (a.color === c ? " on" : "")} style={{ background: c }} onClick={() => upd(a.id, { color: c })} />
          ))}
          <button className="icon small" title="Chữ nhỏ hơn" onClick={() => upd(a.id, { size: Math.max(8, (a.size || 18) - 2) })}>A−</button>
          <button className="icon small" title="Chữ to hơn" onClick={() => upd(a.id, { size: Math.min(80, (a.size || 18) + 2) })}>A+</button>
          <button className="icon small" title="Xoá ô chữ" onClick={() => remove(a.id)}>🗑</button>
        </div>
      )}
      <div
        ref={ref}
        className="note-text"
        contentEditable={!erase}
        suppressContentEditableWarning
        spellCheck={false}
        style={{ fontSize: fs, color: a.color }}
        onInput={(e) => upd(a.id, { text: (e.target as HTMLDivElement).innerText })}
        onBlur={(e) => {
          if (!(e.target as HTMLDivElement).innerText.trim()) remove(a.id);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") (e.target as HTMLDivElement).blur();
          e.stopPropagation();
        }}
      />
    </div>
  );
}
