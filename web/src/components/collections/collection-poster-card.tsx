import Image from "next/image";
import Link from "next/link";
import { Image as ImageIcon } from "lucide-react";
import type { CollectionPosterEntry } from "@/store/api/collection.api";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

const statusLabel = {
  AVAILABLE: null,
  OUT_OF_STOCK: "Out of stock",
  UNAVAILABLE: "Currently unavailable",
  DELETED: "This poster is no longer available",
} as const;

export default function CollectionPosterCard({
  item,
  onRemove,
  isRemoving = false,
}: {
  item: CollectionPosterEntry;
  onRemove?: (posterId: string) => void;
  isRemoving?: boolean;
}) {
  const poster = item.poster;
  const imageUrl = poster?.images?.[0]?.url ?? poster?.imageUrl;
  const label = statusLabel[item.status];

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
            <ImageIcon className="size-8" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {poster ? (
          <Link
            href={`/posters/${item.posterId}`}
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
        {label && (
          <p className="text-sm font-medium text-destructive" role="status">
            {label}
          </p>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={() => onRemove(item.posterId)}
            disabled={isRemoving}
            className="inline-flex min-h-10 w-fit items-center justify-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            Remove from collection
          </button>
        )}
      </div>
    </article>
  );
}
