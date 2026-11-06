import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth, resetRefreshState } from "./base.query";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type GoogleLoginResponse = {
  user: AuthUser;
  accessToken: string;
};

export type RefreshTokenResponse = {
  accessToken: string;
};

export const authApi = createApi({
  reducerPath: "authApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["User"],
  endpoints: (builder) => ({
    loginWithGoogle: builder.mutation<GoogleLoginResponse, string>({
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
    registerWithEmail: builder.mutation<
      GoogleLoginResponse,
      { name: string; email: string; password: string }
    >({
      query: (body) => ({
        url: "/auth/email/register",
        method: "POST",
        body,
      }),
      invalidatesTags: ["User"],
      async onQueryStarted(_, { queryFulfilled }) {
        try {
          await queryFulfilled;
          resetRefreshState();
        } catch {
          // Registration failed; keep the current refresh state.
        }
      },
    }),
    loginWithEmail: builder.mutation<
      GoogleLoginResponse,
      { email: string; password: string }
    >({
      query: (body) => ({
        url: "/auth/email/login",
        method: "POST",
        body,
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
    refreshToken: builder.mutation<RefreshTokenResponse, void>({
      query: () => ({
        url: "/auth/google/refresh",
        method: "POST",
      }),
    }),
    logout: builder.mutation<{ message: string }, void>({
      query: () => ({
        url: "/auth/google/logout",
        method: "POST",
      }),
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
    getCurrentUser: builder.query<AuthUser, void>({
      query: () => "/auth/google/me",
      providesTags: ["User"],
    }),
  }),
});

export const {
  useLoginWithGoogleMutation,
  useRegisterWithEmailMutation,
  useLoginWithEmailMutation,
  useRefreshTokenMutation,
  useLogoutMutation,
  useGetCurrentUserQuery,
} = authApi;
