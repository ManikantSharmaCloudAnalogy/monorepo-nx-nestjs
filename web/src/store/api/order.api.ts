import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./base.query";

export type OrderStatus =
  | "PENDING"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "CANCELLED_REFUNDED"
  | "RETURN_REQUESTED"
  | "RETURNED";

export interface OrderReturnRequest {
  message: string;
  type?: "RETURN" | "EXCHANGE";
  status:
    | "REQUESTED"
    | "APPROVED"
    | "REFUNDING"
    | "MANUAL_REFUND_PENDING"
    | "REJECTED"
    | "REFUNDED"
    | "EXCHANGE_PROCESSING"
    | "EXCHANGED";
  requestedAt: string;
  approvedAt?: string;
  resolvedAt?: string;
  refundId?: string;
  resolutionMessage?: string;
  sourcePosterId?: string;
  quantity?: number;
  replacementPosterId?: string;
  exchangeApplied?: boolean;
}

export interface OrderTrackingCoordinates {
  latitude: number;
  longitude: number;
}

export interface OrderTrackingEvent {
  type?: "STATUS" | "UPDATE";
  status: OrderStatus;
  message: string;
  timestamp?: string;
  location?: string;
  coordinates?: OrderTrackingCoordinates;
}

export interface OrderTrackingResponse {
  status: OrderStatus;
  trackingNumber?: string;
  trackingEvents: OrderTrackingEvent[];
}

export interface GuestOrderTrackingLookup {
  orderId: string;
  email: string;
}

export interface GuestOrderTrackingVerification extends GuestOrderTrackingLookup {
  code: string;
}

export interface UpdateOrderTrackingDto {
  message: string;
  location?: string;
  latitude?: number;
  longitude?: number;
}

export interface OrderMilestoneTrackingDto {
  location: string;
  latitude: number;
  longitude: number;
}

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

export interface OrderShippingAddress {
  street: string;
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
  shippingAddress: OrderShippingAddress;
  paymentDetails: PaymentDetails;
  status: OrderStatus;
  isPaid: boolean;
  refundStatus?: "PROCESSING" | "REFUNDED" | "FAILED" | "MANUAL_PENDING";
  refundId?: string;
  refundCompletedAt?: string;
  shippingCost: number;
  taxAmount: number;
  totalPrice: number;
  coupon?: {
    couponId: string;
    code: string;
    discountAmount: number;
  };
  trackingNumber?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  returnRequest?: OrderReturnRequest;
  trackingEvents?: OrderTrackingEvent[];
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

export interface AdminEarningsResponse {
  grossPosterSales: number;
  couponDiscounts: number;
  refundedPosterSales: number;
  netPosterEarnings: number;
  shippingCollected: number;
  taxCollected: number;
  paidOrderCount: number;
  refundedOrderCount: number;
  pendingRefundPosterSales: number;
  pendingRefundOrderCount: number;
}

export interface AdminEarningsParams {
  startDate?: string;
  endDate?: string;
}

export interface InitiatePaymentDto {
  items: OrderItem[];
  totalPrice: number;
  shippingAddress: ShippingAddress;
  customer: CustomerInfo;
  notes?: string;
  couponCode?: string;
}

export type CouponDiscountType = "PERCENTAGE" | "FIXED";

export interface CouponRecord {
  _id: string;
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minimumOrderAmount: number;
  maximumDiscount?: number | null;
  usageLimit?: number | null;
  usageCount: number;
  isActive: boolean;
  startsAt: string;
  expiresAt?: string;
  createdAt?: string;
}

export interface CouponInput {
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minimumOrderAmount?: number;
  maximumDiscount?: number | null;
  usageLimit?: number | null;
  isActive?: boolean;
  startsAt?: string;
  expiresAt?: string | null;
}

export interface CouponValidationInput {
  code: string;
  subtotal: number;
  state: string;
}

export interface CouponQuote extends PriceBreakdown {
  couponId: string;
  couponCode: string;
  discountAmount: number;
}

export interface AvailableCoupon {
  couponId: string;
  couponCode: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minimumOrderAmount: number;
  discountAmount: number;
  expiresAt?: string;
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
  couponCode?: string;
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
  couponCode?: string;
}

export const orderApi = createApi({
  reducerPath: "orderApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Order", "Coupon"],
  endpoints: (builder) => ({
    getShippingQuote: builder.query<PriceBreakdown, ShippingQuoteParams>({
      query: ({ subtotal, state }) => ({
        url: "/orders/shipping/quote",
        params: { subtotal, state },
      }),
    }),

    validateCoupon: builder.mutation<CouponQuote, CouponValidationInput>({
        query: (coupon) => ({
          url: "/orders/coupons/validate",
          method: "POST",
          body: coupon,
        }),
      }),

    getAvailableCoupons: builder.query<AvailableCoupon[], { subtotal: number }>({
      query: ({ subtotal }) => ({
        url: "/orders/coupons/available",
        params: { subtotal },
      }),
      providesTags: ["Coupon"],
    }),

    getAdminCoupons: builder.query<CouponRecord[], void>({
        query: () => "/orders/admin/coupons",
        providesTags: ["Coupon"],
      }),

    createAdminCoupon: builder.mutation<CouponRecord, CouponInput>({
        query: (coupon) => ({
          url: "/orders/admin/coupons",
          method: "POST",
          body: coupon,
        }),
        invalidatesTags: ["Coupon"],
      }),

    updateAdminCoupon: builder.mutation<
        CouponRecord,
        { id: string; changes: Partial<CouponInput> }
      >({
        query: ({ id, changes }) => ({
          url: `/orders/admin/coupons/${id}`,
          method: "PATCH",
          body: changes,
        }),
        invalidatesTags: ["Coupon"],
      }),

    deactivateAdminCoupon: builder.mutation<CouponRecord, string>({
        query: (id) => ({
          url: `/orders/admin/coupons/${id}`,
          method: "DELETE",
        }),
        invalidatesTags: ["Coupon"],
      }),

    permanentlyDeleteAdminCoupon: builder.mutation<CouponRecord, string>({
      query: (id) => ({
        url: `/orders/admin/coupons/${id}/permanent`,
        method: "DELETE",
      }),
      invalidatesTags: ["Coupon"],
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

    requestGuestOrderTrackingOtp: builder.mutation<
      { accepted: boolean },
      GuestOrderTrackingLookup
    >({
      query: (body) => ({
        url: "/orders/guest-tracking/request-otp",
        method: "POST",
        body,
      }),
    }),

    verifyGuestOrderTrackingOtp: builder.mutation<
      { verified: boolean },
      GuestOrderTrackingVerification
    >({
      query: (body) => ({
        url: "/orders/guest-tracking/verify-otp",
        method: "POST",
        body,
      }),
    }),

    getGuestOrderTracking: builder.query<OrderTrackingResponse, string>({
      query: (orderId) =>
        `/orders/guest-tracking/${encodeURIComponent(orderId)}`,
    }),

    getOrderTracking: builder.query<OrderTrackingResponse, string>({
      query: (id) => `/orders/${id}/tracking`,
      providesTags: (_result, _error, id) => [{ type: "Order", id }],
    }),

    cancelMyOrder: builder.mutation<OrderResponse, string>({
      query: (id) => ({ url: `/orders/${id}/cancel`, method: "PATCH" }),
      invalidatesTags: ["Order"],
    }),

    getAdminOrders: builder.query<PaginatedOrdersResponse, GetOrdersParams>({
      query: ({ page = 1, limit = 10 }) => ({
        url: "/orders/admin",
        params: { page, limit },
      }),
      providesTags: ["Order"],
    }),

    getAdminEarnings: builder.query<AdminEarningsResponse, AdminEarningsParams>({
      query: (params) => ({
        url: "/orders/admin/earnings",
        params,
      }),
      providesTags: ["Order"],
    }),

    acceptOrder: builder.mutation<OrderResponse, string>({
      query: (id) => ({ url: `/orders/admin/${id}/accept`, method: "PATCH" }),
      invalidatesTags: ["Order"],
    }),

    shipOrder: builder.mutation<
      OrderResponse,
      { id: string; tracking: OrderMilestoneTrackingDto }
    >({
      query: ({ id, tracking }) => ({
        url: `/orders/admin/${id}/ship`,
        method: "PATCH",
        body: tracking,
      }),
      invalidatesTags: ["Order"],
    }),

    addOrderTrackingEvent: builder.mutation<
      OrderResponse,
      { id: string; tracking: UpdateOrderTrackingDto }
    >({
      query: ({ id, tracking }) => ({
        url: `/orders/admin/${id}/tracking`,
        method: "POST",
        body: tracking,
      }),
      invalidatesTags: ["Order"],
    }),

    markOrderDelivered: builder.mutation<
      OrderResponse,
      { id: string; codPaymentReceived?: boolean; tracking: OrderMilestoneTrackingDto }
    >({
      query: ({ id, codPaymentReceived, tracking }) => ({
        url: `/orders/admin/${id}/deliver`,
        method: "PATCH",
        body: { ...tracking, codPaymentReceived },
      }),
      invalidatesTags: ["Order"],
    }),

    markCodPaymentReceived: builder.mutation<OrderResponse, string>({
      query: (id) => ({
        url: `/orders/admin/${id}/cod-payment`,
        method: "PATCH",
      }),
      invalidatesTags: ["Order"],
    }),

    cancelOrder: builder.mutation<OrderResponse, string>({
      query: (id) => ({ url: `/orders/admin/${id}/cancel`, method: "PATCH" }),
      invalidatesTags: ["Order"],
    }),

    refundCancelledOrder: builder.mutation<OrderResponse, string>({
      query: (id) => ({ url: `/orders/admin/${id}/refund`, method: "PATCH" }),
      invalidatesTags: ["Order"],
    }),

    requestOrderReturn: builder.mutation<
      OrderResponse,
      {
        id: string;
        message: string;
        type?: "RETURN" | "EXCHANGE";
        sourcePosterId?: string;
        quantity?: number;
        replacementPosterId?: string;
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/orders/${id}/return-request`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["Order"],
    }),

    resolveOrderReturn: builder.mutation<
      OrderResponse,
      { id: string; decision: "ACCEPT" | "REJECT"; reason?: string }
    >({
      query: ({ id, decision, reason }) => ({
        url: `/orders/admin/${id}/return-request`,
        method: "PATCH",
        body: { decision, reason },
      }),
      invalidatesTags: ["Order"],
    }),

    completeOrderReturn: builder.mutation<OrderResponse, string>({
      query: (id) => ({
        url: `/orders/admin/${id}/return-request/receive`,
        method: "PATCH",
      }),
      invalidatesTags: ["Order"],
    }),

    confirmManualReturnRefund: builder.mutation<OrderResponse, string>({
      query: (id) => ({
        url: `/orders/admin/${id}/return-request/manual-refund`,
        method: "PATCH",
      }),
      invalidatesTags: ["Order"],
    }),

    completeOrderExchange: builder.mutation<OrderResponse, string>({
      query: (id) => ({
        url: `/orders/admin/${id}/exchange/complete`,
        method: "PATCH",
      }),
      invalidatesTags: ["Order"],
    }),

    getOrderById: builder.query<OrderResponse, string>({
      query: (id) => `/orders/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Order", id }],
    }),
  }),
});

export const {
  useGetShippingQuoteQuery,
  useValidateCouponMutation,
  useGetAvailableCouponsQuery,
  useGetAdminCouponsQuery,
  useCreateAdminCouponMutation,
  useUpdateAdminCouponMutation,
  useDeactivateAdminCouponMutation,
  usePermanentlyDeleteAdminCouponMutation,
  useGetPaymentKeyQuery,
  useInitiatePaymentMutation,
  useVerifyPaymentMutation,
  useCreateOrderMutation,
  useGetOrdersQuery,
  useRequestGuestOrderTrackingOtpMutation,
  useVerifyGuestOrderTrackingOtpMutation,
  useGetGuestOrderTrackingQuery,
  useGetOrderTrackingQuery,
  useCancelMyOrderMutation,
  useGetAdminOrdersQuery,
  useGetAdminEarningsQuery,
  useAcceptOrderMutation,
  useShipOrderMutation,
  useAddOrderTrackingEventMutation,
  useMarkOrderDeliveredMutation,
  useMarkCodPaymentReceivedMutation,
  useCancelOrderMutation,
  useRefundCancelledOrderMutation,
  useRequestOrderReturnMutation,
  useResolveOrderReturnMutation,
  useCompleteOrderReturnMutation,
  useConfirmManualReturnRefundMutation,
  useCompleteOrderExchangeMutation,
  useGetOrderByIdQuery,
} = orderApi;
