"use client";

import Link from "next/link";
import { Suspense, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, PackageCheck, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useAcceptOrderMutation,
  useCancelOrderMutation,
  useGetAdminOrdersQuery,
  useMarkOrderDeliveredMutation,
  useRefundCancelledOrderMutation,
  useResolveOrderReturnMutation,
  type OrderResponse,
  type OrderStatus,
} from "@/store/api/order.api";

const PAGE_SIZE = 10;

const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Awaiting confirmation",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  CANCELLED_REFUNDED: "Cancelled & refunded",
  RETURN_REQUESTED: "Return requested",
  RETURNED: "Return successful",
};

const statusStyles: Record<OrderStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800",
  PROCESSING: "bg-sky-50 text-sky-800",
  SHIPPED: "bg-indigo-50 text-indigo-800",
  DELIVERED: "bg-emerald-50 text-emerald-800",
  CANCELLED: "bg-rose-50 text-rose-800",
  CANCELLED_REFUNDED: "bg-zinc-100 text-zinc-800",
  RETURN_REQUESTED: "bg-orange-50 text-orange-800",
  RETURNED: "bg-zinc-100 text-zinc-800",
};

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(price);

const orderId = (order: OrderResponse) => order._id ?? order.id ?? "";

function OrderRow({ order }: { order: OrderResponse }) {
  const [acceptOrder, { isLoading: accepting }] = useAcceptOrderMutation();
  const [markDelivered, { isLoading: delivering }] = useMarkOrderDeliveredMutation();
  const [cancelOrder, { isLoading: cancelling }] = useCancelOrderMutation();
  const [refundCancelledOrder, { isLoading: refunding }] = useRefundCancelledOrderMutation();
  const [resolveReturn, { isLoading: resolving }] = useResolveOrderReturnMutation();
  const id = orderId(order);
  const canRefund = order.paymentDetails.method === "ONLINE" && order.isPaid && Boolean(order.paymentDetails.transactionId);

  const runAction = async (action: () => Promise<unknown>, success: string, failure: string) => {
    try {
      await action();
      toast.success(success);
    } catch {
      toast.error(failure);
    }
  };

  return (
    <article className="border-b border-zinc-200 py-5 first:pt-0 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase text-zinc-500">Order #{id.slice(-8).toUpperCase()}</p>
          <h2 className="mt-1 font-medium text-zinc-950">{order.customer.name}</h2>
          <p className="text-sm text-zinc-600">{order.customer.email} · {order.paymentDetails.method}</p>
        </div>
        <span className={`inline-flex min-h-7 items-center px-2.5 text-xs font-semibold ${statusStyles[order.status]}`}>
          {statusLabels[order.status]}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="text-zinc-600">
          {order.items.reduce((sum, item) => sum + item.quantity, 0)} items
          <span className="mx-2 text-zinc-300">·</span>
          {order.refundStatus === "REFUNDED" ? "Refunded" : order.isPaid ? "Paid" : "Payment due"}
          <span className="mx-2 text-zinc-300">·</span>
          {formatPrice(order.totalPrice)}
        </div>
        {order.createdAt && <time className="text-xs text-zinc-500">{new Date(order.createdAt).toLocaleString("en-IN")}</time>}
      </div>

      {order.returnRequest && (
        <div className="mt-4 border-l-2 border-orange-400 bg-orange-50/70 px-3 py-2.5 text-sm">
          <p className="font-medium text-zinc-900">Customer return message</p>
          <p className="mt-1 whitespace-pre-wrap text-zinc-700">{order.returnRequest.message}</p>
          {order.returnRequest.refundId && <p className="mt-1 text-xs text-zinc-600">Refund reference: {order.returnRequest.refundId}</p>}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {order.status === "PENDING" && (
          <>
            <button type="button" disabled={accepting || cancelling} onClick={() => void runAction(() => acceptOrder(id).unwrap(), "Order accepted.", "Order could not be accepted.")} className="min-h-10 bg-zinc-950 px-4 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50">
              {accepting ? "Accepting…" : "Accept order"}
            </button>
            <button type="button" disabled={accepting || cancelling} onClick={() => {
              if (window.confirm("Reject and cancel this order?")) {
                void runAction(() => cancelOrder(id).unwrap(), "Order rejected and cancelled.", "Order could not be cancelled.");
              }
            }} className="min-h-10 border border-rose-300 px-4 text-sm font-medium text-rose-800 hover:bg-rose-50 disabled:opacity-50">
              {cancelling ? "Cancelling…" : "Reject & cancel"}
            </button>
          </>
        )}
        {(order.status === "PROCESSING" || order.status === "SHIPPED") && (
          <>
            <button type="button" disabled={delivering || cancelling} onClick={() => void runAction(() => markDelivered(id).unwrap(), "Order marked delivered.", "Order status could not be updated.")} className="min-h-10 inline-flex items-center gap-2 bg-zinc-950 px-4 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50">
              <PackageCheck className="size-4" aria-hidden="true" />
              {delivering ? "Updating…" : "Mark delivered"}
            </button>
            <button type="button" disabled={delivering || cancelling} onClick={() => {
              if (window.confirm("Cancel this order?")) {
                void runAction(() => cancelOrder(id).unwrap(), "Order cancelled.", "Order could not be cancelled.");
              }
            }} className="min-h-10 border border-rose-300 px-4 text-sm font-medium text-rose-800 hover:bg-rose-50 disabled:opacity-50">
              {cancelling ? "Cancelling…" : "Cancel order"}
            </button>
          </>
        )}
        {order.status === "CANCELLED" && order.paymentDetails.method === "ONLINE" && order.isPaid && (
          <button type="button" disabled={refunding || order.refundStatus === "PROCESSING"} onClick={() => void runAction(() => refundCancelledOrder(id).unwrap(), "Order cancelled and refunded.", "Refund could not be processed.")} className="min-h-10 inline-flex items-center gap-2 bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
            <RotateCcw className="size-4" aria-hidden="true" />
            {refunding || order.refundStatus === "PROCESSING" ? "Refund processing…" : "Issue refund"}
          </button>
        )}
        {order.status === "CANCELLED" && order.refundStatus === "PROCESSING" && (
          <p className="w-full text-xs text-amber-700">Refund is being processed.</p>
        )}
        {order.status === "RETURN_REQUESTED" && (
          <>
            <button type="button" disabled={resolving || !canRefund} title={!canRefund ? "Automatic refunds require a paid online order." : undefined} onClick={() => void runAction(() => resolveReturn({ id, decision: "ACCEPT" }).unwrap(), "Refund processed and return completed.", "Refund could not be processed.")} className="min-h-10 inline-flex items-center gap-2 bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
              <RotateCcw className="size-4" aria-hidden="true" />
              {resolving ? "Processing…" : "Accept & refund"}
            </button>
            <button type="button" disabled={resolving} onClick={() => void runAction(() => resolveReturn({ id, decision: "REJECT" }).unwrap(), "Return request rejected.", "Request could not be updated.")} className="min-h-10 border border-zinc-300 px-4 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50">
              Reject request
            </button>
            {!canRefund && <p className="w-full text-xs text-zinc-500">Automatic refund is available only for paid online orders. COD returns need manual refund handling.</p>}
          </>
        )}
      </div>
    </article>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<main className="min-h-[calc(100vh-4rem)] flex-1 px-5 py-10 text-sm text-zinc-500">Loading orders…</main>}>
      <AdminOrdersContent />
    </Suspense>
  );
}

function AdminOrdersContent() {
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { data: user, isLoading: checkingUser } = useGetCurrentUserQuery(undefined, { skip: !hydrated });
  const isAdmin = user?.role === "ADMIN" && user.email?.toLowerCase().endsWith("@cloudanalogy.com");
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching, isError, refetch } = useGetAdminOrdersQuery(
    { page, limit: PAGE_SIZE },
    { skip: !isAdmin, pollingInterval: 15000, refetchOnFocus: true },
  );

  if (!hydrated || checkingUser) {
    return <main className="min-h-[calc(100vh-4rem)] flex-1 px-5 py-10 text-sm text-zinc-500">Checking account access…</main>;
  }
  if (!isAdmin) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center px-5 text-center">
        <h1 className="text-xl font-semibold">Admin access required</h1>
        <Link href="/posters" className="mt-5 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white">Back to posters</Link>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-[1200px] px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-zinc-600 hover:text-zinc-950">
          <ArrowLeft className="size-4" aria-hidden="true" /> Inventory
        </Link>
        <header className="mt-5 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">Store management</p>
            <h1 className="mt-1 text-2xl font-semibold">Orders</h1>
          </div>
          <p className="text-sm text-zinc-500">{data?.pagination.totalOrders ?? 0} orders{isFetching && !isLoading ? " · Updating…" : ""}</p>
        </header>

        <section aria-live="polite" className="mt-6">
          {isLoading ? (
            <p className="py-12 text-sm text-zinc-500">Loading orders…</p>
          ) : isError ? (
            <div className="py-12 text-sm text-zinc-600">
              <p>Orders could not be loaded.</p>
              <button type="button" onClick={() => void refetch()} className="mt-3 underline underline-offset-4">Try again</button>
            </div>
          ) : data?.orders.length ? (
            <div className={isFetching ? "opacity-60 transition-opacity" : ""}>
              {data.orders.map((order) => <OrderRow key={orderId(order)} order={order} />)}
            </div>
          ) : (
            <p className="py-12 text-sm text-zinc-500">No orders have been placed yet.</p>
          )}
        </section>

        {data?.pagination && data.pagination.totalPages > 1 && (
          <nav aria-label="Order pages" className="flex items-center justify-between border-t border-zinc-200 pt-4 text-sm">
            <button type="button" disabled={!data.pagination.hasPrevPage || isFetching} onClick={() => setPage((current) => current - 1)} className="inline-flex min-h-10 items-center gap-2 border border-zinc-200 px-3 disabled:opacity-40">
              <ArrowLeft className="size-4" aria-hidden="true" /> Previous
            </button>
            <span className="text-zinc-500">Page {data.pagination.currentPage} of {data.pagination.totalPages}</span>
            <button type="button" disabled={!data.pagination.hasNextPage || isFetching} onClick={() => setPage((current) => current + 1)} className="inline-flex min-h-10 items-center gap-2 border border-zinc-200 px-3 disabled:opacity-40">
              Next <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </nav>
        )}
      </section>
    </main>
  );
}