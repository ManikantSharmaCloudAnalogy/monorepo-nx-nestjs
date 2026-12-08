"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FolderPlus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import {
  useAddPosterToCollectionMutation,
  useGetCollectionsQuery,
} from "@/store/api/collection.api";

export default function AddToCollectionButton({
  posterId,
  posterTitle,
}: {
  posterId: string;
  posterTitle: string;
}) {
  const user = useSelector((state: RootState) => state.auth.user);
  const pathname = usePathname();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [addingCollectionId, setAddingCollectionId] = useState<string | null>(
    null,
  );
  const { data, isLoading, isError } = useGetCollectionsQuery(user?.id ?? "", {
    skip: !user?.id || !isOpen,
  });
  const [addPoster, { isLoading: isAdding }] =
    useAddPosterToCollectionMutation();

  const openPicker = () => {
    if (!user?.id) {
      router.push(
        `/login?redirect=${encodeURIComponent(pathname || `/posters/${posterId}`)}`,
      );
      return;
    }
    setIsOpen(true);
  };

  const handleAdd = async (collectionId: string, collectionName: string) => {
    if (addingCollectionId) return;
    setAddingCollectionId(collectionId);
    try {
      const result = await addPoster({ collectionId, posterId }).unwrap();
      toast.success(
        result.added
          ? `${posterTitle} added to ${collectionName}.`
          : `${posterTitle} is already in ${collectionName}.`,
      );
      setIsOpen(false);
    } catch (requestError) {
      const response = requestError as {
        data?: { message?: string | string[] };
      };
      const message = response.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join(". ")
          : message ?? "Could not add this poster. Please try again.",
      );
    } finally {
      setAddingCollectionId(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={openPicker}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
      >
        <FolderPlus className="size-4" aria-hidden="true" />
        Add to collection
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-picker-title"
            className="w-full max-w-md rounded-lg border border-border bg-background p-5 text-foreground shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="collection-picker-title"
                  className="text-lg font-semibold"
                >
                  Add to a collection
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Choose where to save {posterTitle}.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close collection picker"
                onClick={() => setIsOpen(false)}
                className="rounded-md p-2 hover:bg-muted"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {isLoading ? (
              <p className="mt-5 text-sm text-muted-foreground" role="status">
                Loading your collections…
              </p>
            ) : isError ? (
              <p className="mt-5 text-sm text-destructive" role="alert">
                Could not load your collections. Please close this dialog and
                try again.
              </p>
            ) : data?.items.length ? (
              <ul className="mt-5 max-h-64 space-y-2 overflow-y-auto">
                {data.items.map((collection) => (
                  <li key={collection.id}>
                    <button
                      type="button"
                      onClick={() =>
                        void handleAdd(collection.id, collection.name)
                      }
                      disabled={isAdding}
                      className="flex min-h-11 w-full items-center justify-between rounded-md border border-border px-3 text-left text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="truncate">{collection.name}</span>
                      <span className="ml-3 shrink-0 text-xs text-muted-foreground">
                        {addingCollectionId === collection.id
                          ? "Adding…"
                          : `${collection.itemCount} posters`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-5 text-sm text-muted-foreground">
                You haven&apos;t created a collection yet.
              </p>
            )}

            <Link
              href={`/collections/new?posterId=${encodeURIComponent(posterId)}`}
              onClick={() => setIsOpen(false)}
              className="mt-5 inline-flex min-h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Create a collection
            </Link>
          </section>
        </div>
      )}
    </>
  );
}
