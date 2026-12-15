import { useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import type { CartItem } from "@/types/header-types";
import { inventoryApi } from "@/store/api/inventory.api";
import type { RootState, AppDispatch } from "@/store/slices";
import {
  addToCart as addToCartAction,
  clearCart as clearCartAction,
  removeFromCart as removeFromCartAction,
  setCartItemAvailabilityIssue,
  syncCartItem,
  updateQuantity as updateQuantityAction,
} from "@/store/slices/cart.slice";
import {
  getCartAvailabilityIssue,
  isInventoryNotFoundError,
} from "./cart-availability";

export const OPEN_CART_EVENT = "poster-parlor:open-cart";

export interface CartAvailabilityValidation {
  valid: boolean;
  priceChanged: boolean;
  couldNotVerify: boolean;
}

/** Cart state and actions for cart UI and product components. */
export function useCart() {
  const dispatch = useDispatch<AppDispatch>();
  const { items, totalItems, subtotal, hasHydrated } = useSelector(
    (state: RootState) => state.cart,
  );

  const addToCart = (item: CartItem): boolean => {
    const existingItem = items.find((cartItem) => cartItem.posterId === item.posterId);
    if (existingItem && existingItem.quantity >= existingItem.stock) {
      toast.error(`Cannot add more of ${existingItem.title}. Stock limit reached.`);
      return false;
    }

    dispatch(addToCartAction(item));
    window.dispatchEvent(new Event(OPEN_CART_EVENT));
    toast.success(`${item.title} has been added to your cart.`);
    return true;
  };

  const removeFromCart = (id: string) => {
    const item = items.find((cartItem) => cartItem.id === id);
    dispatch(removeFromCartAction(id));
    if (item) toast.success(`${item.title} has been removed from your cart.`);
  };
  const updateQuantity = (id: string, quantity: number) =>
    dispatch(updateQuantityAction({ id, quantity }));

  const incrementQuantity = (id: string) => {
    const item = items.find((cartItem) => cartItem.id === id);
    if (!item) return;
    if (item.quantity >= item.stock) {
      toast.error(`Cannot add more of ${item.title}. Stock limit reached.`);
      return;
    }
    updateQuantity(id, item.quantity + 1);
  };

  const decrementQuantity = (id: string) => {
    const item = items.find((cartItem) => cartItem.id === id);
    if (item) updateQuantity(id, item.quantity - 1);
  };

  const clearCart = () => {
    dispatch(clearCartAction());
    toast.success("Cart has been cleared.");
  };
  const validateCartAvailability = useCallback(
    async (cartItems: CartItem[]): Promise<CartAvailabilityValidation> => {
      let valid = true;
      let priceChanged = false;
      let couldNotVerify = false;

      await Promise.all(
        cartItems.map(async (item) => {
          const posterId = item.posterId ?? item.id;
          try {
            const poster = await dispatch(
              inventoryApi.endpoints.getInventoryItemById.initiate(posterId, {
                subscribe: false,
                forceRefetch: true,
              }),
            ).unwrap();
            const issue = getCartAvailabilityIssue(poster, item.quantity);
            if (poster.price !== item.price) priceChanged = true;
            dispatch(
              syncCartItem({
                posterId,
                title: poster.title,
                price: poster.price,
                stock: poster.stock,
                imageUrl: poster.images?.[0]?.url,
                dimensions: poster.dimensions,
                material: poster.material,
                availabilityIssue: issue,
              }),
            );
            if (issue) valid = false;
          } catch (error) {
            valid = false;
            if (!isInventoryNotFoundError(error)) couldNotVerify = true;
            dispatch(
              setCartItemAvailabilityIssue({
                posterId,
                issue: isInventoryNotFoundError(error)
                  ? "This poster no longer exists. Remove it to continue."
                  : "Availability could not be checked. Please try again.",
              }),
            );
          }
        }),
      );

      return { valid, priceChanged, couldNotVerify };
    },
    [dispatch],
  );
  const isInCart = (id: string) => items.some((item) => item.id === id);
  const getItemQuantity = (id: string) =>
    items.find((item) => item.id === id)?.quantity ?? 0;

  return {
    items,
    totalItems,
    subtotal,
    hasHydrated,
    addToCart,
    removeFromCart,
    updateQuantity,
    incrementQuantity,
    decrementQuantity,
    clearCart,
    validateCartAvailability,
    isInCart,
    getItemQuantity,
  };
}
