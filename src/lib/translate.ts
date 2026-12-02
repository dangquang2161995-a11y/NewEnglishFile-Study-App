// Dich Anh -> Viet. Can mang. Thu Google Translate truoc, loi thi dung MyMemory.
import { isTauri } from "./data";

const cache = new Map<string, string>();

async function httpGet(url: string): Promise<any> {
  if (isTauri()) {
    const { fetch } = await import("@tauri-apps/plugin-http");
    const r = await fetch(url, { method: "GET" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  const r = await window.fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function google(text: string): Promise<string> {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=" + encodeURIComponent(text);
  const j = await httpGet(url);
  return (j?.[0] || []).map((x: any) => x?.[0] || "").join("").trim();
}

async function mymemory(text: string): Promise<string> {
  const url = "https://api.mymemory.translated.net/get?langpair=en|vi&q=" + encodeURIComponent(text);
  const j = await httpGet(url);
  return String(j?.responseData?.translatedText || "").trim();
}

export async function translate(text: string): Promise<string> {
  const key = text.trim().toLowerCase();
  if (cache.has(key)) return cache.get(key)!;
  let out = "";
  try {
    out = await google(text);
  } catch {
    /* thu nguon khac */
  }
  if (!out) out = await mymemory(text);
  if (!out) throw new Error("Không dịch được");
  cache.set(key, out);
  return out;
}

export function googleUrl(text: string) {
  return "https://translate.google.com/?sl=en&tl=vi&op=translate&text=" + encodeURIComponent(text);
}
