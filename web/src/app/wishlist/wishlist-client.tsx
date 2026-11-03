"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Heart, RefreshCw, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useDispatch, useSelector } from "react-redux";
import { OPEN_CART_EVENT, useCart } from "@/features/cart/use-cart";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import type { AppDispatch, RootState } from "@/store/slices";
import { wishlistApi } from "@/store/api/wishlist.api";
import {
  useGetWishlistQuery,
  useRemoveWishlistItemMutation,
  type WishlistEntry,
} from "@/store/api/wishlist.api";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

function WishlistItemCard({
  item,
  onRemove,
  isRemoving,
  onAddToCart,
  isAddingToCart,
}: {
  item: WishlistEntry;
  onRemove: (posterId: string) => void;
  isRemoving: boolean;
  onAddToCart: (item: WishlistEntry) => void;
  isAddingToCart: boolean;
}) {
  const poster = item.poster;
  const posterId = item.posterId;
  const imageUrl = poster?.images?.[0]?.url ?? poster?.imageUrl;
  const canOrder =
    item.status === "AVAILABLE" &&
    poster !== null &&
    typeof poster.price === "number" &&
    typeof poster.stock === "number" &&
    poster.stock > 0 &&
    poster.isAvailable !== false &&
    poster.isPublished !== false;
  const statusLabel =
    item.status === "OUT_OF_STOCK"
      ? "Out of stock"
      : item.status === "UNAVAILABLE"
        ? "Currently unavailable"
        : item.status === "DELETED"
          ? "This poster is no longer available"
          : null;

  return (
    <article className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-center">
      <div className="relative aspect-[3/4] overflow-hidden rounded-md bg-muted sm:aspect-square">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={poster?.title ?? "Unavailable poster"}
            fill
            unoptimized
            sizes="120px"
            className="object-contain p-2"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <Heart className="size-8" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {poster ? (
          <Link
            href={`/posters/${posterId}`}
            className="w-fit text-lg font-semibold hover:underline"
          >
            {poster.title}
          </Link>
        ) : (
          <h2 className="text-lg font-semibold">Poster unavailable</h2>
        )}
        {poster && (
          <p className="text-lg font-bold">{formatPrice(poster.price)}</p>
        )}
        {statusLabel && (
          <p className="text-sm font-medium text-destructive" role="status">
            {statusLabel}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {canOrder && (
            <button
              type="button"
              onClick={() => onAddToCart(item)}
              disabled={isAddingToCart}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isAddingToCart ? (
                <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShoppingCart className="size-4" aria-hidden="true" />
              )}
              Add to cart
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemove(posterId)}
            disabled={isRemoving}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Remove
          </button>
        </div>
      </div>
    </article>
  );
}

export default function WishlistPage() {
  const dispatch = useDispatch<AppDispatch>();
  const {
    isLoading: isCheckingUser,
    isError: userLookupFailed,
  } = useGetCurrentUserQuery();
  const user = useSelector((state: RootState) => state.auth.user);
  const {
    data,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetWishlistQuery(user?.id ?? "", {
    skip: !user?.id,
    pollingInterval: user?.id ? 30_000 : 0,
    refetchOnFocus: true,
    refetchOnMountOrArgChange: true,
  });
  const [liveUpdatesStatus, setLiveUpdatesStatus] = useState<
    "connecting" | "connected" | "reconnecting"
  >("connecting");
  const [removeWishlistItem, { isLoading: isRemoving }] =
    useRemoveWishlistItemMutation();
  const { addToCart } = useCart();
  const [removingPosterId, setRemovingPosterId] = useState<string | null>(null);
  const [addingPosterId, setAddingPosterId] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id || !API_BASE_URL) {
      return;
    }

    const eventSource = new EventSource(`${API_BASE_URL}/wishlist/events`, {
      withCredentials: true,
    });
    const refreshWishlist = () => {
      dispatch(
        wishlistApi.util.invalidateTags([{ type: "Wishlist", id: user.id }]),
      );
    };

    eventSource.onopen = () => {
      setLiveUpdatesStatus("connected");
      refreshWishlist();
    };
    eventSource.onmessage = (event) => {
      try {
        const message: unknown = JSON.parse(event.data);
        if (
          message &&
          typeof message === "object" &&
          "type" in message &&
          message.type === "catalog-updated"
        ) {
          refreshWishlist();
        }
      } catch (error) {
        console.error("Could not read wishlist live update:", error);
      }
    };
    eventSource.onerror = () => setLiveUpdatesStatus("reconnecting");

    return () => eventSource.close();
  }, [dispatch, user?.id]);

  const removeItem = async (posterId: string) => {
    if (!user?.id || removingPosterId) return;
    setRemovingPosterId(posterId);
    try {
      await removeWishlistItem({ userId: user.id, posterId }).unwrap();
      toast.success("Poster removed from your wishlist.");
    } catch (requestError) {
      const response = requestError as { data?: { message?: string | string[] } };
      const message = response.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join(". ")
          : message ?? "Could not remove this poster. Please try again.",
      );
    } finally {
      setRemovingPosterId(null);
    }
  };

  const addFreshItemToCart = async (item: WishlistEntry) => {
    if (!user?.id || addingPosterId) return;
    setAddingPosterId(item.posterId);

    try {
      const latestWishlist = await refetch().unwrap();
      const latestItem = latestWishlist.items.find(
        (entry) => entry.posterId === item.posterId,
      );
      const poster = latestItem?.poster;

      if (
        !latestItem ||
        latestItem.status !== "AVAILABLE" ||
        !poster ||
        !Number.isFinite(poster.price) ||
        !Number.isFinite(poster.stock) ||
        poster.stock < 1 ||
        poster.isAvailable === false ||
        poster.isPublished === false
      ) {
        toast.error("This poster is no longer available to order.");
        return;
      }

      const added = addToCart({
        id: latestItem.posterId,
        posterId: latestItem.posterId,
        title: poster.title,
        price: poster.price,
        quantity: 1,
        stock: poster.stock,
        imageUrl: poster.images?.[0]?.url ?? poster.imageUrl,
        dimensions: poster.dimensions,
        material: poster.material,
      });
      if (added) {
        window.dispatchEvent(new Event(OPEN_CART_EVENT));
      }
    } catch {
      toast.error("Could not verify the latest stock. Please try again.");
    } finally {
      setAddingPosterId(null);
    }
  };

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
        <Heart className="size-12 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold">Your wishlist</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Sign in to save posters and see your wishlist on any device.
        </p>
        <Link
          href="/login?redirect=%2Fwishlist"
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
              Saved for later
            </p>
            <h1 className="mt-2 text-3xl font-bold">Your wishlist</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Poster details and availability are refreshed from the catalog.
            </p>
            <p className="mt-1 text-xs text-muted-foreground" role="status">
              {liveUpdatesStatus === "connected"
                ? "Live updates connected"
                : liveUpdatesStatus === "reconnecting"
                  ? "Reconnecting to live updates; automatic refresh is active"
                  : API_BASE_URL
                    ? "Connecting to live updates…"
                    : "Automatic refresh is active"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw
              className={`size-4 ${isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>

        {isLoading ? (
          <div className="mt-8 space-y-4" aria-label="Loading wishlist">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-36 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-lg border border-destructive/30 bg-destructive/5 p-6">
            <p className="font-medium">We couldn&apos;t load your wishlist.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Your saved items have not been removed. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : data?.items.length ? (
          <div className="mt-8 space-y-4">
            {data.items.map((item) => (
              <WishlistItemCard
                key={item.posterId}
                item={item}
                onRemove={removeItem}
                isRemoving={isRemoving && removingPosterId === item.posterId}
                onAddToCart={addFreshItemToCart}
                isAddingToCart={addingPosterId === item.posterId}
              />
            ))}
          </div>
        ) : (
          <div className="mt-10 flex min-h-72 flex-col items-center justify-center rounded-lg border border-dashed border-border px-6 text-center">
            <Heart className="size-10 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-4 text-xl font-semibold">Your wishlist is empty</h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              Save posters you love and they&apos;ll be waiting here.
            </p>
            <Link
              href="/posters"
              className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Explore posters <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
