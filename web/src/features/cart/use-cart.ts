import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import type { CartItem } from "@/types/header-types";
import type { RootState } from "@/store/slices";
import {
  addToCart as addToCartAction,
  clearCart as clearCartAction,
  removeFromCart as removeFromCartAction,
  updateQuantity as updateQuantityAction,
} from "@/store/slices/cart.slice";

export const OPEN_CART_EVENT = "poster-parlor:open-cart";

/** Cart state and actions for cart UI and product components. */
export function useCart() {
  const dispatch = useDispatch();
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
    isInCart,
    getItemQuantity,
  };
}
