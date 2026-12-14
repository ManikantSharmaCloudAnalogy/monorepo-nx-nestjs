import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export interface SavedCartItem {
  posterId: string;
  quantity: number;
}

export interface SavedCart {
  items: SavedCartItem[];
  lastActivityAt: string | null;
}

export interface CartReminderPreference {
  enabled: boolean;
}

export const cartApi = createApi({
  reducerPath: "cartApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Cart", "CartReminderPreference"],
  endpoints: (builder) => ({
    getSavedCart: builder.query<SavedCart, void>({
      query: () => "/cart",
      providesTags: ["Cart"],
      keepUnusedDataFor: 0,
    }),
    saveCart: builder.mutation<SavedCart, { items: SavedCartItem[] }>({
      query: (body) => ({
        url: "/cart",
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Cart"],
    }),
    clearSavedCart: builder.mutation<{ removed: boolean }, void>({
      query: () => ({
        url: "/cart",
        method: "DELETE",
      }),
      invalidatesTags: ["Cart"],
    }),
    getCartReminderPreference: builder.query<CartReminderPreference, void>({
      query: () => "/cart/reminder-preference",
      providesTags: ["CartReminderPreference"],
    }),
    updateCartReminderPreference: builder.mutation<
      CartReminderPreference,
      CartReminderPreference
    >({
      query: (body) => ({
        url: "/cart/reminder-preference",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["CartReminderPreference"],
    }),
  }),
});

export const {
  useGetSavedCartQuery,
  useSaveCartMutation,
  useClearSavedCartMutation,
  useGetCartReminderPreferenceQuery,
  useUpdateCartReminderPreferenceMutation,
} = cartApi;
