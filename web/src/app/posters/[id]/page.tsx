"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useSelector } from "react-redux";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Star,
  Truck,
} from "lucide-react";
import PosterCard from "@/components/ui/posterCard";
import PosterRoomPreview from "@/components/poster-room-preview";
import { useCart } from "@/features/cart/use-cart";
import WishlistButton from "@/components/wishlist/wishlist-button";
import AddToCollectionButton from "@/components/collections/add-to-collection-button";
import DeliveryEstimateChecker from "@/components/delivery-estimate-checker";
import {
  useGetInventoryItemByIdQuery,
  useGetAllInventoryQuery,
} from "@/store/api/inventory.api";
import { recordRecentlyViewedPoster } from "@/lib/recently-viewed-posters";
import type { RootState } from "@/store/slices";
import {
  useGetProductReviewsQuery,
  type Review,
} from "@/store/api/review.api";
import PosterQuestions from "@/components/poster-questions";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

const formatReviewDate = (date?: string) => {
  if (!date) return "Recently";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(date));
};

function RatingStars({ rating, size = "size-4" }: { rating: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          className={`${size} ${index < Math.round(rating) ? "fill-amber-400 text-amber-500" : "text-muted-foreground/40"}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

function PosterDetailsLoading() {
  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 animate-pulse bg-background px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="h-4 w-48 rounded bg-muted" />
        <div className="mt-7 grid gap-8 lg:grid-cols-2">
          <div className="aspect-[4/5] rounded-lg bg-muted" />
          <div className="space-y-5"><div className="h-10 w-4/5 rounded bg-muted" /><div className="h-7 w-1/3 rounded bg-muted" /><div className="h-64 rounded-lg bg-muted" /></div>
        </div>
      </div>
    </main>
  );
}

export default function PosterDetailPage() {
  return (
    <Suspense fallback={<PosterDetailsLoading />}>
      <PosterDetailsRoute />
    </Suspense>
  );
}

function PosterDetailsRoute() {
  const { id } = useParams<{ id: string }>();
  return <PosterDetails key={id} posterId={id} />;
}

function PosterDetails({ posterId }: { posterId: string }) {
  const userId = useSelector((state: RootState) => state.auth.user?.id ?? null);
  const { data: poster, isLoading, isError, refetch } = useGetInventoryItemByIdQuery(posterId, {
    skip: !posterId,
    refetchOnMountOrArgChange: true,
  });
  useEffect(() => {
    if (poster && userId) recordRecentlyViewedPoster(poster, userId);
  }, [poster, userId]);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [reviewPage, setReviewPage] = useState(1);
  const [selectedRating, setSelectedRating] = useState<number | undefined>();
  const [sort, setSort] = useState<"newest" | "highest" | "lowest">("newest");
  const [onlyWithPhotos, setOnlyWithPhotos] = useState(false);
  const { addToCart } = useCart();

  const { data: reviewData, isLoading: loadingReviews, isFetching: refreshingReviews } = useGetProductReviewsQuery(
    {
      posterId,
      page: reviewPage,
      limit: 5,
      sort,
      rating: selectedRating,
      hasImage: onlyWithPhotos,
    },
    { skip: !posterId },
  );

  const { data: relatedData } = useGetAllInventoryQuery(
    {
      page: 1,
      limit: 4,
      filters: {
        category: poster?.category,
        isAvailable: true,
        sortBy: "createdAt",
        sortOrder: "desc",
      },
    },
    { skip: !poster?.category || !poster.isAvailable },
  );

  if (isLoading) return <PosterDetailsLoading />;
  if (isError || !poster) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center bg-background px-5 text-center text-foreground">
        <h1 className="text-xl font-semibold">Poster not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">This poster may have been removed or is temporarily unavailable.</p>
        <button type="button" onClick={() => refetch()} className="mt-4 rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted">Try again</button>
        <Link href="/posters" className="mt-4 text-sm font-semibold underline underline-offset-4">Back to posters</Link>
      </main>
    );
  }

  const images = poster.images ?? [];
  const image = images[activeImage] ?? images[0];
  const isAvailable = poster.isAvailable !== false;
  const inStock = poster.stock > 0 && isAvailable;
  const stockLabel = !isAvailable
    ? "Not available"
    : poster.stock <= 0
      ? "Out of stock"
      : poster.stock < 5
        ? `Only ${poster.stock} left`
        : poster.stock < 10
          ? "Limited stock"
          : "In stock";
  const stockLabelClass = !inStock
    ? "font-semibold text-destructive"
    : poster.stock < 5
      ? "font-semibold text-destructive"
      : poster.stock < 10
        ? "font-semibold text-amber-600"
        : "font-semibold text-emerald-600";
  const stats = reviewData?.stats;
  const averageRating = stats?.averagerating ?? 0;
  const totalReviews = stats?.totalReviews ?? 0;
  const distribution = stats?.ratingDistribution ?? {};
  const currentPage = reviewData?.pagination.CurrentPage ?? reviewPage;
  const totalPages = reviewData?.pagination.totalPages ?? 0;
  const relatedPosters = (relatedData?.poster ?? []).filter((item) => (item._id ?? item.id) !== posterId).slice(0, 3);

  const addPosterToCart = () => {
    if (!inStock) return;
    addToCart({
      id: poster._id ?? poster.id ?? posterId,
      posterId,
      title: poster.title,
      price: poster.price,
      quantity,
      stock: poster.stock,
      imageUrl: image?.url,
      dimensions: poster.dimensions,
      material: poster.material,
    });
  };

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 overflow-hidden text-sm text-muted-foreground">
          <Link href="/" className="shrink-0 hover:text-foreground">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/posters" className="shrink-0 hover:text-foreground">Posters</Link>
          {poster.category && <><span aria-hidden="true">/</span><span className="shrink-0">{poster.category}</span></>}
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="truncate text-foreground">{poster.title}</span>
        </nav>

        <section className="mt-6 grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10">
          <div className="min-w-0">
            <div className="relative aspect-[4/5] overflow-hidden rounded-lg border border-border bg-card shadow-sm">
              {image?.url ? (
                <Image src={image.url} alt={poster.title} fill unoptimized priority sizes="(max-width: 1024px) 100vw, 50vw" className="object-contain p-4 sm:p-7" />
              ) : (
                <div className="flex h-full items-center justify-center text-muted-foreground"><ImageIcon className="size-12" /></div>
              )}
            </div>
            {images.length > 1 && (
              <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6">
                {images.map((posterImage, index) => (
                  <button key={posterImage.public_id || posterImage.url} type="button" onClick={() => setActiveImage(index)} aria-label={`View poster image ${index + 1}`} aria-pressed={activeImage === index} className={`relative aspect-square overflow-hidden rounded-md border bg-card ${activeImage === index ? "border-foreground ring-1 ring-foreground" : "border-border"}`}>
                    <Image src={posterImage.url} alt={`${poster.title}, image ${index + 1}`} fill unoptimized sizes="100px" className="object-contain p-1" />
                  </button>
                ))}
              </div>
            )}
            {image?.url && (
              <div className="mt-3">
                <PosterRoomPreview
                  posterTitle={poster.title}
                  posterImageUrl={image.url}
                  posterImageWidth={image.width}
                  posterImageHeight={image.height}
                />
              </div>
            )}
          </div>

          <div className="min-w-0 lg:pt-1">
            <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{poster.title}</h1>
            <a href="#reviews" className="mt-3 inline-flex items-center gap-2 text-sm">
              <RatingStars rating={averageRating} />
              <span className="font-medium">{averageRating.toFixed(1)}</span>
              <span className="text-muted-foreground">({totalReviews} {totalReviews === 1 ? "review" : "reviews"})</span>
            </a>
            <p className="mt-4 text-3xl font-bold">{formatPrice(poster.price)}</p>
            {poster.description && <p className="mt-4 text-base leading-7 text-muted-foreground">{poster.description}</p>}

            <dl className="mt-6 divide-y divide-border rounded-lg border border-border bg-card px-5 sm:px-6">
              {poster.dimensions && <div className="flex justify-between gap-4 py-4 text-sm"><dt className="text-muted-foreground">Dimensions:</dt><dd className="text-right font-medium">{poster.dimensions}</dd></div>}
              {poster.material && <div className="flex justify-between gap-4 py-4 text-sm"><dt className="text-muted-foreground">Material:</dt><dd className="text-right font-medium">{poster.material}</dd></div>}
              {poster.category && <div className="flex justify-between gap-4 py-4 text-sm"><dt className="text-muted-foreground">Category:</dt><dd className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{poster.category}</dd></div>}
              <div className="flex justify-between gap-4 py-4 text-sm"><dt className="text-muted-foreground">Stock:</dt><dd className={stockLabelClass}>{stockLabel}</dd></div>
            </dl>

            {poster.tags && poster.tags.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {poster.tags.map((tag) => <span key={tag} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">{tag}</span>)}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-end gap-4">
              <div>
                <label htmlFor="poster-quantity" className="mb-2 block text-sm font-medium">Quantity</label>
                <div className="flex h-12 items-center overflow-hidden rounded-md border border-border">
                  <button type="button" disabled={quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Decrease quantity" className="inline-flex size-12 items-center justify-center text-muted-foreground hover:bg-muted disabled:opacity-40"><ChevronLeft className="size-4" /></button>
                  <output id="poster-quantity" className="min-w-10 text-center text-base font-medium">{quantity}</output>
                  <button type="button" disabled={!inStock || quantity >= poster.stock} onClick={() => setQuantity((value) => Math.min(poster.stock, value + 1))} aria-label="Increase quantity" className="inline-flex size-12 items-center justify-center text-muted-foreground hover:bg-muted disabled:opacity-40"><ChevronRight className="size-4" /></button>
                </div>
              </div>
              <p className="pb-3 text-sm text-muted-foreground">Total: <strong className="text-base text-foreground">{formatPrice(poster.price * quantity)}</strong></p>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={addPosterToCart} disabled={!inStock} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
                <ShoppingCart className="size-4" />{inStock ? "Add to Cart" : "Out of Stock"}
              </button>
              <WishlistButton posterId={poster._id ?? poster.id ?? posterId} posterTitle={poster.title} showLabel />
              <AddToCollectionButton
                posterId={poster._id ?? poster.id ?? posterId}
                posterTitle={poster.title}
              />
            </div>

            <DeliveryEstimateChecker />

            <div className="mt-5 grid grid-cols-3 gap-2 rounded-lg border border-border bg-card p-4 text-center">
              <div className="flex flex-col items-center gap-2"><Truck className="size-6" /><span className="text-xs font-semibold">Free Shipping</span><span className="text-[11px] text-muted-foreground">On orders over ₹250</span></div>
              <div className="flex flex-col items-center gap-2"><ShieldCheck className="size-6" /><span className="text-xs font-semibold">Secure Payment</span><span className="text-[11px] text-muted-foreground">Protected checkout</span></div>
              <div className="flex flex-col items-center gap-2"><RotateCcw className="size-6" /><span className="text-xs font-semibold">Easy Returns</span><span className="text-[11px] text-muted-foreground">3-day guarantee</span></div>
            </div>
          </div>
        </section>

        <section id="reviews" className="mt-12 scroll-mt-24 rounded-lg border border-border bg-card p-5 shadow-sm sm:p-7 lg:mt-16 lg:p-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold">Customer Reviews</h2>
              <p className="mt-1 text-sm text-muted-foreground">Ratings and reviews for this poster.</p>
            </div>
            {refreshingReviews && <span className="text-xs text-muted-foreground">Updating reviews…</span>}
          </div>

          <div className="mt-7 grid gap-7 md:grid-cols-[180px_minmax(0,1fr)] md:items-center">
            <div className="flex flex-row items-center gap-4 md:flex-col md:justify-center md:gap-2">
              <div className="text-5xl font-bold tabular-nums">{averageRating.toFixed(1)}</div>
              <div className="md:text-center"><RatingStars rating={averageRating} size="size-5" /><p className="mt-1 text-sm text-muted-foreground">{totalReviews} {totalReviews === 1 ? "review" : "reviews"}</p></div>
            </div>
            <div className="space-y-2">
              {[5, 4, 3, 2, 1].map((rating) => {
                const count = distribution[rating] ?? 0;
                const percent = totalReviews ? (count / totalReviews) * 100 : 0;
                const isSelected = selectedRating === rating;
                return (
                  <button key={rating} type="button" onClick={() => { setSelectedRating(isSelected ? undefined : rating); setReviewPage(1); }} aria-pressed={isSelected} aria-label={`Filter ${rating} star reviews, ${count} reviews`} className={`grid w-full grid-cols-[45px_minmax(0,1fr)_42px] items-center gap-3 rounded-sm py-1 text-left text-sm ${isSelected ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                    <span className="inline-flex items-center gap-1">{rating} <Star className="size-3.5 fill-amber-400 text-amber-500" /></span>
                    <span className="h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${percent}%` }} /></span>
                    <span className="text-right tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-7 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => { setSelectedRating(undefined); setReviewPage(1); }} aria-pressed={!selectedRating} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${!selectedRating ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted"}`}>All ratings</button>
              {selectedRating && <button type="button" onClick={() => { setSelectedRating(undefined); setReviewPage(1); }} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"><Check className="size-3" />{selectedRating} stars</button>}
              <label className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs font-medium">
                <input type="checkbox" checked={onlyWithPhotos} onChange={(event) => { setOnlyWithPhotos(event.target.checked); setReviewPage(1); }} className="size-3.5 accent-foreground" />
                With photos
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              Sort by
              <select value={sort} onChange={(event) => { setSort(event.target.value as "newest" | "highest" | "lowest"); setReviewPage(1); }} className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground">
                <option value="newest">Most recent</option>
                <option value="highest">Highest rated</option>
                <option value="lowest">Lowest rated</option>
              </select>
            </label>
          </div>

          <div className="mt-4 divide-y divide-border border-y border-border">
            {loadingReviews ? (
              <div className="space-y-4 py-8"><div className="h-4 w-36 animate-pulse rounded bg-muted" /><div className="h-16 animate-pulse rounded bg-muted" /></div>
            ) : (reviewData?.reviews.length ?? 0) === 0 ? (
              <div className="flex min-h-64 flex-col items-center justify-center py-10 text-center">
                <ImageIcon className="size-10 text-muted-foreground/70" />
                <p className="mt-4 font-medium">{selectedRating ? `No ${selectedRating}-star reviews yet` : "No reviews yet"}</p>
                <p className="mt-1 text-sm text-muted-foreground">{selectedRating ? "Try another rating or view all reviews." : "Be the first to review this poster."}</p>
              </div>
            ) : reviewData?.reviews.map((review: Review) => {
              const reviewer =
                review.userId && typeof review.userId === "object"
                  ? review.userId.name
                  : undefined;
              const initials = reviewer?.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "P";
              return (
                <article key={review._id} className="py-5 sm:py-6">
                  <div className="flex items-start gap-3">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{initials}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div><p className="text-sm font-semibold">{reviewer || "Verified customer"}</p><div className="mt-1"><RatingStars rating={review.rating} size="size-3.5" /></div></div>
                        <time dateTime={review.createdAt} className="text-xs text-muted-foreground">{formatReviewDate(review.createdAt)}</time>
                      </div>
                      {review.comment && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{review.comment}</p>}
                      {review.images && review.images.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {review.images.map((reviewImage) => (
                            <a key={reviewImage.public_id || reviewImage.url} href={reviewImage.url} target="_blank" rel="noreferrer" className="relative size-20 overflow-hidden rounded-md border border-border bg-background">
                              <Image src={reviewImage.url} alt={`Photo in review by ${reviewer || "customer"}`} fill unoptimized sizes="80px" className="object-cover" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <nav aria-label="Review pages" className="mt-5 flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">Page {currentPage} of {totalPages}</span>
              <div className="flex gap-2">
                <button type="button" disabled={!reviewData?.pagination.hasPrevPage} onClick={() => setReviewPage((page) => Math.max(1, page - 1))} className="h-9 rounded-md border border-border px-3 text-sm disabled:opacity-40">Previous</button>
                <button type="button" disabled={!reviewData?.pagination.hasNextPage} onClick={() => setReviewPage((page) => page + 1)} className="h-9 rounded-md border border-border px-3 text-sm disabled:opacity-40">Next</button>
              </div>
            </nav>
          )}
        </section>

        <PosterQuestions posterId={posterId} />

        {relatedPosters.length > 0 && (
          <section className="mt-12 lg:mt-16">
            <h2 className="text-2xl font-bold">You may also like</h2>
            <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
              {relatedPosters.map((related) => <PosterCard key={related._id ?? related.id ?? related.title} poster={related} />)}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}