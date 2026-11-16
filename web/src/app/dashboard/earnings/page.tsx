"use client";

import Link from "next/link";
import { Suspense, useSyncExternalStore } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import { useGetAdminEarningsQuery } from "@/store/api/order.api";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);

export default function EarningsPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] flex-1 animate-pulse bg-white px-5 py-8">
          <div className="mx-auto h-8 max-w-7xl rounded bg-zinc-200" />
        </main>
      }
    >
      <AdminEarnings />
    </Suspense>
  );
}

function AdminEarnings() {
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const { data: user, isLoading: checkingAccount } = useGetCurrentUserQuery(
    undefined,
    { skip: !isHydrated },
  );
  const isAdmin =
    user?.role === "ADMIN" &&
    user.email?.toLowerCase().endsWith("@cloudanalogy.com");
  const {
    data,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetAdminEarningsQuery(undefined, {
    skip: !isAdmin,
    pollingInterval: 30000,
    refetchOnFocus: true,
  });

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
          Earnings are available only to signed-in @cloudanalogy.com administrators.
        </p>
        <Link href="/posters" className="mt-5 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">
          Back to posters
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <Link href="/dashboard" className="mb-3 inline-flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-950">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Admin dashboard
            </Link>
            <p className="text-xs font-semibold uppercase text-zinc-500">Store management</p>
            <h1 className="mt-1 text-2xl font-semibold">Poster earnings</h1>
            <p className="mt-1 max-w-2xl text-sm text-zinc-600">
              All-time poster item revenue in INR. Shipping and tax are excluded;
              confirmed refunds are deducted. Pending refunds are shown separately.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex h-10 items-center gap-2 border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
          >
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </div>

        {isLoading ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="h-36 animate-pulse rounded-lg border border-zinc-200 bg-zinc-50" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="mt-6 border border-red-200 bg-red-50 p-5 text-sm text-red-800">
            Earnings could not be loaded. Please try again.
            <button type="button" onClick={() => void refetch()} className="ml-2 font-semibold underline">
              Retry
            </button>
          </div>
        ) : data ? (
          <>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <article className="rounded-lg border border-emerald-200 bg-emerald-50 p-5">
                <p className="text-sm font-medium text-emerald-900">Net poster earnings</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight text-emerald-950">
                  {formatPrice(data.netPosterEarnings)}
                </p>
                <p className="mt-2 text-xs text-emerald-900">Collected poster sales after confirmed refunds</p>
              </article>
              <article className="rounded-lg border border-zinc-200 bg-white p-5">
                <p className="text-sm font-medium text-zinc-600">Gross poster sales</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {formatPrice(data.grossPosterSales)}
                </p>
                <p className="mt-2 text-xs text-zinc-500">{data.paidOrderCount} currently paid orders</p>
              </article>
              <article className="rounded-lg border border-zinc-200 bg-white p-5">
                <p className="text-sm font-medium text-zinc-600">Confirmed refunds</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {formatPrice(data.refundedPosterSales)}
                </p>
                <p className="mt-2 text-xs text-zinc-500">{data.refundedOrderCount} refunded orders</p>
              </article>
            </div>

            <section aria-labelledby="pending-refunds-heading" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-5">
              <h2 id="pending-refunds-heading" className="font-semibold text-amber-950">Pending refunds</h2>
              <p className="mt-1 text-sm text-amber-900">
                {formatPrice(data.pendingRefundPosterSales)} across {data.pendingRefundOrderCount} orders.
                These amounts remain in earnings until the refund is confirmed.
              </p>
            </section>
          </>
        ) : null}
      </section>
    </main>
  );
}
