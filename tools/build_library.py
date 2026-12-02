#!/usr/bin/env python3
"""
NewEnglishFile Study App - bo quet du lieu.

Quet thu muc goc (vd "E:\\Tieng anh") va tao ra:
  <goc>/_nef_data/library.json        danh muc cho app
  <goc>/_nef_data/exercises/*.json    bai tap chuyen tu XML CD-ROM
  <goc>/_nef_data/tests/<cap>/...     de lay ra tu file .nrg (neu chay --extract)
  <goc>/_nef_data/audio/...           wma -> mp3 (neu chay --extract)

Moi duong dan trong library.json deu TUONG DOI so voi thu muc goc,
nen chep ca thu muc sang may khac van dung duoc.

Cach chay:
  python build_library.py "E:\\Tieng anh"            # chi quet, nhanh
  python build_library.py "E:\\Tieng anh" --extract  # giai nen .nrg, doi wma (can ffmpeg)

Khong sua hay xoa bat ky file goc nao.
"""
import json, os, re, sys, struct, mmap, subprocess, shutil, datetime
import xml.etree.ElementTree as ET

ROOT = None
OUT = None
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a)
    LOG.append(s)
    print(s, flush=True)


def rel(p):
    return os.path.relpath(p, ROOT).replace("\\", "/")


def exists(*parts):
    p = os.path.join(ROOT, *parts)
    return p if os.path.exists(p) else None


def natkey(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def listfiles(d, exts):
    if not d or not os.path.isdir(d):
        return []
    out = [os.path.join(d, f) for f in os.listdir(d) if f.lower().endswith(exts)]
    return sorted(out, key=lambda p: natkey(os.path.basename(p)))


def walk(d, exts):
    out = []
    if not d or not os.path.isdir(d):
        return out
    for dp, dn, fn in os.walk(d):
        for f in fn:
            if f.lower().endswith(exts):
                out.append(os.path.join(dp, f))
    return sorted(out, key=natkey)


def read_text(p):
    b = open(p, "rb").read()
    if b[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return b.decode("utf-16")
    if b[:3] == b"\xef\xbb\xbf":
        return b[3:].decode("utf-8", "replace")
    try:
        return b.decode("utf-8")
    except UnicodeDecodeError:
        return b.decode("cp1252", "replace")


def parse_xml(p):
    try:
        return _parse_xml(p)
    except ET.ParseError:
        # file XML hong: dung lai noi dung bang regex cho cac dang thuong gap
        t = read_text(p)
        body = []
        for m in re.finditer(r"<sentence[^>]*>(.*?)</sentence>", t, re.S):
            inner = m.group(1)
            if "<part" in inner:
                parts = re.findall(r"<part number=\"(\d)\">(.*?)</part>", inner, re.S)
                inner = "".join(f'<part number="{n}">{ET_escape(x)}</part>' for n, x in parts)
                body.append(f"<sentence>{inner}</sentence>")
            else:
                body.append(f"<sentence>{ET_escape(re.sub(r'<[^>]+>', '', inner))}</sentence>")
        head = re.search(r"<!--.*?-->", t, re.S)
        xml = "<content>" + (head.group(0) if head else "") + "<section>" + "".join(body) + "</section></content>"
        return ET.fromstring(xml)


def ET_escape(x):
    return x.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _parse_xml(p):
    t = read_text(p)
    t = re.sub(r"^\s*<\?xml[^>]*\?>", "", t).strip()
    t = t.replace("&nbsp;", " ")
    # mot so file co the </sentence> thua
    t = re.sub(r"<section number=\"(\d+)\">\s*</sentence>", r'<section number="\1">', t)
    try:
        return ET.fromstring(t)
    except ET.ParseError:
        t2 = re.sub(r"&(?!amp;|lt;|gt;|quot;|apos;|#)", "&amp;", t)
        return ET.fromstring(t2)


def clean(s):
    return re.sub(r"\s+", " ", (s or "")).strip()


# ---------------------------------------------------------------- cau hinh cap do
LEVELS = [
    dict(id="beginner", dir="1.BEGINNER", name="Beginner", cefr="A1", files=7),
    dict(id="elementary", dir="2.ELEMENTARY", name="Elementary", cefr="A1-A2", files=9),
    dict(id="preint", dir="3.PRE-INTERMEDIATE", name="Pre-Intermediate", cefr="A2-B1", files=9),
    dict(id="intermediate", dir="4.INTERMEDIATE", name="Intermediate", cefr="B1", files=7),
    dict(id="upper", dir="5.UPPER-INTERMEDIATE", name="Upper-Intermediate", cefr="B2", files=7),
    dict(id="advanced", dir="6.ADVANCED", name="Advanced", cefr="C1", files=7),
]

# sach: (vai tro, ten hien thi, danh sach ten file uu tien)
BOOKS = {
    "beginner": [
        ("sb", "Student's Book", ["New English File Beginner Student’s Book.pdf", "New English File Beginner Student's Book.pdf"]),
        ("wb", "Workbook", ["New English File Beginner Workbook.PDF", "New English File Beginner Workbook.pdf"]),
        ("tb", "Teacher's Book", ["New English File Beginner Teacher’s Book.pdf", "New English File Beginner Teacher's Book.pdf"]),
        ("extra", "Supplementary Resources", ["New English File Beginner Supplementary Resources/NEF Beginner Supplementary Resources.pdf"]),
    ],
    "elementary": [
        ("sb", "Student's Book", ["New.English.File_2004_Elementary_Students.Book.pdf"]),
        ("wb", "Workbook", ["Oxford's New English File Elementary Workbook.pdf"]),
        ("wbkey", "Workbook Key", ["New.English.File_2004_Elementary_Workbook.Key.pdf"]),
        ("tb", "Teacher's Book", ["teacher's book_elemantary.pdf"]),
        ("tests", "Test Booklet", ["New.English.File_2004_Elementary_Test.Booklet.pdf"]),
    ],
    "preint": [
        ("sb", "Student's Book", ["New.English.File_2005_Pre-Intermediate_Students.Book.pdf"]),
        ("wb", "Workbook", ["New English File Wb (pre-int).pdf"]),
        ("tb", "Teacher's Book", ["pre-intermediate_teacher'sbook(secret_3108).pdf"]),
        ("tests", "Test Booklet", ["English File Pre-Intermediate NEW Tests(secret_3108).pdf"]),
    ],
    "intermediate": [
        ("sb", "Student's Book", ["New English File Intermediate SB.pdf"]),
        ("wb", "Workbook", ["New English File Intermediate Workbook.pdf"]),
        ("wbkey", "Workbook Key", ["New English File Intermediate Workbook Key.pdf"]),
        ("tb", "Teacher's Book", ["New English File Intermediate TB.pdf"]),
        ("tests", "Test Booklet", ["New English File Intermediate Test.pdf"]),
    ],
    "upper": [
        ("sb", "Student's Book", ["upper_intermediate_student'sbook(secret_3108).pdf", "NEF-Upper-Intermediate-sb.pdf"]),
        ("wb", "Workbook", ["upper_intermediate_workbook(secret_3108).pdf"]),
        ("wbkey", "Workbook Key", ["upper_intermediate_workbook key(secret_3108).pdf"]),
        ("tb", "Teacher's Book", ["New_English_File_Upper-Intermediate_Teacher_39_s_Book.pdf"]),
        ("level", "Level Tests (Elem / Pre-Int / Int)", ["New_English_File_Upper_Intermediate_Tests/New_English_File_Upper_Intermediate_Tests.pdf"]),
    ],
    "advanced": [
        ("sb", "Student's Book", ["NEF Advanced Student's Book.pdf"]),
        ("wb", "Workbook (có đáp án)", ["NEF Advanced WorkBook.pdf"]),
        ("tb", "Teacher's Book", ["NEF Advanced Teacher's Book.pdf"]),
        ("extra", "Grammar Checker", ["NEF Advanced Grammar Checker.pdf"]),
    ],
}

# thu muc audio sach hoc (theo CD)
CLASS_AUDIO = {
    "beginner": ["NEF Beginner SB CD1", "NEF Beginner SB CD2", "NEF Beginner SB CD3"],
    "elementary": ["CD1", "CD2", "CD3"],
    "preint": ["CD1", "CD2", "CD3"],
    "intermediate": ["CD1", "CD2", "CD3"],
    "upper": ["New English File Upper-Intermediate CD1", "New English File Upper-Intermediate CD2",
              "New English File Upper-Intermediate CD3", "New English File Upper-Intermediate CD4"],
    "advanced": ["NEF Advanced CD1", "NEF Advanced CD2", "NEF Advanced CD3", "NEF Advanced CD4"],
}
WB_AUDIO = {
    "beginner": "NEF WB Audio CD",
    "preint": "audio",
    "intermediate": "Audio",
    "upper": "NEF WBCD",
    "advanced": "NEF Advanced WorkBook Audio",
}
# du lieu bai tap CD-ROM
ROM_DATA = {
    "beginner": "New English File Beginner MultiROM/data",
    "elementary": "CD ROM/data/flash",
    "preint": "CDROM/data/flash",
    "intermediate": "CDROM/data",
    "upper": "Multi ROM/data",
    "advanced": "NEF Advanced CDROM/data",
}
# de kiem tra da giai nen san
TESTS_DIR = {
    "beginner": ("NEF Beginner Test and Assessment CD-Rom/NEF Beginner Test and Assessment CD-Rom/documents",
                 "New English File Beginner Test and Assessment CDROM audio"),
    "advanced": ("NEF Advanced Test and Assessment CD-ROM/NEF Advanced T&A CDrom/documents",
                 "NEF Advanced Test and Assessment CD-ROM/NEF Advanced T&A Audio"),
}
NRG = {
    "elementary": "Test and Assessment CD-ROM.nrg",
    "preint": "Test and Assessment CD-ROM.nrg",
    "intermediate": "Test and Assessment CD-ROM.nrg",
    "upper": "New_English_File_Upper_Intermediate_Tests/CDrom.nrg",
}
UPPER_TEST_AUDIO = "New_English_File_Upper_Intermediate_Tests/audio"

AUDIO_EXT = (".mp3", ".ogg", ".wma", ".wav", ".m4a")


# ---------------------------------------------------------------- audio
LISTEN_RE = re.compile(r"(?<![\d.])(\d{1,2})\.(\d{1,2})(?=\D*$)")


def parse_cue(p):
    tracks, cur, fname = [], None, None
    for line in read_text(p).splitlines():
        s = line.strip()
        if s.startswith("FILE"):
            m = re.match(r'FILE\s+"(.+)"', s)
            fname = m.group(1) if m else None
        elif s.startswith("TRACK"):
            cur = {"title": "", "start": 0.0}
            tracks.append(cur)
        elif s.startswith("TITLE") and cur is not None:
            cur["title"] = s[5:].strip().strip('"')
        elif s.startswith("INDEX 01") and cur is not None:
            mm, ss, ff = [int(x) for x in s.split()[-1].split(":")]
            cur["start"] = mm * 60 + ss + ff / 75.0
    for i, t in enumerate(tracks):
        t["end"] = tracks[i + 1]["start"] if i + 1 < len(tracks) else None
    return fname, tracks


def class_audio(lv):
    base = os.path.join(ROOT, lv["dir"])
    tracks = []
    for cdi, cd in enumerate(CLASS_AUDIO.get(lv["id"], []), 1):
        d = os.path.join(base, cd)
        if not os.path.isdir(d):
            continue
        cues = listfiles(d, (".cue",))
        if cues:
            fname, cts = parse_cue(cues[0])
            audio = os.path.join(d, fname) if fname else None
            if not audio or not os.path.exists(audio):
                aud = listfiles(d, AUDIO_EXT)
                audio = aud[0] if aud else None
            for i, t in enumerate(cts, 1):
                m = LISTEN_RE.search(t["title"])
                tracks.append(dict(cd=cdi, n=i, title=t["title"], src=rel(audio), start=round(t["start"], 2),
                                   end=round(t["end"], 2) if t["end"] else None,
                                   id=f"{m.group(1)}.{m.group(2)}" if m else None))
            continue
        files = [p for p in walk(d, AUDIO_EXT)]
        seen = set()
        for p in files:
            b = os.path.basename(p)
            key = b.lower()
            if key in seen:  # ban trung trong thu muc con
                continue
            seen.add(key)
            stem = re.sub(r"(\.mp3)+$", "", b, flags=re.I)
            stem = re.sub(r"\.(ogg|wma|wav|m4a)$", "", stem, flags=re.I)
            m = LISTEN_RE.search(stem)
            num = re.match(r"\s*(\d+)", stem)
            n = int(num.group(1)) if num else None
            if lv["id"] == "intermediate":
                mm = re.search(r"CD\d_(\d+)", stem)
                n = int(mm.group(1)) if mm else n
                m = None
            title = stem
            if m:
                title = f"Listening {m.group(1)}.{m.group(2)}"
            elif "intro" in stem.lower():
                title = "Introduction"
            elif lv["id"] == "intermediate":
                title = f"CD{cdi} · Track {n:02d}"
            elif lv["id"] == "preint":
                title = f"CD{cdi} (cả đĩa)"
            tracks.append(dict(cd=cdi, n=n, title=title, src=rel(p), start=None, end=None,
                               id=f"{m.group(1)}.{m.group(2)}" if m else None))
    tracks.sort(key=lambda t: (t["cd"], t["n"] if t["n"] is not None else 0))
    return tracks


def simple_tracks(d, label):
    out = []
    for i, p in enumerate(listfiles(d, AUDIO_EXT), 1):
        out.append(dict(n=i, title=f"{label} {i:02d}", src=rel(p)))
    return out


# ---------------------------------------------------------------- bai tap
def ex_grammar(p, fileno):
    root = parse_xml(p)
    qs = []
    for q in root.iter("question"):
        text = q.get("text", "")
        ans = [clean(a.text) for a in q.findall("answer")]
        if q.get("Correct"):
            qs.append(dict(kind="mc", text=text, options=ans, correct=int(q.get("Correct")) - 1))
        else:
            w = q.find("word")
            qs.append(dict(kind="transform", text=text, keyword=clean(w.text) if w is not None else None,
                           answer=ans[0] if ans else ""))
    return dict(file=fileno, questions=qs)


def ex_vocab(p, audio_dir, prefix_map):
    root = parse_xml(p)
    raw = read_text(p)
    m = re.search(r"<!--\s*(.*?)\s*-->", raw)
    title = clean(m.group(1)) if m else None
    items = []
    for s in root.iter("sentence"):
        parts = {pp.get("number"): (pp.text or "") for pp in s.findall("part")}
        if parts:
            items.append(dict(before=parts.get("1", ""), answer=clean(parts.get("2", "")), after=parts.get("3", "")))
    for w in root.iter("word"):
        if w.get("answer"):
            items.append(dict(before=clean(w.text) + " → ", answer=w.get("answer"), after=""))
    return dict(title=title, items=items, src=os.path.basename(p))


def ex_words(p, lesson, audio_dir, audio_index):
    root = parse_xml(p)
    sents = [s.text or "" for s in root.iter("sentence")]
    out = []
    for i, s in enumerate(sents, 1):
        a = audio_index.get(f"{lesson.lower()}_{i}")
        out.append(dict(text=clean(s), audio=rel(a) if a else None))
    return dict(lesson=lesson, sentences=out)


def ex_dictation(p, fileno, audio_index):
    root = parse_xml(p)
    sents = []
    for i, s in enumerate(root.iter("sentence")):
        letter = chr(ord("a") + i)
        a = audio_index.get(f"dictation_{fileno}_{letter}")
        sents.append(dict(text=clean((s.text or "").replace("#", " ")), audio=rel(a) if a else None))
    full = audio_index.get(f"dictation_{fileno}")
    return dict(file=fileno, title=root.get("title"), full=rel(full) if full else None, sentences=sents)


def ex_multichoice(p, fileno):
    root = parse_xml(p)
    title = clean(root.findtext("title"))
    para = root.findtext("para") or ""
    segs, gaps = [], []
    pos = 0
    for m in re.finditer(r"\[([^\]]+)\]", para):
        segs.append(para[pos:m.start()])
        opts = m.group(1).split(":")
        correct = next((i for i, o in enumerate(opts) if o.startswith("*")), 0)
        gaps.append(dict(options=[o.lstrip("*") for o in opts], correct=correct))
        pos = m.end()
    segs.append(para[pos:])
    return dict(file=fileno, title=title, segments=segs, gaps=gaps)


def ex_wordbuild(p, fileno):
    root = parse_xml(p)
    return dict(file=fileno, sentences=[clean(s.text) for s in root.iter("sentence")])


def ex_pronounce(p, audio_index):
    root = parse_xml(p)
    out = []
    for w in root.iter("word"):
        words = []
        for x in (w.text or "").split(","):
            plain = re.sub(r"[\[\]]", "", x).strip()
            a = audio_index.get(re.sub(r"[^a-z]", "", plain.lower()))
            words.append(dict(text=x.strip(), plain=plain, audio=rel(a) if a else None))
        out.append(dict(label=w.get("lable") or w.get("label"), ipa=w.get("IPA"), words=words))
    return out


def audio_index_of(d):
    idx = {}
    for p in walk(d, (".mp3",)):
        k = re.sub(r"\.mp3$", "", os.path.basename(p), flags=re.I).lower()
        idx.setdefault(k, p)
        idx.setdefault(re.sub(r"[^a-z0-9_]", "", k.replace(" ", "")), p)
        idx.setdefault(re.sub(r"[^a-z]", "", k), p)
    return idx


def match_vocab_audio(vocab_sets, audio_dir):
    """Gan bo audio X_1..X_n cho tung bai tu vung dua theo tieu de / tu khoa."""
    if not os.path.isdir(audio_dir):
        return
    groups = {}
    for p in walk(audio_dir, (".mp3",)):
        m = re.match(r"(.+?)_(\d+)\.mp3$", os.path.basename(p), re.I)
        if m:
            groups.setdefault(m.group(1), {})[int(m.group(2))] = p
    used = set()
    scored = []
    for vi, v in enumerate(vocab_sets):
        text = ((v.get("title") or "") + " " + " ".join(i["before"] + i["answer"] + i["after"] for i in v["items"])).lower()
        title = (v.get("title") or "").lower()
        for g, files in groups.items():
            gl = g.lower().replace("_", " ")
            score = 0
            for tok in re.findall(r"[a-z]+", gl):
                if len(tok) < 3:
                    continue
                if tok in title:
                    score += 10
                score += min(text.count(tok[:5]), 5)
            if len(files) < len(v["items"]) - 2:
                score -= 3
            scored.append((score, vi, g))
    scored.sort(reverse=True)
    done = set()
    for score, vi, g in scored:
        if score <= 0 or vi in done or g in used:
            continue
        done.add(vi)
        used.add(g)
        files = groups[g]
        for i, it in enumerate(vocab_sets[vi]["items"], 1):
            if i in files:
                it["audio"] = rel(files[i])
        vocab_sets[vi]["audioGroup"] = g


def build_exercises(lv):
    d = os.path.join(ROOT, lv["dir"], ROM_DATA[lv["id"]])
    if not os.path.isdir(d):
        return None
    ex = dict(grammar=[], vocab=[], words=[], dictation=[], multichoice=[], wordbuild=[], pronounce=[])
    gdir = os.path.join(d, "grammar")
    for p in listfiles(gdir, (".xml",)):
        m = re.match(r"grammar(\d+)\.xml$", os.path.basename(p), re.I)
        if m:
            try:
                ex["grammar"].append(ex_grammar(p, int(m.group(1))))
            except Exception as e:
                log("  ! grammar", p, e)
    vdir = os.path.join(d, "vocab")
    for p in listfiles(vdir, (".xml",)):
        try:
            ex["vocab"].append(ex_vocab(p, None, None))
        except Exception as e:
            log("  ! vocab", p, e)
    match_vocab_audio(ex["vocab"], os.path.join(vdir, "audio"))
    wdir = os.path.join(d, "WordsandPhrases")
    if os.path.isdir(wdir):
        widx = {}
        for p in walk(os.path.join(wdir, "audio"), (".mp3",)):
            widx[re.sub(r"\.mp3$", "", os.path.basename(p), flags=re.I).lower()] = p
        for p in listfiles(wdir, (".xml",)):
            m = re.match(r"Words(.+)\.xml$", os.path.basename(p), re.I)
            if m and m.group(1).lower() != "_all" and "all" not in m.group(1).lower():
                try:
                    ex["words"].append(ex_words(p, m.group(1), None, widx))
                except Exception as e:
                    log("  ! words", p, e)
    ddir = os.path.join(d, "dictation")
    if os.path.isdir(ddir):
        didx = audio_index_of(ddir)
        for p in listfiles(ddir, (".xml",)):
            m = re.match(r"Dictation(\d+)\.xml$", os.path.basename(p), re.I)
            if m:
                try:
                    ex["dictation"].append(ex_dictation(p, int(m.group(1)), didx))
                except Exception as e:
                    log("  ! dictation", p, e)
    edir = os.path.join(d, "exam")
    for p in listfiles(edir, (".xml",)):
        b = os.path.basename(p).lower()
        m = re.match(r"(multichoice|wordbuild)(\d+)\.xml$", b)
        if not m:
            continue
        try:
            if m.group(1) == "multichoice":
                ex["multichoice"].append(ex_multichoice(p, int(m.group(2))))
            else:
                ex["wordbuild"].append(ex_wordbuild(p, int(m.group(2))))
        except Exception as e:
            log("  ! exam", p, e)
    pdir = os.path.join(d, "pronounce")
    if os.path.isdir(pdir):
        pidx = audio_index_of(pdir)
        if not listfiles(pdir, (".xml",)):
            words = []
            for a in walk(pdir, (".mp3",)):
                w = re.sub(r"\.mp3$", "", os.path.basename(a), flags=re.I)
                words.append(dict(text=w, plain=w, audio=rel(a)))
            words.sort(key=lambda x: x["plain"].lower())
            groups = {}
            for w in words:
                groups.setdefault(w["plain"][:1].upper(), []).append(w)
            for k in sorted(groups):
                ex["pronounce"].append(dict(label=k, ipa=None, words=groups[k]))
        for p in listfiles(pdir, (".xml",)):
            try:
                ex["pronounce"].extend(ex_pronounce(p, pidx))
            except Exception as e:
                log("  ! pronounce", p, e)
    return ex


# ---------------------------------------------------------------- de kiem tra
TEST_CATS = [
    ("entry", "Entry test"),
    ("quick", "Quick test"),
    ("file", "File test"),
    ("progress", "Progress test"),
    ("end", "End-of-course test"),
    ("scripts", "Listening scripts"),
    ("cef", "CEF assessment"),
    ("other", "Khác"),
]


def classify_test(path):
    parts = path.lower().replace("\\", "/").split("/")
    folder = parts[-2] if len(parts) > 1 else ""
    name = parts[-1]
    probe = folder + " " + name
    if "entry" in folder or "entry" in name:
        return "entry"
    if "quick" in folder or "quicktest" in name:
        return "quick"
    if "file_test" in folder or re.search(r"file_?test", name):
        return "file"
    if "progress" in folder or "prog" in name:
        return "progress"
    if "end_of_course" in folder or "endtest" in name or "end-of-course" in name:
        if "listening" not in probe:
            return "end"
    if "listening" in probe or "script" in probe:
        return "scripts"
    if "cef" in folder:
        return "cef"
    return "other"


def test_entry(p):
    b = os.path.basename(p)
    low = b.lower()
    if "answersheet" in low or "answer_sheet" in low:
        kind = "sheet"
    elif "overlay" in low:
        kind = "overlay"
    elif re.search(r"answers|answerkey|_ans[._]|_ans$", low):
        kind = "answers"
    else:
        kind = "test"
    fileno = None
    if not re.search(r"\d\s*-\s*\d|\d_\d(?!\d)", low) or "file" in low:
        nums = re.findall(r"(?<![\d])(\d{1,2})(?=[ab]?(?:_|\.|$))", re.sub(r"\.(pdf|doc)$", "", low) + ".")
        nums = [int(n) for n in nums if 0 < int(n) <= 9]
        if nums and not re.search(r"progress|prog_|endtest|end-of|end_of|entry", low):
            fileno = nums[-1] if "speaking" not in low else nums[0]
    ver = None
    mv = re.search(r"(?:\d|_)([ab])(?:_|\.)", low)
    if mv:
        ver = mv.group(1).upper()
    return dict(name=b, src=rel(p), kind=kind, file=fileno, version=ver, ext=os.path.splitext(low)[1][1:])


def collect_tests(docs_dir, audio_dir):
    if not docs_dir or not os.path.isdir(docs_dir):
        return None
    cats = {}
    for p in walk(docs_dir, (".pdf", ".doc")):
        if os.path.basename(p).startswith("."):
            continue
        c = classify_test(p)
        cats.setdefault(c, []).append(test_entry(p))
    groups = []
    for cid, label in TEST_CATS:
        if cid in cats:
            items = sorted(cats[cid], key=lambda x: (x["file"] or 0, natkey(x["name"])))
            # uu tien pdf; .doc chi giu khi khong co pdf cung ten
            pdfs = {os.path.splitext(i["name"])[0] for i in items if i["ext"] == "pdf"}
            items = [i for i in items if i["ext"] == "pdf" or os.path.splitext(i["name"])[0] not in pdfs]
            groups.append(dict(id=cid, label=label, items=items))
    audio = []
    if audio_dir and os.path.isdir(audio_dir):
        for i, p in enumerate(listfiles(audio_dir, AUDIO_EXT), 1):
            t = re.sub(r"\.(mp3|wma|ogg|wav)$", "", os.path.basename(p), flags=re.I)
            t = re.sub(r"^\d+\s*", "", t) or f"Track {i:02d}"
            if re.fullmatch(r"(Track\s*(No)?\s*)?\d+", t, re.I):
                t = f"Track {i:02d}"
            audio.append(dict(n=i, title=t, src=rel(p)))
    return dict(groups=groups, audio=audio)


def _ranges_of(items):
    rs = []
    for it in items:
        m = re.search(r"(\d{1,2})\s*[-_]\s*(\d{1,2})", it["name"])
        if m:
            r = (int(m.group(1)), int(m.group(2)))
            if r not in rs:
                rs.append(r)
    return sorted(rs)


def label_test_audio(tests):
    """Gan moi track de kiem tra voi bai test: [Intro] + File x (L1,L2) + Progress (L1,L2) + End (L1,L2).
    Thu tu nay dung cho moi trinh do (Beginner co ten file xac nhan)."""
    aud = tests.get("audio") or []
    g = {x["id"]: x["items"] for x in tests["groups"]}
    files = sorted({i["file"] for i in g.get("file", []) if i["file"]})
    prog = _ranges_of(g.get("progress", []))
    seq = []
    for f in files:
        seq += [dict(kind="file", file=f, part=1), dict(kind="file", file=f, part=2)]
    for a, b in prog:
        seq += [dict(kind="progress", range=f"{a}-{b}", part=1), dict(kind="progress", range=f"{a}-{b}", part=2)]
    seq += [dict(kind="end", part=1), dict(kind="end", part=2)]
    intro = len(aud) == len(seq) + 1
    if not (intro or len(aud) == len(seq)):
        log(f"   ! track de ({len(aud)}) khong khop cau truc ({len(seq)}) -> giu ten goc")
        return
    named = [a for a in aud]
    if intro:
        named[0]["test"] = dict(kind="intro")
        named[0]["title"] = "Giới thiệu"
        named = named[1:]
    for a, t in zip(named, seq):
        a["test"] = t
        if t["kind"] == "file":
            a["title"] = f"File {t['file']} test · Listening {t['part']}"
        elif t["kind"] == "progress":
            a["title"] = f"Progress test Files {t['range']} · Listening {t['part']}"
        else:
            a["title"] = f"End-of-course test · Listening {t['part']}"
    log(f"   de: da khop {len(named)} track nghe voi bai kiem tra")


# ---------------------------------------------------------------- giai nen NRG
def nrg_tracks(m):
    tag = m[-12:-8]
    if tag == b"NER5":
        off = struct.unpack(">Q", m[-8:])[0]
    else:
        off = struct.unpack(">I", m[-4:])[0]
    o, daos, cues = off, [], []
    while o < len(m) - 8:
        cid = bytes(m[o:o + 4])
        sz = struct.unpack(">I", m[o + 4:o + 8])[0]
        body = m[o + 8:o + 8 + sz]
        if cid in (b"DAOX", b"DAOI"):
            esz, hdr = (42, 22) if cid == b"DAOX" else (30, 22)
            n = (sz - hdr) // esz
            sess = []
            for t in range(n):
                e = body[hdr + t * esz: hdr + (t + 1) * esz]
                mode = e[14]
                if cid == b"DAOX":
                    pre, start, end = struct.unpack(">QQQ", e[18:42])
                else:
                    pre, start, end = struct.unpack(">III", e[18:30])
                secsz = struct.unpack(">I", e[12:16])[0] >> 16 if False else None
                sess.append(dict(mode=mode, pregap=pre, start=start, end=end))
            daos.append(sess)
        elif cid in (b"CUEX", b"CUES"):
            ents = []
            for i in range(0, sz, 8):
                ents.append((body[i], body[i + 1], body[i + 2], struct.unpack(">i", body[i + 4:i + 8])[0]))
            cues.append(ents)
        if cid == b"END!":
            break
        o += 8 + sz
    return daos, cues


def endian_guess(m, start, end):
    """Doan byte order cua audio CD-DA bang do 'muot' cua tin hieu."""
    import array
    mid = start + (end - start) // 2
    chunk = bytes(m[mid: mid + 176400])
    best = None
    for order in ("le", "be"):
        a = array.array("h")
        a.frombytes(chunk[: len(chunk) // 2 * 2])
        if (order == "be") != (sys.byteorder == "big"):
            a.byteswap()
        left = a[0::2]
        diff = sum(abs(left[i] - left[i - 1]) for i in range(1, min(len(left), 20000)))
        if best is None or diff < best[0]:
            best = (diff, order)
    return best[1]


class ISO:
    def __init__(self, m, base, lba0):
        self.m, self.base, self.lba0 = m, base, lba0

    def sector(self, lba, n=1):
        o = self.base + (lba - self.lba0) * 2048
        return bytes(self.m[o: o + 2048 * n])

    def vds(self):
        lba = self.lba0 + 16
        out = []
        for i in range(32):
            s = self.sector(lba + i)
            if s[1:6] != b"CD001":
                break
            out.append(s)
            if s[0] == 255:
                break
        return out

    def readdir(self, extent, size, joliet):
        data = self.sector(extent, (size + 2047) // 2048)[:size]
        i, out = 0, []
        while i < len(data):
            ln = data[i]
            if ln == 0:
                i = (i // 2048 + 1) * 2048
                continue
            rec = data[i:i + ln]
            ext = struct.unpack("<I", rec[2:6])[0]
            sz = struct.unpack("<I", rec[10:14])[0]
            flags = rec[25]
            nl = rec[32]
            raw = rec[33:33 + nl]
            if raw not in (b"\x00", b"\x01"):
                name = raw.decode("utf-16-be", "replace") if joliet else raw.decode("latin-1")
                name = name.split(";")[0]
                out.append((name, ext, sz, bool(flags & 2)))
            i += ln
        return out

    def walk(self, joliet, root):
        stack = [("", root[0], root[1])]
        while stack:
            path, ext, sz = stack.pop()
            for name, e, s, isdir in self.readdir(ext, sz, joliet):
                p = f"{path}/{name}" if path else name
                if isdir:
                    stack.append((p, e, s))
                else:
                    yield p, e, s


def extract_nrg(nrg_path, dest):
    os.makedirs(dest, exist_ok=True)
    f = open(nrg_path, "rb")
    m = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
    daos, cues = nrg_tracks(m)
    audio_tracks, data_tracks = [], []
    for sess in daos:
        for t in sess:
            (data_tracks if t["mode"] in (0, 2, 3, 6) and t["mode"] != 7 else audio_tracks).append(t)
    # mode 7 = audio trong DAOX
    audio_tracks = [t for s in daos for t in s if t["mode"] == 7]
    data_tracks = [t for s in daos for t in s if t["mode"] != 7]
    if not data_tracks and not audio_tracks and bytes(m[32769:32774]) == b"CD001":
        data_tracks = [dict(mode=0, pregap=0, start=0, end=len(m))]  # anh ISO thuong boc trong NRG
    log(f"   {len(audio_tracks)} track audio, {len(data_tracks)} track du lieu")
    # audio
    adir = os.path.join(dest, "audio")
    os.makedirs(adir, exist_ok=True)
    ff = shutil.which("ffmpeg")
    if audio_tracks and ff:
        order = endian_guess(m, audio_tracks[min(1, len(audio_tracks) - 1)]["start"],
                             audio_tracks[min(1, len(audio_tracks) - 1)]["end"])
        for i, t in enumerate(audio_tracks, 1):
            out = os.path.join(adir, f"Track {i:02d}.mp3")
            want = (t["end"] - t["start"]) / 176400.0
            if os.path.exists(out) and abs(media_seconds(out) - want) < 1.5:
                continue
            pcm = bytes(m[t["start"]:t["end"]])
            # file moi: ghi tam roi doi ten (tranh file do dang neu bi ngat); file cu hong: ghi de
            tmp = out if os.path.exists(out) else out + ".part.mp3"
            subprocess.run([ff, "-loglevel", "error", "-y", "-f", "s16" + order, "-ar", "44100", "-ac", "2",
                            "-i", "pipe:0", "-b:a", "128k", tmp], input=pcm, check=True)
            if tmp != out:
                os.replace(tmp, out)
    elif audio_tracks:
        log("   ! khong co ffmpeg, bo qua audio")
    # du lieu
    for t in data_tracks:
        base = t["start"]
        pvd_off = None
        for cand in (base + 16 * 2048, base + 16 * 2352 + 16):
            if bytes(m[cand + 1:cand + 6]) == b"CD001":
                pvd_off = cand
        if pvd_off is None:
            continue
        pvd = bytes(m[pvd_off:pvd_off + 2048])
        root_ext = struct.unpack("<I", pvd[156 + 2:156 + 6])[0]
        lba0 = None
        # tim LBA bat dau cua track: thu tu CUE, roi do tim
        cand_lbas = [0]
        for ents in cues:
            for mode, tr, idx, lba in ents:
                if idx == 1:
                    cand_lbas += [lba, lba + 150, lba - 150]
        for L in cand_lbas + list(range(max(0, root_ext - 400000), root_ext)):
            o = base + (root_ext - L) * 2048
            if o < 0 or o + 34 > len(m):
                continue
            rec = bytes(m[o:o + 34])
            if rec[0] >= 34 and struct.unpack("<I", rec[2:6])[0] == root_ext and rec[32] == 1 and rec[33] == 0:
                lba0 = L
                break
        if lba0 is None:
            log("   ! khong xac dinh duoc vi tri ISO")
            continue
        iso = ISO(m, base, lba0)
        vds = iso.vds()
        joliet, rootrec = False, (root_ext, struct.unpack("<I", pvd[156 + 10:156 + 14])[0])
        for v in vds:
            if v[0] == 2 and v[88:91] in (b"%/@", b"%/C", b"%/E"):
                joliet = True
                rootrec = (struct.unpack("<I", v[158:162])[0], struct.unpack("<I", v[166:170])[0])
        n = 0
        for p, e, s in iso.walk(joliet, rootrec):
            if os.path.basename(p).startswith(".") or "/admin" in "/" + p.lower():
                continue
            out = os.path.join(dest, "cdrom", *p.split("/"))
            if os.path.exists(out) and os.path.getsize(out) == s:
                continue
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out + ".part", "wb") as w:
                w.write(iso.sector(e, (s + 2047) // 2048)[:s])
            os.replace(out + ".part", out)
            n += 1
        log(f"   giai nen {n} file du lieu")
    m.close()
    f.close()


def media_seconds(p):
    try:
        r = subprocess.run(["ffprobe", "-v", "quiet", "-show_entries", "format=duration", "-of", "csv=p=0", p],
                           capture_output=True, text=True, timeout=30)
        return float(r.stdout.strip() or 0)
    except Exception:
        return 0.0


def find_docs(d):
    for dp, dn, fn in os.walk(d):
        if os.path.basename(dp).lower() == "documents":
            return dp
    return None


# ---------------------------------------------------------------- main
def build_level(lv, extract):
    base = os.path.join(ROOT, lv["dir"])
    out = dict(id=lv["id"], name=lv["name"], cefr=lv["cefr"], dir=lv["dir"], present=os.path.isdir(base))
    if not out["present"]:
        return out
    log(f"== {lv['name']}")
    books = []
    for role, label, names in BOOKS.get(lv["id"], []):
        for n in names:
            p = exists(lv["dir"], n)
            if p:
                books.append(dict(role=role, label=label, src=rel(p)))
                break
        else:
            log(f"   thieu sach: {label}")
    for b in books:
        o = os.path.join(OUT, "ocr", f"{lv['id']}_{b['role']}.json")
        if os.path.exists(o):
            b["ocr"] = rel(o)
    out["books"] = books
    sp = os.path.join(OUT, "sync", f"{lv['id']}.json")
    if os.path.exists(sp):
        out["sync"] = rel(sp)
    lp = os.path.join(OUT, "lessons", f"{lv['id']}.json")
    if os.path.exists(lp):
        out["lessons"] = rel(lp)
    # audio sach hoc
    ca = class_audio(lv)
    # Pre-Int: moi CD la 1 file dai -> chia doan theo khoang lang (neu da tao _nef_data/segments)
    exp = []
    for t in ca:
        sp = os.path.join(OUT, "segments", f"{lv['id']}_cd{t.get('cd')}.json")
        if t.get("start") is None and os.path.exists(sp):
            seg = json.load(open(sp, encoding="utf-8"))["segments"]
            for k, (a, b) in enumerate(seg, 1):
                exp.append(dict(cd=t["cd"], n=k, title=f"CD{t['cd']} · đoạn {k} ({int(a // 60)}:{int(a % 60):02d})", src=t["src"], start=a, end=b, id=None))
        else:
            exp.append(t)
    ca = exp
    # Intermediate...: ghep so bai cho track (neu da tao _nef_data/trackids/<cap>.json: {src: "1.5"})
    tp = os.path.join(OUT, "trackids", f"{lv['id']}.json")
    if os.path.exists(tp):
        tid = json.load(open(tp, encoding="utf-8"))
        for t in ca:
            if not t.get("id") and t["src"] in tid:
                t["id"] = tid[t["src"]]
                t["title"] = f"Listening {t['id']} (ước đoán)"
    out["classAudio"] = ca
    log(f"   audio sach hoc: {len(ca)} track")
    # audio sach bai tap
    wbd = WB_AUDIO.get(lv["id"])
    out["wbAudio"] = simple_tracks(os.path.join(base, wbd), "Workbook track") if wbd else []
    log(f"   audio sach bai tap: {len(out['wbAudio'])} track")
    # bai tap
    ex = build_exercises(lv)
    if ex:
        os.makedirs(os.path.join(OUT, "exercises"), exist_ok=True)
        with open(os.path.join(OUT, "exercises", f"{lv['id']}.json"), "w", encoding="utf-8") as w:
            json.dump(ex, w, ensure_ascii=False, indent=1)
        out["exercises"] = f"_nef_data/exercises/{lv['id']}.json"
        log("   bai tap: " + ", ".join(f"{k} {len(v)}" for k, v in ex.items() if v))
    # de
    tests = None
    if lv["id"] in TESTS_DIR:
        dd, ad = TESTS_DIR[lv["id"]]
        tests = collect_tests(os.path.join(base, dd), os.path.join(base, ad))
    elif lv["id"] in NRG:
        nrg = os.path.join(base, NRG[lv["id"]])
        dest = os.path.join(OUT, "tests", lv["id"])
        if extract and os.path.exists(nrg):
            log(f"   giai nen {NRG[lv['id']]} ...")
            try:
                extract_nrg(nrg, dest)
            except Exception as e:
                log("   ! loi giai nen:", e)
        docs = find_docs(dest) if os.path.isdir(dest) else None
        aud = os.path.join(dest, "audio")
        if lv["id"] == "upper" and os.path.isdir(os.path.join(base, UPPER_TEST_AUDIO)):
            aud = os.path.join(base, UPPER_TEST_AUDIO)
        tests = collect_tests(docs, aud) if docs else None
        if not tests and os.path.exists(nrg):
            out["testsPending"] = rel(nrg)
            log("   de: con trong file .nrg (chay lai voi --extract)")
    if tests:
        label_test_audio(tests)
    out["tests"] = tests
    # wma -> mp3 (WebView khong phat duoc wma)
    if tests:
        for a in tests["audio"]:
            if a["src"].lower().endswith(".wma"):
                src = os.path.join(ROOT, a["src"])
                dst = os.path.join(OUT, "audio", lv["id"], os.path.basename(src)[:-4] + ".mp3")
                if extract and (not os.path.exists(dst) or media_seconds(dst) < 1) and shutil.which("ffmpeg"):
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-b:a", "128k", dst + ".part.mp3"], check=True)
                    os.replace(dst + ".part.mp3", dst)
                if os.path.exists(dst):
                    a["src"] = rel(dst)
    # so File
    nfiles = lv["files"]
    for t in ca:
        if t.get("id"):
            nfiles = max(nfiles, int(t["id"].split(".")[0]))
    out["fileCount"] = nfiles
    return out


def main():
    global ROOT, OUT
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    extract = "--extract" in sys.argv
    only = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--only=")), None)
    ROOT = os.path.abspath(args[0] if args else os.path.join(os.path.dirname(__file__), "..", ".."))
    OUT = os.path.join(ROOT, "_nef_data")
    os.makedirs(OUT, exist_ok=True)
    log("Thu muc goc:", ROOT)
    lib = dict(app="NewEnglishFile Study App", version=1,
               generated=datetime.datetime.now().isoformat(timespec="seconds"),
               levels=[build_level(lv, extract and (only is None or only == lv["id"])) for lv in LEVELS])
    with open(os.path.join(OUT, "library.json"), "w", encoding="utf-8") as w:
        json.dump(lib, w, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, "build_log.txt"), "w", encoding="utf-8") as w:
        w.write("\n".join(LOG))
    log("Xong:", os.path.join(OUT, "library.json"))


if __name__ == "__main__":
    main()
