"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Menu,
  X,
} from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "@/store/slices";
import { authApi, useLogoutMutation } from "@/store/api/auth.api";
import Logo from "@/components/ui/logo";
// import ThemeToggle from "@/components/theme/theme-toggle";
import Navigation from "@/components/layout/header/navigation";
import Cart from "@/components/layout/header/cart";
import Profile from "@/components/layout/header/profile";
import { cn } from "@/lib/utils";
import ThemeToggle from "@/components/theme/theme-toggle";

const links = [
  { label: "Home", href: "/" },
  { label: "Posters", href: "/posters" },
  { label: "My Orders", href: "/myorder" },
];

export default function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const user = useSelector((state: RootState) => state.auth.user);
  const dispatch = useDispatch<AppDispatch>();
  const pathname = usePathname();
  const router = useRouter();
  const [logout, { isLoading: isSigningOut }] = useLogoutMutation();
  const isActive = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(href));

  useEffect(() => {
    // Run the cookie-backed session lookup only in the browser after hydration.
    const sessionQuery = dispatch(authApi.endpoints.getCurrentUser.initiate());
    return () => sessionQuery.unsubscribe();
  }, [dispatch]);

  const signOut = async () => {
    try {
      await logout().unwrap();
      setMobileOpen(false);
      toast.success("You have been signed out.");
      router.push("/");
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  };

  return (
    <header data-site-header="true" className="sticky top-0 z-40 w-full border-b border-border bg-emerald-900 text-white shadow-sm backdrop-blur">
      <div className="container mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex h-16 min-w-0 items-center justify-between">
          <Link className="flex min-w-0 items-center" href="/" aria-label="Poster Parlor home">
            <Logo />
          </Link>

          <Navigation />

          <div className="flex items-center gap-2">
            <Cart />
{/*   <ThemeToggle
              className="hidden size-10 items-center justify-center rounded-md transition-colors hover:bg-muted md:inline-flex"
            /> */}
           

            <div className="hidden md:block">
              <Profile user={user} isSigningOut={isSigningOut} onSignOut={signOut} />
            </div>

            <button
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              className="inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-muted md:hidden"
              onClick={() => setMobileOpen((open) => !open)}
              type="button"
            >
              {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="flex flex-col gap-1 border-t border-white/20 py-3 text-white md:hidden" aria-label="Mobile navigation">
            {links.map((link) => (
              <Link
                aria-current={isActive(link.href) ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10",
                  isActive(link.href)
                    ? "!text-white"
                    : "!text-white/70 hover:!text-white",
                )}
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
                  aria-current={isActive("/myorder") ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10",
                    isActive("/myorder")
                      ? "!text-white"
                      : "!text-white/70 hover:!text-white",
                  )}
                  href="/myorder"
                  onClick={() => setMobileOpen(false)}
                >
                  My account
                </Link>
                {user.role === "ADMIN" && user.email.toLowerCase().endsWith("@cloudanalogy.com") && (
                  <Link
                    aria-current={isActive("/dashboard") ? "page" : undefined}
                    className={cn(
                      "rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10",
                      isActive("/dashboard")
                        ? "!text-white"
                        : "!text-white/70 hover:!text-white",
                    )}
                    href="/dashboard"
                    onClick={() => setMobileOpen(false)}
                  >
                    Admin panel
                  </Link>
                )}
                <button
                  type="button"
                  disabled={isSigningOut}
                  aria-busy={isSigningOut}
                  className={cn(
                    "rounded-md px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-white/10 active:!text-white disabled:opacity-50",
                    isSigningOut
                      ? "!text-white"
                      : "!text-white/70 hover:!text-white",
                  )}
                  onClick={signOut}
                >
                  {isSigningOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <Link
                aria-current={isActive("/login") ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-white/10",
                  isActive("/login")
                    ? "!text-white"
                    : "!text-white/70 hover:!text-white",
                )}
                href="/login"
                onClick={() => setMobileOpen(false)}
              >
                Sign in
              </Link>
            )}
            {/* <ThemeToggle
              className="flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-muted"
              iconClassName="size-4"
              showLabel
            /> */}
          </nav>
        )}
      </div>
    </header>
  );
}
