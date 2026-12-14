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
import { Provider } from "react-redux";
import {
  getCartAvailabilityIssue,
  isInventoryNotFoundError,
} from "@/features/cart/cart-availability";
import { readCartFromStorage } from "@/features/cart/cart-persistence";

export function ReduxProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const savedCart = readCartFromStorage("cart");

    store.dispatch(
      hydrateCart({
        items: savedCart?.items ?? [],
        revision: savedCart?.revision ?? 0,
        isDirty: savedCart?.isDirty ?? false,
        ownerUserId: savedCart?.ownerUserId ?? null,
        removedPosterIds: savedCart?.removedPosterIds ?? [],
        clearServerCart: savedCart?.clearServerCart ?? false,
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