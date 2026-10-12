import { OrderDocument } from '@poster-parlor-api/models';

export interface PaymentVerificationResult {
  isValid: boolean;
  orderId: string;
  paymentId: string;
}

export interface PaginatedOrdersResponse {
  orders: OrderDocument[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalOrders: number;
    limit: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}
