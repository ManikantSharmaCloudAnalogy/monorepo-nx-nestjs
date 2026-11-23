import { authApi } from "./auth.api";

export interface SavedDeliveryAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export interface SavedDeliveryAddressesResponse {
  addresses: SavedDeliveryAddress[];
  defaultAddressId: string | null;
}

export interface SaveDeliveryAddressInput {
  label: string;
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  makeDefault?: boolean;
}

export interface SavedDeliveryAddressMutationResponse {
  address: SavedDeliveryAddress;
  defaultAddressId: string | null;
}

export interface RemoveDeliveryAddressResponse {
  removedAddressId: string;
  defaultAddressId: string | null;
}

export const addressApi = authApi.injectEndpoints({
  endpoints: (builder) => ({
    getSavedDeliveryAddresses: builder.query<
      SavedDeliveryAddressesResponse,
      string
    >({
      query: () => "/users/me/addresses",
      providesTags: (_result, _error, userId) => [
        { type: "Address", id: `LIST-${userId}` },
      ],
    }),

    addSavedDeliveryAddress: builder.mutation<
      SavedDeliveryAddressMutationResponse,
      SaveDeliveryAddressInput
    >({
      query: (body) => ({
        url: "/users/me/addresses",
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, error) =>
        error ? [] : ["Address"],
    }),

    updateSavedDeliveryAddress: builder.mutation<
      SavedDeliveryAddressMutationResponse,
      { addressId: string; body: SaveDeliveryAddressInput }
    >({
      query: ({ addressId, body }) => ({
        url: `/users/me/addresses/${encodeURIComponent(addressId)}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, error) =>
        error ? [] : ["Address"],
    }),

    setDefaultDeliveryAddress: builder.mutation<
      SavedDeliveryAddressMutationResponse,
      string
    >({
      query: (addressId) => ({
        url: `/users/me/addresses/${encodeURIComponent(addressId)}/default`,
        method: "PATCH",
      }),
      invalidatesTags: (_result, error) =>
        error ? [] : ["Address"],
    }),

    removeSavedDeliveryAddress: builder.mutation<
      RemoveDeliveryAddressResponse,
      string
    >({
      query: (addressId) => ({
        url: `/users/me/addresses/${encodeURIComponent(addressId)}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, error) =>
        error ? [] : ["Address"],
    }),
  }),
});

export const {
  useGetSavedDeliveryAddressesQuery,
  useAddSavedDeliveryAddressMutation,
  useUpdateSavedDeliveryAddressMutation,
  useSetDefaultDeliveryAddressMutation,
  useRemoveSavedDeliveryAddressMutation,
} = addressApi;
//test