// Phien am (Free Dictionary API) va kiem tra ngu phap (LanguageTool). Can mang.
import { isTauri } from "./data";

async function http(url: string, init?: { method?: string; body?: string; headers?: Record<string, string> }): Promise<any> {
  if (isTauri()) {
    const { fetch } = await import("@tauri-apps/plugin-http");
    const r = await fetch(url, init as any);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  const r = await window.fetch(url, init as any);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

export interface WordInfo {
  word: string;
  ipa: string;
  audio?: string;
  meanings: { pos: string; defs: { d: string; ex?: string }[] }[];
}

const wcache = new Map<string, Promise<WordInfo | null>>();
export function lookup(word: string): Promise<WordInfo | null> {
  const w = word.toLowerCase().replace(/[^a-z'-]/g, "");
  if (!w) return Promise.resolve(null);
  if (!wcache.has(w)) {
    wcache.set(
      w,
      http("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(w))
        .then((j) => {
          if (!Array.isArray(j) || !j.length) return null;
          const e = j[0];
          const ph = (j.flatMap((x: any) => x.phonetics || []) as any[]);
          const uk = ph.find((p) => p.audio && /-uk\./.test(p.audio)) || ph.find((p) => p.audio);
          const ipa = e.phonetic || ph.find((p) => p.text)?.text || "";
          const meanings = j
            .flatMap((x: any) => x.meanings || [])
            .slice(0, 3)
            .map((m: any) => ({
              pos: m.partOfSpeech,
              defs: (m.definitions || []).slice(0, 2).map((d: any) => ({ d: d.definition, ex: d.example })),
            }));
          return { word: e.word, ipa, audio: uk?.audio, meanings } as WordInfo;
        })
        .catch(() => null)
    );
  }
  return wcache.get(w)!;
}

export interface GrammarIssue {
  message: string;
  offset: number;
  length: number;
  replacements: string[];
  type: string;
}

export async function checkGrammar(text: string): Promise<GrammarIssue[]> {
  const body = "language=en-GB&text=" + encodeURIComponent(text);
  const j = await http("https://api.languagetool.org/v2/check", {
    method: "POST",
    body,
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
  });
  return (j?.matches || []).map((m: any) => ({
    message: m.message,
    offset: m.offset,
    length: m.length,
    replacements: (m.replacements || []).slice(0, 4).map((r: any) => r.value),
    type: m.rule?.category?.name || m.rule?.issueType || "",
  }));
}
