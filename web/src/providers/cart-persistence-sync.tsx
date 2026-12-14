"use client";

import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import {
  cartApi,
  type SavedCartItem,
} from "@/store/api/cart.api";
import { inventoryApi } from "@/store/api/inventory.api";
import type { AppDispatch, RootState } from "@/store/slices";
import {
  hydrateCart,
  markCartSynced,
} from "@/store/slices/cart.slice";
import { store } from "@/store/slices";
import type { CartItem } from "@/types/header-types";
import {
  getCartAvailabilityIssue,
  isInventoryNotFoundError,
} from "@/features/cart/cart-availability";
import {
  mergeGuestAndSavedCart,
  toSavedCartItems,
} from "@/features/cart/cart-persistence";

const unavailableCartItem = (
  posterId: string,
  quantity: number,
  localItem?: CartItem,
  issue = "This poster could not be loaded. Remove it to continue.",
): CartItem => ({
  ...(localItem ?? {}),
  id: posterId,
  posterId,
  title: localItem?.title ?? "Unavailable poster",
  price: localItem?.price ?? 0,
  quantity,
  stock: localItem?.stock ?? 0,
  availabilityIssue: issue,
});

async function restoreSavedCartItems(
  savedItems: SavedCartItem[],
  localItems: CartItem[],
  dispatch: AppDispatch,
): Promise<CartItem[]> {
  const localItemsByPosterId = new Map(
    localItems.map((item) => [
      (item.posterId ?? item.id).toLowerCase(),
      item,
    ]),
  );

  return Promise.all(
    savedItems.map(async ({ posterId: rawPosterId, quantity }) => {
      const posterId = rawPosterId.toLowerCase();
      const localItem = localItemsByPosterId.get(posterId);

      try {
        const poster = await dispatch(
          inventoryApi.endpoints.getInventoryItemById.initiate(posterId, {
            subscribe: false,
            forceRefetch: true,
          }),
        ).unwrap();

        return {
          id: posterId,
          posterId,
          title: poster.title,
          price: poster.price,
          quantity,
          stock: poster.stock,
          imageUrl: poster.images?.[0]?.url,
          dimensions: poster.dimensions,
          material: poster.material,
          availabilityIssue: getCartAvailabilityIssue(poster, quantity),
        };
      } catch (error) {
        if (!isInventoryNotFoundError(error)) {
          console.error(`Could not restore saved poster ${posterId}:`, error);
        }

        return unavailableCartItem(
          posterId,
          quantity,
          localItem,
          isInventoryNotFoundError(error)
            ? "This poster no longer exists. Remove it to continue."
            : "Availability could not be checked. Please try again.",
        );
      }
    }),
  );
}

export function CartPersistenceSync() {
  const dispatch = useDispatch<AppDispatch>();
  const userId = useSelector((state: RootState) => state.auth.user?.id ?? null);
  const hasHydrated = useSelector((state: RootState) => state.cart.hasHydrated);
  const revision = useSelector((state: RootState) => state.cart.revision);
  const isDirty = useSelector((state: RootState) => state.cart.isDirty);
  const [readyState, setReadyState] = useState<{
    userId: string;
    generation: number;
  } | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const readyUserRef = useRef<string | null>(null);
  const bootstrapGeneration = useRef(0);
  const saveInFlight = useRef(false);
  const savePending = useRef(false);

  useEffect(() => {
    const retrySync = () => setRetryToken((current) => current + 1);
    window.addEventListener("focus", retrySync);
    window.addEventListener("online", retrySync);
    return () => {
      window.removeEventListener("focus", retrySync);
      window.removeEventListener("online", retrySync);
    };
  }, []);

  useEffect(() => {
    if (!hasHydrated) return;
    if (!userId) {
      readyUserRef.current = null;
      return;
    }
    if (readyUserRef.current === userId) return;

    const generation = ++bootstrapGeneration.current;
    let cancelled = false;
    readyUserRef.current = null;

    const markReady = () => {
      readyUserRef.current = userId;
      setReadyState({ userId, generation });
    };

    const bootstrap = async () => {
      const initialCart = store.getState().cart;
      const shouldMergeLocalCart =
        initialCart.ownerUserId === null ||
        initialCart.ownerUserId !== userId;

      if (initialCart.ownerUserId && initialCart.ownerUserId !== userId) {
        dispatch(
          hydrateCart({
            items: [],
            revision: initialCart.revision,
            isDirty: false,
            ownerUserId: null,
          }),
        );
      }

      try {
        const savedCart = await dispatch(
          cartApi.endpoints.getSavedCart.initiate(undefined, {
            subscribe: false,
            forceRefetch: true,
          }),
        ).unwrap();
        if (cancelled || generation !== bootstrapGeneration.current) return;

        const currentCart = store.getState().cart;
        if (currentCart.ownerUserId === userId && currentCart.isDirty) {
          markReady();
          return;
        }

        const localItems =
          shouldMergeLocalCart && currentCart.ownerUserId === null
            ? currentCart.items
            : currentCart.ownerUserId === userId
              ? currentCart.items
              : [];
        const restoredItems = await restoreSavedCartItems(
          savedCart.items,
          localItems,
          dispatch,
        );
        if (cancelled || generation !== bootstrapGeneration.current) return;

        const latestCart = store.getState().cart;
        if (latestCart.ownerUserId === userId && latestCart.isDirty) {
          markReady();
          return;
        }

        const latestLocalItems =
          shouldMergeLocalCart && latestCart.ownerUserId === null
            ? latestCart.items
            : latestCart.ownerUserId === userId
              ? latestCart.items
              : [];
        const items = shouldMergeLocalCart
          ? mergeGuestAndSavedCart(latestLocalItems, restoredItems)
          : restoredItems;
        const shouldPersistMergedCart =
          shouldMergeLocalCart && latestLocalItems.length > 0;

        dispatch(
          hydrateCart({
            items,
            revision: latestCart.revision,
            isDirty: shouldPersistMergedCart,
            ownerUserId: userId,
          }),
        );
        markReady();
      } catch (error) {
        if (cancelled || generation !== bootstrapGeneration.current) return;
        console.error("Could not load the signed-in customer's saved cart:", error);
        toast.error(
          "Your saved cart could not be loaded. Your current cart is still available on this device.",
        );
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [dispatch, hasHydrated, retryToken, userId]);

  useEffect(() => {
    if (
      !userId ||
      readyState?.userId !== userId ||
      readyState.generation !== bootstrapGeneration.current ||
      !isDirty
    ) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      if (saveInFlight.current) {
        savePending.current = true;
        return;
      }

      const currentState = store.getState();
      const snapshot = currentState.cart;
      if (
        currentState.auth.user?.id !== userId ||
        snapshot.ownerUserId !== userId ||
        !snapshot.isDirty
      ) {
        return;
      }

      let saved = false;
      saveInFlight.current = true;
      const save = async () => {
        try {
          if (snapshot.items.length === 0) {
            await dispatch(
              cartApi.endpoints.clearSavedCart.initiate(),
            ).unwrap();
          } else {
            await dispatch(
              cartApi.endpoints.saveCart.initiate({
                items: toSavedCartItems(snapshot.items),
              }),
            ).unwrap();
          }
          saved = true;

          const latestState = store.getState();
          if (
            latestState.auth.user?.id === userId &&
            latestState.cart.ownerUserId === userId
          ) {
            dispatch(markCartSynced(snapshot.revision));
          }
        } catch (error) {
          console.error("Could not sync cart to the customer's account:", error);
          toast.error(
            "Cart changes could not be synced to your account. They remain saved on this device.",
          );
        } finally {
          saveInFlight.current = false;
          const latestCart = store.getState().cart;
          const activeUserId = store.getState().auth.user?.id;
          if (
            (savePending.current || (saved && latestCart.isDirty)) &&
            activeUserId &&
            latestCart.ownerUserId === activeUserId
          ) {
            savePending.current = false;
            setRetryToken((current) => current + 1);
          }
        }
      };

      void save();
    }, 400);

    return () => window.clearTimeout(timeoutId);
  }, [dispatch, isDirty, readyState, retryToken, revision, userId]);

  return null;
}

