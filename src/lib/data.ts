import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Exercises, Library } from "./types";

const ROOT_KEY = "nef.root";

export const isTauri = () => typeof (window as any).__TAURI_INTERNALS__ !== "undefined";

export function getRoot(): string | null {
  try {
    return localStorage.getItem(ROOT_KEY);
  } catch {
    return null;
  }
}

export function setRoot(p: string | null) {
  try {
    if (p) localStorage.setItem(ROOT_KEY, p);
    else localStorage.removeItem(ROOT_KEY);
  } catch {
    /* bo qua */
  }
}

/** Ghep duong dan tuong doi (dau /) voi thu muc goc, theo kieu cua he dieu hanh. */
export function absPath(root: string, rel: string): string {
  const win = root.includes("\\") || /^[A-Za-z]:/.test(root);
  const sep = win ? "\\" : "/";
  const r = root.replace(/[\\/]+$/, "");
  return r + sep + rel.split("/").join(sep);
}

/** URL de webview doc file (audio, pdf, json). */
export function fileUrl(root: string, rel: string): string {
  const abs = absPath(root, rel);
  if (!isTauri()) return "/" + rel; // che do xem thu tren trinh duyet
  return convertFileSrc(abs);
}

export async function allowRoot(root: string): Promise<boolean> {
  if (!isTauri()) return true;
  return invoke<boolean>("allow_data_dir", { path: root });
}

export async function loadLibrary(root: string): Promise<Library> {
  const res = await fetch(fileUrl(root, "_nef_data/library.json"));
  if (!res.ok) throw new Error("Không đọc được _nef_data/library.json (" + res.status + ")");
  return res.json();
}

const exCache = new Map<string, Exercises>();
export async function loadExercises(root: string, rel: string): Promise<Exercises> {
  const key = root + "|" + rel;
  if (exCache.has(key)) return exCache.get(key)!;
  const res = await fetch(fileUrl(root, rel));
  if (!res.ok) throw new Error("Không đọc được " + rel);
  const ex = (await res.json()) as Exercises;
  exCache.set(key, ex);
  return ex;
}

export async function openExternal(root: string, rel: string) {
  const abs = absPath(root, rel);
  if (!isTauri()) {
    window.open(fileUrl(root, rel), "_blank");
    return;
  }
  const { openPath } = await import("@tauri-apps/plugin-opener");
  await openPath(abs);
}

export async function pickFolder(): Promise<string | null> {
  if (!isTauri()) {
    const p = window.prompt("Nhập đường dẫn thư mục dữ liệu (chế độ xem thử):", "");
    return p || null;
  }
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ directory: true, multiple: false, title: "Chọn thư mục 'Tiếng anh'" });
  return typeof r === "string" ? r : null;
}

const syncCache = new Map<string, Promise<any>>();
export function loadJson<T>(root: string, rel: string): Promise<T | null> {
  const key = root + "|" + rel;
  if (!syncCache.has(key)) {
    syncCache.set(
      key,
      fetch(fileUrl(root, rel))
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    );
  }
  return syncCache.get(key)!;
}
