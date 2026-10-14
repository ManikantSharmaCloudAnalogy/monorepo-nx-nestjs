"use client";

import { useEffect } from "react";
import { store } from "@/store/slices";
import { hydrateCart } from "@/store/slices/cart.slice";
import type { CartItem } from "@/types/header-types";
import { Provider } from "react-redux";

const isCartItem = (item: unknown): item is CartItem => {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Partial<CartItem>;
  return typeof candidate.id === "string"
    && typeof candidate.title === "string"
    && typeof candidate.price === "number"
    && typeof candidate.quantity === "number"
    && typeof candidate.stock === "number";
};

export function ReduxProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    let items: CartItem[] = [];

    try {
      const savedCart = localStorage.getItem("cart");
      const parsedCart = savedCart ? JSON.parse(savedCart) as { items?: unknown } : null;
      if (Array.isArray(parsedCart?.items)) {
        items = parsedCart.items.filter(isCartItem);
      }
    } catch (error) {
      console.error("Failed to load cart from localStorage:", error);
    }

    store.dispatch(hydrateCart(items));
  }, []);

  return <Provider store={store}>{children}</Provider>;
}