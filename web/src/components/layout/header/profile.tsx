"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { UserRound } from "lucide-react";
import type { ProfileProps } from "@/types/profile-type";

export default function Profile({ user, isSigningOut, onSignOut }: ProfileProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const isAdmin =
    user?.role === "ADMIN" && user.email.toLowerCase().endsWith("@cloudanalogy.com");

  useEffect(() => {
    if (!profileOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!profileRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProfileOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileOpen]);

  if (!user) {
    return (
      <Link
        aria-label="Sign in"
        className="inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-muted"
        href="/login"
      >
        <UserRound className="size-5" />
      </Link>
    );
  }

  return (
    <div
      ref={profileRef}
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setProfileOpen(false);
        }
      }}
    >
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
            href="/myaccount"
            onClick={() => setProfileOpen(false)}
            className="block rounded-md px-3 py-2 text-sm hover:bg-muted"
          >
            My account
          </Link>
          {isAdmin && (
            <Link
              href="/dashboard"
              onClick={() => setProfileOpen(false)}
              className="block rounded-md px-3 py-2 text-sm font-medium hover:bg-muted"
            >
              Admin panel
            </Link>
          )}
          <button
            type="button"
            disabled={isSigningOut}
            onClick={onSignOut}
            className="w-full rounded-md px-3 py-2 text-left text-sm text-destructive hover:bg-muted disabled:opacity-50"
          >
            {isSigningOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}