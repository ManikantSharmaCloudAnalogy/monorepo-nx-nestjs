"use client";

import { useEffect } from "react";
import { store } from "@/store/slices";
import {
  hydrateCart,
  setCartItemAvailabilityIssue,
  syncCartItem,
} from "@/store/slices/cart.slice";
import { CartPersistenceSync } from "./cart-persistence-sync";
import { inventoryApi } from "@/store/api/inventory.api";
import type { CartItem } from "@/types/header-types";
import { Provider } from "react-redux";
import {
  getCartAvailabilityIssue,
  isInventoryNotFoundError,
} from "@/features/cart/cart-availability";

const isCartItem = (item: unknown): item is CartItem => {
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

export function ReduxProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    let items: CartItem[] = [];
    let parsedCart: {
      items?: unknown;
      revision?: unknown;
      isDirty?: unknown;
      ownerUserId?: unknown;
    } | null = null;

    try {
      const savedCart = localStorage.getItem("cart");
      parsedCart = savedCart
        ? JSON.parse(savedCart) as {
          items?: unknown;
          revision?: unknown;
          isDirty?: unknown;
          ownerUserId?: unknown;
        }
        : null;
      if (Array.isArray(parsedCart?.items)) {
        items = parsedCart.items.filter(isCartItem);
      }
    } catch (error) {
      console.error("Failed to load cart from localStorage:", error);
    }

    store.dispatch(
      hydrateCart({
        items,
        revision:
          typeof parsedCart?.revision === "number" &&
          Number.isSafeInteger(parsedCart.revision) &&
          parsedCart.revision >= 0
            ? parsedCart.revision
            : 0,
        isDirty:
          typeof parsedCart?.isDirty === "boolean"
            ? parsedCart.isDirty
            : false,
        ownerUserId:
          typeof parsedCart?.ownerUserId === "string"
            ? parsedCart.ownerUserId
            : null,
      }),
    );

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
              availabilityIssue: getCartAvailabilityIssue(
                poster,
                item.quantity,
              ),
            }));
          } catch (error) {
            if (isInventoryNotFoundError(error)) {
              store.dispatch(
                setCartItemAvailabilityIssue({
                  posterId,
                  issue: "This poster no longer exists. Remove it to continue.",
                }),
              );
            }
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

  return (
    <Provider store={store}>
      <CartPersistenceSync />
      {children}
    </Provider>
  );
}