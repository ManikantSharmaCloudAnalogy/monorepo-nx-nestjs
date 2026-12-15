import type { SavedCartItem } from "@/store/api/cart.api";
import type { CartItem } from "@/types/header-types";

const isValidPosterId = (posterId: string) => /^[\da-f]{24}$/i.test(posterId);

export const isCartItem = (item: unknown): item is CartItem => {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Partial<CartItem>;
  return typeof candidate.id === "string"
    && typeof candidate.title === "string"
    && typeof candidate.price === "number"
    && Number.isFinite(candidate.price)
    && candidate.price >= 0
    && typeof candidate.quantity === "number"
    && Number.isSafeInteger(candidate.quantity)
    && candidate.quantity > 0
    && typeof candidate.stock === "number"
    && Number.isFinite(candidate.stock)
    && candidate.stock >= 0;
};

export interface PersistedAccountCart {
  items: CartItem[];
  revision: number;
  isDirty: boolean;
  removedPosterIds: string[];
  ownerUserId: string | null;
  clearServerCart: boolean;
}

export const readCartFromStorage = (
  storageKey: string,
): PersistedAccountCart | null => {
  if (typeof window === "undefined") return null;

  try {
    const rawCart = localStorage.getItem(storageKey);
    if (!rawCart) return null;

    const parsed: unknown = JSON.parse(rawCart);
    if (!parsed || typeof parsed !== "object") return null;
    const value = parsed as Record<string, unknown>;
    const items = Array.isArray(value.items)
      ? value.items.filter(isCartItem)
      : [];
    const removedPosterIds = Array.isArray(value.removedPosterIds)
      ? value.removedPosterIds.filter(
          (id): id is string =>
            typeof id === "string" && isValidPosterId(id),
        ).map((id) => id.toLowerCase())
      : [];

    return {
      items,
      revision:
        typeof value.revision === "number" &&
        Number.isSafeInteger(value.revision) &&
        value.revision >= 0
          ? value.revision
          : 0,
      isDirty: value.isDirty === true,
      removedPosterIds: [...new Set(removedPosterIds)],
      ownerUserId:
        typeof value.ownerUserId === "string" ? value.ownerUserId : null,
      clearServerCart: value.clearServerCart === true,
    };
  } catch (error) {
    console.error(`Could not read cart data from ${storageKey}:`, error);
    return null;
  }
};

export const readAccountCart = (userId: string) => {
  const cart = readCartFromStorage(`cart:user:${userId}`);
  if (cart && cart.ownerUserId !== userId) {
    console.error(
      `Ignoring local cart data whose owner does not match account ${userId}.`,
    );
    return null;
  }
  return cart;
};

export const readGuestCart = () => {
  const cart = readCartFromStorage("cart");
  return cart?.ownerUserId === null ? cart : null;
};

export const clearGuestCartFromStorage = () => {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem("cart");
  } catch (error) {
    console.error("Could not clear the merged guest cart from localStorage:", error);
  }
};

const addQuantities = (left: number, right: number) => {
  const total = left + right;
  if (
    !Number.isSafeInteger(left) ||
    !Number.isSafeInteger(right) ||
    !Number.isSafeInteger(total) ||
    left < 1 ||
    right < 1
  ) {
    throw new Error("Cart quantities cannot be safely merged.");
  }
  return total;
};

const getMergedAvailabilityIssue = (
  item: CartItem,
  quantity: number,
): string | undefined => {
  if (
    item.availabilityIssue?.startsWith(
      "Availability could not be checked.",
    )
  ) {
    return item.availabilityIssue;
  }
  if (
    item.availabilityIssue ===
    "This poster is no longer available for sale."
  ) {
    return item.availabilityIssue;
  }
  if (
    item.availabilityIssue ===
    "This poster no longer exists. Remove it to continue."
  ) {
    return item.availabilityIssue;
  }
  if (item.stock < 1) return "This poster is out of stock.";
  if (item.stock < quantity) {
    return `Only ${item.stock} left in stock. Update the quantity or remove this poster.`;
  }
  return undefined;
};

export const toSavedCartItems = (items: CartItem[]): SavedCartItem[] =>
  Array.from(
    items.reduce((savedItems, item) => {
    const posterId = item.posterId ?? item.id;
    if (typeof posterId !== "string" || !isValidPosterId(posterId)) {
      throw new Error(`Cart item "${item.title}" has an invalid poster ID.`);
    }
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new Error(`Cart item "${item.title}" has an invalid quantity.`);
    }

      const normalizedId = posterId.toLowerCase();
      const existing = savedItems.get(normalizedId);
      savedItems.set(normalizedId, {
        posterId: normalizedId,
        quantity: existing
          ? addQuantities(existing.quantity, item.quantity)
          : item.quantity,
      });
      return savedItems;
    }, new Map<string, SavedCartItem>()).values(),
  );

export const mergeGuestAndSavedCart = (
  localItems: CartItem[],
  savedItems: CartItem[],
): CartItem[] => {
  const localByPosterId = new Map<string, CartItem>();
  for (const item of localItems) {
    const posterId = item.posterId ?? item.id;
    if (typeof posterId !== "string" || !isValidPosterId(posterId)) {
      throw new Error(`Cart item "${item.title}" has an invalid poster ID.`);
    }
    const normalizedId = posterId.toLowerCase();
    const existing = localByPosterId.get(normalizedId);
    localByPosterId.set(
      normalizedId,
      existing
        ? {
            ...item,
            quantity: addQuantities(existing.quantity, item.quantity),
          }
        : { ...item, id: normalizedId, posterId: normalizedId },
    );
  }

  const savedByPosterId = new Map<string, CartItem>();
  for (const item of savedItems) {
    const posterId = item.posterId ?? item.id;
    if (typeof posterId !== "string" || !isValidPosterId(posterId)) {
      throw new Error(`Saved cart item "${item.title}" has an invalid poster ID.`);
    }

    const normalizedId = posterId.toLowerCase();
    const existing = savedByPosterId.get(normalizedId);
    const quantity = existing
      ? addQuantities(existing.quantity, item.quantity)
      : item.quantity;
    savedByPosterId.set(
      normalizedId,
      {
        ...(existing ?? {}),
        ...item,
        id: normalizedId,
        posterId: normalizedId,
        quantity,
        availabilityIssue: getMergedAvailabilityIssue(item, quantity),
      },
    );
  }

  const merged: CartItem[] = [];
  for (const [posterId, savedItem] of savedByPosterId) {
    const localItem = localByPosterId.get(posterId);
    const quantity = localItem
      ? addQuantities(localItem.quantity, savedItem.quantity)
      : savedItem.quantity;
    merged.push(
      localItem
        ? {
            ...localItem,
            ...savedItem,
            id: posterId,
            posterId,
            quantity,
            availabilityIssue: getMergedAvailabilityIssue(savedItem, quantity),
          }
        : savedItem,
    );
  }

  for (const [posterId, item] of localByPosterId) {
    if (!savedByPosterId.has(posterId)) merged.push(item);
  }

  return merged;
};

export const mergeAccountCarts = (
  localItems: CartItem[],
  serverItems: CartItem[],
  removedPosterIds: string[] = [],
  clearServerCart = false,
): CartItem[] => {
  const removed = new Set(removedPosterIds.map((id) => id.toLowerCase()));
  if (clearServerCart) {
    const refreshedByPosterId = new Map(
      serverItems.map((item) => [
        (item.posterId ?? item.id).toLowerCase(),
        item,
      ]),
    );
    return localItems
      .filter((item) => !removed.has((item.posterId ?? item.id).toLowerCase()))
      .map((item) => {
        const posterId = (item.posterId ?? item.id).toLowerCase();
        const refreshed = refreshedByPosterId.get(posterId);
        if (!refreshed) return item;

        return {
          ...item,
          ...refreshed,
          id: posterId,
          posterId,
          quantity: item.quantity,
          availabilityIssue: getMergedAvailabilityIssue(
            refreshed,
            item.quantity,
          ),
        };
      });
  }

  const localByPosterId = new Map(
    localItems.map((item) => [
      (item.posterId ?? item.id).toLowerCase(),
      item,
    ]),
  );
  const merged: CartItem[] = [];

  for (const serverItem of serverItems) {
    const posterId = (serverItem.posterId ?? serverItem.id).toLowerCase();
    if (removed.has(posterId)) continue;

    const localItem = localByPosterId.get(posterId);
    const quantity = localItem
      ? Math.max(localItem.quantity, serverItem.quantity)
      : serverItem.quantity;
    merged.push({
      ...(localItem ?? {}),
      ...serverItem,
      id: posterId,
      posterId,
      quantity,
      availabilityIssue: getMergedAvailabilityIssue(serverItem, quantity),
    });
    localByPosterId.delete(posterId);
  }

  for (const [posterId, item] of localByPosterId) {
    if (!removed.has(posterId)) merged.push(item);
  }

  return merged;
};
