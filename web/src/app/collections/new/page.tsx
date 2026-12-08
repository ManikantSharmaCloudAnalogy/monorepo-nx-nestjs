"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { ArrowLeft, FolderHeart, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useAddPosterToCollectionMutation,
  useCreateCollectionMutation,
} from "@/store/api/collection.api";

export default function NewCollectionPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
          <p role="status" className="text-sm text-muted-foreground">
            Loading…
          </p>
        </main>
      }
    >
      <NewCollectionContent />
    </Suspense>
  );
}

function NewCollectionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const posterIdFromUrl = searchParams.get("posterId");
  const pendingPosterId =
    posterIdFromUrl && /^[\da-f]{24}$/i.test(posterIdFromUrl)
      ? posterIdFromUrl
      : null;
  const { isLoading: isCheckingUser, isError: userLookupFailed } =
    useGetCurrentUserQuery();
  const user = useSelector((state: RootState) => state.auth.user);
  const [createCollection, { isLoading: isCreating }] =
    useCreateCollectionMutation();
  const [addPoster, { isLoading: isAddingPoster }] =
    useAddPosterToCollectionMutation();
  const [name, setName] = useState("");

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("Enter a name for your collection.");
      return;
    }

    try {
      const collection = await createCollection({ name: trimmedName }).unwrap();
      if (pendingPosterId) {
        try {
          await addPoster({
            collectionId: collection.id,
            posterId: pendingPosterId,
          }).unwrap();
          toast.success("Collection created and poster added.");
        } catch {
          toast.error(
            "Collection created, but the poster could not be added. You can try again from the poster page.",
          );
        }
      } else {
        toast.success("Collection created.");
      }
      router.push("/collections");
    } catch (requestError) {
      const response = requestError as {
        data?: { message?: string | string[] };
      };
      const message = response.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join(". ")
          : message ?? "Could not create this collection. Please try again.",
      );
    }
  };

  if (isCheckingUser) {
    return (
      <main className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <p role="status" className="text-sm text-muted-foreground">
          Checking your account…
        </p>
      </main>
    );
  }

  if (!user) {
    const redirectPath = `/collections/new${posterIdFromUrl ? `?posterId=${encodeURIComponent(posterIdFromUrl)}` : ""}`;
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center px-5 text-center">
        <FolderHeart
          className="size-12 text-muted-foreground"
          aria-hidden="true"
        />
        <h1 className="mt-4 text-2xl font-bold">Sign in to create a collection</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Your collections are saved to your account.
        </p>
        <Link
          href={`/login?redirect=${encodeURIComponent(redirectPath)}`}
          className="mt-6 inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Sign in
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
      <section className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          href="/collections"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Your collections
        </Link>

        <div className="mt-6">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Saved ideas
          </p>
          <h1 className="mt-2 text-3xl font-bold">Create a collection</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Give your poster collection a name. You can add posters and share it
            later.
          </p>
        </div>

        {posterIdFromUrl && !pendingPosterId && (
          <p className="mt-5 text-sm text-destructive" role="alert">
            The poster link is invalid. You can still create a collection.
          </p>
        )}
        {pendingPosterId && (
          <p className="mt-5 text-sm text-muted-foreground" role="status">
            The selected poster will be added after the collection is created.
          </p>
        )}

        <form
          onSubmit={handleCreate}
          className="mt-6 space-y-4 rounded-lg border border-border bg-card p-5"
        >
          <div>
            <label
              htmlFor="collection-name"
              className="mb-2 block text-sm font-medium"
            >
              Collection name
            </label>
            <input
              id="collection-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              required
              autoFocus
              placeholder="e.g. Living room ideas"
              className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Maximum 60 characters.
            </p>
          </div>
          <button
            type="submit"
            disabled={isCreating || isAddingPoster}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="size-4" aria-hidden="true" />
            {isCreating || isAddingPoster ? "Creating…" : "Create collection"}
          </button>
        </form>
      </section>
    </main>
  );
}
