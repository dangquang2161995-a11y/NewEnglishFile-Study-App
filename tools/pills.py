import json, re, sys
LIB = json.load(open("/mnt/user-data/uploads/Tiếng anh/_nef_data/library.json"))
def expected(lv):
    L = next(l for l in LIB["levels"] if l["id"] == lv)
    if lv == "intermediate":
        t = json.load(open("trackids_intermediate.json"))
        ids = [t.get(x["src"]) for x in L["classAudio"]]
    else:
        ids = [x.get("id") for x in L["classAudio"]]
    seen = set(); out = []
    for i in ids:
        if i and i not in seen: seen.add(i); out.append(i)
    return out
JUNK = "«»“”\"'©()<>|¢{}[]°*•‘’_~^`"
def variants(tok):
    s = tok.strip(JUNK)
    s = s.replace(",", ".")
    s2 = "".join(c for c in s if c.isdigit() or c == ".")
    if not s2 or len(s2) > 5 or len(re.sub(r"\D", "", s2)) < 2: return {}
    if not re.fullmatch(r"[\d.]+", s) and len(s) - len(s2) > 1: return {}
    v = {}
    if re.fullmatch(r"\d\.\d{1,2}", s2): v[s2] = 3
    d = s2.replace(".", "")
    if 2 <= len(d) <= 3: v.setdefault(d[0] + "." + d[1:], 2)
    if 3 <= len(d) <= 4:
        # dot read as a digit (1 or 4 often)
        for k in range(1, len(d)):
            cand = d[:k] + d[k + 1:]
            if k == 1: v.setdefault(cand[0] + "." + cand[1:], 1)
    return {k.split(".")[0] + "." + str(int(k.split(".")[1])): s for k, s in v.items() if k.split(".")[1]}
def candidates(lv, role="sb"):
    d = json.load(open(f"out/{lv}_{role}.json"))["pages"]
    out = []
    for p in sorted(d, key=int):
        ws = d[p]
        lines = {}
        for w in ws: lines.setdefault(round((w[1] + w[3] / 2) * 150), []).append(w)
        for ws2 in lines.values():
            ws2.sort(key=lambda w: w[0])
            for i, w in enumerate(ws2):
                v = variants(w[4])
                if not v: continue
                nxt = ws2[i + 1][4] if i + 1 < len(ws2) else ""
                bonus = 1 if re.match(r"^[A-Z]?[a-z]", nxt) else 0
                out.append(dict(page=int(p), x=w[0], y=w[1], w=w[2], h=w[3], tok=w[4], v=v, bonus=bonus, next=nxt))
    import glob
    def after_ref(page, x, y):
        for w in d.get(str(page), []):
            if abs(w[1] - y) < 0.012 and 0 <= x - (w[0] + w[2]) < 0.02 and re.search(r"(Bank|File|Files|page|p\.\d+|Unit|Lesson)[.,]?$", w[4]):
                return True
        return False
    out = [c for c in out if not after_ref(c["page"], c["x"], c["y"])]
    for f in glob.glob(f"pillscan_{lv}_*.json"):
        for r in json.load(open(f)):
            v = variants(r["tok"])
            if not v or after_ref(r["page"], r["x"], r["y"]): continue
            # cung vi tri voi token OCR cu -> bo trung
            dup = [c for c in out if c["page"] == r["page"] and abs(c["x"] - r["x"]) < 0.02 and abs(c["y"] - r["y"]) < 0.01]
            for c in dup:
                for k2, sc in v.items(): c["v"][k2] = max(c["v"].get(k2, 0), sc)
            if not dup:
                out.append(dict(page=r["page"], x=r["x"], y=r["y"], w=r["w"], h=r["h"], tok=r["tok"], v=v, bonus=0.5 if r["conf"] > 60 else 0, next=""))
    spread = False
    def key(c):
        ncol = 4 if spread else 2
        return (c["page"], min(ncol - 1, int(c["x"] * ncol)), c["y"])
    out.sort(key=key)
    return out
def align(E, C):
    n, m = len(E), len(C)
    import numpy as np
    S = np.zeros((n + 1, m + 1)); B = np.zeros((n + 1, m + 1), np.int8)
    for i in range(1, n + 1):
        e = E[i - 1]
        for j in range(1, m + 1):
            best, b = S[i - 1, j], 1
            if S[i, j - 1] > best: best, b = S[i, j - 1], 2
            sc = C[j - 1]["v"].get(e, 0)
            if sc:
                sc = sc + C[j - 1]["bonus"] * 0.5
                if S[i - 1, j - 1] + sc > best: best, b = S[i - 1, j - 1] + sc, 3
            S[i, j], B[i, j] = best, b
    i, j, match = n, m, {}
    while i and j:
        b = B[i, j]
        if b == 3: match[E[i - 1]] = C[j - 1]; i -= 1; j -= 1
        elif b == 1: i -= 1
        else: j -= 1
    return match
def build(lv, role="sb"):
    E = expected(lv); C = candidates(lv, role)
    M = align(E, C)
    # drop isolated weak matches whose page breaks local monotonic trend
    marks = []
    last_page = None
    for k, e in enumerate(E):
        c = M.get(e)
        if c and c["v"][e] == 1 and not c["bonus"]: c = None
        if c:
            marks.append(dict(id=e, page=c["page"], x=round(max(0, c["x"] - 0.004), 4), y=round(max(0, c["y"] - 0.004), 4)))
            last_page = c["page"]
        else:
            marks.append(dict(id=e, page=None, x=None, y=None, approx=True))
    # fill pages for unmatched: next matched page in same File if any, else previous
    for k, mk in enumerate(marks):
        if mk["page"] is None:
            f = mk["id"].split(".")[0]
            prev = next((marks[j]["page"] for j in range(k - 1, -1, -1) if marks[j]["page"] and not marks[j].get("approx") and marks[j]["id"].split(".")[0] == f), None)
            nxt = next((marks[j]["page"] for j in range(k + 1, len(marks)) if marks[j]["page"] and not marks[j].get("approx") and marks[j]["id"].split(".")[0] == f), None)
            mk["page"] = prev or nxt
    return [m for m in marks if m["page"]], len(E), sum(1 for m in marks if not m.get("approx"))
if __name__ == "__main__":
    for lv in sys.argv[1:]:
        marks, n, ok = build(lv)
        print(lv, "expected", n, "exact", ok, "paged", len(marks))
        print("  ", [(m["id"], m["page"]) for m in marks if not m.get("approx")][:40])

def anchors_all(lv, role="sb"):
    d = json.load(open(f"out/{lv}_{role}.json"))["pages"]
    out = []
    for p in sorted(d, key=int):
        lines = {}
        for w in d[p]: lines.setdefault(round((w[1] + w[3] / 2) * 150), []).append(w)
        for ws in lines.values():
            ws.sort(key=lambda w: w[0])
            for i, w in enumerate(ws):
                if not re.match(r"^[Ll]isten", w[4]): continue
                prev = ws[i - 1] if i else None
                if prev and variants(prev[4]): continue  # covered by pill token
                gapl = w[0] - (prev[0] + prev[2]) if prev else 1
                if gapl > 1.0 * w[3]:
                    out.append(dict(page=int(p), x=w[0] - 3.2 * w[3] * 0.72, y=w[1]))
    return out
def build2(lv, role="sb"):
    E = expected(lv); C = candidates(lv, role)
    M = align(E, C)
    pos = {}
    for e, c in M.items():
        if c["v"][e] == 1 and not c["bonus"]: continue
        pos[e] = dict(page=c["page"], x=c["x"], y=c["y"], src="pill")
    A = anchors_all(lv, role)
    used = {(round(c["page"]), round(c["y"], 2)) for c in pos.values()}
    spread = False
    ncol = 4 if spread else 2
    def k(o): return (o["page"], min(ncol - 1, int(max(0, o["x"]) * ncol)), o["y"])
    A = [a for a in A if (a["page"], round(a["y"], 2)) not in used]
    A.sort(key=k)
    # gaps
    idx = [i for i, e in enumerate(E) if e in pos]
    bounds = [-1] + idx + [len(E)]
    guessed = 0
    for a, b in zip(bounds, bounds[1:]):
        miss = E[a + 1:b]
        if not miss: continue
        lo = k(pos[E[a]]) if a >= 0 else (0, 0, 0)
        hi = k(pos[E[b]]) if b < len(E) else (10 ** 6, 0, 0)
        ins = [x for x in A if lo < k(x) < hi]
        # same File constraint: only keep anchors on pages within the File's span
        if len(ins) == len(miss) or (len(miss) == 1 and len(ins) >= 1 and lo[0] == hi[0]):
            for e, x in zip(miss, ins):
                pos[e] = dict(page=x["page"], x=x["x"], y=x["y"], src="guess"); guessed += 1
    marks = []
    for e in E:
        if e in pos:
            p = pos[e]; marks.append(dict(id=e, page=p["page"], x=round(max(0, p["x"] - 0.004), 4), y=round(max(0, p["y"] - 0.004), 4), **({"guess": True} if p["src"] == "guess" else {})))
        else:
            marks.append(dict(id=e, page=None, x=None, y=None, approx=True))
    for kk, mk in enumerate(marks):
        if mk["page"] is None:
            f = mk["id"].split(".")[0]
            prev = next((marks[j]["page"] for j in range(kk - 1, -1, -1) if marks[j]["page"] and not marks[j].get("approx") and marks[j]["id"].split(".")[0] == f), None)
            nxt = next((marks[j]["page"] for j in range(kk + 1, len(marks)) if marks[j]["page"] and not marks[j].get("approx") and marks[j]["id"].split(".")[0] == f), None)
            mk["page"] = prev or nxt
    marks = [m for m in marks if m["page"]]
    return marks, len(E), len(pos) - guessed, guessed
