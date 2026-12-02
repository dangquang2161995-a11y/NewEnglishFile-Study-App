import React, { useState } from "react";
import { usePersist } from "../lib/store";
import { kWords, SavedWord } from "../components/Translator";
import { speak } from "../lib/text";

export default function Words({ onBack }: { onBack: () => void }) {
  const [words, setWords] = usePersist<SavedWord[]>(kWords, []);
  const [q, setQ] = useState("");
  const [hide, setHide] = useState<"none" | "vi" | "en">("none");
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const list = words.filter((w) => !q || (w.en + " " + w.vi).toLowerCase().includes(q.toLowerCase()));

  const exportCsv = () => {
    const rows = [["English", "Tiếng Việt", "Gặp ở"], ...words.map((w) => [w.en, w.vi, w.where])];
    const csv = "﻿" + rows.map((r) => r.map((c) => `"${(c || "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "so-tu-vung.csv";
    a.click();
  };

  return (
    <div className="level">
      <header className="level-head">
        <button className="btn ghost" onClick={onBack}>← Quay lại</button>
        <div className="lh-title">
          <h1>⭐ Sổ từ vựng</h1>
          <div className="muted small">{words.length} từ / cụm từ đã lưu — bôi đen chữ ở bất kỳ đâu rồi bấm "Lưu từ"</div>
        </div>
        <span style={{ flex: 1 }} />
        <input className="search" placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={hide} onChange={(e) => (setHide(e.target.value as any), setShown({}))} title="Chế độ tự kiểm tra">
          <option value="none">Hiện cả hai</option>
          <option value="vi">Ẩn nghĩa (tự nhớ nghĩa)</option>
          <option value="en">Ẩn tiếng Anh (tự nhớ từ)</option>
        </select>
        {words.length > 0 && <button className="btn small" onClick={exportCsv}>Xuất CSV</button>}
      </header>
      <div className="level-body scroll pad">
        {!words.length ? (
          <div className="empty">
            <p>Chưa có từ nào.</p>
            <p className="muted">Khi đọc sách hoặc làm bài, bôi đen một từ/cụm từ → ô dịch hiện ra → bấm ⭐ Lưu từ.</p>
          </div>
        ) : (
          <div className="words">
            {list.map((w) => {
              const reveal = shown[w.id];
              return (
                <div key={w.id} className="wordrow" onClick={() => setShown({ ...shown, [w.id]: !reveal })}>
                  <button className="icon small" onClick={(e) => (e.stopPropagation(), speak(w.en))} title="Nghe">🔊</button>
                  <div className="w-en">
                    {hide === "en" && !reveal ? <span className="blur">••••••</span> : w.en}
                    {w.ipa && (hide !== "en" || reveal) && <span className="muted small"> {w.ipa}</span>}
                  </div>
                  <div className="w-vi">{hide === "vi" && !reveal ? <span className="blur">bấm để xem nghĩa</span> : w.vi}</div>
                  <div className="w-where muted small">{w.where}</div>
                  <button
                    className="icon small"
                    title="Xoá"
                    onClick={(e) => {
                      e.stopPropagation();
                      setWords(words.filter((x) => x.id !== w.id));
                    }}
                  >
                    🗑
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
