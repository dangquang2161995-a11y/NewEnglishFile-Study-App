import json, os, sys, pills
OLD = "/tmp/oldsync"
def file_start(lv, marks):
    fs = {}
    p = f"lessons/{lv}.json"
    if os.path.exists(p):
        for l in json.load(open(p))["lessons"]:
            if l.get("file") and l.get("sb"):
                fs.setdefault(str(l["file"]), l["sb"])
    for m in marks:
        if m.get("approx"): continue
        f = m["id"].split(".")[0]
        if f not in fs or m["page"] < fs[f] - 4: fs.setdefault(f, m["page"])
    return dict(sorted(fs.items(), key=lambda x: int(x[0])))
for lv in sys.argv[1:]:
    marks, n, ok, g = pills.build2(lv)
    old = {}
    if os.path.exists(f"{OLD}/{lv}.json"):
        for m in json.load(open(f"{OLD}/{lv}.json"))["sb"]["markers"]:
            if not m.get("approx") and m.get("x") is not None: old[m["id"]] = m
    rescued = 0
    for i, m in enumerate(marks):
        if m.get("approx") and m["id"] in old:
            marks[i] = dict(id=m["id"], page=old[m["id"]]["page"], x=old[m["id"]]["x"], y=old[m["id"]]["y"]); rescued += 1
    os.makedirs("sync", exist_ok=True)
    json.dump({"sb": {"markers": marks, "fileStart": file_start(lv, marks)}}, open(f"sync/{lv}.json", "w"), ensure_ascii=False)
    na = sum(1 for m in marks if m.get("approx"))
    print(f"{lv}: {n} bai nghe | dung vi tri {ok + rescued} (cu cuu {rescued}) | doan {g} | chi biet trang {na}")
