"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Copy, RefreshCw, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useDeleteCollectionMutation,
  useDisableCollectionSharingMutation,
  useEnableCollectionSharingMutation,
  useGetCollectionQuery,
  useRemovePosterFromCollectionMutation,
  useRenameCollectionMutation,
} from "@/store/api/collection.api";
import CollectionPosterCard from "@/components/collections/collection-poster-card";

export default function CollectionDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
          <p role="status" className="text-sm text-muted-foreground">
            Loading collection…
          </p>
        </main>
      }
    >
      <CollectionDetailContent />
    </Suspense>
  );
}

function CollectionDetailContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { isLoading: isCheckingUser } = useGetCurrentUserQuery();
  const user = useSelector((state: RootState) => state.auth.user);
  const {
    data: collection,
    isLoading,
    isError,
    refetch,
  } = useGetCollectionQuery(id, { skip: !user?.id || !id });
  const [renameCollection, { isLoading: isRenaming }] =
    useRenameCollectionMutation();
  const [deleteCollection, { isLoading: isDeleting }] =
    useDeleteCollectionMutation();
  const [removePoster] = useRemovePosterFromCollectionMutation();
  const [enableSharing, { isLoading: isEnablingSharing }] =
    useEnableCollectionSharingMutation();
  const [disableSharing, { isLoading: isDisablingSharing }] =
    useDisableCollectionSharingMutation();
  const [name, setName] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [removingPosterId, setRemovingPosterId] = useState<string | null>(null);

  const handleRename = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = (name ?? collection?.name ?? "").trim();
    if (!trimmedName) {
      toast.error("Collection name cannot be empty.");
      return;
    }
    try {
      await renameCollection({ id, name: trimmedName }).unwrap();
      setName(trimmedName);
      toast.success("Collection renamed.");
    } catch (requestError) {
      const response = requestError as {
        data?: { message?: string | string[] };
      };
      const message = response.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join(". ")
          : message ?? "Could not rename this collection.",
      );
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this collection and its share link?")) return;
    try {
      await deleteCollection(id).unwrap();
      toast.success("Collection deleted.");
      router.replace("/collections");
    } catch {
      toast.error("Could not delete this collection. Please try again.");
    }
  };

  const handleRemovePoster = async (posterId: string) => {
    if (removingPosterId) return;
    setRemovingPosterId(posterId);
    try {
      await removePoster({ collectionId: id, posterId }).unwrap();
      toast.success("Poster removed from the collection.");
    } catch {
      toast.error("Could not remove this poster. Please try again.");
    } finally {
      setRemovingPosterId(null);
    }
  };

  const handleShare = async () => {
    try {
      const { shareToken } = await enableSharing(id).unwrap();
      const url = `${window.location.origin}/shared/${encodeURIComponent(shareToken)}`;
      setShareUrl(url);

      if (navigator.share) {
        try {
          await navigator.share({ title: collection?.name, url });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
        }
      }

      try {
        await navigator.clipboard.writeText(url);
        toast.success("Share link copied.");
      } catch {
        toast.info("Your share link is ready below. Copy it to share.");
      }
    } catch (requestError) {
      const response = requestError as {
        data?: { message?: string | string[] };
      };
      const message = response.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join(". ")
          : message ?? "Could not create a share link. Please try again.",
      );
    }
  };

  const handleDisableSharing = async () => {
    if (
      !window.confirm(
        "Turn off sharing? Anyone with the current link will lose access.",
      )
    ) {
      return;
    }
    try {
      await disableSharing(id).unwrap();
      setShareUrl("");
      toast.success("Sharing turned off. The old link no longer works.");
    } catch {
      toast.error("Could not turn off sharing. Please try again.");
    }
  };

  if (isCheckingUser || (!user && isLoading)) {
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
        <h1 className="text-2xl font-bold">Sign in to view your collection</h1>
        <Link
          href={`/login?redirect=${encodeURIComponent(`/collections/${id}`)}`}
          className="mt-6 inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Sign in
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background text-foreground">
      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          href="/collections"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Your collections
        </Link>

        {isLoading ? (
          <div className="mt-7 space-y-4" aria-label="Loading collection">
            <div className="h-10 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-32 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : isError || !collection ? (
          <div className="mt-7 rounded-lg border border-destructive/30 bg-destructive/5 p-6">
            <h1 className="font-semibold">We couldn&apos;t load this collection.</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              It may have been deleted, or you may not have permission to view it.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Poster collection
                </p>
                <h1 className="mt-2 text-3xl font-bold">{collection.name}</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  {collection.items.length}{" "}
                  {collection.items.length === 1 ? "poster" : "posters"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={isDeleting}
                className="inline-flex min-h-10 items-center gap-2 rounded-md border border-destructive/40 px-3 text-sm font-medium text-destructive hover:bg-destructive/5 disabled:opacity-50"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete collection
              </button>
            </div>

            <form
              onSubmit={handleRename}
              className="mt-6 flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row"
            >
              <label className="sr-only" htmlFor="rename-collection">
                Collection name
              </label>
              <input
                id="rename-collection"
                value={name ?? collection.name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                required
                className="min-h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-sm"
              />
              <button
                type="submit"
                disabled={
                  isRenaming ||
                  (name ?? collection.name).trim() === collection.name
                }
                className="min-h-10 rounded-md border border-border px-4 text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isRenaming ? "Saving…" : "Save name"}
              </button>
            </form>

            <section className="mt-4 rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">Share this collection</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {collection.sharingEnabled
                      ? "Anyone with the link can view this collection."
                      : "Sharing is off. Turn it on to create a read-only link."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    disabled={isEnablingSharing}
                    className="inline-flex min-h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {isEnablingSharing ? (
                      <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
                    ) : collection.sharingEnabled ? (
                      <Copy className="size-4" aria-hidden="true" />
                    ) : (
                      <Share2 className="size-4" aria-hidden="true" />
                    )}
                    {collection.sharingEnabled ? "Copy share link" : "Enable sharing"}
                  </button>
                  {collection.sharingEnabled && (
                    <button
                      type="button"
                      onClick={() => void handleDisableSharing()}
                      disabled={isDisablingSharing}
                      className="min-h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
                    >
                      {isDisablingSharing ? "Turning off…" : "Turn off"}
                    </button>
                  )}
                </div>
              </div>
              {shareUrl && collection.sharingEnabled && (
                <div className="mt-4">
                  <label
                    htmlFor="collection-share-link"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Share link
                  </label>
                  <input
                    id="collection-share-link"
                    type="url"
                    readOnly
                    value={shareUrl}
                    onFocus={(event) => event.currentTarget.select()}
                    className="min-h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                  />
                </div>
              )}
            </section>

            {collection.items.length ? (
              <div className="mt-7 space-y-4">
                {collection.items.map((item) => (
                  <CollectionPosterCard
                    key={item.posterId}
                    item={item}
                    onRemove={handleRemovePoster}
                    isRemoving={removingPosterId === item.posterId}
                  />
                ))}
              </div>
            ) : (
              <div className="mt-7 rounded-lg border border-dashed border-border px-6 py-12 text-center">
                <h2 className="text-xl font-semibold">This collection is empty</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Browse posters and use “Add to collection” on a poster&apos;s
                  page.
                </p>
                <Link
                  href="/posters"
                  className="mt-5 inline-flex min-h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Explore posters
                </Link>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
