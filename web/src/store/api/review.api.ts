import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export interface Review {
  _id?: string;
  posterId: string;
  userId?: string | { _id?: string; name?: string; email?: string } | null;
  rating: number;
  comment?: string;
  images?: { url: string; public_id: string; format?: string }[];
  createdAt?: string;
  updatedAt?: string;
}

export interface GetProductReviewsParams {
  posterId: string;
  page?: number;
  limit?: number;
  sort?: "newest" | "highest" | "lowest";
  rating?: number;
  hasImage?: boolean;
}

export interface GetProductReviewsResponse {
  reviews: Review[];
  pagination: {
    CurrentPage: number;
    limit: number;
    totalReviews: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
  stats: {
    averagerating: number;
    totalReviews: number;
    ratingDistribution: Record<number, number>;
  };
}

export interface CreateReviewParams {
  posterId: string;
  rating: number;
  comment?: string;
  images?: File[];
}

export interface UpdateReviewParams {
  reviewId: string;
  posterId: string;
  rating: number;
  comment?: string;
}

export interface DeleteReviewParams {
  reviewId: string;
  posterId: string;
}

export const reviewApi = createApi({
  reducerPath: "reviewApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Reviews"],
  endpoints: (builder) => ({
    getMyReview: builder.query<Review | null, string>({
      query: (posterId) => `/reviews/${posterId}/mine`,
      providesTags: (_result, _error, posterId) => [
        { type: "Reviews", id: posterId },
      ],
    }),

    getProductReviews: builder.query<
      GetProductReviewsResponse,
      GetProductReviewsParams
    >({
      query: ({
        posterId,
        page = 1,
        limit = 10,
        sort = "newest",
        rating,
        hasImage,
      }) => {
        const params = new URLSearchParams();
        params.append("page", page.toString());
        params.append("limit", limit.toString());
        params.append("sort", sort);
        if (rating) params.append("rating", rating.toString());
        if (hasImage) params.append("hasImage", "true");

        return {
          url: `/reviews/${posterId}?${params.toString()}`,
          method: "GET",
        };
      },
      providesTags: (_result, _error, { posterId }) => [
        { type: "Reviews", id: posterId },
      ],
    }),

    createReview: builder.mutation<Review, CreateReviewParams>({
      query: ({ posterId, rating, comment, images }) => {
        const formData = new FormData();
        formData.append("rating", rating.toString());
        if (comment) formData.append("comment", comment);
        if (images) {
          images.forEach((image) => {
            formData.append("images", image);
          });
        }

        return {
          url: `/reviews/${posterId}`,
          method: "POST",
          body: formData,
        };
      },
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "Reviews", id: posterId },
      ],
    }),

    updateReview: builder.mutation<Review, UpdateReviewParams>({
      query: ({ reviewId, rating, comment }) => {
        const formData = new FormData();
        formData.append("rating", rating.toString());
        if (comment !== undefined) formData.append("comment", comment);

        return {
          url: `/reviews/${reviewId}`,
          method: "PUT",
          body: formData,
        };
      },
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "Reviews", id: posterId },
      ],
    }),

    deleteReview: builder.mutation<{ success: boolean }, DeleteReviewParams>({
      query: ({ reviewId }) => ({
        url: `/reviews/${reviewId}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "Reviews", id: posterId },
      ],
    }),
  }),
});

export const {
  useGetMyReviewQuery,
  useGetProductReviewsQuery,
  useCreateReviewMutation,
  useUpdateReviewMutation,
  useDeleteReviewMutation,
} = reviewApi;
