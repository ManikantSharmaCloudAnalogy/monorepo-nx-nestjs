import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export const adminApi = createApi({
  reducerPath: "adminApi",
  baseQuery: baseQueryWithReauth,
  endpoints: (builder) => ({
    getDashboardStats: builder.query<{ totalUsers: number; totalOrders: number }, void>({
      query: () => "/admin/dashboard",
    }),
  }),
});

export const { useGetDashboardStatsQuery } = adminApi;
