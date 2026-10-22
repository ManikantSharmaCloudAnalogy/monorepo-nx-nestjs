"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Clock3,
  PackageCheck,
  RefreshCw,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useAcceptOrderMutation,
  useGetAdminOrdersQuery,
  useMarkCodPaymentReceivedMutation,
  useMarkOrderDeliveredMutation,
  useRefundCancelledOrderMutation,
  useShipOrderMutation,
  type OrderResponse,
  type OrderStatus,
} from "@/store/api/order.api";

const PAGE_SIZE = 10;

const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Order placed",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  CANCELLED_REFUNDED: "Cancelled & refunded",
  RETURN_REQUESTED: "Return requested",
  RETURNED: "Returned",
};

const statusStyles: Record<OrderStatus, string> = {
  PENDING: "bg-amber-100 text-amber-900",
  PROCESSING: "bg-sky-100 text-sky-900",
  SHIPPED: "bg-indigo-100 text-indigo-900",
  DELIVERED: "bg-emerald-100 text-emerald-900",
  CANCELLED: "bg-rose-100 text-rose-900",
  CANCELLED_REFUNDED: "bg-zinc-100 text-zinc-800",
  RETURN_REQUESTED: "bg-orange-100 text-orange-900",
  RETURNED: "bg-zinc-100 text-zinc-800",
};

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

const formatDate = (date?: string) => {
  if (!date) return "Date unavailable";
  const parsedDate = new Date(date);
  if (Number.isNaN(parsedDate.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsedDate);
};

const getOrderId = (order: OrderResponse) => order._id ?? order.id ?? "unknown";

const getErrorMessage = (error: unknown) => {
  if (!error || typeof error !== "object" || !("data" in error)) {
    return "Please try again.";
  }
  const data = error.data;
  if (!data || typeof data !== "object" || !("message" in data)) {
    return "Please try again.";
  }
  const message = data.message;
  return Array.isArray(message)
    ? message.join(". ")
    : typeof message === "string"
      ? message
      : "Please try again.";
};

function OrderCard({
  order,
  isUpdating,
  onAccept,
  onShip,
  onDeliver,
  onRecordCodPayment,
  onRetryRefund,
}: {
  order: OrderResponse;
  isUpdating: boolean;
  onAccept: (id: string) => void;
  onShip: (id: string) => void;
  onDeliver: (order: OrderResponse) => void;
  onRecordCodPayment: (id: string) => void;
  onRetryRefund: (id: string) => void;
}) {
  const [completedRefundTimestamp, setCompletedRefundTimestamp] = useState<string | null>(null);
  const id = getOrderId(order);
  const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
  const address = order.shippingAddress;
  const refundCompletedAt = order.refundCompletedAt;
  const showRefundProcessing =
    order.refundStatus === "PROCESSING" ||
    (order.status === "CANCELLED" &&
      order.paymentDetails.method === "ONLINE" &&
      order.refundStatus === "REFUNDED" &&
      Boolean(refundCompletedAt) &&
      completedRefundTimestamp !== refundCompletedAt);
  const canRetryRefund =
    order.status === "CANCELLED" &&
    order.paymentDetails.method === "ONLINE" &&
    order.isPaid &&
    order.refundStatus !== "PROCESSING" &&
    order.refundStatus !== "REFUNDED";

  useEffect(() => {
    if (
      order.status !== "CANCELLED" ||
      order.paymentDetails.method !== "ONLINE" ||
      order.refundStatus !== "REFUNDED" ||
      !refundCompletedAt
    ) {
      return;
    }

    const remaining = Math.max(
      0,
      new Date(refundCompletedAt).getTime() + 15_000 - Date.now(),
    );
    const timeoutId = window.setTimeout(
      () => setCompletedRefundTimestamp(refundCompletedAt),
      remaining,
    );
    return () => window.clearTimeout(timeoutId);
  }, [order.paymentDetails.method, order.refundStatus, order.status, refundCompletedAt]);

  return (
    <article className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 px-4 py-4 sm:px-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-500">
            Order #{id.slice(-8).toUpperCase()}
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-zinc-600">
            <Clock3 className="size-3.5" aria-hidden="true" />
            {formatDate(order.createdAt)}
          </p>
        </div>
        <span
          className={`inline-flex min-h-7 items-center rounded-full px-3 text-xs font-semibold ${statusStyles[order.status]}`}
        >
          {statusLabels[order.status]}
        </span>
      </div>

      <div className="grid gap-5 px-4 py-5 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,0.7fr)_auto]">
        <div className="min-w-0">
          <h2 className="font-semibold">{order.customer.name}</h2>
          <p className="mt-1 break-all text-sm text-zinc-600">{order.customer.email}</p>
          {order.customer.phone && (
            <p className="mt-1 text-sm text-zinc-600">{order.customer.phone}</p>
          )}
          <p className="mt-3 flex items-start gap-2 text-sm leading-5 text-zinc-600">
            <Truck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {address.street}, {address.city}, {address.state} {address.postalCode}, {address.country}
            </span>
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium">
            {itemCount} {itemCount === 1 ? "item" : "items"} · {formatPrice(order.totalPrice)}
          </p>
          <p className="mt-1 text-sm text-zinc-600">
            {order.paymentDetails.method} · {
              showRefundProcessing
                ? "Refund processing"
                : order.refundStatus === "REFUNDED"
                ? "Refunded"
                : order.refundStatus === "PROCESSING"
                  ? "Refund processing"
                  : order.refundStatus === "FAILED"
                    ? "Refund failed"
                    : order.status === "CANCELLED" && !order.isPaid
                      ? "Cancelled"
                      : order.isPaid
                        ? "Paid"
                        : "Payment due"
            }
          </p>
          {order.refundStatus === "FAILED" && (
            <p className="mt-1 text-xs text-rose-700">Refund failed. Retry it or contact the payment provider.</p>
          )}
          <ul className="mt-3 space-y-1 text-xs text-zinc-600">
            {order.items.map((item, index) => (
              <li key={`${item.posterId}-${index}`}>
                Poster {item.posterId.slice(-6).toUpperCase()} × {item.quantity}
              </li>
            ))}
          </ul>
          {order.notes && <p className="mt-3 text-sm text-zinc-600">Note: {order.notes}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:max-w-56 lg:justify-end">
          {order.status === "PENDING" && (
            <Button disabled={isUpdating} onClick={() => onAccept(id)}>
              Accept order
            </Button>
          )}
          {order.status === "PROCESSING" && (
            <Button disabled={isUpdating} onClick={() => onShip(id)}>
              <Truck aria-hidden="true" />
              Mark shipped
            </Button>
          )}
          {order.status === "SHIPPED" && (
            <Button disabled={isUpdating} onClick={() => onDeliver(order)}>
              <PackageCheck aria-hidden="true" />
              Confirm delivered
            </Button>
          )}
          {order.status === "DELIVERED" &&
            order.paymentDetails.method === "COD" &&
            !order.isPaid && (
              <Button disabled={isUpdating} onClick={() => onRecordCodPayment(id)}>
                Confirm COD payment received
              </Button>
            )}
          {canRetryRefund && (
              <Button disabled={isUpdating} onClick={() => onRetryRefund(id)}>
                Retry refund
              </Button>
            )}
          {(
            (["CANCELLED", "CANCELLED_REFUNDED", "RETURN_REQUESTED", "RETURNED"].includes(order.status) &&
              !canRetryRefund) ||
            (order.status === "DELIVERED" &&
              !(order.paymentDetails.method === "COD" && !order.isPaid))
          ) && (
            <span className="text-sm text-zinc-500">No order actions available</span>
          )}
        </div>
      </div>
    </article>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] flex-1 animate-pulse bg-white px-5 py-10">
          <div className="mx-auto h-8 max-w-7xl rounded bg-zinc-200" />
        </main>
      }
    >
      <AdminOrdersContent />
    </Suspense>
  );
}

function AdminOrdersContent() {
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { data: user, isLoading: checkingAccount } = useGetCurrentUserQuery(undefined, {
    skip: !isHydrated,
  });
  const isAdmin =
    user?.role === "ADMIN" && user.email?.toLowerCase().endsWith("@cloudanalogy.com");
  const [page, setPage] = useState(1);
  const {
    data,
    isLoading: loadingOrders,
    isFetching,
    isError,
    refetch,
  } = useGetAdminOrdersQuery(
    { page, limit: PAGE_SIZE },
    { skip: !isAdmin, pollingInterval: 15_000, refetchOnFocus: true },
  );
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [shipOrder, { isLoading: shipping }] = useShipOrderMutation();
  const [markOrderDelivered, { isLoading: delivering }] = useMarkOrderDeliveredMutation();
  const [markCodPaymentReceived, { isLoading: recordingCodPayment }] =
    useMarkCodPaymentReceivedMutation();
  const [refundCancelledOrder, { isLoading: refunding }] =
    useRefundCancelledOrderMutation();
  const isUpdating = accepting || shipping || delivering || recordingCodPayment || refunding;

  const runOrderAction = async (
    id: string,
    action: (orderId: string) => { unwrap: () => Promise<unknown> },
    successMessage: string,
    failureMessage: string,
  ) => {
    try {
      await action(id).unwrap();
      toast.success(successMessage);
    } catch (error) {
      toast.error(`${failureMessage} ${getErrorMessage(error)}`);
    }
  };

  if (!isHydrated || checkingAccount) {
    return (
      <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white px-5 py-10 text-sm text-zinc-500">
        Checking account access…
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center bg-white px-5 text-center">
        <h1 className="text-xl font-semibold text-zinc-950">Admin access required</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-zinc-600">
          Order management is available only to signed-in @cloudanalogy.com administrators.
        </p>
        <Link
          href="/posters"
          className="mt-5 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700"
        >
          Back to posters
        </Link>
      </main>
    );
  }

  const orders = data?.orders ?? [];
  const pagination = data?.pagination;

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-[1400px] px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sm text-zinc-600 hover:text-zinc-950"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to inventory
        </Link>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Store management
            </p>
            <h1 className="mt-1 text-2xl font-semibold">Manage orders</h1>
            <p className="mt-1 text-sm text-zinc-600">
              Accept, ship, and confirm delivery in order. Delivery is never marked automatically.
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm text-zinc-500">
            {pagination && (
              <span>
                {pagination.totalOrders} {pagination.totalOrders === 1 ? "order" : "orders"}
              </span>
            )}
            {isFetching && !loadingOrders && <span>Updating…</span>}
            <Button
              variant="outline"
              disabled={isFetching}
              onClick={() => void refetch()}
              aria-label="Refresh orders"
            >
              <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>

        <section aria-label="Admin orders" aria-live="polite" className="mt-6">
          {loadingOrders ? (
            <div className="space-y-4" aria-label="Loading orders">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-48 animate-pulse rounded-lg border border-zinc-200 bg-zinc-50" />
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center px-5 py-16 text-center">
              <CircleAlert className="size-9 text-rose-600" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold">Orders could not be loaded</h2>
              <p className="mt-2 text-sm text-zinc-600">Check your connection and try again.</p>
              <Button variant="outline" className="mt-5" onClick={() => void refetch()}>
                Try again
              </Button>
            </div>
          ) : orders.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-16 text-center">
              <PackageCheck className="size-10 text-zinc-400" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-semibold">No orders yet</h2>
              <p className="mt-2 max-w-sm text-sm text-zinc-600">
                New customer orders will appear here for processing.
              </p>
            </div>
          ) : (
            <div className={isFetching ? "space-y-4 opacity-60 transition-opacity" : "space-y-4"}>
              {orders.map((order) => (
                <OrderCard
                  key={getOrderId(order)}
                  order={order}
                  isUpdating={isUpdating}
                  onAccept={(id) =>
                    void runOrderAction(id, acceptOrder, "Order accepted for processing.", "Order could not be accepted.")
                  }
                  onShip={(id) =>
                    void runOrderAction(id, shipOrder, "Order marked as shipped.", "Order could not be marked shipped.")
                  }
                  onDeliver={(order) => {
                    const isCod = order.paymentDetails.method === "COD";
                    if (
                      isCod &&
                      !order.isPaid &&
                      !window.confirm(
                        `Have you collected ${formatPrice(order.totalPrice)} from the customer? Confirming will mark this COD order as paid and delivered.`,
                      )
                    ) {
                      toast.info("Payment is still due. The order was not marked delivered.");
                      return;
                    }

                    void runOrderAction(
                      getOrderId(order),
                      (id) =>
                        markOrderDelivered({
                          id,
                          ...(isCod && !order.isPaid
                            ? { codPaymentReceived: true }
                            : {}),
                        }),
                      "Delivery confirmed.",
                      "Delivery could not be confirmed.",
                    );
                  }}
                  onRecordCodPayment={(id) => {
                    if (
                      !window.confirm(
                        "Confirm that COD payment was received for this already-delivered order?",
                      )
                    ) {
                      return;
                    }
                    void runOrderAction(
                      id,
                      markCodPaymentReceived,
                      "COD payment marked as received.",
                      "COD payment could not be updated.",
                    );
                  }}
                  onRetryRefund={(id) =>
                    void runOrderAction(
                      id,
                      refundCancelledOrder,
                      "Refund processed.",
                      "Refund could not be processed.",
                    )
                  }
                />
              ))}
            </div>
          )}
        </section>

        {pagination && pagination.totalPages > 1 && (
          <nav
            aria-label="Order pages"
            className="mt-7 flex items-center justify-between border-t border-zinc-200 pt-5"
          >
            <Button
              variant="outline"
              disabled={!pagination.hasPrevPage || isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              <ArrowLeft aria-hidden="true" /> Previous
            </Button>
            <span className="text-sm text-zinc-600">
              Page {pagination.currentPage} of {pagination.totalPages}
            </span>
            <Button
              variant="outline"
              disabled={!pagination.hasNextPage || isFetching}
              onClick={() => setPage((current) => current + 1)}
            >
              Next <ArrowRight aria-hidden="true" />
            </Button>
          </nav>
        )}
      </section>
    </main>
  );
}
