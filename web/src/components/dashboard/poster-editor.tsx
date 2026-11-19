"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useCreateInventoryItemMutation,
  useGetInventoryItemByIdQuery,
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

export default function PosterEditor({ posterId }: { posterId?: string }) {
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  if (!isHydrated) {
    return <main className="min-h-[calc(100vh-4rem)] flex-1 px-5 py-10 text-sm text-muted-foreground">Checking account access…</main>;
  }

  return <PosterEditorContent posterId={posterId} />;
}

function PosterEditorContent({ posterId }: { posterId?: string }) {
  const { data: user, isLoading: checkingAccount } = useGetCurrentUserQuery();
  const isAdmin =
    user?.role === "ADMIN" && user.email?.toLowerCase().endsWith("@cloudanalogy.com");
  const {
    data: poster,
    isLoading: loadingPoster,
    isError: posterError,
  } = useGetInventoryItemByIdQuery(posterId ?? "", {
    skip: !posterId || !isAdmin,
    refetchOnMountOrArgChange: true,
  });

  if (checkingAccount) {
    return <main className="min-h-[calc(100vh-4rem)] flex-1 px-5 py-10 text-sm text-muted-foreground">Checking account access…</main>;
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center px-5 text-center">
        <h1 className="text-xl font-semibold">Admin access required</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
          Poster management is available only to signed-in @cloudanalogy.com administrators.
        </p>
        <Button nativeButton={false} className="mt-5" render={<Link href="/posters" />}>Back to posters</Button>
      </main>
    );
  }

  if (posterId && loadingPoster) {
    return <main className="min-h-[calc(100vh-4rem)] flex-1 px-5 py-10 text-sm text-muted-foreground">Loading poster…</main>;
  }

  if (posterId && (posterError || !poster)) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center px-5 text-center">
        <h1 className="text-xl font-semibold">Poster not found</h1>
        <Button nativeButton={false} className="mt-5" variant="outline" render={<Link href="/dashboard" />}>Back to inventory</Button>
      </main>
    );
  }

  return <PosterEditorForm key={posterId ?? "new"} poster={poster} />;
}

function PosterEditorForm({ poster }: { poster?: InventoryItem }) {
  const router = useRouter();
  const editing = Boolean(poster);
  const existingImages = poster?.images?.filter((image) => Boolean(image.url)) ?? [];
  const [form, setForm] = useState<PosterForm>(() => poster ? {
    title: poster.title,
    price: String(poster.price),
    stock: String(poster.stock),
    category: poster.category ?? "",
    material: poster.material ?? "",
    dimensions: poster.dimensions ?? "",
    description: poster.description ?? "",
    tags: poster.tags?.join(", ") ?? "",
    isAvailable: poster.isAvailable !== false,
  } : emptyForm);
  const [images, setImages] = useState<File[]>([]);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [createPoster, { isLoading: isCreating }] = useCreateInventoryItemMutation();
  const [updatePoster, { isLoading: isUpdating }] = useUpdateInventoryItemMutation();
  const busy = isCreating || isUpdating;

  const savePoster = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const posterId = poster?._id ?? poster?.id;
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
    if (editing && !posterId) {
      toast.error("This poster cannot be updated because its ID is missing.");
      return;
    }

    try {
      if (editing && posterId) {
        await updatePoster({
          id: posterId,
          ...payload,
          images,
          imageAction: images.length > 0 ? "replace" : undefined,
        }).unwrap();
        setImages([]);
        if (imageInputRef.current) imageInputRef.current.value = "";
        toast.success("Poster updated.");
      } else {
        await createPoster({ ...payload, images }).unwrap();
        setForm(emptyForm);
        setImages([]);
        if (imageInputRef.current) imageInputRef.current.value = "";
        toast.success("Poster added to the store.");
      }
      router.push("/dashboard");
    } catch {
      toast.error("Poster could not be saved. Check the fields and try again.");
    }
  };

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-4xl px-4 py-7 sm:px-6 lg:py-10">
        <Button nativeButton={false} variant="ghost" render={<Link href="/dashboard" />} className="-ml-2 mb-5">
          <ArrowLeft aria-hidden="true" />
          Back to inventory
        </Button>
        <div className="border-b border-zinc-200 pb-5">
          <p className="text-xs font-semibold uppercase text-zinc-500">Store management</p>
          <h1 className="mt-1 text-2xl font-semibold">{editing ? "Edit poster" : "Add a poster"}</h1>
          <p className="mt-1 text-sm text-zinc-600">Poster data and photos are saved to the store inventory.</p>
        </div>

        <form onSubmit={savePoster} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">Poster title
            <input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">Price (₹)
              <input required type="number" min="0" step="1" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
            </label>
            <label className="block text-sm font-medium">Available stock
              <input required type="number" min="0" step="1" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
            <textarea rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1.5 w-full resize-y rounded-md border border-zinc-200 px-3 py-2 font-normal outline-none focus:border-zinc-500" />
          </label>
          <label className="block text-sm font-medium">Tags <span className="font-normal text-zinc-500">(comma separated)</span>
            <input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} className="mt-1.5 h-10 w-full rounded-md border border-zinc-200 px-3 font-normal outline-none focus:border-zinc-500" />
          </label>
          {existingImages.length > 0 && (
            <div>
              <p className="text-sm font-medium">Existing poster images</p>
              <div className="mt-2 flex flex-wrap gap-3">
                {existingImages.map((image, index) => (
                  <div key={image.public_id || image.url} className="w-28">
                    <div className="relative aspect-[3/4] overflow-hidden rounded-md border border-zinc-200 bg-zinc-50">
                      <Image
                        src={image.url}
                        alt={`${poster?.title ?? "Poster"}, image ${index + 1}`}
                        fill
                        unoptimized
                        sizes="112px"
                        className="object-contain p-1"
                      />
                    </div>
                    <p className="mt-1 break-all text-xs text-zinc-600" title={image.originalFilename ?? "Original filename unavailable for this image"}>
                      {image.originalFilename ?? "Filename unavailable"}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <label className="block text-sm font-medium">Poster images {editing && <span className="font-normal text-zinc-500">(optional; replaces existing images)</span>}
            <input ref={imageInputRef} type="file" accept="image/*" multiple required={!editing} onChange={(event) => setImages(Array.from(event.target.files ?? []))} className="mt-1.5 block w-full text-sm text-zinc-600 file:mr-3 file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-zinc-800 hover:file:bg-zinc-200" />
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={form.isAvailable} onChange={(event) => setForm({ ...form, isAvailable: event.target.checked })} className="size-4 accent-zinc-900" />
            Published in the poster store
          </label>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="submit" disabled={busy} className="min-h-10">
              {editing ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}
              {busy ? "Saving…" : editing ? "Save changes" : "Add poster"}
            </Button>
            <Button nativeButton={false} type="button" variant="outline" render={<Link href="/dashboard" />}>Cancel</Button>
          </div>
        </form>
      </section>
    </main>
  );
}