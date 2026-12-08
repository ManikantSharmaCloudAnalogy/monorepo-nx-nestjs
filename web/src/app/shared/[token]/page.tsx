"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, FolderHeart } from "lucide-react";
import {
  useGetSharedCollectionQuery,
} from "@/store/api/collection.api";
import CollectionPosterCard from "@/components/collections/collection-poster-card";

export default function SharedCollectionPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <p role="status" className="text-sm text-muted-foreground">
            Loading shared collection…
          </p>
        </main>
      }
    >
      <SharedCollectionContent />
    </Suspense>
  );
}

function SharedCollectionContent() {
  const { token } = useParams<{ token: string }>();
  const { data, isLoading, isError, refetch } =
    useGetSharedCollectionQuery(token, { skip: !token });

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background text-foreground">
      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          href="/posters"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Browse posters
        </Link>

        {isLoading ? (
          <div className="mt-8 space-y-4" aria-label="Loading shared collection">
            <div className="h-10 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-36 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : isError || !data ? (
          <div className="mt-8 rounded-lg border border-border p-8 text-center">
            <FolderHeart
              className="mx-auto size-10 text-muted-foreground"
              aria-hidden="true"
            />
            <h1 className="mt-4 text-xl font-semibold">
              This collection isn&apos;t available
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              The link may be incorrect, expired, or sharing may have been turned
              off.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-5 rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="mt-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Shared poster collection
              </p>
              <h1 className="mt-2 text-3xl font-bold">{data.name}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                View the posters in this collection and open any available item
                to shop.
              </p>
            </div>

            {data.items.length ? (
              <div className="mt-8 space-y-4">
                {data.items.map((item) => (
                  <CollectionPosterCard key={item.posterId} item={item} />
                ))}
              </div>
            ) : (
              <div className="mt-8 rounded-lg border border-dashed border-border px-6 py-12 text-center">
                <p className="text-lg font-semibold">This collection is empty</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  The owner hasn&apos;t added any posters yet.
                </p>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
