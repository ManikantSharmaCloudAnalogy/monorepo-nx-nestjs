"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Menu,
  Moon,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import Logo from "@/components/ui/logo";
import Navigation from "@/components/layout/header/navigation";
import Cart from "@/components/layout/header/cart";

const links = [
  { label: "Home", href: "/" },
  { label: "Posters", href: "/posters" },
  { label: "My Orders", href: "/myorder" },
];

export default function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const user = useSelector((state: RootState) => state.auth.user);

  const toggleTheme = () => {
    const nextDark = !dark;
    setDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/10 bg-emerald-950 text-white shadow-lg shadow-emerald-950/20 backdrop-blur supports-[backdrop-filter]:bg-emerald-950/95">
      <div className="container mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex h-16 min-w-0 items-center justify-between">
          <Link className="flex min-w-0 items-center" href="/" aria-label="Poster Parlor home">
            <Logo />
          </Link>

          <Navigation />

          <div className="flex items-center gap-2">
            <Cart />

            <button
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="hidden size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10 md:inline-flex"
              onClick={toggleTheme}
              type="button"
            >
              {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
            </button>

            <Link
              aria-label={user ? `Account: ${user.name}` : "Sign in"}
              className="hidden size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10 md:inline-flex"
              href={user ? "/myorder" : "/login"}
            >
              <UserRound className="size-5" />
            </Link>

            <button
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              className="inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10 md:hidden"
              onClick={() => setMobileOpen((open) => !open)}
              type="button"
            >
              {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="flex flex-col gap-1 border-t border-white/10 py-3 md:hidden" aria-label="Mobile navigation">
            {links.map((link) => (
              <Link
                className="rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10"
                href={link.href}
                key={link.href}
                onClick={() => setMobileOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <Link
              className="rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10"
              href={user ? "/myorder" : "/login"}
              onClick={() => setMobileOpen(false)}
            >
              {user ? "My account" : "Sign in"}
            </Link>
            <button
              className="flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-white/10"
              onClick={toggleTheme}
              type="button"
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              {dark ? "Light mode" : "Dark mode"}
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}
