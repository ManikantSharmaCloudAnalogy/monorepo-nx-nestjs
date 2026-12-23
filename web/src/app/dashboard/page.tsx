"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  useGetCurrentUserQuery,
} from "@/store/api/auth.api";
import {
  useDeleteInventoryItemMutation,
  useGetAllInventoryQuery,
  type InventoryItem,
} from "@/store/api/inventory.api";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] flex-1 animate-pulse bg-white px-5 py-8">
          <div className="mx-auto h-8 max-w-7xl rounded bg-zinc-200" />
        </main>
      }
    >
      <InventoryAdmin />
    </Suspense>
  );
}

function InventoryAdmin() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { data: user, isLoading: checkingAccount } = useGetCurrentUserQuery(undefined, {
    skip: !isHydrated,
  });
  const isAdmin =
    user?.role === "ADMIN" && user.email?.toLowerCase().endsWith("@cloudanalogy.com");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [stockStatus, setStockStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [deletePoster] = useDeleteInventoryItemMutation();
  const { data, isLoading: loadingPosters, isFetching } = useGetAllInventoryQuery(
    {
      page,
      limit: 10,
      filters: {
        search: search || undefined,
        sortBy: "createdAt",
        sortOrder: "desc",
        ...(stockStatus === "in" ? { minStock: 1, isAvailable: true } : {}),
        ...(stockStatus === "out" ? { maxStock: 0 } : {}),
        ...(stockStatus === "hidden" ? { isAvailable: false } : {}),
      },
    },
    { skip: !isAdmin, pollingInterval: 15000, refetchOnFocus: true },
  );

  const removePoster = async (poster: InventoryItem) => {
    const posterId = poster._id ?? poster.id;
    if (!posterId || !window.confirm(`Delete “${poster.title}” permanently?`)) return;
    try {
      await deletePoster(posterId).unwrap();
      toast.success("Poster deleted.");
    } catch {
      toast.error("Poster could not be deleted.");
    }
  };

  if (!isHydrated || checkingAccount) {
    return <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white px-5 py-10 text-sm text-zinc-500">Checking account access…</main>;
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center bg-white px-5 text-center">
        <h1 className="text-xl font-semibold text-zinc-950">Admin access required</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-zinc-600">
          Poster management is available only to signed-in @cloudanalogy.com administrators.
        </p>
        <Link href="/posters" className="mt-5 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">Back to posters</Link>
      </main>
    );
  }

  const posters = data?.poster ?? [];
  const pagination = data?.pagination;
  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-[1600px] px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">Store management</p>
            <h1 className="mt-1 text-2xl font-semibold">Poster inventory</h1>
            <p className="mt-1 text-sm text-zinc-600">Add posters for sale and manage pricing, availability, and stock.</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/dashboard/earnings" className="inline-flex h-10 items-center border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-100 bg-slate-50">
              Earnings
            </Link>
            <Link href="/dashboard/coupons" className="inline-flex h-10 items-center border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-100 bg-slate-50">
              Coupons
            </Link>
            <Link href="/dashboard/questions" className="inline-flex h-10 items-center border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-100 bg-slate-50">
              Questions
            </Link>
            <Link href="/dashboard/orders" className="inline-flex h-10 items-center border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-100 bg-slate-50">
              Manage orders
            </Link>
            <div className="text-sm text-zinc-500">
              {pagination ? `${pagination.total} posters` : "Loading inventory"}
              {isFetching && !loadingPosters ? <span className="ml-2">Updating…</span> : null}
            </div>
            <Button nativeButton={false} render={<Link href="/dashboard/posters/new" />}>
              <Plus aria-hidden="true" />
              Add poster
            </Button>
          </div>
        </div>

        <div className="pt-6">
          <section aria-labelledby="inventory-list-heading" className="min-w-0">
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md border border-zinc-200 px-3 focus-within:border-zinc-500">
                <Search className="size-4 shrink-0 text-zinc-500" aria-hidden="true" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(event) => { setSearchInput(event.target.value); setSearch(event.target.value.trim()); setPage(1); }}
                  placeholder="Search inventory..."
                  aria-label="Search inventory"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
              <label className="sr-only" htmlFor="stock-status">Filter stock status</label>
              <select id="stock-status" value={stockStatus} onChange={(event) => { setStockStatus(event.target.value); setPage(1); }} className="h-11 rounded-md border border-zinc-200 bg-white px-3 text-sm sm:w-44">
                <option value="all">All posters</option>
                <option value="in">In stock</option>
                <option value="out">Out of stock</option>
                <option value="hidden">Not published</option>
              </select>
            </div>

            <h2 id="inventory-list-heading" className="sr-only">Inventory list</h2>
            <div className="mt-4 overflow-x-auto border-y border-zinc-200">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-zinc-50 text-xs font-semibold uppercase text-zinc-500">
                  <tr>
                    <th className="px-3 py-3">Poster</th>
                    <th className="px-3 py-3">Price</th>
                    <th className="px-3 py-3">Stock</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loadingPosters ? (
                    <tr><td colSpan={5} className="px-3 py-12 text-center text-zinc-500">Loading posters…</td></tr>
                  ) : posters.length === 0 ? (
                    <tr><td colSpan={5} className="px-3 py-12 text-center text-zinc-500">No posters match this view.</td></tr>
                  ) : posters.map((poster) => {
                    const posterId = poster._id ?? poster.id ?? poster.title;
                    const available = poster.isAvailable !== false;
                    return (
                      <tr key={posterId} className="hover:bg-zinc-50/70">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <div className="relative size-12 shrink-0 overflow-hidden rounded bg-zinc-200">
                              {poster.images?.[0]?.url && <Image src={poster.images[0].url} alt="" fill unoptimized sizes="48px" className="object-cover" />}
                            </div>
                            <div className="min-w-0">
                              <p className="max-w-[280px] truncate font-medium text-zinc-900" title={poster.title}>{poster.title}</p>
                              <p className="mt-0.5 text-xs text-zinc-500">{poster.category || "Uncategorized"}</p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-medium">{formatPrice(poster.price)}</td>
                        <td className="whitespace-nowrap px-3 py-3">{poster.stock} left</td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${!available ? "bg-zinc-100 text-zinc-600" : poster.stock > 0 ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
                            {!available ? "Not published" : poster.stock > 0 ? "In stock" : "Out of stock"}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex justify-end gap-1">
                            <button type="button" disabled={!poster._id && !poster.id} onClick={() => router.push(`/dashboard/posters/${poster._id ?? poster.id}/edit`)} title={`Edit ${poster.title}`} aria-label={`Edit ${poster.title}`} className="inline-flex size-9 items-center justify-center rounded-md hover:bg-zinc-100 disabled:opacity-40"><Pencil className="size-4" /></button>
                            <button type="button" onClick={() => removePoster(poster)} title={`Delete ${poster.title}`} aria-label={`Delete ${poster.title}`} className="inline-flex size-9 items-center justify-center rounded-md text-red-700 hover:bg-red-50"><Trash2 className="size-4" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination && pagination.pages > 1 && (
              <div className="flex items-center justify-between gap-3 py-4 text-sm">
                <span className="text-zinc-500">Page {pagination.page} of {pagination.pages}</span>
                <div className="flex gap-2">
                  <button type="button" disabled={!pagination.hasPrev} onClick={() => setPage((current) => current - 1)} className="h-9 border border-zinc-200 px-3 disabled:opacity-40">Previous</button>
                  <button type="button" disabled={!pagination.hasNext} onClick={() => setPage((current) => current + 1)} className="h-9 border border-zinc-200 px-3 disabled:opacity-40">Next</button>
                </div>
              </div>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}