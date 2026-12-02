#!/usr/bin/env python3
"""
Tao phu de (transcript co moc thoi gian) cho moi bai nghe trong thu vien,
dung cho tinh nang Phu de / Chep chinh ta / Noi duoi cua NewEnglishFile Study App.

Cach chay (Windows): bam dup tao_phu_de.bat trong cung thu muc.
Hoac:  python transcribe.py "E:\\Tieng anh" [--model base.en] [--level beginner] [--cpu]

- Lan dau se tai mo hinh nhan dang giong noi (~150 MB voi base.en, ~500 MB voi small.en).
- Co card NVIDIA + CUDA thi tu dung GPU (nhanh hon nhieu), khong thi dung CPU.
- Bai nao da co phu de thi bo qua, nen co the tat giua chung roi chay tiep.
Ket qua: <goc>/_nef_data/transcripts/<khoa>.json
"""
import json, math, os, sys, time, zlib

def key_of(src, start):
    r = math.floor((start or 0) * 100 + 0.5) / 100
    s = str(int(r)) if r == int(r) else repr(r)
    return "%08x" % (zlib.crc32(f"{src}|{s}".encode("utf-8")) & 0xFFFFFFFF)

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    opts = {a.split("=")[0]: (a.split("=", 1)[1] if "=" in a else True) for a in sys.argv[1:] if a.startswith("--")}
    root = os.path.abspath(args[0] if args else os.path.join(os.path.dirname(__file__), "..", ".."))
    model_name = opts.get("--model", "base.en")
    only = opts.get("--level")
    lib = json.load(open(os.path.join(root, "_nef_data", "library.json"), encoding="utf-8"))
    out_dir = os.path.join(root, "_nef_data", "transcripts")
    os.makedirs(out_dir, exist_ok=True)

    jobs = []
    for lv in lib["levels"]:
        if only and lv["id"] != only:
            continue
        tracks = list(lv.get("classAudio", [])) + list(lv.get("wbAudio", []))
        if lv.get("tests"):
            tracks += lv["tests"].get("audio", [])
        for t in tracks:
            k = key_of(t["src"], t.get("start"))
            if os.path.exists(os.path.join(out_dir, k + ".json")):
                continue
            jobs.append((lv["name"], t, k))
    print(f"Thu muc: {root}")
    print(f"Can tao phu de cho {len(jobs)} bai.")
    if not jobs:
        return

    from faster_whisper import WhisperModel
    from faster_whisper.audio import decode_audio

    model = None
    if not opts.get("--cpu"):
        try:
            model = WhisperModel(model_name, device="cuda", compute_type="float16")
            print("Dung GPU (CUDA).")
        except Exception as e:
            print("Khong dung duoc GPU, chuyen sang CPU:", str(e)[:120])
    if model is None:
        model = WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=max(1, (os.cpu_count() or 4) - 1))
        print("Dung CPU.")

    cache = {"path": None, "audio": None}
    t0 = time.time()
    for n, (lvname, t, k) in enumerate(jobs, 1):
        path = os.path.join(root, *t["src"].split("/"))
        if not os.path.exists(path):
            print("  thieu file:", t["src"])
            continue
        try:
            if cache["path"] != path:
                cache["audio"] = decode_audio(path, sampling_rate=16000)
                cache["path"] = path
            audio = cache["audio"]
            s0 = float(t.get("start") or 0)
            e0 = float(t["end"]) if t.get("end") else len(audio) / 16000
            clip = audio[int(s0 * 16000): int(e0 * 16000)]
            segs, info = model.transcribe(clip, language="en", beam_size=5, vad_filter=True, condition_on_previous_text=False)
            out = [{"s": round(s0 + sg.start, 2), "e": round(s0 + sg.end, 2), "t": sg.text.strip()} for sg in segs if sg.text.strip()]
            with open(os.path.join(out_dir, k + ".json.tmp"), "w", encoding="utf-8") as f:
                json.dump({"src": t["src"], "start": t.get("start"), "model": model_name, "segments": out}, f, ensure_ascii=False)
            os.replace(os.path.join(out_dir, k + ".json.tmp"), os.path.join(out_dir, k + ".json"))
            el = time.time() - t0
            eta = el / n * (len(jobs) - n)
            print(f"[{n}/{len(jobs)}] {lvname} · {t['title']} — {len(out)} cau · con khoang {int(eta // 60)} phut", flush=True)
        except KeyboardInterrupt:
            print("Da dung. Lan sau chay lai se tiep tuc.")
            return
        except Exception as e:
            print("  loi:", t["src"], str(e)[:160])
    print("Xong! Mo app, bam 'Tai lai thu vien'.")

if __name__ == "__main__":
    main()
