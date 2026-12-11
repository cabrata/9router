"use client";

import { useEffect, useRef, useState } from "react";

export default function CountUp({ value = 0, format }) {
  const [display, setDisplay] = useState(value);
  const current = useRef(value);

  useEffect(() => {
    const from = current.current;
    if (from === value) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ratio = from > 0 && value > 0 ? value / from : 1;
    let frame;
    const finish = () => {
      cancelAnimationFrame(frame);
      current.current = value;
      setDisplay(value);
    };
    if (motion.matches || ratio > 20 || ratio < 0.05) {
      finish();
      return;
    }

    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / 450);
      if (progress === 1) return finish();
      current.current = from + (value - from) * (1 - (1 - progress) ** 3);
      setDisplay(current.current);
      frame = requestAnimationFrame(tick);
    };
    motion.addEventListener("change", finish);
    frame = requestAnimationFrame(tick);
    return () => {
      motion.removeEventListener("change", finish);
      cancelAnimationFrame(frame);
    };
  }, [value]);

  return (
    <>
      <span aria-hidden="true">{format(display)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
