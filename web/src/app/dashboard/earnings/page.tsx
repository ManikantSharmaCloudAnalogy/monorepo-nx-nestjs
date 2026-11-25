"use client";

import Link from "next/link";
import { Suspense, useState, useSyncExternalStore } from "react";
import { ArrowDownToLine, ArrowLeft, RefreshCw } from "lucide-react";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import { useGetAdminEarningsQuery } from "@/store/api/order.api";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);

const csvCell = (value: string | number) =>
  `"${String(value).replace(/"/g, '""')}"`;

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
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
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
  const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);
  const {
    data,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetAdminEarningsQuery(
    {
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    },
    {
    skip: !isAdmin || invalidDateRange,
    pollingInterval: 30000,
    refetchOnFocus: true,
    },
  );
  const totalCollected = data
    ? data.netPosterEarnings + data.shippingCollected + data.taxCollected
    : 0;

  const exportCsv = () => {
    if (!data || invalidDateRange || isFetching) return;
    const rows: (string | number)[][] = [
      ["Report", "Admin poster earnings"],
      ["Order date range (IST)", `${startDate || "Beginning"} to ${endDate || "No end date"}`],
      ["Gross poster sales before discounts (INR)", data.grossPosterSales],
      ["Coupon discounts (INR)", data.couponDiscounts],
      ["Confirmed refunds (INR)", data.refundedPosterSales],
      ["Net poster earnings (INR)", data.netPosterEarnings],
      ["Shipping collected after confirmed refunds (INR)", data.shippingCollected],
      ["Tax collected after confirmed refunds (INR)", data.taxCollected],
      ["Total collected (INR)", totalCollected],
      ["Paid orders", data.paidOrderCount],
      ["Refunded orders", data.refundedOrderCount],
      ["Pending refund sales (INR)", data.pendingRefundPosterSales],
      ["Pending refund orders", data.pendingRefundOrderCount],
      ["Generated at (UTC)", new Date().toISOString()],
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const file = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `poster-earnings-${startDate || "all-time"}-to-${endDate || "today"}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs font-medium text-zinc-600">
              Order date from (IST)
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(event) => setStartDate(event.target.value)}
                className="h-10 rounded-md border border-zinc-200 px-2 text-sm text-zinc-950"
              />
            </label>
            <label className="grid gap-1 text-xs font-medium text-zinc-600">
              Order date to (IST)
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(event) => setEndDate(event.target.value)}
                className="h-10 rounded-md border border-zinc-200 px-2 text-sm text-zinc-950"
              />
            </label>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching || invalidDateRange}
              aria-label="Refresh earnings"
              className="inline-flex h-10 items-center gap-2 border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
            >
              <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!data || isFetching || invalidDateRange}
              className="inline-flex h-10 items-center gap-2 border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
            >
              <ArrowDownToLine className="size-4" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        {invalidDateRange ? (
          <div role="alert" className="mt-6 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Start date cannot be after end date.
          </div>
        ) : isLoading ? (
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
              <article className="rounded-lg border border-emerald-200 bg-emerald-200 p-5">
                <p className="text-sm font-medium text-emerald-900">Net poster earnings</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight text-emerald-950">
                  {formatPrice(data.netPosterEarnings)}
                </p>
                <p className="mt-2 text-xs text-emerald-900">After coupon discounts and confirmed refunds</p>
              </article>
              <article className="rounded-lg border border-zinc-200 bg-slate-50 p-5">
                <p className="text-sm font-medium text-zinc-600">Gross poster sales</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {formatPrice(data.grossPosterSales)}
                </p>
                <p className="mt-2 text-xs text-zinc-500">Before coupon discounts · {data.paidOrderCount} currently paid orders</p>
              </article>
              <article className="rounded-lg border border-violet-200 bg-violet-50 p-5">
                <p className="text-sm font-medium text-violet-900">Coupon discounts</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight text-violet-950">
                  {formatPrice(data.couponDiscounts)}
                </p>
                <p className="mt-2 text-xs text-violet-900">Discounts granted on paid and refunded orders</p>
              </article>
              <article className="rounded-lg border border-zinc-200 bg-slate-50 p-5">
                <p className="text-sm font-medium text-zinc-600">Confirmed refunds</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {formatPrice(data.refundedPosterSales)}
                </p>
                <p className="mt-2 text-xs text-zinc-500">{data.refundedOrderCount} refunded orders</p>
              </article>
              <article className="rounded-lg border border-zinc-200 bg-slate-50 p-5">
                <p className="text-sm font-medium text-zinc-600">Shipping collected</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {formatPrice(data.shippingCollected)}
                </p>
                <p className="mt-2 text-xs text-zinc-500">After confirmed refunds</p>
              </article>
              <article className="rounded-lg border border-zinc-200 bg-slate-50 p-5">
                <p className="text-sm font-medium text-zinc-600">Tax collected</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {formatPrice(data.taxCollected)}
                </p>
                <p className="mt-2 text-xs text-zinc-500">After confirmed refunds</p>
              </article>
              <article className="rounded-lg border border-zinc-200 bg-slate-100 p-5">
                <p className="text-sm font-medium text-zinc-600">Total collected</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight">
                  {formatPrice(totalCollected)}
                </p>
                <p className="mt-2 text-xs text-zinc-500">
                  Net poster earnings + shipping + tax
                </p>
              </article>
            </div>

            <section aria-labelledby="pending-refunds-heading" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-5">
              <h2 id="pending-refunds-heading" className="font-semibold text-amber-950">Pending refunds</h2>
              <p className="mt-1 text-sm text-amber-900">
                {formatPrice(data.pendingRefundPosterSales)} across {data.pendingRefundOrderCount} orders.
              </p>
            </section>
          </>
        ) : null}
      </section>
    </main>
  );
}
