"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Menu,
  Moon,
  ShoppingCart,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";

const links = [
  { label: "Home", href: "/" },
  { label: "Posters", href: "/posters" },
  { label: "My Orders", href: "/myorder" },
];

export default function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const totalItems = useSelector((state: RootState) => state.cart.totalItems);
  const user = useSelector((state: RootState) => state.auth.user);

  const toggleTheme = () => {
    const nextDark = !dark;
    setDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/10 bg-emerald-950 text-white shadow-lg shadow-emerald-950/20 backdrop-blur supports-[backdrop-filter]:bg-emerald-950/95">
      <div className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <Link className="flex items-center gap-2" href="/" aria-label="Poster Parlour home">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-white text-emerald-950 shadow-sm shadow-black/20">
              <span className="text-lg font-bold">P</span>
            </span>
            <span className="text-lg font-semibold tracking-tight">Poster Parlour</span>
          </Link>

          <nav className="hidden items-center gap-12 md:flex" aria-label="Main navigation">
            {links.map((link) => (
              <Link
                className="font-serif text-lg font-medium text-white/70 transition-colors hover:text-white"
                href={link.href}
                key={link.href}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                aria-label="Shopping cart"
                aria-expanded={cartOpen}
                className="relative inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10"
                onClick={() => setCartOpen((open) => !open)}
                type="button"
              >
                <ShoppingCart className="size-5" />
                {totalItems > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-foreground text-[10px] text-background">
                    {totalItems > 9 ? "9+" : totalItems}
                  </span>
                )}
              </button>
              {cartOpen && (
                <div className="absolute right-0 top-12 w-64 rounded-lg border border-white/10 bg-slate-900 p-4 text-white shadow-xl shadow-black/20">
                  <p className="font-medium">Your cart</p>
                  <p className="mt-1 text-sm text-white/65">
                    {totalItems === 0
                      ? "Your cart is empty."
                      : `${totalItems} ${totalItems === 1 ? "item" : "items"} in your cart.`}
                  </p>
                  <Link
                    className="mt-3 inline-block text-sm font-medium underline underline-offset-4"
                    href="/cart"
                    onClick={() => setCartOpen(false)}
                  >
                    View cart
                  </Link>
                </div>
              )}
            </div>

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
