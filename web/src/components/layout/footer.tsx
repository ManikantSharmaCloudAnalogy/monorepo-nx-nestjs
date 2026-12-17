"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef } from "react";
import { animate } from "animejs";
import { Truck } from "lucide-react";
import { usePathname } from "next/navigation";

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
          <p className="mt-2 max-w-xs text-base text-white/65">
            Art for the walls you live with.
          </p>
        </div>

        <Suspense fallback={null}>
          <TrackOrderFooterLink />
        </Suspense>

        <p data-footer-link className="text-base text-white/55">
          © 2026 Poster Parlour. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

function TrackOrderFooterLink() {
  const pathname = usePathname();
  if (pathname === "/track-order" || pathname === "/myorder") {
    return null;
  }

  return (
    <Link
      href="/track-order"
      className="group inline-flex items-center gap-2 text-base font-medium text-white/75 transition-colors duration-200 hover:text-white focus-visible:text-white"
    >
      <Truck
        className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden="true"
      />
      <span className="relative after:absolute after:inset-x-0 after:-bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 group-hover:after:scale-x-100 group-focus-visible:after:scale-x-100 motion-reduce:after:transition-none">
        Track an order
      </span>
    </Link>
  );
}