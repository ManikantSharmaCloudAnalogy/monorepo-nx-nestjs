"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useParams } from "next/navigation";
import { Suspense, useSyncExternalStore } from "react";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import type { RootState } from "@/store/slices";
import { useSelector } from "react-redux";
import SavedAddresses from "../../../saved-addresses";

export default function EditSavedAddressPage() {
  return (
    <Suspense
      fallback={
        <div
          className="mx-auto mt-8 h-48 max-w-5xl animate-pulse rounded-lg border border-border bg-muted/60"
          aria-label="Loading address"
        />
      }
    >
      <EditSavedAddressContent />
    </Suspense>
  );
}

function EditSavedAddressContent() {
  const { id } = useParams<{ id: string }>();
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
          href="/myaccount/adresses"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to saved addresses
        </Link>

        <div className="mt-7 border-b border-border pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
            Your account
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Edit saved address
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Update the details for this delivery address.
          </p>
        </div>

        {!isHydrated || checkingUser ? (
          <div
            className="mt-6 h-48 animate-pulse rounded-lg border border-border bg-muted/60"
            aria-label="Loading address"
          />
        ) : user ? (
          <SavedAddresses
            userId={user.id}
            mode="edit"
            addressId={id}
          />
        ) : (
          <div className="mt-6 flex flex-col items-center rounded-lg border border-border px-5 py-16 text-center">
            <h2 className="text-xl font-semibold">
              Sign in to edit your address
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              Sign in to update a saved delivery address.
            </p>
            <Link
              href={`/login?redirect=${encodeURIComponent(`/myaccount/adress/edit/${id}`)}`}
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
