"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useDispatch, useSelector } from "react-redux";
import PosterCard from "@/components/ui/posterCard";
import type { AppDispatch, RootState } from "@/store/slices";
import {
	getRecentlyViewedPosters,
	getRecentlyViewedPostersStorageKey,
	replaceRecentlyViewedPosters,
	RECENTLY_VIEWED_POSTERS_CHANGE_EVENT,
} from "@/lib/recently-viewed-posters";
import {
	inventoryApi,
	type InventoryItem,
} from "@/store/api/inventory.api";
import { isInventoryNotFoundError } from "@/features/cart/cart-availability";

export default function RecentlyViewedPosters() {
	const dispatch = useDispatch<AppDispatch>();
	const userId = useSelector((state: RootState) => state.auth.user?.id ?? null);
	const [history, setHistory] = useState<{ userId: string | null; posters: InventoryItem[] }>({
		userId: null,
		posters: [],
	});

	useEffect(() => {
		if (!userId) return;

		let requestId = 0;
		let isMounted = true;

		const refreshPosters = () => {
			const currentRequestId = ++requestId;
			const storedPosters = getRecentlyViewedPosters(userId);

			void Promise.all(
				storedPosters.map(async (storedPoster) => {
					const posterId = storedPoster._id ?? storedPoster.id;
					if (!posterId) return null;

					try {
						const poster = await dispatch(
							inventoryApi.endpoints.getInventoryItemById.initiate(posterId, {
								subscribe: false,
								forceRefetch: true,
							}),
						).unwrap();

						return poster.isAvailable === false || poster.isPublished === false
							? null
							: poster;
					} catch (error) {
						if (isInventoryNotFoundError(error)) return null;

						console.error(`Could not refresh recently viewed poster ${posterId}:`, error);
						return storedPoster;
					}
				}),
			).then((results) => {
				if (!isMounted || currentRequestId !== requestId) return;

				const posters = results.filter((poster): poster is InventoryItem => poster !== null);
				replaceRecentlyViewedPosters(userId, posters);
				setHistory({ userId, posters });
			});
		};

		const handleStorage = (event: StorageEvent) => {
			if (event.key === getRecentlyViewedPostersStorageKey(userId) || event.key === null) {
				refreshPosters();
			}
		};
		const refreshWhenVisible = () => {
			if (document.visibilityState === "visible") refreshPosters();
		};

		refreshPosters();
		window.addEventListener(RECENTLY_VIEWED_POSTERS_CHANGE_EVENT, refreshPosters);
		window.addEventListener("storage", handleStorage);
		window.addEventListener("focus", refreshPosters);
		document.addEventListener("visibilitychange", refreshWhenVisible);

		return () => {
			isMounted = false;
			window.removeEventListener(RECENTLY_VIEWED_POSTERS_CHANGE_EVENT, refreshPosters);
			window.removeEventListener("storage", handleStorage);
			window.removeEventListener("focus", refreshPosters);
			document.removeEventListener("visibilitychange", refreshWhenVisible);
		};
	}, [dispatch, userId]);

	if (!userId || history.userId !== userId || history.posters.length === 0) return null;

	return (
		<section
			aria-labelledby="recently-viewed-heading"
			className="border-t border-emerald-950/10 bg-[#f5f3e9]"
		>
			<div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
				<div className="mb-6 flex items-end justify-between gap-4">
					<div>
						<p className="text-xs font-bold uppercase tracking-[0.2em] text-[#d85a3b]">
							Pick up where you left off
						</p>
						<h2
							id="recently-viewed-heading"
							className="mt-2 text-2xl font-black text-emerald-950 sm:text-3xl"
						>
							Recently viewed
						</h2>
					</div>
					<Link
						href="/posters"
						className="shrink-0 text-sm font-bold text-emerald-950 transition-colors hover:text-[#d85a3b]"
					>
						All posters
					</Link>
				</div>
				<div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-5">
					{history.posters.map((poster) => (
						<PosterCard
							key={poster._id ?? poster.id}
							poster={poster}
						/>
					))}
				</div>
			</div>
		</section>
	);
}
