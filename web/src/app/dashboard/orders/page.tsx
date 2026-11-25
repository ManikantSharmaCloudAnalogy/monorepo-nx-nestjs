"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Clock3,
  MapPin,
  PackageCheck,
  RefreshCw,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useAcceptOrderMutation,
  useAddOrderTrackingEventMutation,
  useGetAdminOrdersQuery,
  useMarkCodPaymentReceivedMutation,
  useMarkOrderDeliveredMutation,
  useRefundCancelledOrderMutation,
  useResolveOrderReturnMutation,
  useCompleteOrderReturnMutation,
  useConfirmManualReturnRefundMutation,
  useShipOrderMutation,
  type OrderResponse,
  type OrderMilestoneTrackingDto,
  type OrderStatus,
  type UpdateOrderTrackingDto,
} from "@/store/api/order.api";

const PAGE_SIZE = 10;
const DEFAULT_SHIPMENT_TRACKING = {
  location: "Sector 90, PIN 201305",
  latitude: "28.5124624",
  longitude: "77.4115052",
};

const findLocationCoordinates = async (
  location: string,
): Promise<{ latitude: number; longitude: number } | null> => {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({
    q: location,
    format: "jsonv2",
    limit: "1",
  }).toString();
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`OpenStreetMap search failed with status ${response.status}`);
  }

  const results: { lat: string; lon: string }[] = await response.json();
  const result = results[0];
  if (!result) return null;

  const latitude = Number(result.lat);
  const longitude = Number(result.lon);
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error("OpenStreetMap returned invalid coordinates");
  }
  return { latitude, longitude };
};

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

const trackingStatusTerms =
  /\b(?:ship(?:ped|ping|ments?|s)?|deliver(?:ed|ing|y|ies)?)\b/i;

const hasForbiddenTrackingStatusTerm = (message: string) =>
  trackingStatusTerms.test(message.replace(/\bout\s+(?:for|of)\s+delivery\b/gi, ""));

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
  isSavingTracking,
  onAccept,
  onShip,
  onDeliver,
  onRecordCodPayment,
  onRetryRefund,
  onResolveReturn,
  onCompleteReturn,
  onConfirmManualReturn,
  onAddTracking,
}: {
  order: OrderResponse;
  isUpdating: boolean;
  isSavingTracking: boolean;
  onAccept: (id: string) => void;
  onShip: (id: string, tracking: OrderMilestoneTrackingDto) => Promise<boolean>;
  onDeliver: (order: OrderResponse, tracking: OrderMilestoneTrackingDto) => Promise<boolean>;
  onRecordCodPayment: (id: string) => void;
  onRetryRefund: (id: string) => void;
  onResolveReturn: (
    id: string,
    decision: "ACCEPT" | "REJECT",
    reason?: string,
  ) => void;
  onCompleteReturn: (id: string) => void;
  onConfirmManualReturn: (id: string) => void;
  onAddTracking: (id: string, tracking: UpdateOrderTrackingDto) => Promise<boolean>;
}) {
  const [completedRefundTimestamp, setCompletedRefundTimestamp] = useState<string | null>(null);
  const [trackingMessage, setTrackingMessage] = useState("");
  const [trackingLocation, setTrackingLocation] = useState("");
  const [trackingLatitude, setTrackingLatitude] = useState("");
  const [trackingLongitude, setTrackingLongitude] = useState("");
  const [isGeocodingLocation, setIsGeocodingLocation] = useState(false);
  const [geocodingMessage, setGeocodingMessage] = useState("");
  const geocodingRequestId = useRef(0);
  const [milestoneAction, setMilestoneAction] = useState<"SHIPPED" | "DELIVERED" | null>(null);
  const [milestoneLocation, setMilestoneLocation] = useState("");
  const [milestoneLatitude, setMilestoneLatitude] = useState("");
  const [milestoneLongitude, setMilestoneLongitude] = useState("");
  const [isGeocodingMilestone, setIsGeocodingMilestone] = useState(false);
  const [milestoneGeocodingMessage, setMilestoneGeocodingMessage] = useState("");
  const milestoneGeocodingRequestId = useRef(0);
  const id = getOrderId(order);
  const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
  const address = order.shippingAddress;
  const statusLabel =
    order.returnRequest?.type === "EXCHANGE"
      ? order.returnRequest.status === "REQUESTED"
        ? "Exchange requested"
        : order.returnRequest.status === "REJECTED"
          ? "Exchange rejected"
          : order.status === "SHIPPED"
            ? "Exchange shipped"
            : order.status === "DELIVERED"
              ? "Exchange delivered"
              : "Exchange processing"
      : statusLabels[order.status];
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
  const canUpdateTracking = order.status === "SHIPPED";
  const hasForbiddenTrackingTerm =
    hasForbiddenTrackingStatusTerm(trackingMessage);

  const submitTrackingUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasForbiddenTrackingStatusTerm(trackingMessage)) {
      toast.error(
        "Do not include shipping or delivery status words in a tracking update. Use the status buttons instead.",
      );
      return;
    }

    const hasLatitude = trackingLatitude.trim() !== "";
    const hasLongitude = trackingLongitude.trim() !== "";
    if (hasLatitude !== hasLongitude) {
      toast.error("Enter both latitude and longitude, or leave both blank.");
      return;
    }

    const tracking: UpdateOrderTrackingDto = {
      message: trackingMessage.trim(),
      ...(trackingLocation.trim() ? { location: trackingLocation.trim() } : {}),
      ...(hasLatitude && hasLongitude
        ? {
            latitude: Number(trackingLatitude),
            longitude: Number(trackingLongitude),
          }
        : {}),
    };
    if (await onAddTracking(id, tracking)) {
      setTrackingMessage("");
      setTrackingLocation("");
      setTrackingLatitude("");
      setTrackingLongitude("");
    }
  };

  const lookupTrackingLocation = async () => {
    const query = trackingLocation.trim();
    if (!query || trackingLatitude.trim() || trackingLongitude.trim()) return;

    const requestId = ++geocodingRequestId.current;
    setIsGeocodingLocation(true);
    setGeocodingMessage("Searching OpenStreetMap for coordinates…");
    try {
      const coordinates = await findLocationCoordinates(query);
      if (requestId !== geocodingRequestId.current) return;

      if (!coordinates) {
        setGeocodingMessage("Location not found. Enter latitude and longitude manually.");
        return;
      }

      setTrackingLatitude(String(coordinates.latitude));
      setTrackingLongitude(String(coordinates.longitude));
      setGeocodingMessage("Coordinates filled from OpenStreetMap. You can edit them if needed.");
    } catch {
      if (requestId !== geocodingRequestId.current) return;
      setGeocodingMessage("Could not find coordinates. Enter latitude and longitude manually.");
    } finally {
      if (requestId === geocodingRequestId.current) {
        setIsGeocodingLocation(false);
      }
    }
  };

  const submitMilestone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!milestoneAction) return;
    if (
      !milestoneLocation.trim() ||
      !milestoneLatitude.trim() ||
      !milestoneLongitude.trim()
    ) {
      toast.error("Enter a location, latitude, and longitude before continuing.");
      return;
    }

    const latitude = Number(milestoneLatitude);
    const longitude = Number(milestoneLongitude);
    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    ) {
      toast.error("Enter valid latitude and longitude coordinates.");
      return;
    }

    const tracking: OrderMilestoneTrackingDto = {
      location: milestoneLocation.trim(),
      latitude,
      longitude,
    };
    const saved =
      milestoneAction === "SHIPPED"
        ? await onShip(id, tracking)
        : await onDeliver(order, tracking);
    if (saved) {
      setMilestoneAction(null);
      setMilestoneLocation("");
      setMilestoneLatitude("");
      setMilestoneLongitude("");
    }
  };

  const openMilestoneForm = (action: "SHIPPED" | "DELIVERED") => {
    const requestId = ++milestoneGeocodingRequestId.current;
    const shippingAddress = order.shippingAddress;
    const addressQuery =
      action === "DELIVERED"
        ? [
            shippingAddress.street,
            shippingAddress.city,
            shippingAddress.state,
            shippingAddress.postalCode,
            shippingAddress.country,
          ]
            .filter((part) => part.trim())
            .join(", ")
        : "";
    const location =
      action === "SHIPPED" ? DEFAULT_SHIPMENT_TRACKING.location : addressQuery;
    setMilestoneLocation(location);
    setMilestoneLatitude(action === "SHIPPED" ? DEFAULT_SHIPMENT_TRACKING.latitude : "");
    setMilestoneLongitude(action === "SHIPPED" ? DEFAULT_SHIPMENT_TRACKING.longitude : "");
    setMilestoneGeocodingMessage(
      action === "DELIVERED" && addressQuery
        ? "Looking up the checkout shipping address…"
        : "",
    );
    setIsGeocodingMilestone(action === "DELIVERED" && Boolean(addressQuery));
    setMilestoneAction(action);

    if (action !== "DELIVERED" || !addressQuery) return;
    void findLocationCoordinates(addressQuery)
      .then((coordinates) => {
        if (requestId !== milestoneGeocodingRequestId.current) return;
        if (!coordinates) {
          setMilestoneGeocodingMessage(
            "Shipping address not found. Enter delivery coordinates manually.",
          );
          return;
        }
        setMilestoneLatitude(String(coordinates.latitude));
        setMilestoneLongitude(String(coordinates.longitude));
        setMilestoneGeocodingMessage(
          "Coordinates filled from the checkout shipping address. You can edit them if needed.",
        );
      })
      .catch(() => {
        if (requestId !== milestoneGeocodingRequestId.current) return;
        setMilestoneGeocodingMessage(
          "Could not look up the shipping address. Enter delivery coordinates manually.",
        );
      })
      .finally(() => {
        if (requestId === milestoneGeocodingRequestId.current) {
          setIsGeocodingMilestone(false);
        }
      });
  };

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
          {statusLabel}
        </span>
      </div>

      {order.returnRequest && (
        <div className="border-b border-zinc-200 bg-amber-50/60 px-4 py-3 text-sm sm:px-5">
          <p className="font-semibold">
            {order.returnRequest.type === "EXCHANGE" ? "Exchange" : "Return"} request ·{" "}
            {order.returnRequest.type === "EXCHANGE" &&
            order.returnRequest.status !== "REQUESTED" &&
            order.returnRequest.status !== "REJECTED"
              ? order.status.toLowerCase()
              : order.returnRequest.status.replaceAll("_", " ").toLowerCase()}
          </p>
          <p className="mt-1 text-zinc-700">{order.returnRequest.message}</p>
          {order.returnRequest.type === "EXCHANGE" && (
            <p className="mt-1 text-xs text-zinc-600">
              Item {order.returnRequest.sourcePosterId?.slice(-6).toUpperCase()} ×{" "}
              {order.returnRequest.quantity} → replacement{" "}
              {order.returnRequest.replacementPosterId?.slice(-6).toUpperCase()}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-5 px-4 py-5 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,0.7fr)_auto]">
        <div className="min-w-0">
          <h2 className="font-semibold">
            {order.customer?.name || "Customer details unavailable"}
          </h2>
          {order.customer?.email && (
            <p className="mt-1 break-all text-sm text-zinc-600">
              {order.customer.email}
            </p>
          )}
          {order.customer?.phone && (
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
                    : order.refundStatus === "MANUAL_PENDING"
                      ? "Manual refund pending"
                    : order.refundStatus === "FAILED"
                    ? "Refund failed"
                    : order.status === "CANCELLED" && !order.isPaid
                      ? "Cancelled"
                      : order.isPaid
                        ? "Paid"
                        : "Payment due"
            }
          </p>
          {order.coupon && (
            <p className="mt-1 text-xs font-medium text-emerald-700">
              Coupon {order.coupon.code} · {formatPrice(order.coupon.discountAmount)} off
            </p>
          )}
          {order.refundStatus === "FAILED" && (
            <p className="mt-1 text-xs text-rose-700">Refund failed. Retry it or contact the payment provider.</p>
          )}
          {order.refundStatus === "MANUAL_PENDING" && (
            <p className="mt-1 text-xs text-amber-700">COD refund is awaiting confirmation.</p>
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
          {order.returnRequest?.status === "REQUESTED" && (
            <>
              <Button
                variant="outline"
                disabled={isUpdating}
                onClick={() => {
                  const reason = window.prompt(
                    order.returnRequest?.type === "EXCHANGE"
                      ? "Why is this exchange being cancelled?"
                      : "Why is this return request being rejected?",
                  );
                  if (reason === null) return;
                  if (!reason.trim()) {
                    toast.error(
                      order.returnRequest?.type === "EXCHANGE"
                        ? "Enter a reason before cancelling this exchange."
                        : "Enter a reason before rejecting this return.",
                    );
                    return;
                  }
                  onResolveReturn(id, "REJECT", reason.trim());
                }}
              >
                {order.returnRequest.type === "EXCHANGE"
                  ? "Cancel exchange"
                  : "Reject return"}
              </Button>
              <Button
                disabled={isUpdating}
                onClick={() => onResolveReturn(id, "ACCEPT")}
              >
                {order.returnRequest.type === "EXCHANGE"
                  ? "Accept exchange"
                  : "Approve return"}
              </Button>
            </>
          )}
          {order.returnRequest?.status === "APPROVED" &&
            order.returnRequest.type === "RETURN" && (
              <Button disabled={isUpdating} onClick={() => onCompleteReturn(id)}>
                Confirm received & inspected
              </Button>
            )}
          {order.returnRequest?.type === "EXCHANGE" &&
            (order.returnRequest.status === "APPROVED" ||
              order.returnRequest.status === "EXCHANGE_PROCESSING") &&
            order.status === "RETURN_REQUESTED" && (
              <Button
                disabled={isUpdating}
                onClick={() => onResolveReturn(id, "ACCEPT")}
              >
                Retry exchange
              </Button>
          )}
          {order.returnRequest?.status === "MANUAL_REFUND_PENDING" && (
            <Button
              disabled={isUpdating}
              onClick={() => onConfirmManualReturn(id)}
            >
              Confirm  refund paid
            </Button>
          )}
          {order.status === "PENDING" && (
            <Button disabled={isUpdating} onClick={() => onAccept(id)}>
              Accept order
            </Button>
          )}
          {order.status === "PROCESSING" && (
            <Button disabled={isUpdating} onClick={() => openMilestoneForm("SHIPPED")}>
              <Truck aria-hidden="true" />
              Mark shipped
            </Button>
          )}
          {order.status === "SHIPPED" && (
            <Button disabled={isUpdating} onClick={() => openMilestoneForm("DELIVERED")}>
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
            (["CANCELLED", "CANCELLED_REFUNDED", "RETURNED"].includes(order.status) &&
              !canRetryRefund) ||
            (order.status === "DELIVERED" &&
              !(order.paymentDetails.method === "COD" && !order.isPaid) &&
              !order.returnRequest)
          ) && (
            <span className="text-sm text-zinc-500">No order actions available</span>
          )}
        </div>
      </div>
      {milestoneAction && (
        <form
          onSubmit={(event) => void submitMilestone(event)}
          className="border-t border-zinc-200 bg-indigo-50/60 px-4 py-4 sm:px-5"
        >
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-indigo-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold">
              {milestoneAction === "SHIPPED" ? "Shipment location" : "Delivery location"}
            </h3>
          </div>
          <p className="mt-1 text-xs text-zinc-600">
            {milestoneAction === "SHIPPED"
              ? "Shipment location and coordinates are prefilled. Update them if this shipment starts elsewhere."
              : "The checkout shipping address is used to find delivery coordinates. If lookup fails, enter coordinates manually."}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-zinc-700 sm:col-span-2">
              Location
              <input
                required
                readOnly={milestoneAction === "SHIPPED"}
                maxLength={160}
                value={milestoneLocation}
                onChange={(event) => {
                  if (milestoneAction === "DELIVERED") {
                    milestoneGeocodingRequestId.current += 1;
                    setIsGeocodingMilestone(false);
                    setMilestoneLatitude("");
                    setMilestoneLongitude("");
                    setMilestoneGeocodingMessage(
                      "Address changed. Enter the delivery coordinates manually.",
                    );
                  }
                  setMilestoneLocation(event.target.value);
                }}
                placeholder="e.g. Jaipur distribution center"
                className="mt-1 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-zinc-600"
              />
            </label>
            <label className="text-xs font-medium text-zinc-700">
              Latitude
              <input
                required
                readOnly={milestoneAction === "SHIPPED"}
                type="number"
                min={-90}
                max={90}
                step="any"
                value={milestoneLatitude}
                onChange={(event) => {
                  milestoneGeocodingRequestId.current += 1;
                  setIsGeocodingMilestone(false);
                  setMilestoneLatitude(event.target.value);
                  if (milestoneAction === "DELIVERED") {
                    setMilestoneGeocodingMessage("Enter delivery coordinates manually.");
                  }
                }}
                placeholder="26.9124"
                className="mt-1 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-zinc-600"
              />
            </label>
            <label className="text-xs font-medium text-zinc-700">
              Longitude
              <input
                required
                readOnly={milestoneAction === "SHIPPED"}
                type="number"
                min={-180}
                max={180}
                step="any"
                value={milestoneLongitude}
                onChange={(event) => {
                  milestoneGeocodingRequestId.current += 1;
                  setIsGeocodingMilestone(false);
                  setMilestoneLongitude(event.target.value);
                  if (milestoneAction === "DELIVERED") {
                    setMilestoneGeocodingMessage("Enter delivery coordinates manually.");
                  }
                }}
                placeholder="75.7873"
                className="mt-1 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-zinc-600"
              />
            </label>
          </div>
          {milestoneAction === "DELIVERED" && (
            <p className="mt-2 text-xs text-zinc-600" role="status">
              {milestoneGeocodingMessage || "You can enter delivery coordinates manually."}
              {" "}Location lookup: ©{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                OpenStreetMap contributors
              </a>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={isUpdating || isGeocodingMilestone}
            >
              {isUpdating
                ? "Saving…"
                : milestoneAction === "SHIPPED"
                  ? "Save location & mark shipped"
                  : "Save location & confirm delivered"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isUpdating}
              onClick={() => {
                milestoneGeocodingRequestId.current += 1;
                setIsGeocodingMilestone(false);
                setMilestoneAction(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {canUpdateTracking && (
        <form
          onSubmit={(event) => void submitTrackingUpdate(event)}
          className="border-t border-zinc-200 bg-zinc-50 px-4 py-4 sm:px-5"
        >
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-zinc-600" aria-hidden="true" />
            <h3 className="text-sm font-semibold">Add tracking update</h3>
          </div>
          {order.trackingEvents?.length ? (
            <p className="mt-1 text-xs text-zinc-500">
              Latest update:{" "}
              {order.trackingEvents[order.trackingEvents.length - 1]?.message ??
                "Tracking update unavailable."}
            </p>
          ) : (
            <p className="mt-1 text-xs text-zinc-500">
              Updates are saved to the customer-visible tracking history.
            </p>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-zinc-700 sm:col-span-2">
              Update message
              <input
                required
                maxLength={300}
                value={trackingMessage}
                onChange={(event) => setTrackingMessage(event.target.value)}
                placeholder="e.g. Parcel reached Jaipur distribution center"
                className="mt-1 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-zinc-600"
              />
            </label>
            {hasForbiddenTrackingTerm && (
              <p role="alert" className="text-xs font-medium text-rose-700 sm:col-span-2">
                Shipping and delivery status words are not allowed here. Use the status buttons for those updates.
              </p>
            )}
            <label className="text-xs font-medium text-zinc-700">
              Location (optional)
              <input
                maxLength={160}
                value={trackingLocation}
                onChange={(event) => {
                  geocodingRequestId.current += 1;
                  setIsGeocodingLocation(false);
                  setGeocodingMessage("");
                  setTrackingLocation(event.target.value);
                  setTrackingLatitude("");
                  setTrackingLongitude("");
                }}
                onBlur={() => void lookupTrackingLocation()}
                placeholder="e.g. Jaipur distribution center"
                className="mt-1 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-zinc-600"
              />
            </label>
            <p className="text-xs text-zinc-500 sm:col-span-2" role="status">
              {geocodingMessage ||
                "Coordinates are searched when you leave the location field. You can enter them manually if lookup fails."}
              {" "}Location lookup: ©{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                OpenStreetMap contributors
              </a>
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-zinc-700">
                Latitude (optional)
                <input
                  type="number"
                  min={-90}
                  max={90}
                  step="any"
                  value={trackingLatitude}
                  onChange={(event) => {
                    geocodingRequestId.current += 1;
                    setIsGeocodingLocation(false);
                    setGeocodingMessage("Enter coordinates manually.");
                    setTrackingLatitude(event.target.value);
                  }}
                  placeholder="26.9124"
                  className="mt-1 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-zinc-600"
                />
              </label>
              <label className="text-xs font-medium text-zinc-700">
                Longitude (optional)
                <input
                  type="number"
                  min={-180}
                  max={180}
                  step="any"
                  value={trackingLongitude}
                  onChange={(event) => {
                    geocodingRequestId.current += 1;
                    setIsGeocodingLocation(false);
                    setGeocodingMessage("Enter coordinates manually.");
                    setTrackingLongitude(event.target.value);
                  }}
                  placeholder="75.7873"
                  className="mt-1 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-zinc-600"
                />
              </label>
            </div>
          </div>
          <Button
            type="submit"
            className="mt-3"
            disabled={
              isUpdating ||
              isGeocodingLocation ||
              !trackingMessage.trim() ||
              hasForbiddenTrackingTerm
            }
          >
            {isSavingTracking ? "Saving update…" : "Save tracking update"}
          </Button>
        </form>
      )}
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
  const [addOrderTrackingEvent, { isLoading: updatingTracking }] =
    useAddOrderTrackingEventMutation();
  const [markOrderDelivered, { isLoading: delivering }] = useMarkOrderDeliveredMutation();
  const [markCodPaymentReceived, { isLoading: recordingCodPayment }] =
    useMarkCodPaymentReceivedMutation();
  const [refundCancelledOrder, { isLoading: refunding }] =
    useRefundCancelledOrderMutation();
  const [resolveOrderReturn, { isLoading: resolvingReturn }] =
    useResolveOrderReturnMutation();
  const [completeOrderReturn, { isLoading: completingReturn }] =
    useCompleteOrderReturnMutation();
  const [confirmManualReturnRefund, { isLoading: confirmingManualRefund }] =
    useConfirmManualReturnRefundMutation();
  const isUpdating =
    accepting ||
    shipping ||
    updatingTracking ||
    delivering ||
    recordingCodPayment ||
    refunding ||
    resolvingReturn ||
    completingReturn ||
    confirmingManualRefund;

  const submitTrackingUpdate = async (
    id: string,
    tracking: UpdateOrderTrackingDto,
  ): Promise<boolean> => {
    try {
      await addOrderTrackingEvent({ id, tracking }).unwrap();
      toast.success("Tracking update saved.");
      return true;
    } catch (error) {
      toast.error(`Tracking update could not be saved. ${getErrorMessage(error)}`);
      return false;
    }
  };

  const runOrderAction = async (
    id: string,
    action: (orderId: string) => { unwrap: () => Promise<unknown> },
    successMessage: string,
    failureMessage: string,
  ): Promise<boolean> => {
    try {
      await action(id).unwrap();
      toast.success(successMessage);
      return true;
    } catch (error) {
      toast.error(`${failureMessage} ${getErrorMessage(error)}`);
      return false;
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
                  isSavingTracking={updatingTracking}
                  onAccept={(id) =>
                    void runOrderAction(id, acceptOrder, "Order accepted for processing.", "Order could not be accepted.")
                  }
                  onShip={(id, tracking) =>
                    runOrderAction(
                      id,
                      (orderId) => shipOrder({ id: orderId, tracking }),
                      "Order marked as shipped.",
                      "Order could not be marked shipped.",
                    )
                  }
                  onDeliver={(order, tracking) => {
                    const isCod = order.paymentDetails.method === "COD";
                    if (
                      isCod &&
                      !order.isPaid &&
                      !window.confirm(
                        `Have you collected ${formatPrice(order.totalPrice)} from the customer? Confirming will mark this COD order as paid and delivered.`,
                      )
                    ) {
                      toast.info("Payment is still due. The order was not marked delivered.");
                      return Promise.resolve(false);
                    }

                    return runOrderAction(
                      getOrderId(order),
                      (id) =>
                        markOrderDelivered({
                          id,
                          tracking,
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
                  onResolveReturn={(id, decision, reason) =>
                    void runOrderAction(
                      id,
                      (orderId) => resolveOrderReturn({ id: orderId, decision, reason }),
                      decision === "ACCEPT"
                        ? order.returnRequest?.type === "EXCHANGE"
                          ? "Exchange accepted; replacement processing started."
                          : "Return request approved."
                        : order.returnRequest?.type === "EXCHANGE"
                          ? "Exchange cancelled."
                          : "Return request rejected.",
                      "Return or exchange request could not be updated.",
                    )
                  }
                  onCompleteReturn={(id) =>
                    void runOrderAction(
                      id,
                      completeOrderReturn,
                      "Return received; refund is processing.",
                      "Return could not be completed.",
                    )
                  }
                  onConfirmManualReturn={(id) => {
                    void runOrderAction(
                      id,
                      confirmManualReturnRefund,
                      "COD refund processing started.",
                      "COD refund processing could not be started.",
                    );
                  }}
                  onAddTracking={submitTrackingUpdate}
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
