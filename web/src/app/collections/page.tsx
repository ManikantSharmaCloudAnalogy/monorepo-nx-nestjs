"use client";

import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, FolderHeart, Plus } from "lucide-react";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import { useGetCollectionsQuery } from "@/store/api/collection.api";

export default function CollectionsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
          <p role="status" className="text-sm text-muted-foreground">
            Loading your collections…
          </p>
        </main>
      }
    >
      <CollectionsContent />
    </Suspense>
  );
}

function CollectionsContent() {
  const { isLoading: isCheckingUser, isError: userLookupFailed } =
    useGetCurrentUserQuery();
  const user = useSelector((state: RootState) => state.auth.user);
  const { data, isLoading, isError, refetch } = useGetCollectionsQuery(
    user?.id ?? "",
    { skip: !user?.id },
  );

  if (isCheckingUser) {
    return (
      <main className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <p role="status" className="text-sm text-muted-foreground">
          Checking your account…
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center px-5 text-center">
        <FolderHeart
          className="size-12 text-muted-foreground"
          aria-hidden="true"
        />
        <h1 className="mt-4 text-2xl font-bold">Your collections</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Sign in to view and share your poster collections.
        </p>
        <Link
          href="/login?redirect=%2Fcollections"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Sign in <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
        {userLookupFailed && (
          <p className="mt-4 text-xs text-muted-foreground">
            Your session could not be restored. Please sign in to continue.
          </p>
        )}
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background text-foreground">
      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Saved ideas
            </p>
            <h1 className="mt-2 text-3xl font-bold">Your collections</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Organize posters and share a read-only link when you&apos;re ready.
            </p>
          </div>
          <Link
            href="/collections/new"
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="size-4" aria-hidden="true" />
            Create collection
          </Link>
        </div>

        {isLoading ? (
          <div className="mt-7 space-y-3" aria-label="Loading collections">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-24 animate-pulse rounded-lg bg-muted"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="mt-7 rounded-lg border border-destructive/30 bg-destructive/5 p-6">
            <p className="font-medium">We couldn&apos;t load your collections.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : data?.items.length ? (
          <ul className="mt-7 space-y-3">
            {data.items.map((collection) => (
              <li key={collection.id}>
                <Link
                  href={`/collections/${collection.id}`}
                  className="flex min-h-24 items-center justify-between gap-4 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-muted/50"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold">
                      {collection.name}
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {collection.itemCount}{" "}
                      {collection.itemCount === 1 ? "poster" : "posters"}
                      {collection.sharingEnabled ? " · Link is active" : ""}
                    </span>
                  </span>
                  <ArrowRight
                    className="size-5 shrink-0"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-8 rounded-lg border border-dashed border-border px-6 py-12 text-center">
            <FolderHeart
              className="mx-auto size-10 text-muted-foreground"
              aria-hidden="true"
            />
            <h2 className="mt-4 text-xl font-semibold">No collections yet</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Create a collection to start saving posters.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
