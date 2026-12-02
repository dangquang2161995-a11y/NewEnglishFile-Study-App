import sys, json, re, os, subprocess, tempfile, cv2, numpy as np
from markers import render
from listenpills import BOOKS, U
PAT = re.compile(r"^[^\w]{0,2}(\d)[.,]?(\d{1,2})[^\w%]{0,2}$")
def scan(pdf, p, W=2800):
    img = render(pdf, p, W, gray=True); H = img.shape[0]
    b = np.where(img < 110, 0, 255).astype(np.uint8)
    f = tempfile.mktemp() + ".png"; cv2.imwrite(f, b)
    tsv = subprocess.run(["tesseract", f, "stdout", "--psm", "11", "tsv"], capture_output=True, text=True).stdout
    os.remove(f)
    out = []
    for line in tsv.splitlines()[1:]:
        c = line.split("\t")
        if len(c) < 12 or not c[11].strip(): continue
        m = PAT.match(c[11].strip())
        if m:
            x, y, w, h = map(int, c[6:10])
            if 0.006 < h / H < 0.02:
                out.append(dict(page=p, id=f"{m.group(1)}.{int(m.group(2))}", x=x / W, y=y / H, w=w / W, h=h / H, conf=float(c[10]), tok=c[11]))
    return out
if __name__ == "__main__":
    lv = sys.argv[1]; a, b = int(sys.argv[2]), int(sys.argv[3])
    res = []
    for p in range(a, b + 1):
        try: res += scan(U + BOOKS[lv], p)
        except Exception as e: print("err", p, e, file=sys.stderr)
    json.dump(res, open(f"pillscan_{lv}_{a}.json", "w"))
    print(lv, a, b, len(res))
