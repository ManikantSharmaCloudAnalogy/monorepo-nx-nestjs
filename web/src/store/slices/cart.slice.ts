import { CartItem, CartState } from "@/types/header-types";
import { createSlice, type PayloadAction } from "@reduxjs/toolkit";




const initialState: CartState = {
  items: [],
  totalItems: 0,
  subtotal: 0,
  hasHydrated: false,
  revision: 0,
  isDirty: false,
  ownerUserId: null,
};

const saveCartToStorage = (state: CartState) => {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem("cart", JSON.stringify(state));
  } catch (error) {
    console.error("Failed to save cart to localStorage:", error);
  }
};

const calculateTotals = (items: CartItem[]) => {
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );

  return { totalItems, subtotal };
};

const markCartChanged = (state: CartState) => {
  state.revision += 1;
  state.isDirty = true;
  saveCartToStorage(state);
};

const cartSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    hydrateCart: (
      state,
      action: PayloadAction<{
        items: CartItem[];
        revision?: number;
        isDirty?: boolean;
        ownerUserId?: string | null;
      }>,
    ) => {
      state.items = action.payload.items;
      const totals = calculateTotals(state.items);
      state.totalItems = totals.totalItems;
      state.subtotal = totals.subtotal;
      state.revision = action.payload.revision ?? state.revision;
      state.isDirty = action.payload.isDirty ?? false;
      state.ownerUserId = action.payload.ownerUserId ?? null;
      state.hasHydrated = true;
      saveCartToStorage(state);
    },
    markCartSynced: (state, action: PayloadAction<number>) => {
      if (state.revision !== action.payload) return;
      state.isDirty = false;
      saveCartToStorage(state);
    },
    syncCartItem: (
      state,
      action: PayloadAction<{
        posterId: string;
        title: string;
        price: number;
        stock: number;
        imageUrl?: string;
        dimensions?: string;
        material?: string;
        availabilityIssue?: string;
      }>,
    ) => {
      const item = state.items.find(
        (cartItem) => (cartItem.posterId ?? cartItem.id) === action.payload.posterId,
      );
      if (!item) return;

      Object.assign(item, action.payload);
      const totals = calculateTotals(state.items);
      state.totalItems = totals.totalItems;
      state.subtotal = totals.subtotal;
      saveCartToStorage(state);
    },
    setCartItemAvailabilityIssue: (
      state,
      action: PayloadAction<{ posterId: string; issue?: string }>,
    ) => {
      const item = state.items.find(
        (cartItem) =>
          (cartItem.posterId ?? cartItem.id) === action.payload.posterId,
      );
      if (!item || item.availabilityIssue === action.payload.issue) return;

      item.availabilityIssue = action.payload.issue;
      saveCartToStorage(state);
    },
    addToCart: (state, action: PayloadAction<CartItem>) => {
      const existingItem = state.items.find(
        (item) => item.posterId === action.payload.posterId,
      );

      if (existingItem) {
        if (
          existingItem.quantity + action.payload.quantity >
          existingItem.stock
        ) {
          existingItem.quantity = existingItem.stock;
        } else {
          existingItem.quantity += action.payload.quantity;
        }
      } else {
        state.items.push(action.payload);
      }

      const totals = calculateTotals(state.items);
      state.totalItems = totals.totalItems;
      state.subtotal = totals.subtotal;

      markCartChanged(state);
    },

    removeFromCart: (state, action: PayloadAction<string>) => {
      state.items = state.items.filter((item) => item.id !== action.payload);

      const totals = calculateTotals(state.items);
      state.totalItems = totals.totalItems;
      state.subtotal = totals.subtotal;

      markCartChanged(state);
    },

    updateQuantity: (
      state,
      action: PayloadAction<{ id: string; quantity: number }>,
    ) => {
      const existingItem = state.items.find(
        (item) => item.id === action.payload.id,
      );

      if (!existingItem) return;

      if (action.payload.quantity <= 0) {
        state.items = state.items.filter((item) => item.id !== action.payload.id);
      } else if (action.payload.quantity > existingItem.stock) {
        existingItem.quantity = existingItem.stock;
      } else {
        existingItem.quantity = action.payload.quantity;
      }

      const totals = calculateTotals(state.items);
      state.totalItems = totals.totalItems;
      state.subtotal = totals.subtotal;

      markCartChanged(state);
    },

    clearCart: (state) => {
      state.items = [];
      state.totalItems = 0;
      state.subtotal = 0;
      markCartChanged(state);
    },
  },
});

export const {
  hydrateCart,
  markCartSynced,
  syncCartItem,
  setCartItemAvailabilityIssue,
  addToCart,
  removeFromCart,
  updateQuantity,
  clearCart,
} =
  cartSlice.actions;

export default cartSlice.reducer;
