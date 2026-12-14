import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";
import type { InventoryItem } from "./inventory.api";

export type CollectionPosterStatus =
  | "AVAILABLE"
  | "OUT_OF_STOCK"
  | "UNAVAILABLE"
  | "DELETED";

export type CollectionPoster = InventoryItem & { imageUrl?: string };

export interface PosterCollectionSummary {
  id: string;
  name: string;
  itemCount: number;
  sharingEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CollectionPosterEntry {
  posterId: string;
  poster: CollectionPoster | null;
  status: CollectionPosterStatus;
}

export interface PosterCollectionDetails {
  id: string;
  name: string;
  sharingEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;
  items: CollectionPosterEntry[];
}

export interface SharedPosterCollection {
  name: string;
  items: CollectionPosterEntry[];
}

export const collectionApi = createApi({
  reducerPath: "collectionApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Collection", "Collections", "SharedCollection"],
  endpoints: (builder) => ({
    getCollections: builder.query<
      { items: PosterCollectionSummary[] },
      string
    >({
      query: () => "/collections",
      providesTags: (result) => [
        { type: "Collections", id: "LIST" },
        ...(result?.items.map((item) => ({
          type: "Collection" as const,
          id: item.id,
        })) ?? []),
      ],
      keepUnusedDataFor: 0,
    }),

    getCollection: builder.query<PosterCollectionDetails, string>({
      query: (id) => `/collections/${encodeURIComponent(id)}`,
      providesTags: (_result, _error, id) => [{ type: "Collection", id }],
    }),

    getSharedCollection: builder.query<SharedPosterCollection, string>({
      query: (token) =>
        `/collections/shared/${encodeURIComponent(token)}`,
      providesTags: (_result, _error, token) => [
        { type: "SharedCollection", id: token },
      ],
    }),

    createCollection: builder.mutation<
      PosterCollectionSummary,
      { name: string }
    >({
      query: (body) => ({
        url: "/collections",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Collections", id: "LIST" }],
    }),

    renameCollection: builder.mutation<
      PosterCollectionSummary,
      { id: string; name: string }
    >({
      query: ({ id, name }) => ({
        url: `/collections/${encodeURIComponent(id)}`,
        method: "PATCH",
        body: { name },
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Collection", id },
        { type: "Collections", id: "LIST" },
      ],
    }),

    deleteCollection: builder.mutation<{ id: string; deleted: boolean }, string>(
      {
        query: (id) => ({
          url: `/collections/${encodeURIComponent(id)}`,
          method: "DELETE",
        }),
        invalidatesTags: (_result, _error, id) => [
          { type: "Collection", id },
          { type: "Collections", id: "LIST" },
        ],
      },
    ),

    addPosterToCollection: builder.mutation<
      { posterId: string; added: boolean },
      { collectionId: string; posterId: string }
    >({
      query: ({ collectionId, posterId }) => ({
        url: `/collections/${encodeURIComponent(collectionId)}/items`,
        method: "POST",
        body: { posterId },
      }),
      invalidatesTags: (_result, _error, { collectionId }) => [
        { type: "Collection", id: collectionId },
        { type: "Collections", id: "LIST" },
      ],
    }),

    removePosterFromCollection: builder.mutation<
      { posterId: string; removed: boolean },
      { collectionId: string; posterId: string }
    >({
      query: ({ collectionId, posterId }) => ({
        url: `/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(posterId)}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { collectionId }) => [
        { type: "Collection", id: collectionId },
        { type: "Collections", id: "LIST" },
      ],
    }),

    enableCollectionSharing: builder.mutation<
      { shareToken: string; shareCode: string },
      string
    >({
      query: (id) => ({
        url: `/collections/${encodeURIComponent(id)}/share`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Collection", id },
        { type: "Collections", id: "LIST" },
      ],
    }),

    disableCollectionSharing: builder.mutation<
      { sharingEnabled: boolean },
      string
    >({
      query: (id) => ({
        url: `/collections/${encodeURIComponent(id)}/share`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Collection", id },
        { type: "Collections", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useGetCollectionsQuery,
  useGetCollectionQuery,
  useGetSharedCollectionQuery,
  useCreateCollectionMutation,
  useRenameCollectionMutation,
  useDeleteCollectionMutation,
  useAddPosterToCollectionMutation,
  useRemovePosterFromCollectionMutation,
  useEnableCollectionSharingMutation,
  useDisableCollectionSharingMutation,
} = collectionApi;
