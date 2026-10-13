import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth, resetRefreshState } from "./base.query";

export const authApi = createApi({
  reducerPath: "authApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["User"],
  endpoints: (builder) => ({
    loginWithGoogle: builder.mutation<unknown, string>({
      query: (idToken) => ({
        url: "/auth/google/login",
        method: "POST",
        body: { idToken },
      }),
      invalidatesTags: ["User"],
      async onQueryStarted(_, { queryFulfilled }) {
        try {
          await queryFulfilled;
          resetRefreshState();
        } catch {
          // Login failed; keep the current refresh state.
        }
      },
    }),
    refreshToken: builder.mutation<unknown, void>({
      query: () => ({
        url: "/auth/google/refresh",
        method: "POST",
      }),
    }),
    logout: builder.mutation<unknown, void>({
      query: () => ({
        url: "/auth/google/logout",
        method: "POST",
      }),
      invalidatesTags: ["User"],
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch({ type: "auth/clearAuth" });
        } catch (error) {
          console.error("Logout failed:", error);
        } finally {
          resetRefreshState();
        }
      },
    }),
    getCurrentUser: builder.query<unknown, void>({
      query: () => "/auth/google/me",
      providesTags: ["User"],
    }),
  }),
});

export const {
  useLoginWithGoogleMutation,
  useRefreshTokenMutation,
  useLogoutMutation,
  useGetCurrentUserQuery,
} = authApi;
