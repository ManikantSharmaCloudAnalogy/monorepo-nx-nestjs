"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  useGetCurrentUserQuery,
} from "@/store/api/auth.api";
import {
  useCreateInventoryItemMutation,
  useDeleteInventoryItemMutation,
  useGetAllInventoryQuery,
  useUpdateInventoryItemMutation,
  type InventoryItem,
} from "@/store/api/inventory.api";

type PosterForm = {
  title: string;
  price: string;
  stock: string;
  category: string;
  material: string;
  dimensions: string;
  description: string;
  tags: string;
  isAvailable: boolean;
};

const emptyForm: PosterForm = {
  title: "",
  price: "",
  stock: "",
  category: "",
  material: "",
  dimensions: "",
  description: "",
  tags: "",
  isAvailable: true,
};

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
  const { data: user, isLoading: checkingAccount } = useGetCurrentUserQuery();
  const isAdmin =
    user?.role === "ADMIN" && user.email.toLowerCase().endsWith("@cloudanalogy.com");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [stockStatus, setStockStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<PosterForm>(emptyForm);
  const [images, setImages] = useState<File[]>([]);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [createPoster, { isLoading: isCreating }] = useCreateInventoryItemMutation();
  const [updatePoster, { isLoading: isUpdating }] = useUpdateInventoryItemMutation();
  const [deletePoster] = useDeleteInventoryItemMutation();
  const { data, isLoading: loadingPosters, isFetching } = useGetAllInventoryQuery(
    {
      page,
      limit: 20,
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

  const resetForm = () => {
    setEditing(null);
    setForm(emptyForm);
    setImages([]);
    setFileInputKey((key) => key + 1);
  };

  const editPoster = (poster: InventoryItem) => {
    setEditing(poster);
    setForm({
      title: poster.title,
      price: String(poster.price),
      stock: String(poster.stock),
      category: poster.category ?? "",
      material: poster.material ?? "",
      dimensions: poster.dimensions ?? "",
      description: poster.description ?? "",
      tags: poster.tags?.join(", ") ?? "",
      isAvailable: poster.isAvailable !== false,
    });
    setImages([]);
    setFileInputKey((key) => key + 1);
    document.getElementById("poster-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const savePoster = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const posterId = editing?._id ?? editing?.id;
    const payload = {
      title: form.title.trim(),
      price: Number(form.price),
      stock: Number(form.stock),
      category: form.category.trim() || undefined,
      material: form.material.trim() || undefined,
      dimensions: form.dimensions.trim() || undefined,
      description: form.description.trim() || undefined,
      tags: form.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      isAvailable: form.isAvailable,
    };

    if (!payload.title || !Number.isFinite(payload.price) || !Number.isFinite(payload.stock)) {
      toast.error("Enter a title, valid price, and valid stock quantity.");
      return;
    }
    if (!editing && images.length === 0) {
      toast.error("Choose at least one poster image.");
      return;
    }

    try {
      if (posterId) {
        await updatePoster({
          id: posterId,
          ...payload,
          images,
          imageAction: images.length > 0 ? "replace" : undefined,
        }).unwrap();
        toast.success("Poster updated.");
      } else {
        await createPoster({ ...payload, images }).unwrap();
        toast.success("Poster added to the store.");
      }
      resetForm();
    } catch {
      toast.error("Poster could not be saved. Check the fields and try again.");
    }
  };

  const removePoster = async (poster: InventoryItem) => {
    const posterId = poster._id ?? poster.id;
    if (!posterId || !window.confirm(`Delete “${poster.title}” permanently?`)) return;
    try {
      await deletePoster(posterId).unwrap();
      toast.success("Poster deleted.");
      if (editing?._id === posterId || editing?.id === posterId) resetForm();
    } catch {
      toast.error("Poster could not be deleted.");
    }
  };

  if (checkingAccount) {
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
  const busy = isCreating || isUpdating;

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-[1600px] px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">Store management</p>
            <h1 className="mt-1 text-2xl font-semibold">Poster inventory</h1>
            <p className="mt-1 text-sm text-zinc-600">Add posters for sale and manage pricing, availability, and stock.</p>
          </div>
          <div className="text-sm text-zinc-500">
            {pagination ? `${pagination.total} posters` : "Loading inventory"}
            {isFetching && !loadingPosters ? <span className="ml-2">Updating…</span> : null}
          </div>
        </div>

        <div className="grid gap-8 pt-6 xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-10">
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
                            <button type="button" onClick={() => editPoster(poster)} title={`Edit ${poster.title}`} aria-label={`Edit ${poster.title}`} className="inline-flex size-9 items-center justify-center rounded-md hover:bg-zinc-100"><Pencil className="size-4" /></button>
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

          <section id="poster-editor" aria-labelledby="poster-form-heading" className="scroll-mt-24 border-t border-zinc-200 pt-6 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="poster-form-heading" className="text-lg font-semibold">{editing ? "Edit poster" : "Add a poster"}</h2>
                <p className="mt-1 text-sm text-zinc-500">Poster data and photos are saved to the store inventory.</p>
              </div>
              {editing && <button type="button" onClick={resetForm} aria-label="Cancel editing" className="inline-flex size-8 items-center justify-center rounded-md hover:bg-zinc-100"><X className="size-4" /></button>}
            </div>

            <form onSubmit={savePoster} className="mt-5 space-y-4">
              <label className="block text-sm font-medium">Poster title
                <input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium">Price (₹)
                  <input required type="number" min="0" step="1" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
                </label>
                <label className="block text-sm font-medium">Available stock
                  <input required type="number" min="0" step="1" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium">Category
                  <input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} placeholder="Anime, spiritual..." className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
                </label>
                <label className="block text-sm font-medium">Material
                  <input value={form.material} onChange={(event) => setForm({ ...form, material: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
                </label>
              </div>
              <label className="block text-sm font-medium">Dimensions
                <input value={form.dimensions} onChange={(event) => setForm({ ...form, dimensions: event.target.value })} placeholder="A3, 12 × 18 in..." className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
              </label>
              <label className="block text-sm font-medium">Description
                <textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1.5 w-full resize-y rounded-md border border-zinc-200 px-3 py-2 font-normal outline-none focus:border-zinc-500" />
              </label>
              <label className="block text-sm font-medium">Tags <span className="font-normal text-zinc-500">(comma separated)</span>
                <input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
              </label>
              <label className="block text-sm font-medium">Poster images {editing && <span className="font-normal text-zinc-500">(optional; replaces existing images)</span>}
                <input key={fileInputKey} type="file" accept="image/*" multiple required={!editing} onChange={(event) => setImages(Array.from(event.target.files ?? []))} className="mt-1.5 block w-full text-sm text-zinc-600 file:mr-3 file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-zinc-800 hover:file:bg-zinc-200" />
              </label>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.isAvailable} onChange={(event) => setForm({ ...form, isAvailable: event.target.checked })} className="size-4 accent-zinc-900" />
                Published in the poster store
              </label>
              <div className="flex gap-2 pt-1">
                <button type="submit" disabled={busy} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 bg-zinc-950 px-4 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50">
                  {editing ? <Pencil className="size-4" /> : <Plus className="size-4" />}
                  {busy ? "Saving…" : editing ? "Save changes" : "Add poster"}
                </button>
                {editing && <button type="button" onClick={resetForm} className="min-h-11 border border-zinc-200 px-4 text-sm font-medium hover:bg-zinc-50">Cancel</button>}
              </div>
            </form>
          </section>
        </div>
      </section>
    </main>
  );
}