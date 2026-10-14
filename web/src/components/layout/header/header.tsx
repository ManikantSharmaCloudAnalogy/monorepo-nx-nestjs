"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Menu,
  Moon,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "@/store/slices";
import { authApi, useLogoutMutation } from "@/store/api/auth.api";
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const user = useSelector((state: RootState) => state.auth.user);
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const [logout, { isLoading: isSigningOut }] = useLogoutMutation();

  useEffect(() => {
    // Run the cookie-backed session lookup only in the browser after hydration.
    const sessionQuery = dispatch(authApi.endpoints.getCurrentUser.initiate());
    return () => sessionQuery.unsubscribe();
  }, [dispatch]);

  const signOut = async () => {
    try {
      await logout().unwrap();
      setProfileOpen(false);
      setMobileOpen(false);
      toast.success("You have been signed out.");
      router.push("/");
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  };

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

            <div className="relative hidden md:block">
              {user ? (
                <>
                  <button
                    type="button"
                    aria-label={`Account menu: ${user.name}`}
                    aria-expanded={profileOpen}
                    className="inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10"
                    onClick={() => setProfileOpen((open) => !open)}
                  >
                    <UserRound className="size-5" />
                  </button>
                  {profileOpen && (
                    <div className="absolute right-0 top-full z-50 mt-2 w-60 rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg">
                      <div className="border-b px-3 py-2">
                        <p className="truncate text-sm font-semibold">{user.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                      </div>
                      <Link
                        href="/myorder"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-md px-3 py-2 text-sm hover:bg-muted"
                      >
                        My account
                      </Link>
                      <button
                        type="button"
                        disabled={isSigningOut}
                        onClick={signOut}
                        className="w-full rounded-md px-3 py-2 text-left text-sm text-destructive hover:bg-muted disabled:opacity-50"
                      >
                        {isSigningOut ? "Signing out…" : "Sign out"}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <Link
                  aria-label="Sign in"
                  className="inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10"
                  href="/login"
                >
                  <UserRound className="size-5" />
                </Link>
              )}
            </div>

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
            {user ? (
              <>
                <Link
                  className="rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10"
                  href="/myorder"
                  onClick={() => setMobileOpen(false)}
                >
                  My account
                </Link>
                <button
                  type="button"
                  disabled={isSigningOut}
                  className="rounded-md px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-white/10 disabled:opacity-50"
                  onClick={signOut}
                >
                  {isSigningOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <Link
                className="rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10"
                href="/login"
                onClick={() => setMobileOpen(false)}
              >
                Sign in
              </Link>
            )}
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
