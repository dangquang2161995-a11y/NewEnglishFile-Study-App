// Luu tien do, diem, trang sach... trong localStorage cua app (nam tren may, khong nam o o du lieu).
import { useCallback, useEffect, useState } from "react";

const PREFIX = "nef.v1.";

function read<T>(key: string, def: T): T {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v == null ? def : (JSON.parse(v) as T);
  } catch {
    return def;
  }
}

function write<T>(key: string, v: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(v));
    window.dispatchEvent(new CustomEvent("nef-store", { detail: key }));
  } catch {
    /* bo qua */
  }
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
export const kScore = (level: string) => `score.${level}`; // Record<exerciseKey, {right,total,at}>
export const kPage = (level: string, role: string) => `page.${level}.${role}`; // trang dang doc
export const kFilePage = (level: string, role: string) => `filepage.${level}.${role}`; // Record<fileNo, page>
export const kLast = "last"; // {level, file}

export interface Score {
  right: number;
  total: number;
  at: number;
}

export function saveScore(level: string, key: string, right: number, total: number) {
  const all = read<Record<string, Score>>(kScore(level), {});
  const old = all[key];
  if (!old || right / Math.max(total, 1) >= old.right / Math.max(old.total, 1) || Date.now() - old.at > 0) {
    all[key] = { right, total, at: Date.now() };
  }
  write(kScore(level), all);
}
