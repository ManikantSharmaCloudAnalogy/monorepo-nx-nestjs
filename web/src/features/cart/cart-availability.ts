import type { InventoryItem } from "@/store/api/inventory.api";
import type { CartItem } from "@/types/header-types";

export const getCartAvailabilityIssue = (
  poster: InventoryItem,
  quantity: number,
) => {
  if (poster.isAvailable === false || poster.isPublished === false) {
    return "This poster is no longer available for sale.";
  }
  if (poster.stock < 1) {
    return "This poster is out of stock.";
  }
  if (poster.stock < quantity) {
    return `Only ${poster.stock} left in stock. Update the quantity or remove this poster.`;
  }
  return undefined;
};

export const isInventoryNotFoundError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  error.status === 404;

export const isCartItemUnavailable = (
  item: Pick<CartItem, "availabilityIssue">,
) =>
  Boolean(
    item.availabilityIssue &&
      !item.availabilityIssue.startsWith("Availability could not be checked."),
  );
