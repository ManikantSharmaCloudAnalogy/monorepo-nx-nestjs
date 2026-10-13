export type ParamValue = string | number | boolean | null | undefined;

export function buildQueryString(
	params: Record<string, ParamValue>,
	endpoint: string,
): string {
	const queryParams = new URLSearchParams();

	for (const [key, value] of Object.entries(params)) {
		if (value !== null && value !== undefined) {
			queryParams.append(key, String(value));
		}
	}

	const queryString = queryParams.toString();
	if (!queryString) {
		return endpoint;
	}

	const separator = endpoint.includes("?") ? "&" : "?";
	return `${endpoint}${separator}${queryString}`;
}

/**
 * Build URL with query parameters for RTK Query endpoints.
 *
 * @example
 * buildApiUrl("/admin/orders", { page: 1, status: "PENDING" });
 * // Returns: "/admin/orders?page=1&status=PENDING"
 */
export function buildApiUrl(
	endpoint: string,
	params?: Record<string, ParamValue>,
): string {
	if (!params) {
		return endpoint;
	}

	return buildQueryString(params, endpoint);
}
