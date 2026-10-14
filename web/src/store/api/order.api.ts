import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export type OrderStatus =
  | "PENDING"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

export interface CustomerInfo {
  userId?: string;
  name: string;
  email: string;
  phone?: string;
}

export interface OrderItem {
  posterId: string;
  quantity: number;
  price: number;
}

export interface ShippingAddress {
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface PaymentDetails {
  method: string;
  transactionId?: string;
  amount: number;
  currency: string;
}

export interface OrderResponse {
  _id?: string;
  id?: string;
  customer: CustomerInfo;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  paymentDetails: PaymentDetails;
  status: OrderStatus;
  isPaid: boolean;
  shippingCost: number;
  taxAmount: number;
  totalPrice: number;
  trackingNumber?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GetOrdersParams {
  page?: number;
  limit?: number;
  status?: OrderStatus;
}

export interface PaginatedOrdersResponse {
  orders: OrderResponse[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalOrders: number;
    limit: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface InitiatePaymentDto {
  items: OrderItem[];
  totalPrice: number;
  shippingAddress: ShippingAddress;
}

export interface PriceBreakdown {
  subtotal: number;
  shippingCost: number;
  taxAmount: number;
  totalPrice: number;
  freeShippingThreshold: number;
  amountUntilFreeShipping: number;
  remoteAreaSurcharge: number;
}

export interface ShippingQuoteParams {
  subtotal: number;
  state: string;
}

export interface InitiatePaymentResponse {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

export interface VerifyPaymentDto {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  customer: CustomerInfo;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  totalPrice: number;
  shippingCost?: number;
  taxAmount?: number;
  notes?: string;
}

export interface CreateOrderDto {
  customer: CustomerInfo;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  paymentDetails: PaymentDetails;
  notes?: string;
  shippingCost?: number;
  taxAmount?: number;
  totalPrice?: number;
  status?: OrderStatus;
}

export const orderApi = createApi({
  reducerPath: "orderApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Order"],
  endpoints: (builder) => ({
    getShippingQuote: builder.query<PriceBreakdown, ShippingQuoteParams>({
      query: ({ subtotal, state }) => ({
        url: "/orders/shipping/quote",
        params: { subtotal, state },
      }),
    }),

    getPaymentKey: builder.query<{ keyId: string }, void>({
      query: () => "/orders/payment/key",
    }),

    initiatePayment: builder.mutation<
      InitiatePaymentResponse,
      InitiatePaymentDto
    >({
      query: (paymentData) => ({
        url: "/orders/payment/initiate",
        method: "POST",
        body: paymentData,
      }),
      invalidatesTags: ["Order"],
    }),

    verifyPayment: builder.mutation<OrderResponse, VerifyPaymentDto>({
      query: (verifyData) => ({
        url: "/orders/payment/verify",
        method: "POST",
        body: verifyData,
      }),
      invalidatesTags: ["Order"],
    }),

    createOrder: builder.mutation<OrderResponse, CreateOrderDto>({
      query: (orderData) => ({
        url: "/orders",
        method: "POST",
        body: orderData,
      }),
      invalidatesTags: ["Order"],
    }),

    getOrders: builder.query<PaginatedOrdersResponse, GetOrdersParams>({
      query: ({ page = 1, limit = 10, status }) => ({
        url: "/orders",
        params: {
          page,
          limit,
          ...(status ? { status } : {}),
        },
      }),
      providesTags: ["Order"],
    }),

    getOrderById: builder.query<OrderResponse, string>({
      query: (id) => `/orders/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Order", id }],
    }),
  }),
});

export const {
  useGetShippingQuoteQuery,
  useGetPaymentKeyQuery,
  useInitiatePaymentMutation,
  useVerifyPaymentMutation,
  useCreateOrderMutation,
  useGetOrdersQuery,
  useGetOrderByIdQuery,
} = orderApi;
