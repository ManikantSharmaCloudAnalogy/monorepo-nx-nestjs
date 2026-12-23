import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export interface PosterQuestionAnswer {
  text: string;
  answeredAt: string;
}

export interface PosterQuestion {
  id: string;
  posterId: string;
  question: string;
  answer: PosterQuestionAnswer | null;
  askedBy?: string;
  ownerId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PosterQuestionListResponse {
  questions: PosterQuestion[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminPosterQuestion extends PosterQuestion {
  posterTitle: string;
  isVisible: boolean;
  askedByEmail: string | null;
}

export interface AdminPosterQuestionListResponse {
  questions: AdminPosterQuestion[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const posterQuestionApi = createApi({
  reducerPath: "posterQuestionApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["PosterQuestions"],
  endpoints: (builder) => ({
    getAdminPosterQuestions: builder.query<
      AdminPosterQuestionListResponse,
      { page?: number; limit?: number }
    >({
      query: ({ page = 1, limit = 20 }) =>
        `/poster-questions/admin?page=${page}&limit=${limit}`,
      providesTags: (result) =>
        result
          ? [
              ...result.questions.map(({ id }) => ({
                type: "PosterQuestions" as const,
                id,
              })),
              { type: "PosterQuestions", id: "ADMIN" },
            ]
          : [{ type: "PosterQuestions", id: "ADMIN" }],
    }),

    getPosterQuestions: builder.query<
      PosterQuestionListResponse,
      { posterId: string; page?: number; limit?: number }
    >({
      query: ({ posterId, page = 1, limit = 10 }) =>
        `/poster-questions/poster/${posterId}?page=${page}&limit=${limit}`,
      providesTags: (_result, _error, { posterId }) => [
        { type: "PosterQuestions", id: posterId },
      ],
    }),

    createPosterQuestion: builder.mutation<
      PosterQuestion,
      { posterId: string; question: string }
    >({
      query: ({ posterId, question }) => ({
        url: `/poster-questions/poster/${posterId}`,
        method: "POST",
        body: { question },
      }),
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "PosterQuestions", id: posterId },
        { type: "PosterQuestions", id: "ADMIN" },
      ],
    }),

    updatePosterQuestion: builder.mutation<
      PosterQuestion,
      { questionId: string; posterId: string; question: string }
    >({
      query: ({ questionId, question }) => ({
        url: `/poster-questions/${questionId}`,
        method: "PATCH",
        body: { question },
      }),
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "PosterQuestions", id: posterId },
        { type: "PosterQuestions", id: "ADMIN" },
      ],
    }),

    deletePosterQuestion: builder.mutation<
      { id: string; deleted: boolean },
      { questionId: string; posterId: string }
    >({
      query: ({ questionId }) => ({
        url: `/poster-questions/${questionId}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "PosterQuestions", id: posterId },
      ],
    }),

    upsertPosterQuestionAnswer: builder.mutation<
      { id: string; answer: PosterQuestionAnswer; updatedAt: string },
      { questionId: string; posterId: string; text: string }
    >({
      query: ({ questionId, text }) => ({
        url: `/poster-questions/${questionId}/answer`,
        method: "POST",
        body: { text },
      }),
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "PosterQuestions", id: posterId },
        { type: "PosterQuestions", id: "ADMIN" },
      ],
    }),

    deletePosterQuestionAnswer: builder.mutation<
      { id: string; deleted: boolean },
      { questionId: string; posterId: string }
    >({
      query: ({ questionId }) => ({
        url: `/poster-questions/${questionId}/answer`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { posterId }) => [
        { type: "PosterQuestions", id: posterId },
        { type: "PosterQuestions", id: "ADMIN" },
      ],
    }),

    updatePosterQuestionVisibility: builder.mutation<
      { id: string; isVisible: boolean; updatedAt: string },
      { questionId: string; isVisible: boolean }
    >({
      query: ({ questionId, isVisible }) => ({
        url: `/poster-questions/${questionId}/visibility`,
        method: "PATCH",
        body: { isVisible },
      }),
      invalidatesTags: (_result, _error, { questionId }) => [
        { type: "PosterQuestions", id: "ADMIN" },
        { type: "PosterQuestions", id: questionId },
      ],
    }),
  }),
});

export const {
  useGetPosterQuestionsQuery,
  useGetAdminPosterQuestionsQuery,
  useCreatePosterQuestionMutation,
  useUpdatePosterQuestionMutation,
  useDeletePosterQuestionMutation,
  useUpsertPosterQuestionAnswerMutation,
  useDeletePosterQuestionAnswerMutation,
  useUpdatePosterQuestionVisibilityMutation,
} = posterQuestionApi;
