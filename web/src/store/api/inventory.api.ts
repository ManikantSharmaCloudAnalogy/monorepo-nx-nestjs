import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export interface InventoryImage {
  url: string;
  public_id: string;
  originalFilename?: string;
  format?: string;
  width?: number;
  height?: number;
}

export interface InventoryItem {
  _id?: string;
  id?: string;
  title: string;
  description?: string;
  price: number;
  stock: number;
  category?: string;
  material?: string;
  dimensions?: string;
  tags?: string[];
  isAvailable?: boolean;
  isPublished?: boolean;
  images: InventoryImage[];
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryFilter {
  isAvailable?: boolean;
  category?: string;
  tags?: string[] | string;
  title?: string;
  search?: string;
  dimensions?: string;
  material?: string;
  minPrice?: number;
  maxPrice?: number;
  minStock?: number;
  maxStock?: number;
  sortBy?: "price" | "stock" | "createdAt";
  sortOrder?: "asc" | "desc";
}

export interface InventoryPagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface InventoryFilterResponse {
  categories: string[];
  materials: string[];
  dimensions: string[];
}

export interface GetAllInventoryResponse {
  poster: InventoryItem[];
  pagination: InventoryPagination;
  filter: InventoryFilter;
}

export interface GetAllInventoryParams {
  page?: number;
  limit?: number;
  filters?: InventoryFilter;
}

export interface CreateInventoryItemInput {
  title: string;
  description?: string;
  price: number;
  stock: number;
  category?: string;
  material?: string;
  dimensions?: string;
  tags?: string[];
  isAvailable?: boolean;
  images: File[];
}

export interface UpdateInventoryItemInput {
  id: string;
  title?: string;
  description?: string;
  price?: number;
  stock?: number;
  category?: string;
  material?: string;
  dimensions?: string;
  tags?: string[];
  isAvailable?: boolean;
  imagesToDelete?: string[];
  imageAction?: "append" | "replace";
  images?: File[];
}

const toQueryParams = (params: Record<string, unknown> = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        !(Array.isArray(value) && value.length === 0),
    ),
  );

const buildInventoryFormData = (payload: object) => {
  const formData = new FormData();

  Object.entries(payload as Record<string, unknown>).forEach(([key, value]) => {
    if (value === undefined || value === null) return;

    if (key === "images" && Array.isArray(value)) {
      value.forEach((image) => {
        if (image instanceof File) {
          formData.append("images", image);
        }
      });
      return;
    }

    if (Array.isArray(value)) {
      value.forEach((item) => {
        formData.append(key, String(item));
      });
      return;
    }

    formData.append(key, String(value));
  });

  return formData;
};

export const inventoryApi = createApi({
  reducerPath: "inventoryApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Inventory"],
  endpoints: (builder) => ({
    createInventoryItem: builder.mutation<InventoryItem, CreateInventoryItemInput>({
      query: (payload) => ({
        url: "/inventory",
        method: "POST",
        body: buildInventoryFormData(payload),
      }),
      invalidatesTags: ["Inventory"],
    }),

    getAllInventory: builder.query<GetAllInventoryResponse, GetAllInventoryParams>({
      query: ({ page = 1, limit = 10, filters = {} }) => ({
        url: "/inventory",
        params: toQueryParams({
          page,
          limit,
          ...filters,
        }),
      }),
      providesTags: ["Inventory"],
    }),

    getInventoryItemById: builder.query<InventoryItem, string>({
      query: (id) => `/inventory/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Inventory", id }],
    }),

    searchInventory: builder.query<InventoryItem[], string>({
      query: (searchTerm) => ({
        url: "/inventory/search",
        params: {
          q: searchTerm,
          limit: 20,
        },
      }),
    }),

    updateInventoryItem: builder.mutation<InventoryItem, UpdateInventoryItemInput>({
      query: ({ id, images, imagesToDelete, ...payload }) => ({
        url: `/inventory/${id}`,
        method: "PUT",
        body: buildInventoryFormData({
          ...payload,
          images,
          imagesToDelete,
        }),
      }),
      invalidatesTags: ["Inventory"],
    }),

    deleteInventoryItem: builder.mutation<void, string>({
      query: (id) => ({
        url: `/inventory/${id}/hard`,
        method: "DELETE",
      }),
      invalidatesTags: ["Inventory"],
    }),

    getInventoryFilters: builder.query<InventoryFilterResponse, void>({
      query: () => "/inventory/category/list",
      providesTags: ["Inventory"],
    }),
  }),
});

export const {
  useCreateInventoryItemMutation,
  useGetAllInventoryQuery,
  useGetInventoryItemByIdQuery,
  useSearchInventoryQuery,
  useUpdateInventoryItemMutation,
  useDeleteInventoryItemMutation,
  useGetInventoryFiltersQuery,
} = inventoryApi;
