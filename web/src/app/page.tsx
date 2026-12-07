"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import { animate } from "animejs";
import RecentlyViewedPosters from "@/components/recently-viewed-posters";

export default function Home() {
  const pageRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!pageRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const animatedElements = pageRef.current.querySelectorAll("[data-home-reveal]");
    animate(animatedElements, {
      opacity: [0, 1],
      y: [24, 0],
      duration: 750,
      delay: (_element, index) => (typeof index === "number" ? index * 110 : 0),
      ease: "outExpo",
    });
  }, []);

  return (
    <main ref={pageRef} className="flex-1 bg-[#f5f3e9] text-[#17251b]">
      <section className="mx-auto grid min-h-[620px] max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 md:grid-cols-[1.05fr_0.95fr] md:py-20">
        <div data-home-reveal className="max-w-2xl">
          <p className="mb-6 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
            <span className="size-2 rounded-full bg-[#d85a3b]" />
            Independent prints for considered spaces
          </p>
          <h1 className="max-w-xl text-5xl font-black leading-[0.98] sm:text-6xl lg:text-7xl">
            Make room for <span className="text-[#d85a3b]">good art.</span>
          </h1>
          <p className="mt-7 max-w-lg text-base leading-7 text-emerald-950/70 sm:text-lg">
            Find a print that feels like you. Explore a growing collection of thoughtful art for
            everyday walls.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-5">
            <Link
              className="inline-flex min-h-12 items-center gap-3 bg-emerald-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
              href="/posters"
            >
              Explore posters <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <a
              className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-950/70 transition-colors hover:text-[#d85a3b]"
              href="#featured"
            >
              See the collection <ArrowDown aria-hidden="true" className="size-4" />
            </a>
          </div>
          <p className="mt-12 border-l-2 border-[#d85a3b] pl-4 text-sm text-emerald-950/60">
            Curated to keep. Chosen to be seen.
          </p>
        </div>

        <div data-home-reveal className="relative mx-auto flex h-[430px] w-full max-w-[510px] items-center justify-center sm:h-[500px]">
          <div className="absolute inset-x-8 bottom-4 top-12 rotate-[-5deg] bg-[#d9d4c5]" />
          <div className="absolute left-[8%] top-[13%] z-10 flex aspect-[3/4] w-[42%] rotate-[-8deg] flex-col justify-between bg-[#ef744f] p-4 text-[#182a20] shadow-xl shadow-emerald-950/15 sm:p-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em]">Edition 01</span>
            <div className="relative flex flex-1 items-center justify-center overflow-hidden">
              <span className="absolute size-32 rounded-full border-[18px] border-[#f6c95d] sm:size-40 sm:border-[24px]" />
              <span className="absolute bottom-[8%] h-[58%] w-[42%] bg-[#355f4b] [clip-path:polygon(50%_0,100%_100%,0_100%)]" />
              <span className="absolute bottom-[8%] h-[42%] w-[55%] bg-[#f5f3e9] [clip-path:polygon(50%_0,100%_100%,0_100%)]" />
            </div>
            <span className="text-xl font-black uppercase leading-none sm:text-2xl">Sun study</span>
          </div>
          <div className="absolute right-[7%] top-[8%] z-20 flex aspect-[3/4] w-[39%] rotate-[7deg] flex-col justify-between bg-[#315a49] p-4 text-[#f5f3e9] shadow-xl shadow-emerald-950/20 sm:p-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em]">Field notes</span>
            <div className="relative flex flex-1 items-center justify-center overflow-hidden">
              <span className="absolute size-28 rounded-full bg-[#e4c76a] sm:size-36" />
              <span className="absolute bottom-0 h-[62%] w-[68%] rounded-t-[50%] bg-[#8d9c68]" />
              <span className="absolute bottom-0 right-[18%] h-[76%] w-[22%] rounded-t-full bg-[#192f27]" />
              <span className="absolute bottom-0 left-[18%] h-[52%] w-[18%] rounded-t-full bg-[#d98759]" />
            </div>
            <span className="text-xl font-black uppercase leading-none sm:text-2xl">Quiet wild</span>
          </div>
          <div className="absolute bottom-[6%] right-[22%] z-30 flex aspect-[4/5] w-[31%] rotate-[2deg] flex-col justify-between bg-[#e5c65f] p-3 text-emerald-950 shadow-xl shadow-emerald-950/20 sm:p-4">
            <span className="text-[9px] font-bold uppercase tracking-[0.16em]">No. 08</span>
            <div className="flex flex-1 items-center justify-center">
              <span className="text-center text-4xl font-black uppercase leading-[0.82] sm:text-5xl">Form<br />follows<br />feeling</span>
            </div>
            <span className="text-[9px] font-bold uppercase tracking-[0.16em]">Poster Parlour</span>
          </div>
          <span className="absolute bottom-2 left-[6%] -rotate-6 text-xs font-bold uppercase tracking-[0.2em] text-emerald-950/55">
            Prints with a point of view
          </span>
        </div>
      </section>

      <RecentlyViewedPosters />

      <section id="featured" className="border-t border-emerald-950/10 bg-[#e9e7da]">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-14 sm:px-8 md:flex-row md:items-end md:justify-between md:py-16">
          <div data-home-reveal>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#d85a3b]">The edit</p>
            <h2 className="mt-3 text-3xl font-black sm:text-4xl">A little more character.</h2>
            <p className="mt-3 max-w-lg text-sm leading-6 text-emerald-950/65">
              Start with a single statement piece, then let your walls tell the rest of the story.
            </p>
          </div>
          <Link
            data-home-reveal
            className="inline-flex items-center gap-2 text-sm font-bold text-emerald-950 transition-colors hover:text-[#d85a3b]"
            href="/posters"
          >
            View all posters <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </section>
    </main>
  );
}
