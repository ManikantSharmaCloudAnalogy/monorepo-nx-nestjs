"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { InventoryItem } from "@/store/api/inventory.api";
import WishlistButton from "@/components/wishlist/wishlist-button";

const formatPrice = (price: number) =>
	new Intl.NumberFormat("en-IN", {
		style: "currency",
		currency: "INR",
		maximumFractionDigits: 0,
	}).format(price);

export default function PosterCard({ poster }: { poster: InventoryItem }) {
	const imageUrl = poster.images?.[0]?.url;
	const posterId = poster._id ?? poster.id;
	const detailsHref = posterId ? `/posters/${posterId}` : "/posters";
	// const inStock = poster.stock > 0 && poster.isAvailable !== false;

	return (
		<article className="group relative min-w-0">
			<Link
				href={detailsHref}
				aria-label={`View details for ${poster.title}`}
				className="relative block aspect-[3/4] w-full overflow-hidden rounded-lg bg-zinc-400 p-2.5 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2"
			>
				{imageUrl ? (
					<Image
						src={imageUrl}
						alt={poster.title}
						fill
						unoptimized
						sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 19vw"
						className="object-contain p-2 transition-transform duration-300 group-hover:scale-[1.02]"
					/>
				) : (
					<span className="flex h-full items-center justify-center bg-zinc-200 text-sm text-zinc-500">
						Image unavailable
					</span>
				)}
				{poster.category && (
					<span className="absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium text-zinc-800 shadow-sm">
						{poster.category}
					</span>
				)}
				<span className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/10 to-transparent p-4 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
					<span className="line-clamp-2 text-base font-semibold">{poster.title}</span>
					<span className="mt-1 text-2xl font-bold">{formatPrice(poster.price)}</span>
					<span className="mt-2 flex items-center justify-between text-xs font-medium">
						{/* <span>{inStock ? `${poster.stock} in stock` : "Out of stock"}</span> */}
						<span className="inline-flex items-center gap-1">View Details <ArrowRight className="size-3.5" /></span>
					</span>
				</span>
			</Link>
			<div className="absolute right-3 top-3 z-10">
				<WishlistButton posterId={posterId} posterTitle={poster.title} />
			</div>

			<div className="flex min-w-0 items-center justify-between gap-2 px-1 pt-3">
				<Link href={detailsHref} className="min-w-0 truncate text-sm font-medium text-zinc-900 hover:text-blue-700" title={poster.title}>
					{poster.title}
				</Link>
			</div>
			<div className="flex items-center justify-between gap-2 px-1 pt-1">
				<span className="text-base font-bold text-zinc-950">{formatPrice(poster.price)}</span>
				{/* <span className="shrink-0 text-xs text-zinc-500">
					{inStock ? `${poster.stock} left` : "Out of stock"}
				</span> */}
			</div>
		</article>
	);
}
