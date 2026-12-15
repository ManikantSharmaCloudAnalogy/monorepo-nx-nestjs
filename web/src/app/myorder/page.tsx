"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  CircleAlert,
  Clock3,
  MapPin,
  PackageCheck,
  ShoppingBag,
  Star,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { useSelector } from "react-redux";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import type { RootState } from "@/store/slices";
import {
  useCreateReviewMutation,
  useDeleteReviewMutation,
  useGetMyReviewQuery,
  useUpdateReviewMutation,
} from "@/store/api/review.api";
import {
  useCancelMyOrderMutation,
  useGetOrderTrackingQuery,
  useGetOrdersQuery,
  useRequestOrderReturnMutation,
  type OrderTrackingResponse,
  type OrderResponse,
  type OrderStatus,
} from "@/store/api/order.api";
import {
  useSearchInventoryQuery,
  type InventoryItem,
} from "@/store/api/inventory.api";
import OrderTrackingMap from "@/components/order-tracking/order-tracking-map";

const PAGE_SIZE = 10;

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

const statusStyles: Record<OrderStatus, string> = {
  PENDING: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
  PROCESSING: "bg-sky-500/10 text-sky-800 dark:text-sky-300",
  SHIPPED: "bg-indigo-500/10 text-indigo-800 dark:text-indigo-300",
  DELIVERED: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  CANCELLED: "bg-rose-500/10 text-rose-800 dark:text-rose-300",
  CANCELLED_REFUNDED: "bg-zinc-500/10 text-zinc-800 dark:text-zinc-300",
  RETURN_REQUESTED: "bg-orange-500/10 text-orange-800 dark:text-orange-300",
  RETURNED: "bg-zinc-500/10 text-zinc-800 dark:text-zinc-300",
};

const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Order Placed",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  CANCELLED_REFUNDED: "Cancelled & refunded",
  RETURN_REQUESTED: "Return requested",
  RETURNED: "Return successful",
};

const orderId = (order: OrderResponse) => order._id ?? order.id ?? "Order";

const getActionErrorMessage = (error: unknown) => {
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

function OrderTrackingPanel({ orderId }: { orderId: string }) {
  const {
    data: tracking,
    isLoading,
    isError,
    refetch,
  } = useGetOrderTrackingQuery(orderId, {
    skip: !orderId || orderId === "Order",
    pollingInterval: 15_000,
  });

  if (isLoading) {
    return (
      <section
        aria-label="Loading order tracking"
        className="border-t border-border px-5 py-5 sm:px-6"
      >
        <div className="h-24 animate-pulse rounded-md bg-muted" />
      </section>
    );
  }

  if (isError || !tracking) {
    return (
      <section className="border-t border-border px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-rose-700 dark:text-rose-400">
            Tracking updates could not be loaded.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="min-h-9 text-sm font-medium underline underline-offset-4"
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  return <OrderTrackingDetails orderId={orderId} tracking={tracking} />;
}

function OrderTrackingDetails({
  orderId,
  tracking,
}: {
  orderId: string;
  tracking: OrderTrackingResponse;
}) {
  const [isMapVisible, setIsMapVisible] = useState(false);
  const route = useMemo(
    () =>
      tracking.trackingEvents
        .filter((event) => event.coordinates !== undefined)
        .sort((left, right) => {
          if (!left.timestamp) return right.timestamp ? -1 : 0;
          if (!right.timestamp) return 1;
          return (
            new Date(left.timestamp).getTime() -
            new Date(right.timestamp).getTime()
          );
        })
        .flatMap((event) =>
          event.coordinates
            ? [
                {
                  ...event.coordinates,
                  label: event.location ?? event.message,
                },
              ]
            : [],
        ),
    [tracking.trackingEvents],
  );
  const shippedMilestone = tracking.trackingEvents.find(
    (event) => event.type === "STATUS" && event.status === "SHIPPED",
  );
  const deliveredMilestone = tracking.trackingEvents.find(
    (event) => event.type === "STATUS" && event.status === "DELIVERED",
  );
  const hasBeenShipped =
    tracking.status === "SHIPPED" || tracking.status === "DELIVERED";
  const shipmentUpdates = tracking.trackingEvents
    .filter((event) => event.type !== "STATUS")
    .filter(
      (event) =>
        !(
          tracking.status === "DELIVERED" &&
          /^your order (is |has been )?delivered[.!]?$/i.test(event.message.trim())
        ),
    )
    .sort((left, right) => {
      if (!left.timestamp) return right.timestamp ? -1 : 0;
      if (!right.timestamp) return 1;
      return new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime();
    });
  const events = [
    ...(hasBeenShipped
      ? [
          shippedMilestone ?? {
            type: "STATUS" as const,
            status: "SHIPPED" as const,
            message: "Your order has been shipped.",
          },
        ]
      : []),
    ...shipmentUpdates,
    ...(tracking.status === "DELIVERED"
      ? [
          deliveredMilestone ?? {
            type: "STATUS" as const,
            status: "DELIVERED" as const,
            message: "Your order has been delivered.",
          },
        ]
      : []),
  ];
  const latestEvent = events[events.length - 1];
  const latestLocationEvent = [...tracking.trackingEvents]
    .reverse()
    .find((event) => event.coordinates !== undefined);
  const latestCoordinates = latestLocationEvent?.coordinates;
  const deliveredAtLastReportedLocation =
    tracking.status === "DELIVERED" &&
    latestEvent?.timestamp === latestLocationEvent?.timestamp;

  return (
    <section
      aria-label="Order tracking updates"
      className="space-y-5 border-t border-border px-5 py-5 sm:px-6"
    >
      <div>
        <h3 className="text-base font-semibold">Track your order</h3>
        {tracking.trackingNumber && (
          <p className="mt-1 text-sm text-muted-foreground">
            Tracking number: {tracking.trackingNumber}
          </p>
        )}
      </div>

      {latestCoordinates ? (
        <div>
          {tracking.status === "SHIPPED" && route.length > 1 && (
            <p className="mb-2 text-xs text-muted-foreground">
              Demo route simulation · not live courier GPS
            </p>
          )}
          {tracking.status === "SHIPPED" && route.length === 1 && (
            <p className="mb-2 text-xs text-muted-foreground">
              Add another tracking update with coordinates to preview route
              movement.
            </p>
          )}
          {tracking.status === "DELIVERED" && (
            <p className="mb-2 text-xs text-muted-foreground">
              Delivery confirmed · showing the last reported location.
            </p>
          )}
          <button
            type="button"
            aria-expanded={isMapVisible}
            aria-controls={`order-tracking-map-${orderId}`}
            onClick={() => setIsMapVisible((visible) => !visible)}
            className="min-h-9 text-sm font-medium text-emerald-700 underline underline-offset-4 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
          >
            {isMapVisible ? "Hide map" : "View on map"}
          </button>
          {isMapVisible && (
            <div
              id={`order-tracking-map-${orderId}`}
              className="mt-3"
            >
              <OrderTrackingMap
                currentLocation={{
                  ...latestCoordinates,
                  label:
                    tracking.status === "DELIVERED"
                      ? deliveredAtLastReportedLocation
                        ? `Delivered · ${latestLocationEvent?.location ?? "delivery location"}`
                        : `Last reported location${latestLocationEvent?.location ? ` · ${latestLocationEvent.location}` : ""}`
                      : latestLocationEvent?.location
                        ? `Last reported courier location · ${latestLocationEvent.location}`
                        : "Last reported courier location",
                }}
                route={route}
                simulateRoute={tracking.status === "SHIPPED" && route.length > 1}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-md border border-dashed border-border bg-muted/40 px-4 py-5">
          <p className="text-sm font-medium">Map location unavailable</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            A map will appear when tracking coordinates are provided. We do not
            estimate a courier location from your delivery address.
          </p>
        </div>
      )}

      {events.length ? (
        <ol className="space-y-0">
          {events.map((event, index) => (
            <li
              key={`${event.timestamp}-${index}`}
              className="relative flex gap-3 pb-5 last:pb-0"
            >
              {index < events.length - 1 && (
                <span
                  className="absolute left-[7px] top-4 h-full w-px bg-border"
                  aria-hidden="true"
                />
              )}
              <span
                className={`relative mt-1 size-4 shrink-0 rounded-full border-2 ${
                  index === events.length - 1
                    ? "border-emerald-700 bg-emerald-600"
                    : "border-muted-foreground/40 bg-background"
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {event.type === "STATUS"
                    ? statusLabels[event.status]
                    : "Tracking update"}
                </p>
                <p className="mt-1 text-sm font-medium">{event.message}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {event.location ? `${event.location} · ` : ""}
                  {event.timestamp
                    ? formatDate(event.timestamp)
                    : "Current order status · transition time unavailable"}
                </p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          Tracking updates will appear here once available.
        </p>
      )}
    </section>
  );
}

function OrderItemReview({ posterId, canReview }: { posterId: string; canReview: boolean }) {
  const { data: existingReview, isLoading } = useGetMyReviewQuery(posterId, { skip: !canReview });
  const [createReview, { isLoading: submitting }] = useCreateReviewMutation();
  const [updateReview, { isLoading: updating }] = useUpdateReviewMutation();
  const [deleteReview, { isLoading: deleting }] = useDeleteReviewMutation();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  if (!canReview) return null;

  const submitReview = async () => {
    try {
      if (existingReview) {
        if (!existingReview._id) {
          toast.error("Your review could not be identified. Please try again.");
          return;
        }
        await updateReview({
          reviewId: existingReview._id,
          posterId,
          rating,
          comment: comment.trim(),
        }).unwrap();
      } else {
        await createReview({ posterId, rating, comment: comment.trim(), images }).unwrap();
      }
      setIsOpen(false);
      toast.success(existingReview ? "Your review was updated." : "Your review was submitted.");
    } catch {
      toast.error(existingReview
        ? "Your review could not be updated. Please try again."
        : "Your review could not be submitted. Please try again.");
    }
  };

  const removeReview = async () => {
    if (!existingReview?._id) {
      toast.error("Your review could not be identified. Please try again.");
      return;
    }
    if (!window.confirm("Delete your review permanently?")) return;

    try {
      await deleteReview({
        reviewId: existingReview._id,
        posterId,
      }).unwrap();
      setIsOpen(false);
      toast.success("Your review was deleted.");
    } catch {
      toast.error("Your review could not be deleted. Please try again.");
    }
  };

  if (isLoading) return <p className="mt-3 text-xs text-muted-foreground">Checking review status…</p>;
  if (existingReview && !isOpen) {
    return (
      <div className="mt-3 border-l-2 border-emerald-600 pl-3">
        <p className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <Star className="size-3.5 fill-current" aria-hidden="true" /> Your rating: {existingReview.rating}/5
        </p>
        {existingReview.comment && <p className="mt-1 text-xs text-muted-foreground">{existingReview.comment}</p>}
        <button
          type="button"
          onClick={() => {
            setRating(existingReview.rating);
            setComment(existingReview.comment ?? "");
            setIsOpen(true);
          }}
          disabled={deleting}
          className="mt-2 min-h-8 text-xs font-semibold text-emerald-700 underline underline-offset-4 hover:text-emerald-800 dark:text-emerald-400"
        >
          Update review
        </button>
        <button
          type="button"
          onClick={() => void removeReview()}
          disabled={deleting}
          className="mt-2 ml-3 min-h-8 text-xs font-semibold text-destructive underline underline-offset-4 hover:text-red-800 disabled:opacity-50 dark:hover:text-red-400"
        >
          {deleting ? "Deleting…" : "Delete review"}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3">
      {!existingReview && !isOpen ? (
        <button type="button" onClick={() => setIsOpen(true)} className="min-h-9 text-xs font-semibold text-emerald-700 underline underline-offset-4 hover:text-emerald-800 dark:text-emerald-400">
          Rate and review this poster
        </button>
      ) : (
        <div className="space-y-3 border-l-2 border-emerald-600 pl-3">
          <div className="flex items-center gap-1" role="group" aria-label="Choose a rating">
            {[1, 2, 3, 4, 5].map((value) => (
              <button key={value} type="button" onClick={() => setRating(value)} aria-label={`${value} star${value === 1 ? "" : "s"}`} aria-pressed={rating === value} className="inline-flex size-8 items-center justify-center">
                <Star className={`size-5 ${value <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground/50"}`} aria-hidden="true" />
              </button>
            ))}
          </div>
          <label className="block text-xs font-medium" htmlFor={`review-comment-${posterId}`}>Your review</label>
          <textarea
            id={`review-comment-${posterId}`}
            value={comment}
            maxLength={2000}
            onChange={(event) => setComment(event.target.value)}
            rows={3}
            placeholder="Share what you think about this poster."
            className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-foreground"
          />
          {!existingReview && (
            <>
              <label className="block text-xs text-muted-foreground" htmlFor={`review-images-${posterId}`}>Photos (up to 5)</label>
              <input
                id={`review-images-${posterId}`}
                type="file"
                accept="image/*"
                multiple
                onChange={(event) => setImages(Array.from(event.target.files ?? []).slice(0, 5))}
                className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-sm file:border file:border-border file:bg-background file:px-3 file:py-2 file:text-xs"
              />
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={submitting || updating} onClick={() => void submitReview()} className="min-h-9 bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50">
              {submitting || updating ? "Saving…" : existingReview ? "Update review" : "Submit review"}
            </button>
            <button
              type="button"
              disabled={submitting || updating}
              onClick={() => {
                setRating(existingReview?.rating ?? 5);
                setComment(existingReview?.comment ?? "");
                setIsOpen(false);
              }}
              className="min-h-9 px-3 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function OrderCard({ order }: { order: OrderResponse }) {
  const [showDetails, setShowDetails] = useState(false);
  const [cancelMyOrder, { isLoading: isCancelling }] = useCancelMyOrderMutation();
  const [requestOrderReturn, { isLoading: isSubmittingReturn }] = useRequestOrderReturnMutation();
  const [isReturnFormOpen, setIsReturnFormOpen] = useState(false);
  const [returnType, setReturnType] = useState<"RETURN" | "EXCHANGE">("RETURN");
  const [returnMessage, setReturnMessage] = useState("");
  const [sourcePosterId, setSourcePosterId] = useState(order.items[0]?.posterId ?? "");
  const [exchangeQuantityInput, setExchangeQuantityInput] = useState("1");
  const [replacementSearch, setReplacementSearch] = useState("");
  const [replacementPosterId, setReplacementPosterId] = useState("");
  const [selectedReplacementPoster, setSelectedReplacementPoster] =
    useState<InventoryItem | null>(null);
  const [completedRefundTimestamp, setCompletedRefundTimestamp] = useState<string | null>(null);
  const [showOnlineRefundProcessing, setShowOnlineRefundProcessing] = useState(false);
  const [cancelDelayElapsed, setCancelDelayElapsed] = useState(false);
  const id = orderId(order);
  const requestBadgeLabel = order.returnRequest
    ? order.returnRequest.type === "EXCHANGE"
      ? order.returnRequest.status === "REQUESTED"
        ? "Exchange requested"
        : order.returnRequest.status === "REJECTED"
          ? "Exchange rejected"
          : order.status === "SHIPPED"
            ? "Exchange shipped"
            : order.status === "DELIVERED"
              ? "Exchange delivered"
              : "Exchange processing"
      : order.returnRequest.status === "REFUNDED"
        ? "Return refunded"
        : order.returnRequest.status === "REFUNDING"
          ? "Return refund processing"
          : "Return requested"
    : statusLabels[order.status];
  const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
  const subtotal = order.items.reduce(
    (total, item) => total + item.price * item.quantity,
    0,
  );
  const address = order.shippingAddress;
  const { data: replacementOptions = [] } = useSearchInventoryQuery(
    replacementSearch.trim(),
    { skip: returnType !== "EXCHANGE" || replacementSearch.trim().length < 2 },
  );
  const exchangeProgressMessage =
    order.status === "SHIPPED"
      ? "Your exchange has been shipped."
      : order.status === "DELIVERED"
        ? "Your exchange has been delivered."
        : "Your exchange is being processed.";
  const sourceItem = order.items.find((item) => item.posterId === sourcePosterId);
  const exchangeQuantity = Number(exchangeQuantityInput);
  const eligibleReplacementOptions = replacementOptions.filter(
    (poster) =>
      poster._id !== sourcePosterId &&
      poster.isAvailable !== false &&
      Number.isInteger(exchangeQuantity) &&
      exchangeQuantity >= 1 &&
      poster.stock >= exchangeQuantity &&
      sourceItem !== undefined &&
      Math.abs(poster.price - sourceItem.price) <= 0.01,
  );
  const canRequestReturn =
    order.status === "DELIVERED" &&
    (!order.returnRequest || order.returnRequest.status === "REJECTED");
  const canCancel =
    ["PENDING", "PROCESSING", "SHIPPED"].includes(order.status) &&
    order.returnRequest?.status !== "EXCHANGED";
  const refundCompletedAt = order.refundCompletedAt;
  const refundGracePeriodEndsAt = refundCompletedAt
    ? new Date(refundCompletedAt).getTime() + 15_000
    : undefined;
  const showRefundProcessing =
    order.refundStatus === "PROCESSING" ||
    (showOnlineRefundProcessing &&
      order.status === "CANCELLED" &&
      order.paymentDetails.method === "ONLINE") ||
    (order.status === "CANCELLED" &&
      order.refundStatus === "REFUNDED" &&
      refundCompletedAt !== undefined &&
      completedRefundTimestamp !== refundCompletedAt);
  const paymentStatus = showRefundProcessing
    ? "Refund processing"
    : order.refundStatus === "REFUNDED"
      ? "Refunded"
      : order.refundStatus === "MANUAL_PENDING"
        ? "Manual refund pending"
      : order.refundStatus === "FAILED"
        ? "Refund failed"
        : order.status === "CANCELLED" && !order.isPaid
          ? "Cancelled"
          : order.isPaid
            ? "Paid"
            : "Payment due";

  useEffect(() => {
    if (
      order.refundStatus !== "REFUNDED" ||
      !refundCompletedAt ||
      refundGracePeriodEndsAt === undefined
    ) {
      return;
    }

    const remaining = Math.max(0, refundGracePeriodEndsAt - Date.now());
    const timeoutId = window.setTimeout(
      () => setCompletedRefundTimestamp(refundCompletedAt),
      remaining,
    );
    return () => window.clearTimeout(timeoutId);
  }, [refundCompletedAt, refundGracePeriodEndsAt, order.refundStatus]);

  useEffect(() => {
    if (!showOnlineRefundProcessing) return;
    const timeoutId = window.setTimeout(
      () => setShowOnlineRefundProcessing(false),
      15_000,
    );
    return () => window.clearTimeout(timeoutId);
  }, [showOnlineRefundProcessing]);

  useEffect(() => {
    const createdAt = order.createdAt ? new Date(order.createdAt).getTime() : 0;
    const remaining = Math.max(0, createdAt + 7_000 - Date.now());
    const timeoutId = window.setTimeout(
      () => setCancelDelayElapsed(true),
      remaining,
    );
    return () => window.clearTimeout(timeoutId);
  }, [order.createdAt]);

  const cancelOrder = async () => {
    if (!window.confirm("Are you sure you want to cancel this order?")) return;
    try {
      const cancelledOrder = await cancelMyOrder(id).unwrap();
      if (
        cancelledOrder.paymentDetails.method === "ONLINE" &&
        cancelledOrder.refundStatus === "REFUNDED"
      ) {
        setShowOnlineRefundProcessing(true);
      }
      toast.success("Your order has been cancelled.");
    } catch (error) {
      toast.error(getActionErrorMessage(error));
    }
  };

  const submitReturnRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      returnType === "EXCHANGE" &&
      (!Number.isInteger(exchangeQuantity) ||
        exchangeQuantity < 1 ||
        exchangeQuantity > (sourceItem?.quantity ?? 0))
    ) {
      toast.error("Quantity must be between 1 and the purchased quantity.");
      return;
    }

    try {
      await requestOrderReturn({
        id,
        message: returnMessage.trim(),
        type: returnType,
        ...(returnType === "EXCHANGE"
          ? {
              sourcePosterId,
              quantity: exchangeQuantity,
              replacementPosterId,
            }
          : {}),
      }).unwrap();
      setIsReturnFormOpen(false);
      setReturnMessage("");
      toast.success(`${returnType === "RETURN" ? "Return" : "Exchange"} request submitted.`);
    } catch (error) {
      toast.error(getActionErrorMessage(error));
    }
  };

  return (
    <article className="overflow-hidden rounded-lg border border-border bg-card text-card-foreground">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Order #{id.slice(-8).toUpperCase()}
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Clock3 className="size-3.5" aria-hidden="true" />
            {formatDate(order.createdAt)}
          </p>
        </div>
        <span
          className={`inline-flex min-h-7 items-center rounded-full px-3 text-xs font-semibold ${statusStyles[order.status]}`}
        >
          {requestBadgeLabel}
        </span>
      </div>

      {order.returnRequest && (
        <div className="border-b border-border px-5 py-3 text-xs sm:px-6">
          <p className="font-semibold">
            {order.returnRequest.type === "EXCHANGE" ? "Exchange" : "Return"} ·{" "}
            {order.returnRequest.type === "EXCHANGE" &&
            order.returnRequest.status !== "REQUESTED" &&
            order.returnRequest.status !== "REJECTED"
              ? order.status.toLowerCase()
              : order.returnRequest.status.replaceAll("_", " ").toLowerCase()}
          </p>
          {order.returnRequest.status === "REJECTED" && (
            <p className="mt-1 text-rose-700">
              {order.returnRequest.type === "EXCHANGE"
                ? "Your exchange request was declined."
                : `${order.returnRequest.resolutionMessage ?? "Your request was declined."} You may submit another request if your order is still eligible under our return policy.`}
            </p>
          )}
          {order.returnRequest.status === "APPROVED" && (
            <p className="mt-1 text-muted-foreground">
              {order.returnRequest.type === "EXCHANGE"
                ? "Your exchange has been accepted. The replacement is being prepared."
                : "Approved. The store will confirm receipt and inspection before completing it."}
            </p>
          )}
          {order.returnRequest.status === "MANUAL_REFUND_PENDING" && (
            <p className="mt-1 text-amber-700">Return received. Your refund is awaiting confirmation.</p>
          )}
          {order.returnRequest.status === "REFUNDING" && (
            <p className="mt-1 text-amber-700">Your refund is processing.</p>
          )}
          {order.returnRequest.status === "EXCHANGE_PROCESSING" && (
            <p className="mt-1 text-amber-700">{exchangeProgressMessage}</p>
          )}
          {order.returnRequest.status === "EXCHANGED" && (
            <p
              className={`mt-1 ${
                order.status === "DELIVERED"
                  ? "text-emerald-700"
                  : "text-amber-700"
              }`}
            >
              {exchangeProgressMessage}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-5 px-5 py-5 sm:px-6 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          {order.items.map((item, index) => (
            <div key={`${item.posterId}-${index}`}>
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <Link
                    href={`/posters/${item.posterId}`}
                    className="text-sm font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    Poster {item.posterId.slice(-6).toUpperCase()}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {item.quantity} × {formatPrice(item.price)} each
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-muted-foreground">Item total</p>
                  <p className="mt-1 text-base text-muted-foreground tabular-nums">{formatPrice(item.price * item.quantity)}</p>
                </div>
              </div>
              <OrderItemReview posterId={item.posterId} canReview={order.status === "DELIVERED"} />
            </div>
          ))}
          {canCancel && cancelDelayElapsed && (
            <button
              type="button"
              disabled={isCancelling}
              onClick={() => void cancelOrder()}
              className="min-h-9 text-xs font-semibold text-rose-700 underline underline-offset-4 hover:text-rose-800 disabled:opacity-50 dark:text-rose-400 dark:hover:text-rose-300"
            >
              {isCancelling ? "Cancelling…" : "Cancel order"}
            </button>
          )}
        </div>

        <div className="border-t border-border pt-4 md:min-w-44 md:border-l md:border-t-0 md:pl-6 md:pt-0">
          <p className="text-xs text-muted-foreground">
            Order total · {itemCount} {itemCount === 1 ? "item" : "items"}
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums">{formatPrice(order.totalPrice)}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {paymentStatus} · {order.paymentDetails.method}
          </p>
          {showRefundProcessing && <p className="mt-1 text-xs text-amber-700">Refund is being processed.</p>}
          {order.refundStatus === "FAILED" && <p className="mt-1 text-xs text-rose-700">Your order is cancelled, but the refund needs attention. Please contact support.</p>}
          {order.refundId && !order.returnRequest?.refundId && <p className="mt-1 text-xs text-muted-foreground">Refund reference: {order.refundId}</p>}
        </div>
      </div>

      {canRequestReturn && (
        <div className="border-t border-border px-5 py-4 sm:px-6">
          {!isReturnFormOpen ? (
            <button
              type="button"
              onClick={() => setIsReturnFormOpen(true)}
              className="min-h-9 text-sm font-semibold text-emerald-700 underline underline-offset-4 hover:text-emerald-800 dark:text-emerald-400"
            >
              Request return or exchange
            </button>
          ) : (
            <form onSubmit={(event) => void submitReturnRequest(event)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium">
                  Request type
                  <select
                    value={returnType}
                    onChange={(event) => setReturnType(event.target.value as "RETURN" | "EXCHANGE")}
                    className="mt-1 min-h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                  >
                    <option value="RETURN">Return an item</option>
                    <option value="EXCHANGE">Exchange an item</option>
                  </select>
                </label>
                {returnType === "EXCHANGE" && (
                  <>
                    <label className="text-xs font-medium">
                      Purchased item
                      <select
                        value={sourcePosterId}
                        onChange={(event) => {
                          setSourcePosterId(event.target.value);
                          setExchangeQuantityInput("1");
                          setReplacementPosterId("");
                          setSelectedReplacementPoster(null);
                        }}
                        className="mt-1 min-h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                      >
                        {order.items.map((item, index) => (
                          <option key={`${item.posterId}-${index}`} value={item.posterId}>
                            Poster {item.posterId.slice(-6).toUpperCase()} · qty {item.quantity}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium">
                      Quantity
                      <input
                        type="number"
                        min={1}
                        max={sourceItem?.quantity ?? 1}
                        step={1}
                        required
                        value={exchangeQuantityInput}
                        onChange={(event) => {
                          setExchangeQuantityInput(event.target.value);
                          setReplacementPosterId("");
                          setSelectedReplacementPoster(null);
                        }}
                        onBlur={() => {
                          const maxQuantity = sourceItem?.quantity ?? 1;
                          const parsedQuantity = Number(exchangeQuantityInput);
                          const quantity = Number.isFinite(parsedQuantity)
                            ? Math.floor(parsedQuantity)
                            : 1;
                          setExchangeQuantityInput(
                            String(Math.min(maxQuantity, Math.max(1, quantity))),
                          );
                        }}
                        className="mt-1 min-h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                      />
                    </label>
                    <label className="text-xs font-medium sm:col-span-2">
                      Find replacement poster
                      <input
                        value={replacementSearch}
                        onChange={(event) => {
                          setReplacementSearch(event.target.value);
                          setReplacementPosterId("");
                          setSelectedReplacementPoster(null);
                        }}
                        minLength={2}
                        placeholder="Search poster title"
                        className="mt-1 min-h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                      />
                      <select
                        required
                        value={replacementPosterId}
                        onChange={(event) => {
                          const selectedPoster =
                            eligibleReplacementOptions.find(
                              (poster) => poster._id === event.target.value,
                            ) ?? null;
                          setReplacementPosterId(event.target.value);
                          setSelectedReplacementPoster(selectedPoster);
                          if (selectedPoster) setReplacementSearch("");
                        }}
                        className="mt-2 min-h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                      >
                        <option value="">Select an available, same-price replacement</option>
                        {[
                          ...(selectedReplacementPoster &&
                          !eligibleReplacementOptions.some(
                            (poster) => poster._id === selectedReplacementPoster._id,
                          )
                            ? [selectedReplacementPoster]
                            : []),
                          ...eligibleReplacementOptions,
                        ].map((poster) => (
                          <option key={poster._id} value={poster._id}>
                            {poster.title} · {formatPrice(poster.price)} · {poster.stock} in stock
                          </option>
                        ))}
                      </select>
                      {replacementSearch.trim().length >= 2 && eligibleReplacementOptions.length === 0 && (
                        <p className="mt-1 text-sm text-muted-foreground">
                          No matching same-price replacements were found. Try another poster title.
                        </p>
                      )}
                      <span className="mt-1 block text-muted-foreground">
                        Exchange replacements must be in stock and have the same unit price.
                      </span>
                    </label>
                  </>
                )}
              </div>
              <label className="block text-xs font-medium">
                Reason
                <textarea
                  required
                  maxLength={500}
                  value={returnMessage}
                  onChange={(event) => setReturnMessage(event.target.value)}
                  rows={3}
                  className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  placeholder="Tell us why you are requesting this."
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={
                    isSubmittingReturn ||
                    !returnMessage.trim() ||
                    (returnType === "EXCHANGE" &&
                      (!replacementPosterId ||
                        !Number.isInteger(exchangeQuantity) ||
                        exchangeQuantity < 1 ||
                        exchangeQuantity > (sourceItem?.quantity ?? 0)))
                  }
                  className="min-h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {isSubmittingReturn ? "Submitting…" : "Submit request"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsReturnFormOpen(false)}
                  className="min-h-10 px-3 text-sm font-medium underline underline-offset-4"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {(order.status === "SHIPPED" || order.status === "DELIVERED") && (
        <OrderTrackingPanel orderId={id} />
      )}

      <div className="border-t border-border bg-muted/30 px-5 sm:px-6">
        <button
          type="button"
          aria-expanded={showDetails}
          onClick={() => setShowDetails((visible) => !visible)}
          className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Order details
          <ChevronDown className={`size-4 transition-transform ${showDetails ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {showDetails && (
          <div className="grid gap-5 border-t border-border py-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <p className="font-medium">Price breakdown</p>
              <dl className="mt-2 space-y-2 text-muted-foreground">
                <div className="flex justify-between gap-4">
                  <dt>Items subtotal</dt>
                  <dd className="tabular-nums">{formatPrice(subtotal)}</dd>
                </div>
                {order.coupon && (
                  <div className="flex justify-between gap-4 text-emerald-700 dark:text-emerald-400">
                    <dt>Coupon · {order.coupon.code}</dt>
                    <dd className="tabular-nums">
                      -{formatPrice(order.coupon.discountAmount)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <dt>Shipping & delivery</dt>
                  <dd className="tabular-nums">
                    {order.shippingCost === 0 ? "Free" : formatPrice(order.shippingCost)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Tax</dt>
                  <dd className="tabular-nums">{formatPrice(order.taxAmount)}</dd>
                </div>
                <div className="flex justify-between gap-4 border-t border-border pt-2 font-semibold text-foreground">
                  <dt>Order total</dt>
                  <dd className="tabular-nums">{formatPrice(order.totalPrice)}</dd>
                </div>
              </dl>
            </div>
            <div>
              <p className="flex items-center gap-2 font-medium"><MapPin className="size-4 text-muted-foreground" aria-hidden="true" />Delivery address</p>
              <p className="mt-2 leading-6 text-muted-foreground">
                {address.street}<br />
                {address.city}, {address.state} {address.postalCode}<br />
                {address.country}
              </p>
            </div>
            <div>
              <p className="flex items-center gap-2 font-medium"><Truck className="size-4 text-muted-foreground" aria-hidden="true" />Payment & delivery</p>
              <p className="mt-2 leading-6 text-muted-foreground">
                {order.paymentDetails.method}
                {order.trackingNumber && <><br />Tracking: {order.trackingNumber}</>}
              </p>
              {order.notes && <p className="mt-2 text-muted-foreground">Note: {order.notes}</p>}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function OrdersLoading() {
  return (
    <div className="space-y-4" aria-label="Loading your orders">
      {[0, 1, 2].map((item) => (
        <div key={item} className="h-52 animate-pulse rounded-lg border border-border bg-muted/60" />
      ))}
    </div>
  );
}

export default function MyOrder() {
  return (
    <Suspense fallback={<OrdersLoading />}>
      <OrdersHistory />
    </Suspense>
  );
}

function OrdersHistory() {
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { isLoading: checkingUser } = useGetCurrentUserQuery(undefined, {
    skip: !isHydrated,
  });
  const user = useSelector((state: RootState) => state.auth.user);
  const [page, setPage] = useState(1);
  const {
    data,
    isLoading: loadingOrders,
    isFetching,
    isError,
    refetch,
  } = useGetOrdersQuery(
    { page, limit: PAGE_SIZE },
    { skip: !isHydrated || !user, pollingInterval: 5_000 },
  );

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background text-foreground">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <Link href="/posters" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" /> Continue shopping
        </Link>

        <div className="mt-7 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">Your account</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Your orders</h1>
            <p className="mt-2 text-sm text-muted-foreground">A record of the pieces you have collected.</p>
          </div>
          {data?.pagination && (
            <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <ShoppingBag className="size-4" aria-hidden="true" />
              {data.pagination.totalOrders} {data.pagination.totalOrders === 1 ? "order" : "orders"}
            </p>
          )}
        </div>

        <section className="mt-6" aria-live="polite">
          {!isHydrated || checkingUser ? (
            <OrdersLoading />
          ) : !user ? (
            <div className="flex flex-col items-center px-5 py-16 text-center">
              <ShoppingBag className="size-10 text-muted-foreground" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-semibold">Sign in to see your orders</h2>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">Your order history is saved to your account.</p>
              <Link href="/login?redirect=/myorder" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground">
                Sign in
              </Link>
            </div>
          ) : loadingOrders ? (
            <OrdersLoading />
          ) : isError ? (
            <div className="flex flex-col items-center px-5 py-16 text-center">
              <CircleAlert className="size-9 text-destructive" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold">Orders could not be loaded</h2>
              <p className="mt-2 text-sm text-muted-foreground">Check your connection and try again.</p>
              <button type="button" onClick={() => void refetch()} className="mt-5 min-h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted">
                Try again
              </button>
            </div>
          ) : data?.orders.length ? (
            <div className={isFetching ? "space-y-4 opacity-60 transition-opacity" : "space-y-4"}>
              {data.orders.map((order) => <OrderCard key={orderId(order)} order={order} />)}
            </div>
          ) : (
            <div className="flex flex-col items-center px-5 py-16 text-center">
              <PackageCheck className="size-10 text-muted-foreground" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-semibold">No orders yet</h2>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">When you place an order, its status and details will appear here.</p>
              <Link href="/posters" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground">
                Explore posters
              </Link>
            </div>
          )}
        </section>

        {data?.pagination && data.pagination.totalPages > 1 && (
          <nav aria-label="Order pages" className="mt-7 flex items-center justify-between border-t border-border pt-5">
            <button
              type="button"
              disabled={!data.pagination.hasPrevPage || isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="size-4" aria-hidden="true" /> Previous
            </button>
            <span className="text-sm text-muted-foreground">Page {data.pagination.currentPage} of {data.pagination.totalPages}</span>
            <button
              type="button"
              disabled={!data.pagination.hasNextPage || isFetching}
              onClick={() => setPage((current) => current + 1)}
              className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </nav>
        )}
      </div>
    </main>
  );
}
