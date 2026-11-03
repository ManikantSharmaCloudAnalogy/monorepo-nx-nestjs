"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import {
  useAddWishlistItemMutation,
  useGetWishlistQuery,
  useRemoveWishlistItemMutation,
} from "@/store/api/wishlist.api";

export default function WishlistButton({
  posterId,
  posterTitle,
  showLabel = false,
}: {
  posterId?: string;
  posterTitle: string;
  showLabel?: boolean;
}) {
  const user = useSelector((state: RootState) => state.auth.user);
  const pathname = usePathname();
  const router = useRouter();
  const [addWishlistItem, { isLoading: isAdding }] =
    useAddWishlistItemMutation();
  const [removeWishlistItem, { isLoading: isRemoving }] =
    useRemoveWishlistItemMutation();
  const { data } = useGetWishlistQuery(user?.id ?? "", {
    skip: !user?.id,
  });
  const [isSaving, setIsSaving] = useState(false);

  const isSaved =
    Boolean(posterId) &&
    Boolean(data?.items.some((item) => item.posterId === posterId));
  const isBusy = isAdding || isRemoving || isSaving;

  const toggleWishlist = async () => {
    if (!posterId || isBusy) return;
    if (!user?.id) {
      toast.info("Sign in to save posters to your wishlist.");
      router.push(`/login?redirect=${encodeURIComponent(pathname || "/posters")}`);
      return;
    }

    setIsSaving(true);
    try {
      if (isSaved) {
        await removeWishlistItem({ userId: user.id, posterId }).unwrap();
        toast.success(`${posterTitle} removed from your wishlist.`);
      } else {
        await addWishlistItem({ userId: user.id, posterId }).unwrap();
        toast.success(`${posterTitle} added to your wishlist.`);
      }
    } catch (error) {
      const response = error as { data?: { message?: string | string[] } };
      const message = response.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join(". ")
          : message ?? "Could not update your wishlist. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggleWishlist}
      disabled={!posterId || isBusy}
      aria-label={
        isSaved
          ? `Remove ${posterTitle} from wishlist`
          : `Add ${posterTitle} to wishlist`
      }
      aria-pressed={isSaved}
      aria-busy={isBusy}
      title={isSaved ? "Remove from wishlist" : "Add to wishlist"}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 ${
        showLabel ? "min-h-12 px-4" : "size-10 p-0"
      }`}
    >
      <Heart
        aria-hidden="true"
        className={`size-5 ${isSaved ? "fill-rose-600 text-rose-600" : ""}`}
      />
      {showLabel && <span>{isSaved ? "Saved" : "Wishlist"}</span>}
    </button>
  );
}
