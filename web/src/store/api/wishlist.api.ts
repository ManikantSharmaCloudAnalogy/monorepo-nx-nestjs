import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";
import type { InventoryItem } from "./inventory.api";

export type WishlistStatus =
  | "AVAILABLE"
  | "OUT_OF_STOCK"
  | "UNAVAILABLE"
  | "DELETED";

export type WishlistPoster = InventoryItem & {
  isPublished?: boolean;
  imageUrl?: string;
};

export interface WishlistEntry {
  id: string;
  posterId: string;
  savedAt?: string;
  poster: WishlistPoster | null;
  status: WishlistStatus;
}

export interface WishlistResponse {
  items: WishlistEntry[];
}

export interface WishlistMutationInput {
  userId: string;
  posterId: string;
}

export const wishlistApi = createApi({
  reducerPath: "wishlistApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Wishlist"],
  endpoints: (builder) => ({
    getWishlist: builder.query<WishlistResponse, string>({
      query: () => "/wishlist",
      providesTags: (_result, _error, userId) => [
        { type: "Wishlist", id: userId },
      ],
      keepUnusedDataFor: 0,
    }),

    addWishlistItem: builder.mutation<
      { id: string; posterId: string; savedAt?: string },
      WishlistMutationInput
    >({
      query: ({ posterId }) => ({
        url: `/wishlist/${encodeURIComponent(posterId)}`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: "Wishlist", id: userId },
      ],
    }),

    removeWishlistItem: builder.mutation<
      { posterId: string; removed: boolean },
      WishlistMutationInput
    >({
      query: ({ posterId }) => ({
        url: `/wishlist/${encodeURIComponent(posterId)}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: "Wishlist", id: userId },
      ],
    }),
  }),
});

export const {
  useGetWishlistQuery,
  useAddWishlistItemMutation,
  useRemoveWishlistItemMutation,
} = wishlistApi;
