import React, { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { fileUrl, openExternal } from "../lib/data";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const docCache = new Map<string, Promise<pdfjs.PDFDocumentProxy>>();
function getDoc(url: string) {
  if (!docCache.has(url)) {
    const p = pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: false }).promise;
    p.catch(() => docCache.delete(url));
    docCache.set(url, p);
  }
  return docCache.get(url)!;
}

interface Props {
  root: string;
  src: string;
  page: number;
  onPage: (p: number) => void;
  toolbarExtra?: React.ReactNode;
}

export default function PdfView({ root, src, page, onPage, toolbarExtra }: Props) {
  const url = fileUrl(root, src);
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [err, setErr] = useState("");
  const [zoom, setZoom] = useState(1);
  const [fitH, setFitH] = useState(true);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState(String(page));
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const task = useRef<pdfjs.RenderTask | null>(null);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(600);

  useEffect(() => setInput(String(page)), [page]);

  useEffect(() => {
    let alive = true;
    setDoc(null);
    setErr("");
    setLoading(true);
    getDoc(url)
      .then((d) => alive && setDoc(d))
      .catch((e) => alive && setErr("Không mở được PDF: " + (e?.message || e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [url]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth - 24);
      setHeight(el.clientHeight - 24);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!doc) return;
    const p = Math.min(Math.max(1, page), doc.numPages);
    let cancelled = false;
    setLoading(true);
    doc.getPage(p).then((pg) => {
      if (cancelled || !canvas.current) return;
      const base = pg.getViewport({ scale: 1 });
      let scale = (width / base.width) * zoom;
      if (fitH) scale = (height / base.height) * zoom;
      const dpr = window.devicePixelRatio || 1;
      const vp = pg.getViewport({ scale: scale * dpr });
      const c = canvas.current;
      c.width = vp.width;
      c.height = vp.height;
      c.style.width = vp.width / dpr + "px";
      c.style.height = vp.height / dpr + "px";
      task.current?.cancel();
      const t = pg.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      task.current = t;
      t.promise.catch(() => {}).finally(() => !cancelled && setLoading(false));
      // nap truoc trang ke tiep
      if (p < doc.numPages) doc.getPage(p + 1).catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [doc, page, width, height, zoom, fitH]);

  const total = doc?.numPages ?? 0;
  const go = (p: number) => onPage(Math.min(Math.max(1, p), total || 1));

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "PageDown") go(page + 1);
      if (e.code === "PageUp") go(page - 1);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  return (
    <div className="pdf">
      <div className="pdf-bar">
        <button className="icon" onClick={() => go(page - 1)} title="Trang trước (PageUp)">‹</button>
        <input
          className="pg"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go(parseInt(input) || 1)}
          onBlur={() => go(parseInt(input) || 1)}
        />
        <span className="muted">/ {total || "…"}</span>
        <button className="icon" onClick={() => go(page + 1)} title="Trang sau (PageDown)">›</button>
        <span className="sep" />
        <button className="icon" onClick={() => setZoom((z) => Math.max(0.4, z - 0.1))}>−</button>
        <span className="muted">{Math.round(zoom * 100)}%</span>
        <button className="icon" onClick={() => setZoom((z) => Math.min(3, z + 0.1))}>+</button>
        <button className={"chip" + (fitH ? " on" : "")} onClick={() => setFitH(!fitH)} title="Vừa chiều cao / vừa chiều rộng">
          {fitH ? "Vừa trang" : "Vừa ngang"}
        </button>
        <span className="sep" />
        {toolbarExtra}
        <span style={{ flex: 1 }} />
        {loading && <span className="muted">Đang tải…</span>}
        <button className="chip" onClick={() => openExternal(root, src)} title="Mở bằng app đọc PDF của máy">Mở ngoài ↗</button>
      </div>
      <div className="pdf-box" ref={box}>
        {err ? <div className="empty">{err}</div> : <canvas ref={canvas} />}
      </div>
    </div>
  );
}
