// Tien ich so sanh dap an

export function norm(s: string): string {
  return s
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[\s.,!?;:]+|[\s.,!?;:]+$/g, "")
    .trim();
}

export function same(a: string, b: string): boolean {
  const na = norm(a);
  const nb = norm(b);
  if (na === nb) return true;
  // chap nhan dang viet tat / day du pho bien
  const expand = (x: string) =>
    x
      .replace(/\bi'm\b/g, "i am")
      .replace(/n't\b/g, " not")
      .replace(/'re\b/g, " are")
      .replace(/'s\b/g, " is")
      .replace(/'ve\b/g, " have")
      .replace(/'ll\b/g, " will")
      .replace(/'d\b/g, " would")
      .replace(/\bcan not\b/g, "cannot")
      .replace(/\s+/g, " ");
  return expand(na) === expand(nb);
}

/** Tach "abc [x] def [y]" -> ["abc ", "x", " def ", "y", ""] (le = phan can dien). */
export function splitBrackets(s: string): string[] {
  const out: string[] = [];
  let pos = 0;
  const re = /\[([^\]]*)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    out.push(s.slice(pos, m.index), m[1]);
    pos = m.index + m[0].length;
  }
  out.push(s.slice(pos));
  return out;
}

/** So sanh tung tu cho bai chep chinh ta. */
export function wordDiff(expected: string, typed: string) {
  const tok = (x: string) => x.split(/\s+/).filter(Boolean);
  const e = tok(expected);
  const key = (x: string) => norm(x).replace(/['’]/g, "");
  const t = tok(typed).map(key);
  const en = e.map(key);
  // LCS de danh dau tu dung
  const n = en.length;
  const m = t.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = en[i] === t[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ok: boolean[] = new Array(n).fill(false);
  let i = 0,
    j = 0;
  while (i < n && j < m) {
    if (en[i] === t[j]) {
      ok[i] = true;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const right = ok.filter(Boolean).length;
  return { words: e.map((w, k) => ({ w, ok: ok[k] })), right, total: n };
}

export function fmtTime(s: number): string {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, "0")}`;
}

export function speak(text: string, rate = 0.9) {
  try {
    const u = new SpeechSynthesisUtterance(text.replace(/[\[\]]/g, ""));
    u.lang = "en-GB";
    u.rate = rate;
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith("en-GB")) ||
      speechSynthesis.getVoices().find((x) => x.lang.startsWith("en"));
    if (v) u.voice = v;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    /* khong co giong doc */
  }
}
