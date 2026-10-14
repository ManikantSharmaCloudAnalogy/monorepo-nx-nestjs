"use client";

import { Suspense, useEffect, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import PosterCard from "@/components/ui/posterCard";
import {
  useGetAllInventoryQuery,
  useGetInventoryFiltersQuery,
  type InventoryFilter,
} from "@/store/api/inventory.api";

type SortOption = "newest" | "price-asc" | "price-desc" | "stock-desc";

const sortValues: Record<SortOption, Pick<InventoryFilter, "sortBy" | "sortOrder">> = {
  newest: { sortBy: "createdAt", sortOrder: "desc" },
  "price-asc": { sortBy: "price", sortOrder: "asc" },
  "price-desc": { sortBy: "price", sortOrder: "desc" },
  "stock-desc": { sortBy: "stock", sortOrder: "desc" },
};

const numberOfPages = (pages: number) => Array.from({ length: pages }, (_, index) => index + 1);

export default function PostersPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-[1600px] grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, index) => (
              <div key={index} className="animate-pulse">
                <div className="aspect-[3/4] rounded-lg bg-zinc-200" />
                <div className="mt-3 h-4 w-4/5 rounded bg-zinc-200" />
                <div className="mt-2 h-4 w-1/2 rounded bg-zinc-200" />
              </div>
            ))}
          </div>
        </main>
      }
    >
      <PosterCatalog />
    </Suspense>
  );
}

function PosterCatalog() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("newest");
  const [category, setCategory] = useState("");
  const [material, setMaterial] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minStock, setMinStock] = useState("");
  const [maxStock, setMaxStock] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [limit, setLimit] = useState(10);
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  const { data: filterOptions } = useGetInventoryFiltersQuery();
  const { data, error, isLoading, isFetching, refetch } = useGetAllInventoryQuery(
    {
      page,
      limit,
      filters: {
        ...sortValues[sort],
        search: search || undefined,
        category: category || undefined,
        material: material || undefined,
        dimensions: dimensions || undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        minStock: availableOnly
          ? Math.max(1, minStock ? Number(minStock) : 1)
          : minStock
            ? Number(minStock)
            : undefined,
        maxStock: maxStock ? Number(maxStock) : undefined,
        isAvailable: true,
      },
    },
    {
      pollingInterval: 15000,
      refetchOnFocus: true,
      refetchOnMountOrArgChange: true,
    },
  );

  const posters = data?.poster ?? [];
  const pagination = data?.pagination;
  const pageCount = pagination?.pages ?? 0;
  const categories = filterOptions?.categories.filter(Boolean) ?? [];
  const materials = filterOptions?.materials.filter(Boolean) ?? [];
  const availableDimensions = filterOptions?.dimensions.filter(Boolean) ?? [];
  const hasActiveFilters = Boolean(category || material || dimensions || minPrice || maxPrice || minStock || maxStock || availableOnly);

  const clearFilters = () => {
    setPage(1);
    setCategory("");
    setMaterial("");
    setDimensions("");
    setMinPrice("");
    setMaxPrice("");
    setMinStock("");
    setMaxStock("");
    setAvailableOnly(false);
  };

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="sticky top-16 z-30 border-b border-zinc-200 bg-white/90 px-4 py-4 backdrop-blur-md sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 xl:flex-row">
          <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-lg border border-zinc-200 px-4 shadow-sm focus-within:border-zinc-500">
            <Search aria-hidden="true" className="size-5 shrink-0 text-zinc-500" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => {
                setPage(1);
                setSearchInput(event.target.value);
              }}
              placeholder="Search posters..."
              aria-label="Search posters"
              className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-500"
            />
            {searchInput && (
              <button type="button" onClick={() => { setPage(1); setSearchInput(""); }} aria-label="Clear search" className="text-zinc-500 hover:text-zinc-900">
                <X className="size-4" />
              </button>
            )}
          </label>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:flex">
            <label className="sr-only" htmlFor="poster-sort">Sort posters</label>
            <select
              id="poster-sort"
              value={sort}
              onChange={(event) => { setPage(1); setSort(event.target.value as SortOption); }}
              className="h-11 min-w-0 rounded-lg border border-zinc-200 bg-white px-3 text-sm shadow-sm xl:w-36"
            >
              <option value="newest">Newest</option>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="stock-desc">Most in stock</option>
            </select>
            <label className="sr-only" htmlFor="poster-category">Filter by category</label>
            <select
              id="poster-category"
              value={category}
              onChange={(event) => { setPage(1); setCategory(event.target.value); }}
              className="h-11 min-w-0 rounded-lg border border-zinc-200 bg-white px-3 text-sm shadow-sm xl:w-36"
            >
              <option value="">All categories</option>
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <label className="sr-only" htmlFor="poster-limit">Posters per page</label>
            <select
              id="poster-limit"
              value={limit}
              onChange={(event) => { setPage(1); setLimit(Number(event.target.value)); }}
              className="h-11 min-w-0 rounded-lg border border-zinc-200 bg-white px-3 text-sm shadow-sm xl:w-32"
            >
              <option value={10}>10 items</option>
              <option value={20}>20 items</option>
              <option value={50}>50 items</option>
            </select>
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 text-sm font-medium shadow-sm transition-colors hover:bg-zinc-50"
            >
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              Filters{hasActiveFilters ? " ·" : ""}
            </button>
          </div>
        </div>

        {filtersOpen && (
          <div className="mx-auto mt-3 grid max-w-[1600px] grid-cols-2 gap-3 rounded-lg border border-zinc-200 bg-white p-4 shadow-sm sm:grid-cols-3 lg:grid-cols-6">
            <label className="text-xs font-medium text-zinc-600">
              Material
              <select value={material} onChange={(event) => { setPage(1); setMaterial(event.target.value); }} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 bg-white px-2 text-sm text-zinc-900">
                <option value="">Any material</option>
                {materials.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-zinc-600">
              Dimensions
              <select value={dimensions} onChange={(event) => { setPage(1); setDimensions(event.target.value); }} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 bg-white px-2 text-sm text-zinc-900">
                <option value="">Any size</option>
                {availableDimensions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-zinc-600">
              Minimum price
              <input type="number" min="0" value={minPrice} onChange={(event) => { setPage(1); setMinPrice(event.target.value); }} placeholder="₹0" className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 text-sm text-zinc-900" />
            </label>
            <label className="text-xs font-medium text-zinc-600">
              Maximum price
              <input type="number" min="0" value={maxPrice} onChange={(event) => { setPage(1); setMaxPrice(event.target.value); }} placeholder="No limit" className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 text-sm text-zinc-900" />
            </label>
            <label className="text-xs font-medium text-zinc-600">
              Minimum stock
              <input type="number" min="0" value={minStock} onChange={(event) => { setPage(1); setMinStock(event.target.value); }} placeholder="Any" className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 text-sm text-zinc-900" />
            </label>
            <label className="text-xs font-medium text-zinc-600">
              Maximum stock
              <input type="number" min="0" value={maxStock} onChange={(event) => { setPage(1); setMaxStock(event.target.value); }} placeholder="No limit" className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 text-sm text-zinc-900" />
            </label>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex min-h-10 items-center gap-2 text-sm text-zinc-800">
                <input type="checkbox" checked={availableOnly} onChange={(event) => { setPage(1); setAvailableOnly(event.target.checked); }} className="size-4 accent-zinc-900" />
                In stock only
              </label>
              {hasActiveFilters && <button type="button" onClick={clearFilters} className="text-left text-xs font-semibold text-zinc-600 underline underline-offset-2 hover:text-zinc-950">Clear filters</button>}
            </div>
          </div>
        )}
      </section>

      <section className="mx-auto max-w-[1600px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
        {isFetching && !isLoading && <p className="sr-only" role="status">Updating posters</p>}

        {isLoading ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {Array.from({ length: limit > 10 ? 10 : limit }, (_, index) => (
              <div key={index} className="animate-pulse">
                <div className="aspect-[3/4] rounded-lg bg-zinc-200" />
                <div className="mt-3 h-4 w-4/5 rounded bg-zinc-200" />
                <div className="mt-2 h-4 w-1/2 rounded bg-zinc-200" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex min-h-64 flex-col items-center justify-center text-center">
            <p className="text-base font-semibold">Posters couldn’t be loaded.</p>
            <p className="mt-1 text-sm text-zinc-500">Check your connection and try again.</p>
            <button type="button" onClick={() => refetch()} className="mt-4 rounded-md bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">Try again</button>
          </div>
        ) : posters.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center text-center">
            <p className="text-base font-semibold">No posters found</p>
            <p className="mt-1 text-sm text-zinc-500">Try a different search or clear your filters.</p>
            {(search || hasActiveFilters) && <button type="button" onClick={() => { setSearchInput(""); clearFilters(); }} className="mt-4 text-sm font-semibold underline underline-offset-4">Clear search and filters</button>}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 2xl:grid-cols-5">
              {posters.map((poster) => <PosterCard key={poster._id ?? poster.id ?? poster.title} poster={poster} />)}
            </div>

            <div className="mt-10 flex flex-col gap-5 border-t border-zinc-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-zinc-500">
                Page <span className="font-medium text-zinc-900">{pagination?.page ?? 1} of {pageCount || 1}</span>
                {pagination && <span> ({pagination.total} posters)</span>}
              </p>
              {pageCount > 1 && (
                <nav aria-label="Poster pages" className="flex items-center justify-center gap-1">
                  <button type="button" disabled={!pagination?.hasPrev} onClick={() => setPage((current) => Math.max(1, current - 1))} className="mr-2 inline-flex h-9 items-center gap-1 px-2 text-sm text-zinc-700 hover:text-black disabled:text-zinc-400">
                    <span aria-hidden="true">‹</span> Previous
                  </button>
                  {numberOfPages(pageCount).map((number) => (
                    <button key={number} type="button" aria-current={page === number ? "page" : undefined} onClick={() => setPage(number)} className={`size-9 rounded-lg text-sm ${page === number ? "border border-zinc-200 bg-white font-semibold text-zinc-950 shadow-sm" : "text-zinc-700 hover:bg-zinc-100"}`}>
                      {number}
                    </button>
                  ))}
                  <button type="button" disabled={!pagination?.hasNext} onClick={() => setPage((current) => current + 1)} className="ml-2 inline-flex h-9 items-center gap-1 px-2 text-sm text-zinc-900 hover:text-zinc-600 disabled:text-zinc-400">
                    Next <span aria-hidden="true">›</span>
                  </button>
                </nav>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  );
}