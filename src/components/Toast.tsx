import React, { useEffect, useState } from "react";

export function toast(msg: string) {
  window.dispatchEvent(new CustomEvent("nef-toast", { detail: msg }));
}

export default function Toaster() {
  const [items, setItems] = useState<{ id: number; msg: string }[]>([]);
  useEffect(() => {
    const h = (e: Event) => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, msg: (e as CustomEvent).detail }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 2200);
    };
    window.addEventListener("nef-toast", h);
    return () => window.removeEventListener("nef-toast", h);
  }, []);
  return (
    <div className="toasts">
      {items.map((i) => (
        <div key={i.id} className="toast">{i.msg}</div>
      ))}
    </div>
  );
}
