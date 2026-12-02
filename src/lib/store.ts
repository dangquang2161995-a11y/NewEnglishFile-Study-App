// Luu tien do, diem, ghi chu, so tu… vao _nef_data/user/state.json trong thu muc du lieu,
// de chep thu muc "Tieng anh" sang may khac la mang theo het.
// (Che do xem thu tren trinh duyet: luu localStorage.)
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const PREFIX = "nef.v1.";
const FILE = "state.json";
const isTauri = () => typeof (window as any).__TAURI_INTERNALS__ !== "undefined";

let cache: Record<string, any> | null = null;
let root: string | null = null;
let timer: number | null = null;
let dirty = false;

function lsRead(key: string) {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v == null ? undefined : JSON.parse(v);
  } catch {
    return undefined;
  }
}

/** Nap du lieu nguoi dung tu thu muc du lieu (goi truoc khi hien app). */
export async function initUserStore(r: string): Promise<{ migrated: number }> {
  root = r;
  cache = {};
  let migrated = 0;
  if (isTauri()) {
    try {
      const txt = await invoke<string | null>("read_user_file", { root: r, name: FILE });
      if (txt) cache = JSON.parse(txt) || {};
    } catch {
      try {
        const bak = await invoke<string | null>("read_user_file", { root: r, name: FILE + ".bak" });
        if (bak) cache = JSON.parse(bak) || {};
      } catch {
        /* bo qua */
      }
    }
  }
  // chuyen du lieu cu (ban truoc luu trong app) sang file, chi lan dau
  if (!cache!["__migrated"]) {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        if (!k.startsWith(PREFIX)) continue;
        const key = k.slice(PREFIX.length);
        if (!(key in cache!)) {
          cache![key] = lsRead(key);
          migrated++;
        }
      }
    } catch {
      /* bo qua */
    }
    cache!["__migrated"] = Date.now();
    dirty = true;
    flush();
  }
  return { migrated };
}

export function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!dirty || !cache) return;
  dirty = false;
  if (isTauri() && root) {
    invoke("write_user_file", { root, name: FILE, content: JSON.stringify(cache) }).catch((e) => {
      dirty = true;
      console.error("Khong luu duoc du lieu", e);
    });
  }
}
window.addEventListener("beforeunload", flush);
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());

function read<T>(key: string, def: T): T {
  if (cache && key in cache) return cache[key] as T;
  if (!isTauri()) {
    const v = lsRead(key);
    if (v !== undefined) return v as T;
  }
  return def;
}

function write<T>(key: string, v: T) {
  if (!cache) cache = {};
  cache[key] = v;
  if (!isTauri()) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(v));
    } catch {
      /* bo qua */
    }
  }
  dirty = true;
  if (timer) clearTimeout(timer);
  timer = window.setTimeout(flush, 700);
  window.dispatchEvent(new CustomEvent("nef-store", { detail: key }));
}

export function allKeys(): string[] {
  return Object.keys(cache || {});
}

export function usePersist<T>(key: string, def: T): [T, (v: T | ((old: T) => T)) => void] {
  const [val, setVal] = useState<T>(() => read(key, def));
  useEffect(() => {
    setVal(read(key, def));
    const h = (e: Event) => {
      if ((e as CustomEvent).detail === key) setVal(read(key, def));
    };
    window.addEventListener("nef-store", h);
    return () => window.removeEventListener("nef-store", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback(
    (v: T | ((old: T) => T)) => {
      const nv = typeof v === "function" ? (v as (o: T) => T)(read(key, def)) : v;
      write(key, nv);
      setVal(nv);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );
  return [val, set];
}

export const store = { read, write };

// ---- cac khoa dung chung
export const kDone = (level: string) => `done.${level}`; // Record<"file-3", true>
export const kLessonDone = (level: string) => `lessondone.${level}`; // Record<"2B", true>
export const kScore = (level: string) => `score.${level}`; // Record<exerciseKey, {right,total,at}>
export const kPage = (level: string, role: string) => `page.${level}.${role}`;
export const kFilePage = (level: string, role: string) => `filepage.${level}.${role}`;
export const kLast = "last"; // {level, file}
export const kActivity = "activity"; // Record<"2026-12-02", phut>
export const kTestScores = "testscores"; // Record<src, {score,max,at,mins}[]>

export interface Score {
  right: number;
  total: number;
  at: number;
}

export function saveScore(level: string, key: string, right: number, total: number) {
  const all = read<Record<string, Score>>(kScore(level), {});
  const old = all[key];
  if (!old || right / Math.max(total, 1) >= old.right / Math.max(old.total, 1)) {
    all[key] = { right, total, at: Date.now() };
  } else {
    all[key] = { ...old, at: Date.now() };
  }
  write(kScore(level), all);
  logActivity(0);
}

// ---- thoi gian hoc: cong don so phut hoat dong moi ngay
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function logActivity(mins: number) {
  const a = read<Record<string, number>>(kActivity, {});
  a[today()] = (a[today()] || 0) + mins;
  write(kActivity, a);
}
let lastInput = Date.now();
["mousedown", "keydown", "wheel"].forEach((ev) => window.addEventListener(ev, () => (lastInput = Date.now()), { passive: true }));
setInterval(() => {
  const active = Date.now() - lastInput < 120000 && document.visibilityState === "visible";
  if ((active || (window as any).__nefPlaying) && cache) logActivity(1);
}, 60000);
