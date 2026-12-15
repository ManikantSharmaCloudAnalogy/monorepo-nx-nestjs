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
import type { CartItem, CartState } from "@/types/header-types";
import {
  getCartAvailabilityIssue,
  isInventoryNotFoundError,
} from "@/features/cart/cart-availability";
import {
  mergeAccountCarts,
  mergeGuestAndSavedCart,
  clearGuestCartFromStorage,
  readAccountCart,
  readGuestCart,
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

const getLocalCartSources = (
  cart: CartState,
  userId: string,
  accountCart: ReturnType<typeof readAccountCart>,
) => ({
  accountCart:
    cart.ownerUserId === userId
      ? cart
      : accountCart ?? {
          items: [],
          revision: 0,
          isDirty: false,
          removedPosterIds: [],
          clearServerCart: false,
        },
  guestItems: cart.ownerUserId === null ? cart.items : [],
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
  const bootstrapNeedsRetry = useRef(false);

  useEffect(() => {
    const retrySync = () => {
      const cart = store.getState().cart;
      const hasUncheckedAvailability = cart.items.some((item) =>
        item.availabilityIssue?.startsWith(
          "Availability could not be checked.",
        ),
      );
      if (bootstrapNeedsRetry.current || hasUncheckedAvailability) {
        readyUserRef.current = null;
      }
      if (cart.isDirty || bootstrapNeedsRetry.current || hasUncheckedAvailability) {
        setRetryToken((current) => current + 1);
      }
    };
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
      const currentCart = store.getState().cart;
      if (currentCart.ownerUserId !== null) {
        const guestCart = readGuestCart();
        dispatch(
          hydrateCart({
            items: guestCart?.items ?? [],
            revision: guestCart?.revision ?? currentCart.revision,
            isDirty: false,
            ownerUserId: null,
            removedPosterIds: guestCart?.removedPosterIds ?? [],
            clearServerCart: false,
          }),
        );
      }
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
      const accountCartCache = readAccountCart(userId);

      if (initialCart.ownerUserId && initialCart.ownerUserId !== userId) {
        dispatch(
          hydrateCart({
            items: accountCartCache?.items ?? [],
            revision: accountCartCache?.revision ?? initialCart.revision,
            isDirty: accountCartCache?.isDirty ?? false,
            ownerUserId: userId,
            removedPosterIds: accountCartCache?.removedPosterIds ?? [],
            clearServerCart: accountCartCache?.clearServerCart ?? false,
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
        const sources = getLocalCartSources(
          currentCart,
          userId,
          accountCartCache,
        );
        const serverPosterIds = new Set(
          savedCart.items.map((item) => item.posterId.toLowerCase()),
        );
        const localItemsToRefresh = [
          ...(sources.accountCart.isDirty ? sources.accountCart.items : []),
          ...sources.guestItems,
        ].filter((item) => {
          const posterId = (item.posterId ?? item.id).toLowerCase();
          return !serverPosterIds.has(posterId);
        });
        const localItemsByPosterId = new Map<string, SavedCartItem>();
        for (const item of localItemsToRefresh) {
          const posterId = (item.posterId ?? item.id).toLowerCase();
          const previous = localItemsByPosterId.get(posterId);
          localItemsByPosterId.set(posterId, {
            posterId,
            quantity: Math.max(previous?.quantity ?? 0, item.quantity),
          });
        }
        const restoredItems = await restoreSavedCartItems(
          [
            ...savedCart.items,
            ...localItemsByPosterId.values(),
          ],
          [...sources.accountCart.items, ...sources.guestItems],
          dispatch,
        );
        if (cancelled || generation !== bootstrapGeneration.current) return;
        bootstrapNeedsRetry.current = restoredItems.some((item) =>
          item.availabilityIssue?.startsWith(
            "Availability could not be checked.",
          ),
        );

        const latestCart = store.getState().cart;
        const latestSources = getLocalCartSources(
          latestCart,
          userId,
          accountCartCache,
        );
        const mergedAccountItems = latestSources.accountCart.isDirty
          ? mergeAccountCarts(
              latestSources.accountCart.items,
              restoredItems,
              latestSources.accountCart.removedPosterIds,
              latestSources.accountCart.clearServerCart,
            )
          : restoredItems;
        const items = latestSources.guestItems.length
          ? mergeGuestAndSavedCart(
              latestSources.guestItems,
              mergedAccountItems,
            )
          : mergedAccountItems;
        const shouldPersistMergedCart =
          latestSources.accountCart.isDirty ||
          latestSources.guestItems.length > 0;

        dispatch(
          hydrateCart({
            items,
            revision: latestCart.revision,
            isDirty: shouldPersistMergedCart,
            ownerUserId: userId,
            removedPosterIds: latestSources.accountCart.isDirty
              ? latestSources.accountCart.removedPosterIds
              : [],
            clearServerCart:
              latestSources.accountCart.isDirty &&
              latestSources.accountCart.clearServerCart,
          }),
        );
        clearGuestCartFromStorage();
        markReady();
      } catch (error) {
        if (cancelled || generation !== bootstrapGeneration.current) return;
        bootstrapNeedsRetry.current = true;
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

