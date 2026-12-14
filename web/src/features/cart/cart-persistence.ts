import type { SavedCartItem } from "@/store/api/cart.api";
import type { CartItem } from "@/types/header-types";

const isValidPosterId = (posterId: string) => /^[\da-f]{24}$/i.test(posterId);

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
