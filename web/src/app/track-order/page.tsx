"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowLeft,
  CircleAlert,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MapPin,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useSelector } from "react-redux";
import OrderTrackingMap from "@/components/order-tracking/order-tracking-map";
import type { RootState } from "@/store/slices";
import {
  useGetGuestOrderTrackingQuery,
  useRequestGuestOrderTrackingOtpMutation,
  useVerifyGuestOrderTrackingOtpMutation,
  type OrderStatus,
  type OrderTrackingEvent,
} from "@/store/api/order.api";

type TrackingStep = "lookup" | "verify" | "tracking";

const formatStatus = (status: OrderStatus) =>
  status
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const formatDate = (value?: string) => {
  if (!value) return "Time not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time not available";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

const errorMessage = (error: unknown, fallback: string) => {
  if (!error || typeof error !== "object") return fallback;
  if ("status" in error && error.status === 429) {
    return "Too many attempts. Please wait a little before trying again.";
  }
  if (!("data" in error) || !error.data || typeof error.data !== "object") {
    return fallback;
  }
  const message = "message" in error.data ? error.data.message : undefined;
  return Array.isArray(message)
    ? message.join(". ")
    : typeof message === "string"
      ? message
      : fallback;
};

function TrackingTimeline({
  events,
  status,
}: {
  events: OrderTrackingEvent[];
  status: OrderStatus;
}) {
  if (events.length === 0) {
    const isPending = status === "PENDING";
    const isProcessing = status === "PROCESSING";

    return (
      <div className="rounded-lg border border-border bg-muted/30 p-5">
        <p className="font-medium">
          {isPending
            ? "Your order has been placed"
            : isProcessing
              ? "Your order is being prepared"
              : `Current status: ${formatStatus(status)}`}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {isPending
            ? "Your order is waiting for the store to accept it."
            : isProcessing
              ? "Shipment updates will appear here as soon as they are available."
              : "Order tracking details will appear here as soon as they are available."}
        </p>
      </div>
    );
  }

  return (
    <ol className="space-y-0">
      {events.map((event, index) => (
        <li
          key={`${event.timestamp ?? event.status}-${index}`}
          className="relative flex gap-4 pb-6 last:pb-0"
        >
          {index < events.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute left-[9px] top-5 h-full w-px bg-border"
            />
          )}
          <span
            aria-hidden="true"
            className={`relative mt-1 size-5 shrink-0 rounded-full border-2 ${
              index === events.length - 1
                ? "border-emerald-700 bg-emerald-700"
                : "border-emerald-700 bg-background"
            }`}
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{event.message}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatStatus(event.status)} · {formatDate(event.timestamp)}
            </p>
            {event.location && (
              <p className="mt-1 inline-flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="size-3.5" aria-hidden="true" />
                {event.location}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[calc(100vh-4rem)] flex-1 items-center justify-center bg-background text-sm text-muted-foreground">
          Loading order tracking…
        </main>
      }
    >
      <TrackOrderContent />
    </Suspense>
  );
}

function TrackOrderContent() {
  const user = useSelector((state: RootState) => state.auth.user);
  const [step, setStep] = useState<TrackingStep>("lookup");
  const [orderId, setOrderId] = useState("");
  const [email, setEmail] = useState("");
  const [submittedOrderId, setSubmittedOrderId] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [isMapVisible, setIsMapVisible] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [resendCountdown, setResendCountdown] = useState(0);
  const [requestOtp, requestState] = useRequestGuestOrderTrackingOtpMutation();
  const [verifyOtp, verifyState] = useVerifyGuestOrderTrackingOtpMutation();
  const {
    data: tracking,
    isLoading: loadingTracking,
    isFetching: refreshingTracking,
    isError: trackingFailed,
    error: trackingError,
    refetch: refetchTracking,
  } = useGetGuestOrderTrackingQuery(submittedOrderId, {
    skip: step !== "tracking" || !submittedOrderId,
    pollingInterval: 15_000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
    refetchOnMountOrArgChange: true,
  });

  useEffect(() => {
    if (step !== "verify" || resendCountdown <= 0) return;
    const timer = window.setTimeout(
      () => setResendCountdown((remaining) => Math.max(0, remaining - 1)),
      1_000,
    );
    return () => window.clearTimeout(timer);
  }, [resendCountdown, step]);

  const submitLookup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const normalizedOrderId = orderId.trim();
    const normalizedEmail = email.trim().toLowerCase();

    try {
      await requestOtp({
        orderId: normalizedOrderId,
        email: normalizedEmail,
      }).unwrap();
      setSubmittedOrderId(normalizedOrderId);
      setSubmittedEmail(normalizedEmail);
      setCode("");
      setResendCountdown(60);
      setStep("verify");
    } catch (requestError) {
      setError(
        errorMessage(
          requestError,
          "We could not start verification. Please try again.",
        ),
      );
    }
  };

  const resendCode = async () => {
    if (resendCountdown > 0 || requestState.isLoading) return;
    setError("");
    try {
      await requestOtp({
        orderId: submittedOrderId,
        email: submittedEmail,
      }).unwrap();
      setCode("");
      setResendCountdown(60);
    } catch (requestError) {
      setError(
        errorMessage(
          requestError,
          "We could not resend the code. Please try again later.",
        ),
      );
    }
  };

  const submitCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    try {
      await verifyOtp({
        orderId: submittedOrderId,
        email: submittedEmail,
        code,
      }).unwrap();
      setStep("tracking");
    } catch (verificationError) {
      setError(
        errorMessage(
          verificationError,
          "That code could not be verified. Check it and try again.",
        ),
      );
    }
  };

  const startOver = () => {
    setStep("lookup");
    setOrderId("");
    setEmail("");
    setSubmittedOrderId("");
    setSubmittedEmail("");
    setIsMapVisible(false);
    setCode("");
    setError("");
    setResendCountdown(0);
  };

  const route = (tracking?.trackingEvents ?? []).flatMap((event) =>
    event.coordinates
      ? [
          {
            ...event.coordinates,
            label: event.location || event.message,
          },
        ]
      : [],
  );
  const latestRoutePoint = route[route.length - 1];
  const status = tracking ? formatStatus(tracking.status) : "";
  const trackingIsUnauthorized =
    trackingError &&
    typeof trackingError === "object" &&
    "status" in trackingError &&
    trackingError.status === 401;

  return (
    <main className="flex-1 bg-background text-foreground">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <Link
          href="/"
          className="inline-flex min-h-9 items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to Poster Parlour
        </Link>

        <header className="mt-7 border-b border-border pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
            Order help
          </p>
          <h3 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Track your order
          </h3>
        </header>

        <section
          aria-live="polite"
          className="mt-6 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-7"
        >
          {step === "lookup" && (
            <>
              <div className="flex items-start gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-700/10 text-emerald-800 dark:text-emerald-300">
                  <PackageCheck className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold">Find your order</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Enter the full order ID and the email used at checkout.
                  </p>
                </div>
              </div>

              <form onSubmit={submitLookup} className="mt-6 space-y-4">
                <label className="block text-sm font-medium">
                  Order ID
                  <input
                    required
                    minLength={24}
                    maxLength={24}
                    pattern="[a-fA-F0-9]{24}"
                    autoCapitalize="characters"
                    autoComplete="off"
                    value={orderId}
                    onChange={(event) => setOrderId(event.target.value)}
                    placeholder="24-character order ID"
                    className="mt-1.5 min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-emerald-700"
                  />
                </label>

                <label className="block text-sm font-medium">
                  Email
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    className="mt-1.5 min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-emerald-700"
                  />
                </label>

                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={requestState.isLoading}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {requestState.isLoading ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Mail className="size-4" aria-hidden="true" />
                  )}
                  {requestState.isLoading ? "Sending code…" : "Send verification code"}
                </button>
              </form>
            </>
          )}

          {step === "verify" && (
            <>
              <div className="flex items-start gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-700/10 text-emerald-800 dark:text-emerald-300">
                  <ShieldCheck className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold">Verify your email</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    If the order details matched, a code was sent to{" "}
                    <span className="font-medium text-foreground">{submittedEmail}</span>.
                  </p>
                </div>
              </div>

              <form onSubmit={submitCode} className="mt-6 space-y-4">
                <label className="block text-sm font-medium">
                  6-digit verification code
                  <input
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    minLength={6}
                    maxLength={6}
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="Enter your code"
                    className="mt-1.5 min-h-12 w-full rounded-md border border-border bg-background px-3 text-center text-lg tracking-[0.35em] outline-none transition focus-visible:ring-2 focus-visible:ring-emerald-700"
                  />
                </label>

                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={verifyState.isLoading || code.length !== 6}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {verifyState.isLoading && (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  )}
                  {verifyState.isLoading ? "Verifying…" : "Verify and view order"}
                </button>
              </form>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm">
                <button
                  type="button"
                  disabled={resendCountdown > 0 || requestState.isLoading}
                  onClick={() => void resendCode()}
                  className="inline-flex min-h-9 items-center gap-2 font-medium text-emerald-800 underline underline-offset-4 hover:text-emerald-700 disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline dark:text-emerald-300"
                >
                  {requestState.isLoading && (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  )}
                  {resendCountdown > 0
                    ? `Resend code in 00:${String(resendCountdown).padStart(2, "0")}`
                    : "Resend code"}
                </button>
                <button
                  type="button"
                  onClick={startOver}
                  className="min-h-9 text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  Use different details
                </button>
              </div>
            </>
          )}

          {step === "tracking" && (
            <>
              {loadingTracking ? (
                <div className="flex min-h-40 flex-col items-center justify-center text-center">
                  <LoaderCircle className="size-7 animate-spin text-emerald-800" aria-hidden="true" />
                  <p className="mt-3 text-sm text-muted-foreground">
                    Loading your order updates…
                  </p>
                </div>
              ) : trackingFailed ? (
                <div className="flex flex-col items-center py-7 text-center">
                  <CircleAlert className="size-9 text-destructive" aria-hidden="true" />
                  <h2 className="mt-3 text-lg font-semibold">
                    {trackingIsUnauthorized
                      ? "Verification expired"
                      : "Tracking could not be loaded"}
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-muted-foreground">
                    {trackingIsUnauthorized
                      ? "Please request a new verification code to access this order."
                      : "Check your connection and try again."}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    {trackingIsUnauthorized ? (
                      <button
                        type="button"
                        onClick={startOver}
                        className="min-h-10 rounded-md bg-emerald-900 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        Verify again
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void refetchTracking()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
                      >
                        <RefreshCw className="size-4" aria-hidden="true" />
                        Try again
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={startOver}
                      className="min-h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
                    >
                      Start over
                    </button>
                  </div>
                </div>
              ) : tracking ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Order</p>
                      <h2 className="mt-1 break-all font-mono text-sm font-semibold">
                        {submittedOrderId}
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-2 rounded-full bg-emerald-700/10 px-3 py-1.5 text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                      <PackageCheck className="size-4" aria-hidden="true" />
                      {status}
                    </span>
                  </div>

                  {tracking.trackingNumber && (
                    <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
                      <span className="text-sm text-muted-foreground">Tracking number</span>
                      <span className="break-all font-mono text-sm font-medium">
                        {tracking.trackingNumber}
                      </span>
                    </div>
                  )}

                  <div className="mt-7">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">Order updates</h3>
                      </div>
                      <button
                        type="button"
                        disabled={refreshingTracking}
                        onClick={() => void refetchTracking()}
                        className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`size-3.5 ${refreshingTracking ? "animate-spin" : ""}`}
                          aria-hidden="true"
                        />
                        Refresh updates
                      </button>
                    </div>
                    <TrackingTimeline
                      events={tracking.trackingEvents ?? []}
                      status={tracking.status}
                    />
                  </div>

                  {latestRoutePoint && (
                    <div className="mt-7">
                      <h3 className="mb-1 font-semibold">Shipment map</h3>
                      <button
                        type="button"
                        aria-expanded={isMapVisible}
                        aria-controls={`guest-order-tracking-map-${submittedOrderId}`}
                        onClick={() => setIsMapVisible((visible) => !visible)}
                        className="min-h-9 text-sm font-medium text-emerald-700 underline underline-offset-4 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                      >
                        {isMapVisible ? "Hide map" : "View on map"}
                      </button>
                      {isMapVisible && (
                        <div
                          id={`guest-order-tracking-map-${submittedOrderId}`}
                          className="mt-3"
                        >
                          <OrderTrackingMap
                            currentLocation={latestRoutePoint}
                            route={route}
                          />
                          <p className="mt-2 text-xs text-muted-foreground">
                            Map uses the location details included in your shipment updates.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                    <Link
                      href="/myorder"
                      className="text-sm font-medium text-emerald-800 underline underline-offset-4 hover:text-emerald-700 dark:text-emerald-300"
                    >
                      {user ? "View all your orders" : "Sign in to view all your orders"}
                    </Link>
                    <button
                      type="button"
                      onClick={startOver}
                      className="min-h-9 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
                    >
                      Track another order
                    </button>
                  </div>
                </>
              ) : null}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
