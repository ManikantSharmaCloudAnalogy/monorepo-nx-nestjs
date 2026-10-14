"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { useCart } from "@/features/cart/use-cart";
import type { InventoryItem } from "@/store/api/inventory.api";

const formatPrice = (price: number) =>
	new Intl.NumberFormat("en-IN", {
		style: "currency",
		currency: "INR",
		maximumFractionDigits: 0,
	}).format(price);

export default function PosterCard({ poster }: { poster: InventoryItem }) {
	const [detailsOpen, setDetailsOpen] = useState(false);
	const { addToCart } = useCart();
	const imageUrl = poster.images?.[0]?.url;
	const posterId = poster._id ?? poster.id;
	const inStock = poster.stock > 0 && poster.isAvailable !== false;

	const handleAddToCart = () => {
		if (!posterId || !inStock) return;

		addToCart({
			id: posterId,
			posterId,
			title: poster.title,
			price: poster.price,
			quantity: 1,
			stock: poster.stock,
			imageUrl,
			dimensions: poster.dimensions,
			material: poster.material,
		});
	};

	return (
		<article className="group min-w-0">
			<button
				type="button"
				aria-label={`View details for ${poster.title}`}
				onClick={() => setDetailsOpen(true)}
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
						<span>{inStock ? `${poster.stock} in stock` : "Out of stock"}</span>
						<span className="inline-flex items-center gap-1">View Details <ArrowRight className="size-3.5" /></span>
					</span>
				</span>
			</button>

			<div className="flex min-w-0 items-center justify-between gap-2 px-1 pt-3">
				<h2 className="min-w-0 truncate text-sm font-medium text-zinc-900" title={poster.title}>
					{poster.title}
				</h2>
			</div>
			<div className="flex items-center justify-between gap-2 px-1 pt-1">
				<span className="text-base font-bold text-zinc-950">{formatPrice(poster.price)}</span>
				<span className="shrink-0 text-xs text-zinc-500">
					{inStock ? `${poster.stock} left` : "Out of stock"}
				</span>
			</div>

			{detailsOpen && (
				<div
					className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
					onMouseDown={(event) => {
						if (event.target === event.currentTarget) setDetailsOpen(false);
					}}
				>
					<section
						aria-labelledby={`poster-title-${posterId}`}
						aria-modal="true"
						role="dialog"
						className="relative grid max-h-[90vh] w-full max-w-3xl overflow-auto rounded-lg bg-white shadow-2xl sm:grid-cols-2"
					>
						<button
							type="button"
							onClick={() => setDetailsOpen(false)}
							aria-label="Close poster details"
							className="absolute right-3 top-3 z-10 inline-flex size-9 items-center justify-center rounded-full bg-white/90 text-zinc-800 shadow-sm hover:bg-white"
						>
							<X className="size-4" />
						</button>
						<div className="relative aspect-[3/4] bg-zinc-300 sm:max-h-[80vh]">
							{imageUrl && (
								<Image src={imageUrl} alt={poster.title} fill unoptimized className="object-contain p-4" />
							)}
						</div>
						<div className="flex flex-col p-6 sm:p-8">
							{poster.category && <p className="text-xs font-semibold uppercase text-zinc-500">{poster.category}</p>}
							<h2 id={`poster-title-${posterId}`} className="mt-2 text-2xl font-semibold text-zinc-950">
								{poster.title}
							</h2>
							<p className="mt-4 text-2xl font-bold text-zinc-950">{formatPrice(poster.price)}</p>
							<p className="mt-2 text-sm font-medium text-zinc-600">
								{inStock ? `${poster.stock} left` : "Currently out of stock"}
							</p>
							{poster.description && <p className="mt-5 whitespace-pre-line text-sm leading-6 text-zinc-600">{poster.description}</p>}
							{(poster.dimensions || poster.material) && (
								<dl className="mt-5 space-y-2 border-t border-zinc-200 pt-4 text-sm">
									{poster.dimensions && <div className="flex justify-between gap-4"><dt className="text-zinc-500">Dimensions</dt><dd className="text-right text-zinc-900">{poster.dimensions}</dd></div>}
									{poster.material && <div className="flex justify-between gap-4"><dt className="text-zinc-500">Material</dt><dd className="text-right text-zinc-900">{poster.material}</dd></div>}
								</dl>
							)}
							<button
								type="button"
								onClick={handleAddToCart}
								disabled={!inStock || !posterId}
								className="mt-auto min-h-11 bg-zinc-950 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
							>
								{inStock ? "Add to cart" : "Out of stock"}
							</button>
						</div>
					</section>
				</div>
			)}
		</article>
	);
}
