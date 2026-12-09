import {
	type BaseQueryFn,
	type FetchArgs,
	type FetchBaseQueryError,
	fetchBaseQuery,
} from "@reduxjs/toolkit/query";

const API_BASE_URL = "/api";

const getAccessToken = (response: unknown): string | null => {
	if (!response || typeof response !== "object") return null;

	const payload = "data" in response ? response.data : response;
	if (
		!payload ||
		typeof payload !== "object" ||
		!("accessToken" in payload) ||
		typeof payload.accessToken !== "string"
	) {
		return null;
	}

	return payload.accessToken;
};

export const baseQuery = fetchBaseQuery({
	baseUrl: API_BASE_URL,
	credentials: "include",
	prepareHeaders: (headers, { getState }) => {
		const state = getState();
		if (state && typeof state === "object" && "auth" in state) {
			const auth = state.auth;
			if (
				auth &&
				typeof auth === "object" &&
				"accessToken" in auth &&
				typeof auth.accessToken === "string"
			) {
				headers.set("authorization", `Bearer ${auth.accessToken}`);
			}
		}
		return headers;
	},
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
	const requestUrl = typeof args === "string" ? args : args.url;
	const isGuestOrderTrackingRequest = /^\/orders\/guest-tracking(?:\/|$)/.test(
		requestUrl,
	);

	if (result.error?.status === 401 && !isGuestOrderTrackingRequest) {
		if (refreshFailed) {
			api.dispatch({ type: "auth/clearAuth" });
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

					const accessToken = getAccessToken(refreshResult.data);
					if (refreshResult.error || !accessToken) {
						refreshFailed = true;
						api.dispatch({ type: "auth/clearAuth" });
						return false;
					}

					api.dispatch({ type: "auth/setAccessToken", payload: accessToken });
					refreshFailed = false;
					return true;
				} catch {
					refreshFailed = true;
					api.dispatch({ type: "auth/clearAuth" });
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
 