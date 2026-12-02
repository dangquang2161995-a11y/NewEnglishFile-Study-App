// Phan tich cau tieng Anh offline (thu vien compromise) + giai thich bang tieng Viet.
import nlp from "compromise";

export interface Tok {
  text: string;
  pos: string; // nhan tieng Viet
  cls: string; // lop mau
}
export interface VerbInfo {
  text: string;
  tense: string; // ten thi tieng Viet
  formula: string;
  note?: string;
}
export interface SentInfo {
  text: string;
  kind: string;
  subject?: string;
  verb?: string;
  rest?: string;
}
export interface Analysis {
  tokens: Tok[];
  verbs: VerbInfo[];
  sentences: SentInfo[];
  patterns: { name: string; formula: string; example?: string }[];
}

const POS: [string, string, string][] = [
  ["QuestionWord", "từ để hỏi", "q"],
  ["Pronoun", "đại từ", "pron"],
  ["Modal", "động từ khuyết thiếu", "modal"],
  ["Auxiliary", "trợ động từ", "aux"],
  ["Copula", "động từ to be", "aux"],
  ["Verb", "động từ", "verb"],
  ["Adjective", "tính từ", "adj"],
  ["Adverb", "trạng từ", "adv"],
  ["Preposition", "giới từ", "prep"],
  ["Conjunction", "liên từ", "conj"],
  ["Determiner", "từ hạn định / mạo từ", "det"],
  ["Value", "số", "num"],
  ["Noun", "danh từ", "noun"],
];

const FORMS: Record<string, [string, string]> = {
  "simple-present": ["Hiện tại đơn", "S + V(s/es) · phủ định: S + do/does not + V · hỏi: Do/Does + S + V?"],
  "auxiliary-present": ["Hiện tại đơn (có trợ động từ do/does)", "S + do/does (not) + V · Do/Does + S + V?"],
  "simple-past": ["Quá khứ đơn", "S + V2/V-ed · phủ định: S + did not + V · hỏi: Did + S + V?"],
  "auxiliary-past": ["Quá khứ đơn (có trợ động từ did)", "S + did (not) + V · Did + S + V?"],
  "simple-future": ["Tương lai đơn", "S + will + V"],
  "future-simple": ["Tương lai đơn", "S + will + V"],
  "present-progressive": ["Hiện tại tiếp diễn", "S + am/is/are + V-ing"],
  "past-progressive": ["Quá khứ tiếp diễn", "S + was/were + V-ing"],
  "future-progressive": ["Tương lai tiếp diễn", "S + will be + V-ing"],
  "present-perfect": ["Hiện tại hoàn thành", "S + have/has + V3/V-ed"],
  "past-perfect": ["Quá khứ hoàn thành", "S + had + V3/V-ed"],
  "future-perfect": ["Tương lai hoàn thành", "S + will have + V3/V-ed"],
  "present-perfect-progressive": ["Hiện tại hoàn thành tiếp diễn", "S + have/has been + V-ing"],
  "past-perfect-progressive": ["Quá khứ hoàn thành tiếp diễn", "S + had been + V-ing"],
  "future-perfect-progressive": ["Tương lai hoàn thành tiếp diễn", "S + will have been + V-ing"],
  "passive-past": ["Bị động – quá khứ đơn", "S + was/were + V3 (+ by O)"],
  "passive-present": ["Bị động – hiện tại đơn", "S + am/is/are + V3 (+ by O)"],
  "passive-future": ["Bị động – tương lai", "S + will be + V3 (+ by O)"],
  "present-passive": ["Bị động – hiện tại đơn", "S + am/is/are + V3 (+ by O)"],
  "past-passive": ["Bị động – quá khứ đơn", "S + was/were + V3 (+ by O)"],
  "perfect-passive": ["Bị động – hoàn thành", "S + have/has/had been + V3"],
  "progressive-passive": ["Bị động – tiếp diễn", "S + am/is/are/was/were being + V3"],
  "modal-infinitive": ["Động từ khuyết thiếu", "S + can/could/may/might/must/should/would + V"],
  "modal-past": ["Khuyết thiếu ở quá khứ", "S + could/should/must/might + have + V3"],
  "want-infinitive": ["Muốn làm gì", "S + want(s) + to V"],
  "gerund-phrase": ["Danh động từ", "V-ing làm chủ ngữ / tân ngữ"],
  infinitive: ["Động từ nguyên mẫu", "to + V"],
  imperative: ["Câu mệnh lệnh", "V (nguyên mẫu) … · phủ định: Don't + V"],
  "be-going-to": ["Tương lai gần (dự định)", "S + am/is/are going to + V"],
  "going-to": ["Tương lai gần (dự định)", "S + am/is/are going to + V"],
};

function tenseOf(v: any): [string, string] {
  const g = v?.verb?.grammar || {};
  const form: string = g.form || "";
  const text: string = (v.text || "").toLowerCase();
  if (/\bgoing to\b/.test(text)) return FORMS["be-going-to"];
  if (/\bused to\b/.test(text)) return ["Thói quen trong quá khứ", "S + used to + V"];
  if (FORMS[form]) return FORMS[form];
  if (/passive/.test(form)) return ["Câu bị động", "S + be + V3 (+ by O)"];
  if (/modal/.test(form)) return FORMS["modal-infinitive"];
  if (g.tense === "PastTense") return FORMS["simple-past"];
  if (g.tense === "FutureTense") return FORMS["simple-future"];
  if (g.tense === "PresentTense") return FORMS["simple-present"];
  return [form || "Động từ", ""];
}

export function analyze(text: string): Analysis {
  const doc = nlp(text);
  const tokens: Tok[] = [];
  doc.json().forEach((s: any) =>
    s.terms.forEach((t: any) => {
      const tags: string[] = t.tags || [];
      const hit = POS.find(([tag]) => tags.includes(tag));
      tokens.push({ text: (t.pre || "") + t.text + (t.post || ""), pos: hit ? hit[1] : "", cls: hit ? hit[2] : "" });
    })
  );
  const verbs: VerbInfo[] = doc
    .verbs()
    .json()
    .map((v: any) => {
      const [tense, formula] = tenseOf(v);
      const neg = v?.verb?.negative ? "phủ định" : "";
      return { text: v.text, tense, formula, note: neg };
    });
  const sentences: SentInfo[] = doc.sentences().json().map((s: any) => {
    const t: string = s.text;
    let kind = "Câu khẳng định";
    if (/\?\s*$/.test(t)) kind = "Câu hỏi";
    else if (/!\s*$/.test(t)) kind = "Câu cảm thán";
    else if (/\b(not|n't|never)\b/i.test(t)) kind = "Câu phủ định";
    if (nlp(t).has("^#Infinitive") && !/\?\s*$/.test(t)) kind = "Câu mệnh lệnh";
    const ss = s.sentence || {};
    return { text: t, kind, subject: ss.subject, verb: ss.verb, rest: ss.predicate };
  });

  const patterns: Analysis["patterns"] = [];
  const low = text.toLowerCase();
  if (/\bif\b/.test(low)) {
    if (/\bwould have\b|\bhad \w+(ed|en)\b/.test(low)) patterns.push({ name: "Câu điều kiện loại 3 (giả định quá khứ)", formula: "If + S + had V3, S + would have V3" });
    else if (/\bwould\b|\bcould\b/.test(low)) patterns.push({ name: "Câu điều kiện loại 2 (không có thật ở hiện tại)", formula: "If + S + V2/were, S + would + V" });
    else if (/\bwill\b|\bcan\b|\bmay\b/.test(low)) patterns.push({ name: "Câu điều kiện loại 1 (có thể xảy ra)", formula: "If + S + V(s/es), S + will + V" });
    else patterns.push({ name: "Câu điều kiện loại 0 (sự thật chung)", formula: "If + S + V(s/es), S + V(s/es)" });
  }
  if (/\b(who|which|whose|whom)\b/.test(low) && !/^\s*(who|which|whose|whom)\b/.test(low))
    patterns.push({ name: "Mệnh đề quan hệ", formula: "N + who/which/that/whose + mệnh đề (bổ nghĩa cho danh từ đứng trước)" });
  if (/\b\w+er than\b|\bmore \w+ than\b|\bless \w+ than\b/.test(low)) patterns.push({ name: "So sánh hơn", formula: "adj-er / more + adj + than" });
  if (/\bthe (most|least) \w+|\bthe \w+est\b/.test(low)) patterns.push({ name: "So sánh nhất", formula: "the + adj-est / the most + adj" });
  if (/\bas \w+ as\b/.test(low)) patterns.push({ name: "So sánh bằng", formula: "as + adj/adv + as" });
  if (/\b(said|told|asked) (that|me|him|her|us|them|if|whether)\b/.test(low)) patterns.push({ name: "Câu tường thuật", formula: "S + said/told (O) + (that) + mệnh đề lùi thì" });
  if (/\b(too) \w+ to\b/.test(low)) patterns.push({ name: "Quá … để làm gì", formula: "too + adj + to V" });
  if (/\b\w+ enough to\b/.test(low)) patterns.push({ name: "Đủ … để làm gì", formula: "adj + enough + to V" });
  if (/\bthere (is|are|was|were)\b/.test(low)) patterns.push({ name: "Cấu trúc There is/are", formula: "There is + N số ít / There are + N số nhiều" });
  if (/,\s*(isn't|aren't|don't|doesn't|didn't|won't|can't|haven't|hasn't|is|are|do|does|did|will|can|have|has) (it|he|she|they|you|we|i)\s*\?/.test(low))
    patterns.push({ name: "Câu hỏi đuôi", formula: "Mệnh đề khẳng định, trợ động từ phủ định + đại từ? (và ngược lại)" });
  if (/\b(although|though|even though)\b/.test(low)) patterns.push({ name: "Mệnh đề nhượng bộ", formula: "Although/Though + S + V, S + V" });
  if (/\b(so that|in order to)\b/.test(low)) patterns.push({ name: "Chỉ mục đích", formula: "so that + S + can/could + V · in order to + V" });
  if (/\bwish\b/.test(low)) patterns.push({ name: "Câu ước (wish)", formula: "S + wish + S + V2 (hiện tại) / had V3 (quá khứ)" });
  return { tokens, verbs, sentences, patterns };
}
