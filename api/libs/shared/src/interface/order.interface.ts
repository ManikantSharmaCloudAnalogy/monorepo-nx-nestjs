export interface PaymentVerificationResult {
  isValid: boolean;
  orderId: string;
  paymentId: string;
}

export interface PaginatedOrdersResponse<TOrder = unknown> {
  orders: TOrder[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalOrders: number;
    limit: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}
