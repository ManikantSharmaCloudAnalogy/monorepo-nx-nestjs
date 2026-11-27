"use client";

import Link from "next/link";
import {
  Suspense,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Pencil, Plus, Power, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useCreateAdminCouponMutation,
  useDeactivateAdminCouponMutation,
  useGetAdminCouponsQuery,
  usePermanentlyDeleteAdminCouponMutation,
  useUpdateAdminCouponMutation,
  type CouponDiscountType,
  type CouponInput,
  type CouponRecord,
} from "@/store/api/order.api";

type CouponDraft = {
  code: string;
  discountType: CouponDiscountType;
  discountValue: string;
  minimumOrderAmount: string;
  usageLimit: string;
  startsAt: string;
  expiresAt: string;
};

const emptyDraft: CouponDraft = {
  code: "",
  discountType: "PERCENTAGE",
  discountValue: "10",
  minimumOrderAmount: "",
  usageLimit: "",
  startsAt: "",
  expiresAt: "",
};

const subscribeToMount = () => () => undefined;
const getClientMountSnapshot = () => true;
const getServerMountSnapshot = () => false;
const inputClass =
  "mt-1 h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-zinc-500";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

const formatDate = (value?: string) => {
  if (!value) return "No expiry";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Invalid date"
    : new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
};

const toDateTimeInput = (value?: string) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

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

const draftFromCoupon = (coupon: CouponRecord): CouponDraft => ({
  code: coupon.code,
  discountType: coupon.discountType,
  discountValue: String(coupon.discountValue),
  minimumOrderAmount: String(coupon.minimumOrderAmount || ""),
  usageLimit: String(coupon.usageLimit ?? ""),
  startsAt: toDateTimeInput(coupon.startsAt),
  expiresAt: toDateTimeInput(coupon.expiresAt),
});

type CouponManagementProps = {
  mode: "list" | "form";
};

export default function CouponManagement({ mode }: CouponManagementProps) {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white px-5 py-10 text-sm text-zinc-500">
          Checking account access…
        </main>
      }
    >
      <CouponsContent mode={mode} />
    </Suspense>
  );
}

function CouponsContent({ mode }: CouponManagementProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editingId = searchParams.get("edit") ?? "";
  const isHydrated = useSyncExternalStore(
    subscribeToMount,
    getClientMountSnapshot,
    getServerMountSnapshot,
  );
  const { data: user, isLoading: checkingAccount } = useGetCurrentUserQuery(
    undefined,
    { skip: !isHydrated },
  );
  const isAdmin =
    user?.role === "ADMIN" &&
    user.email?.toLowerCase().endsWith("@cloudanalogy.com");
  const {
    data: coupons = [],
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useGetAdminCouponsQuery(undefined, { skip: !isAdmin });
  const [createCoupon, { isLoading: creating }] = useCreateAdminCouponMutation();
  const [updateCoupon, { isLoading: updating }] = useUpdateAdminCouponMutation();
  const [deactivateCoupon, { isLoading: deactivating }] =
    useDeactivateAdminCouponMutation();
  const [deleteCouponPermanently, { isLoading: deleting }] =
    usePermanentlyDeleteAdminCouponMutation();
  const isSaving = creating || updating;

  const editingCoupon = coupons.find((coupon) => coupon._id === editingId);

  const submitCoupon = async (coupon: CouponInput) => {
    try {
      if (editingId) {
        await updateCoupon({
          id: editingId,
          changes: {
            ...coupon,
            maximumDiscount: null,
            usageLimit: coupon.usageLimit ?? null,
            expiresAt: coupon.expiresAt ?? null,
          },
        }).unwrap();
        toast.success("Coupon updated.");
      } else {
        await createCoupon(coupon).unwrap();
        toast.success("Coupon created.");
      }
      router.push("/dashboard/coupons");
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const disableCoupon = async (coupon: CouponRecord) => {
    if (
      !window.confirm(
        `Deactivate ${coupon.code}? Customers will no longer be able to apply it.`,
      )
    ) {
      return;
    }
    try {
      await deactivateCoupon(coupon._id).unwrap();
      toast.success(`${coupon.code} deactivated.`);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const permanentlyDeleteCoupon = async (coupon: CouponRecord) => {
    if (
      !window.confirm(
        `Permanently delete ${coupon.code}? This cannot be undone. Coupons with usage or order history cannot be deleted.`,
      )
    ) {
      return;
    }
    try {
      await deleteCouponPermanently(coupon._id).unwrap();
      toast.success(`${coupon.code} permanently deleted.`);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const enableCoupon = async (coupon: CouponRecord) => {
    try {
      await updateCoupon({
        id: coupon._id,
        changes: { isActive: true },
      }).unwrap();
      toast.success(`${coupon.code} activated.`);
    } catch (error) {
      toast.error(getErrorMessage(error));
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
        <h1 className="text-xl font-semibold text-zinc-950">
          Admin access required
        </h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-zinc-600">
          Coupon management is available only to signed-in @cloudanalogy.com
          administrators.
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

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-950"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Store management
        </Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">
              Store management
            </p>
            <h1 className="mt-1 text-2xl font-semibold">
              {mode === "form"
                ? editingId
                  ? "Edit coupon"
                  : "Create coupon"
                : "Coupon codes"}
            </h1>
            {mode === "list" && (
              <>
                <p className="mt-1 text-sm text-zinc-600">
                  Manage discounts, eligibility, and coupon availability.
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Each customer can redeem a code once. Discounts apply to
                  items; tax and shipping are recalculated after the discount.
                </p>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {mode === "list" ? (
              <>
                <Link
                  href="/dashboard/coupons/new"
                  className="inline-flex h-10 items-center gap-2 border border-zinc-200  bg-zinc-50 px-4 text-sm font-medium text-black hover:bg-zinc-100"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Create coupon
                </Link>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                  className="inline-flex h-10 items-center gap-2 border border-zinc-200 px-3 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50"
                >
                  Refresh
                </button>
              </>
            ) : (
              <Link
                href="/dashboard/coupons"
                className="inline-flex h-10 items-center gap-2 border border-zinc-200 px-3 text-sm font-medium bg-zinc-50 hover:bg-zinc-100"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                All coupons
              </Link>
            )}
          </div>
        </div>

        {mode === "form" && editingId && isError ? (
          <div role="alert" className="mt-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Coupon details could not be loaded.{" "}
            <button type="button" onClick={() => void refetch()} className="font-semibold underline">
              Try again
            </button>
          </div>
        ) : mode === "form" && editingId && !isLoading && !editingCoupon ? (
          <div role="alert" className="mt-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            This coupon could not be found.{" "}
            <Link href="/dashboard/coupons" className="font-semibold underline">
              Return to all coupons
            </Link>
          </div>
        ) : mode === "form" && editingId && isLoading ? (
          <p className="mt-6 text-sm text-zinc-500">Loading coupon…</p>
        ) : mode === "form" ? (
        <CouponForm
          key={editingId}
          editingId={editingId}
          coupon={editingCoupon}
          isSaving={isSaving}
          onSubmit={submitCoupon}
        />
        ) : null}

        {mode === "list" && <section className="mt-8" aria-labelledby="coupon-list-heading">
          <div className="flex items-center justify-between gap-3">
            <h2 id="coupon-list-heading" className="text-lg font-semibold">
              All coupons
            </h2>
            {isFetching && !isLoading && (
              <span className="text-sm text-zinc-500">Updating…</span>
            )}
          </div>
          {isError ? (
            <div role="alert" className="mt-4 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              Coupons could not be loaded.{" "}
              <button type="button" onClick={() => void refetch()} className="font-semibold underline">
                Try again
              </button>
            </div>
          ) : isLoading ? (
            <p className="mt-4 text-sm text-zinc-500">Loading coupons…</p>
          ) : coupons.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-600">
              No coupon codes yet. Use Create coupon to make one available in checkout.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-200">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-zinc-50 text-xs font-semibold uppercase text-zinc-500">
                  <tr>
                    <th className="px-3 py-3">Code</th>
                    <th className="px-3 py-3">Discount</th>
                    <th className="px-3 py-3">Minimum order</th>
                    <th className="px-3 py-3">Uses</th>
                    <th className="px-3 py-3">Schedule</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {coupons.map((coupon) => (
                    <tr key={coupon._id} className="hover:bg-zinc-50/70">
                      <td className="px-3 py-3 font-semibold">{coupon.code}</td>
                      <td className="px-3 py-3">
                        {coupon.discountType === "PERCENTAGE"
                          ? `${coupon.discountValue}%`
                          : formatPrice(coupon.discountValue)}
                      </td>
                      <td className="px-3 py-3">
                        {formatPrice(coupon.minimumOrderAmount)}
                      </td>
                      <td className="px-3 py-3">
                        {coupon.usageCount}
                        {coupon.usageLimit == null ? " / unlimited" : ` / ${coupon.usageLimit}`}
                      </td>
                      <td className="px-3 py-3">
                        <div>Starts {formatDate(coupon.startsAt)}</div>
                        <div className="mt-1 text-xs text-zinc-500">
                          Ends {formatDate(coupon.expiresAt)}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${coupon.isActive ? "bg-emerald-50 text-emerald-800" : "bg-zinc-100 text-zinc-600"}`}>
                          {coupon.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(
                                `/dashboard/coupons/new?edit=${encodeURIComponent(coupon._id)}`,
                              )
                            }
                            aria-label={`Edit ${coupon.code}`}
                            className="inline-flex size-9 items-center justify-center rounded-md hover:bg-zinc-100"
                          >
                            <Pencil className="size-4" />
                          </button>
                          {!coupon.isActive ? (
                            <button
                              type="button"
                              disabled={updating}
                              onClick={() => void enableCoupon(coupon)}
                              aria-label={`Activate ${coupon.code}`}
                              className="rounded-md px-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-40"
                            >
                              Activate
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={deactivating}
                              onClick={() => void disableCoupon(coupon)}
                              aria-label={`Deactivate ${coupon.code}`}
                              className="inline-flex size-9 items-center justify-center rounded-md text-red-700 hover:bg-red-50 disabled:opacity-40"
                            >
                              <Power className="size-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => void permanentlyDeleteCoupon(coupon)}
                            aria-label={`Permanently delete ${coupon.code}`}
                            title="Permanently delete (only if unused)"
                            className="inline-flex size-9 items-center justify-center rounded-md text-red-700 hover:bg-red-50 disabled:opacity-40"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>}
      </section>
    </main>
  );
}

type CouponFormProps = {
  editingId: string;
  coupon?: CouponRecord;
  isSaving: boolean;
  onSubmit: (coupon: CouponInput) => Promise<void>;
};

function CouponForm({
  editingId,
  coupon,
  isSaving,
  onSubmit,
}: CouponFormProps) {
  const [draft, setDraft] = useState<CouponDraft>(() =>
    coupon ? draftFromCoupon(coupon) : emptyDraft,
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const discountValue = Number(draft.discountValue);
    const minimumOrderAmount = draft.minimumOrderAmount
      ? Number(draft.minimumOrderAmount)
      : undefined;
    const usageLimit = draft.usageLimit ? Number(draft.usageLimit) : undefined;
    if (
      !draft.code.trim() ||
      !Number.isFinite(discountValue) ||
      discountValue <= 0 ||
      (draft.discountType === "PERCENTAGE" && discountValue > 100)
    ) {
      toast.error("Enter a valid coupon code and discount.");
      return;
    }

    void onSubmit({
      code: draft.code.trim().toUpperCase(),
      discountType: draft.discountType,
      discountValue,
      ...(minimumOrderAmount !== undefined ? { minimumOrderAmount } : {}),
      ...(usageLimit !== undefined ? { usageLimit } : {}),
      ...(draft.startsAt
        ? { startsAt: new Date(draft.startsAt).toISOString() }
        : {}),
      ...(draft.expiresAt
        ? { expiresAt: new Date(draft.expiresAt).toISOString() }
        : {}),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-6 rounded-lg border border-zinc-200 p-4 sm:p-6"
    >
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        {editingId ? (
          <Pencil className="size-4" aria-hidden="true" />
        ) : (
          <Plus className="size-4" aria-hidden="true" />
        )}
        {editingId ? "Edit coupon" : "Create coupon"}
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">
          Coupon code
          <input
            required
            maxLength={32}
            value={draft.code}
            onChange={(event) =>
              setDraft((current) => ({ ...current, code: event.target.value }))
            }
            placeholder="WELCOME20"
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium">
          Discount type
          <select
            value={draft.discountType}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                discountType: event.target.value as CouponDiscountType,
              }))
            }
            className={inputClass}
          >
            <option value="PERCENTAGE">Percentage</option>
            <option value="FIXED">Fixed amount</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Discount value {draft.discountType === "PERCENTAGE" ? "(%)" : "(INR)"}
          <input
            required
            type="number"
            min="0.01"
            max={draft.discountType === "PERCENTAGE" ? 100 : undefined}
            step="0.01"
            value={draft.discountValue}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                discountValue: event.target.value,
              }))
            }
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium">
          Minimum order (INR)
          <input
            type="number"
            min="0"
            step="1"
            value={draft.minimumOrderAmount}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                minimumOrderAmount: event.target.value,
              }))
            }
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium">
          Total uses (blank = unlimited)
          <input
            type="number"
            min="1"
            step="1"
            value={draft.usageLimit}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                usageLimit: event.target.value,
              }))
            }
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium">
          Starts at (optional)
          <input
            type="datetime-local"
            value={draft.startsAt}
            onChange={(event) =>
              setDraft((current) => ({ ...current, startsAt: event.target.value }))
            }
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium">
          Expires at (optional)
          <input
            type="datetime-local"
            value={draft.expiresAt}
            onChange={(event) =>
              setDraft((current) => ({ ...current, expiresAt: event.target.value }))
            }
            className={inputClass}
          />
        </label>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex h-10 items-center gap-2 bg-zinc-950 px-4 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
        >
          <Tag className="size-4" aria-hidden="true" />
          {isSaving ? "Saving…" : editingId ? "Save changes" : "Create coupon"}
        </button>
        <Link
          href="/dashboard/coupons"
          className="inline-flex h-10 items-center border border-zinc-200 px-4 text-sm font-medium hover:bg-zinc-100"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
