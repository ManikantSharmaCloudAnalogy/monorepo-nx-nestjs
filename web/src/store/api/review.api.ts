import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export interface Review {
  _id?: string;
  posterId: string;
  userId?: string;
  rating: number;
  comment?: string;
  images?: string[];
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
    page: number;
    limit: number;
    total: number;
    pages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export interface CreateReviewParams {
  posterId: string;
  rating: number;
  comment?: string;
  images?: File[];
}

export const reviewApi = createApi({
  reducerPath: "reviewApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Reviews"],
  endpoints: (builder) => ({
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
  }),
});

export const {
  useGetProductReviewsQuery,
  useCreateReviewMutation,
} = reviewApi;
