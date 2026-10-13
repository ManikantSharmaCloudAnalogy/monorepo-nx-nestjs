"use client";

import { useEffect, useRef } from "react";
import { animate } from "animejs";

const text = "POSTER PARLOR";

export function Logo() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const letters = containerRef.current.querySelectorAll("span");

    animate(letters, {
      opacity: [0, 1],
      x: [24, 0],
      y: [12, 0],
      scale: [0.96, 1],
      filter: ["blur(5px)", "blur(0px)"],
      duration: 650,
      delay: (_el, index) => (typeof index === "number" ? index * 35 : 0),
      ease: "outExpo",
    });
  }, []);

  const handleHover = (isActive: boolean) => {
    if (!containerRef.current) return;

    const letters = containerRef.current.querySelectorAll("span");

    animate(letters, {
      x: isActive ? 0 : 0,
      y: isActive ? -2 : 0,
      scale: isActive ? 1.04 : 1,
      color: "#ffffff",
      filter: isActive
        ? "drop-shadow(0 0 12px rgba(255,255,255,0.6))"
        : "drop-shadow(0 0 0 rgba(255,255,255,0))",
      duration: 220,
      ease: "outExpo",
      stagger: 8,
    });
  };

  return (
    <div
      ref={containerRef}
      aria-label="Poster Parlour"
      className="group flex items-center whitespace-nowrap leading-none transition-all duration-300 hover:scale-[1.02]"
      onMouseEnter={() => handleHover(true)}
      onMouseLeave={() => handleHover(false)}
      style={{
        fontFamily: "Arial, Helvetica, sans-serif",
        transform: "skewX(-4deg)",
        filter: "drop-shadow(0 0 0 rgba(255,255,255,0))",
      }}
    >
      {text.split("").map((char, index) => (
        <span
          key={`${char}-${index}`}
          className="inline-block text-lg font-black uppercase tracking-[0.025em] text-white transition-all duration-300 sm:text-2xl sm:tracking-[0.06em] lg:text-[26px]"
          style={{
            opacity: 0,
            display: char === " " ? "inline-block" : "inline-block",
            width: char === " " ? "0.45em" : undefined,
            textShadow: "0 0 18px rgba(255,255,255,0.12)",
          }}
        >
          {char === " " ? "\u00A0" : char}
        </span>
      ))}
    </div>
  );
}

export default Logo;
