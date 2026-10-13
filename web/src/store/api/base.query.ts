import {
	type BaseQueryFn,
	type FetchArgs,
	type FetchBaseQueryError,
	fetchBaseQuery,
} from "@reduxjs/toolkit/query";
import { clearAuth } from "../slices/auth.slice";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export const baseQuery = fetchBaseQuery({
	baseUrl: API_BASE_URL,
	credentials: "include",
	prepareHeaders: (headers) => headers,
});

let refreshPromise: Promise<boolean> | null = null;
let refreshFailed = false;

export const resetRefreshState = () => {
	refreshPromise = null;
	refreshFailed = false;
};

export const baseQueryWithReauth: BaseQueryFn<
	string | FetchArgs,
	unknown,
	FetchBaseQueryError
> = async (args, api, extraOptions) => {
	let result = await baseQuery(args, api, extraOptions);

	if (result.error?.status === 401) {
		if (refreshFailed) {
			api.dispatch(clearAuth());
			return result;
		}

		if (!refreshPromise) {
			refreshPromise = (async () => {
				try {
					const refreshResult = await baseQuery(
						{ url: "/auth/google/refresh", method: "POST" },
						api,
						extraOptions,
					);

					if (refreshResult.error || !refreshResult.data) {
						refreshFailed = true;
						api.dispatch(clearAuth());
						return false;
					}

					refreshFailed = false;
					return true;
				} catch {
					refreshFailed = true;
					api.dispatch(clearAuth());
					return false;
				}
			})().finally(() => {
				setTimeout(() => {
					refreshPromise = null;
				}, 100);
			});
		}

		try {
			const refreshSucceeded = await refreshPromise;
			if (refreshSucceeded) {
				result = await baseQuery(args, api, extraOptions);
			}
		} catch {
			return result;
		}
	}

	if (result.error?.status === 403) {
		return result;
	}

	const responseData = result.data;
	if (
		responseData &&
		typeof responseData === "object" &&
		"success" in responseData &&
		responseData.success === true &&
		"data" in responseData
	) {
		return { ...result, data: responseData.data };
	}

	return result;
};
 