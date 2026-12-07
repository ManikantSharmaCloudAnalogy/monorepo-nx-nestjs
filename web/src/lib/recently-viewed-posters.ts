import type { InventoryItem } from "@/store/api/inventory.api";

export const RECENTLY_VIEWED_POSTERS_STORAGE_KEY = "recently-viewed-posters";
export const RECENTLY_VIEWED_POSTERS_CHANGE_EVENT = "recently-viewed-posters:change";
const MAX_RECENT_POSTERS = 5;

export function getRecentlyViewedPostersStorageKey(userId: string): string {
	return `${RECENTLY_VIEWED_POSTERS_STORAGE_KEY}:${userId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function normalizePoster(value: unknown): InventoryItem | null {
	if (!isRecord(value)) return null;

	const id =
		typeof value._id === "string" && value._id.trim()
			? value._id.trim()
			: typeof value.id === "string" && value.id.trim()
				? value.id.trim()
				: null;
	if (!id || typeof value.title !== "string" || !value.title.trim()) return null;
	if (typeof value.price !== "number" || !Number.isFinite(value.price) || value.price < 0) {
		return null;
	}

	const image = Array.isArray(value.images)
		? value.images.find(
				(item): item is Record<string, unknown> & { url: string } =>
					isRecord(item) && typeof item.url === "string" && item.url.trim().length > 0,
			)
		: undefined;

	return {
		_id: id,
		id,
		title: value.title.trim(),
		price: value.price,
		stock: typeof value.stock === "number" && Number.isFinite(value.stock) ? value.stock : 0,
		category: typeof value.category === "string" ? value.category : undefined,
		isAvailable: typeof value.isAvailable === "boolean" ? value.isAvailable : undefined,
		isPublished: typeof value.isPublished === "boolean" ? value.isPublished : undefined,
		images: image
			? [
					{
						url: image.url,
						public_id: typeof image.public_id === "string" ? image.public_id : "",
					},
				]
			: [],
	};
}

function uniquePosters(posters: InventoryItem[]): InventoryItem[] {
	const seen = new Set<string>();
	return posters.filter((poster) => {
		const id = poster._id ?? poster.id;
		if (!id || seen.has(id)) return false;
		seen.add(id);
		return true;
	});
}

export function getRecentlyViewedPosters(userId: string | null): InventoryItem[] {
	if (typeof window === "undefined" || !userId) return [];

	try {
		const stored = window.localStorage.getItem(getRecentlyViewedPostersStorageKey(userId));
		if (!stored) return [];

		const parsed: unknown = JSON.parse(stored);
		if (!Array.isArray(parsed)) return [];

		return uniquePosters(
			parsed
				.map(normalizePoster)
				.filter((poster): poster is InventoryItem => poster !== null),
		).slice(0, MAX_RECENT_POSTERS);
	} catch (error) {
		console.error("Could not read recently viewed posters from localStorage:", error);
		return [];
	}
}

export function replaceRecentlyViewedPosters(
	userId: string | null,
	posters: InventoryItem[],
): void {
	if (typeof window === "undefined" || !userId) return;

	try {
		const normalizedPosters = uniquePosters(
			posters
				.map(normalizePoster)
				.filter((poster): poster is InventoryItem => poster !== null),
		).slice(0, MAX_RECENT_POSTERS);
		const storageKey = getRecentlyViewedPostersStorageKey(userId);
		const serializedPosters = JSON.stringify(normalizedPosters);

		if (window.localStorage.getItem(storageKey) !== serializedPosters) {
			window.localStorage.setItem(storageKey, serializedPosters);
		}
	} catch (error) {
		console.error("Could not update recently viewed posters in localStorage:", error);
	}
}

export function recordRecentlyViewedPoster(poster: InventoryItem, userId: string | null): void {
	if (typeof window === "undefined" || !userId) return;

	const normalizedPoster = normalizePoster(poster);
	if (!normalizedPoster) return;

	try {
		const posters = getRecentlyViewedPosters(userId);
		const updatedPosters = [
			normalizedPoster,
			...posters.filter(
				(item) => (item._id ?? item.id) !== (normalizedPoster._id ?? normalizedPoster.id),
			),
		].slice(0, MAX_RECENT_POSTERS);

		window.localStorage.setItem(
			getRecentlyViewedPostersStorageKey(userId),
			JSON.stringify(updatedPosters),
		);
		window.dispatchEvent(new Event(RECENTLY_VIEWED_POSTERS_CHANGE_EVENT));
	} catch (error) {
		console.error("Could not save recently viewed posters to localStorage:", error);
	}
}
