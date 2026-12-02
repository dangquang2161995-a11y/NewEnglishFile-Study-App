// Cau truc du lieu do bo quet (tools/build_library.py) tao ra trong _nef_data/library.json

export interface Book {
  role: "sb" | "wb" | "wbkey" | "tb" | "tests" | "extra" | "level" | string;
  label: string;
  src: string;
  ocr?: string; // _nef_data/ocr/... (chu nhan dang tu sach scan)
}

export interface Track {
  cd?: number;
  n?: number | null;
  title: string;
  src: string;
  start?: number | null;
  end?: number | null;
  id?: string | null; // so bai nghe trong sach, vd "1.12"
  test?: { kind: "intro" | "file" | "progress" | "end"; file?: number; range?: string; part?: number };
}

export interface TestItem {
  name: string;
  src: string;
  kind: "test" | "answers" | "sheet" | "overlay";
  file: number | null;
  version: string | null;
  ext: string;
}

export interface TestGroup {
  id: string;
  label: string;
  items: TestItem[];
}

export interface Tests {
  groups: TestGroup[];
  audio: Track[];
}

export interface Level {
  id: string;
  name: string;
  cefr: string;
  dir: string;
  present: boolean;
  books: Book[];
  classAudio: Track[];
  wbAudio: Track[];
  exercises?: string;
  tests: Tests | null;
  testsPending?: string;
  fileCount: number;
  sync?: string; // _nef_data/sync/<level>.json (vi tri bai nghe tren trang sach)
  lessons?: string; // _nef_data/lessons/<level>.json (bai 1A, 1B… o trang nao trong tung cuon)
}

export interface Lesson {
  code: string | null;
  title: string;
  file: number | null;
  kind: string; // lesson | pe | writing | revise
  [role: string]: any; // sb, wb, tb, wbkey: so trang PDF
}

export interface SyncBook {
  markers: { id: string; page: number; x: number; y: number }[];
  fileStart: Record<string, number>;
}
export interface SyncData {
  [role: string]: SyncBook;
}

export interface Library {
  app: string;
  version: number;
  generated: string;
  levels: Level[];
}

// ---- bai tap
export interface MCQuestion {
  kind: "mc";
  text: string;
  options: string[];
  correct: number;
}
export interface TransformQuestion {
  kind: "transform";
  text: string;
  keyword: string | null;
  answer: string;
}
export interface GrammarSet {
  file: number;
  questions: (MCQuestion | TransformQuestion)[];
}
export interface VocabItem {
  before: string;
  answer: string;
  after: string;
  audio?: string;
}
export interface VocabSet {
  title: string | null;
  items: VocabItem[];
  src: string;
  audioGroup?: string;
}
export interface WordsSet {
  lesson: string;
  sentences: { text: string; audio: string | null }[];
}
export interface DictationSet {
  file: number;
  title: string | null;
  full: string | null;
  sentences: { text: string; audio: string | null }[];
}
export interface MultichoiceSet {
  file: number;
  title: string;
  segments: string[];
  gaps: { options: string[]; correct: number }[];
}
export interface WordbuildSet {
  file: number;
  sentences: string[];
}
export interface PronounceSound {
  label: string;
  ipa: string | null;
  words: { text: string; plain: string; audio: string | null }[];
}
export interface Exercises {
  grammar: GrammarSet[];
  vocab: VocabSet[];
  words: WordsSet[];
  dictation: DictationSet[];
  multichoice: MultichoiceSet[];
  wordbuild: WordbuildSet[];
  pronounce: PronounceSound[];
}
