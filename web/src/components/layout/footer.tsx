"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { animate } from "animejs";

export default function Footer() {
  const footerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!footerRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const links = footerRef.current.querySelectorAll("[data-footer-link]");
    animate(links, {
      opacity: [0, 1],
      y: [12, 0],
      duration: 500,
      delay: (_element, index) => (typeof index === "number" ? index * 70 : 0),
      ease: "outExpo",
    });
  }, []);

  return (
    <footer ref={footerRef} className="mt-auto bg-emerald-900 text-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-10 sm:px-8 md:flex-row md:items-end md:justify-between">
        <div data-footer-link>
          <Link href="/" className="text-lg font-black uppercase tracking-[0.08em]">
            Poster Parlour
          </Link>
          <p className="mt-2 max-w-xs text-sm text-white/65">
            Art for the walls you live with.
          </p>
        </div>

        <Link
          data-footer-link
          href="/track-order"
          className="text-sm font-medium text-white/75 transition-colors hover:text-white"
        >
          Track an order
        </Link>

        <p data-footer-link className="text-xs text-white/55">
          © 2026 Poster Parlour. All rights reserved.
        </p>
      </div>
    </footer>
  );
}