import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { authApi } from "../api/auth.api";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type AuthInitialState = {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
};

type ApiResponse<T> = {
  data: T;
};

type LoginResponse = {
  user: AuthUser;
  accessToken: string;
};

const initialState: AuthInitialState = {
  user: null,
  accessToken: null,
  isAuthenticated: false,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setCredentials: (
      state,
      action: PayloadAction<{ user: AuthUser; accessToken: string }>,
    ) => {
      state.user = action.payload.user;
      state.accessToken = action.payload.accessToken;
      state.isAuthenticated = true;
    },
    clearAuth: (state) => {
      state.user = null;
      state.accessToken = null;
      state.isAuthenticated = false;
    },
  },
  extraReducers: (builder) => {
    builder.addMatcher(
      authApi.endpoints.loginWithGoogle.matchFulfilled,
      (state, action) => {
        const userData = (action.payload as ApiResponse<LoginResponse>).data;
        state.user = userData.user;
        state.accessToken = userData.accessToken;
        state.isAuthenticated = true;
      },
    );

    builder.addMatcher(
      authApi.endpoints.logout.matchFulfilled,
      (state) => {
        state.user = null;
        state.accessToken = null;
        state.isAuthenticated = false;
      },
    );

    builder.addMatcher(
      authApi.endpoints.refreshToken.matchFulfilled,
      (state, action) => {
        const refreshData = (
          action.payload as ApiResponse<{ accessToken: string }>
        ).data;
        state.accessToken = refreshData.accessToken;
      },
    );

    builder.addMatcher(
      authApi.endpoints.getCurrentUser.matchFulfilled,
      (state, action) => {
        state.user = (action.payload as ApiResponse<AuthUser>).data;
        state.isAuthenticated = true;
      },
    );

    builder.addMatcher(
      authApi.endpoints.getCurrentUser.matchRejected,
      (state) => {
        state.user = null;
        state.accessToken = null;
        state.isAuthenticated = false;
      },
    );
  },
});

export const { setCredentials, clearAuth } = authSlice.actions;
export default authSlice.reducer;
