"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, MapPin } from "lucide-react";
import { Suspense, useSyncExternalStore } from "react";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import type { RootState } from "@/store/slices";
import { useSelector } from "react-redux";
import CartReminderPreference from "@/components/account/cart-reminder-preference";

export default function MyAccount() {
  return (
    <Suspense
      fallback={
        <div
          className="mx-auto mt-8 h-48 max-w-5xl animate-pulse rounded-lg border border-border bg-muted/60"
          aria-label="Loading your account"
        />
      }
    >
      <MyAccountContent />
    </Suspense>
  );
}

function MyAccountContent() {
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const { isLoading: checkingUser } = useGetCurrentUserQuery(undefined, {
    skip: !isHydrated,
  });
  const user = useSelector((state: RootState) => state.auth.user);

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background text-foreground">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <Link
          href="/posters"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Continue shopping
        </Link>

        <div className="mt-7 border-b border-border pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
            Your account
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            My account
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Manage your account 
          </p>
        </div>

        {!isHydrated || checkingUser ? (
          <div
            className="mt-6 h-48 animate-pulse rounded-lg border border-border bg-muted/60"
            aria-label="Loading your account"
          />
        ) : user ? (
          <>
            <section className="mt-6 flex flex-wrap items-center justify-between gap-5 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
              <div className="flex items-center gap-4">
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
                  <MapPin className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-semibold">Saved addresses</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    View, add, edit, or remove your delivery addresses.
                  </p>
                </div>
              </div>
              <Link
                href="/myaccount/adresses"
                className="inline-flex min-h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                View saved addresses
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </section>
            <CartReminderPreference />
          </>
        ) : (
          <div className="mt-6 flex flex-col items-center rounded-lg border border-border px-5 py-16 text-center">
            <MapPin className="size-10 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-4 text-xl font-semibold">
              Sign in to manage your addresses
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              Your saved delivery addresses are available after you sign in.
            </p>
            <Link
              href="/login?redirect=/myaccount"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              Sign in
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
