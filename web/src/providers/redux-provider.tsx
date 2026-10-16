"use client";

import { useEffect } from "react";
import { store } from "@/store/slices";
import { hydrateCart, syncCartItem } from "@/store/slices/cart.slice";
import { inventoryApi } from "@/store/api/inventory.api";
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

    let syncing = false;
    const syncCart = async () => {
      const currentItems = store.getState().cart.items;
      if (syncing || currentItems.length === 0) return;

      syncing = true;
      try {
        await Promise.all(currentItems.map(async (item) => {
          const posterId = item.posterId ?? item.id;
          try {
            const poster = await store.dispatch(
              inventoryApi.endpoints.getInventoryItemById.initiate(posterId, {
                subscribe: false,
                forceRefetch: true,
              }),
            ).unwrap();

            store.dispatch(syncCartItem({
              posterId,
              title: poster.title,
              price: poster.price,
              stock: poster.stock,
              imageUrl: poster.images?.[0]?.url,
              dimensions: poster.dimensions,
              material: poster.material,
            }));
          } catch {
            // Keep saved cart data if the inventory service is temporarily unavailable.
          }
        }));
      } finally {
        syncing = false;
      }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void syncCart();
    };

    void syncCart();
    const intervalId = window.setInterval(() => void syncCart(), 30_000);
    window.addEventListener("focus", syncCart);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", syncCart);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  return <Provider store={store}>{children}</Provider>;
}