"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  useAddSavedDeliveryAddressMutation,
  useGetSavedDeliveryAddressesQuery,
  useRemoveSavedDeliveryAddressMutation,
  useUpdateSavedDeliveryAddressMutation,
  type SaveDeliveryAddressInput,
  type SavedDeliveryAddress,
} from "@/store/api/address.api";

type AddressForm = {
  label: string;
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
};

const emptyAddressForm: AddressForm = {
  label: "",
  recipientName: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
};

const getAddressForm = (address: SavedDeliveryAddress): AddressForm => ({
  label: address.label,
  recipientName: address.recipientName,
  phone: address.phone.replace(/^\+91/, ""),
  addressLine1: address.addressLine1,
  addressLine2: address.addressLine2 ?? "",
  city: address.city,
  state: address.state,
  postalCode: address.postalCode,
});

const getAddressErrorMessage = (error: unknown, fallback: string) => {
  if (!error || typeof error !== "object" || !("data" in error)) {
    return fallback;
  }
  const data = error.data;
  if (!data || typeof data !== "object" || !("message" in data)) {
    return fallback;
  }
  const message = data.message;
  return Array.isArray(message)
    ? message.join(". ")
    : typeof message === "string"
      ? message
      : fallback;
};

type SavedAddressesProps = {
  userId: string;
  mode?: "manage" | "new" | "edit";
  addressId?: string;
};

export default function SavedAddresses({
  userId,
  mode = "manage",
  addressId,
}: SavedAddressesProps) {
  const router = useRouter();
  const isNewAddressRoute = mode === "new";
  const isEditAddressRoute = mode === "edit";
  const {
    data: addressBook,
    isLoading,
    isError,
    refetch,
  } = useGetSavedDeliveryAddressesQuery(userId);
  const [addAddress, { isLoading: isAdding }] =
    useAddSavedDeliveryAddressMutation();
  const [updateAddress, { isLoading: isUpdating }] =
    useUpdateSavedDeliveryAddressMutation();
  const [removeAddress, { isLoading: isRemoving }] =
    useRemoveSavedDeliveryAddressMutation();
  const [formOpen, setFormOpen] = useState(false);
  const [storedForm, setStoredForm] = useState<AddressForm>(emptyAddressForm);
  const [editFormOverride, setEditFormOverride] = useState<{
    addressId: string;
    form: AddressForm;
  } | null>(null);
  const addresses = addressBook?.addresses ?? [];
  const addressToEdit = addresses.find((address) => address.id === addressId);
  const editingAddressId = isEditAddressRoute
    ? addressToEdit?.id ?? null
    : null;
  const form =
    isEditAddressRoute && addressToEdit
      ? editFormOverride?.addressId === addressToEdit.id
        ? editFormOverride.form
        : getAddressForm(addressToEdit)
      : storedForm;
  const isMutating = isAdding || isUpdating || isRemoving;
  const showAddressForm =
    (isNewAddressRoute &&
      !isLoading &&
      !isError &&
      addresses.length < 10) ||
    (mode === "manage" && formOpen) ||
    (isEditAddressRoute && Boolean(addressToEdit));
  const fieldClass =
    "mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring";

  const updateForm = (
    update: AddressForm | ((current: AddressForm) => AddressForm),
  ) => {
    if (isEditAddressRoute && addressToEdit) {
      setEditFormOverride((current) => {
        const currentForm =
          current?.addressId === addressToEdit.id
            ? current.form
            : getAddressForm(addressToEdit);
        return {
          addressId: addressToEdit.id,
          form: typeof update === "function" ? update(currentForm) : update,
        };
      });
      return;
    }

    setStoredForm((current) =>
      typeof update === "function" ? update(current) : update,
    );
  };

  const closeForm = () => {
    if (isNewAddressRoute || isEditAddressRoute) {
      router.push("/myaccount/adresses");
      return;
    }
    setFormOpen(false);
    setStoredForm(emptyAddressForm);
  };

  const submitAddress = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body: SaveDeliveryAddressInput = {
      label: form.label.trim(),
      recipientName: form.recipientName.trim(),
      phone: form.phone.trim(),
      addressLine1: form.addressLine1.trim(),
      addressLine2: form.addressLine2.trim() || undefined,
      city: form.city.trim(),
      state: form.state.trim(),
      postalCode: form.postalCode.trim(),
      country: "India",
      makeDefault: false,
    };

    try {
      if (editingAddressId) {
        await updateAddress({ addressId: editingAddressId, body }).unwrap();
        toast.success("Saved address updated.");
        closeForm();
      } else {
        await addAddress(body).unwrap();
        toast.success("Delivery address saved.");
        if (isNewAddressRoute) {
          router.push("/myaccount/adresses");
        } else {
          closeForm();
        }
      }
    } catch (error) {
      toast.error(
        getAddressErrorMessage(
          error,
          editingAddressId
            ? "Could not update this address."
            : "Could not save this address.",
        ),
      );
    }
  };

  const deleteAddress = async (address: SavedDeliveryAddress) => {
    if (!window.confirm(`Remove the saved address "${address.label}"?`)) return;

    try {
      await removeAddress(address.id).unwrap();
      if (editingAddressId === address.id) closeForm();
      toast.success("Saved address removed.");
    } catch (error) {
      toast.error(
        getAddressErrorMessage(error, "Could not remove this address."),
      );
    }
  };

  return (
    <section className="mt-6 rounded-lg border border-border bg-card text-card-foreground shadow-sm">
      {mode === "manage" && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold">Saved addresses</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage the delivery addresses saved to your account.
            </p>
          </div>
          {addresses.length < 10 && (
            <Link
              href="/myaccount/adresses/new"
              className="inline-flex min-h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="size-4" aria-hidden="true" />
              Add address
            </Link>
          )}
        </div>
      )}

      <div className="space-y-4 p-5 sm:px-6 sm:py-5">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading saved addresses…</p>
        ) : isError ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-destructive">
              Saved addresses could not be loaded.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="text-sm font-medium underline underline-offset-4"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            {mode === "manage" && addresses.length === 0 && !formOpen && (
              <p className="text-sm text-muted-foreground">
                You haven&apos;t saved any delivery addresses yet.
              </p>
            )}

            {mode === "manage" && addresses.length > 0 && (
              <ul className="space-y-3">
                {addresses.map((address) => (
                  <li
                    key={address.id}
                    className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-border p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{address.label}</h3>
                        {address.isDefault && (
                          <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            Default
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm">{address.recipientName} · {address.phone}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {address.addressLine1}
                        {address.addressLine2 ? `, ${address.addressLine2}` : ""}
                        {`, ${address.city}, ${address.state} ${address.postalCode}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        aria-label={`Edit ${address.label} address`}
                        title="Edit address"
                        onClick={() =>
                          router.push(
                            `/myaccount/adress/edit/${encodeURIComponent(address.id)}`,
                          )
                        }
                        disabled={isMutating}
                        className="inline-flex size-10 items-center justify-center rounded-md border border-border hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${address.label} address`}
                        title="Delete address"
                        onClick={() => void deleteAddress(address)}
                        disabled={isMutating}
                        className="inline-flex size-10 items-center justify-center rounded-md border border-border text-destructive hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {mode === "manage" && addresses.length >= 10 && !formOpen && (
              <p className="text-sm text-muted-foreground">
                You have reached the limit of 10 saved addresses.
              </p>
            )}
            {isNewAddressRoute && addresses.length >= 10 && (
              <p className="text-sm text-muted-foreground">
                You have reached the limit of 10 saved addresses.
              </p>
            )}
          </>
        )}

        {isEditAddressRoute &&
          !isLoading &&
          !isError &&
          !addressToEdit && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                This saved address could not be found.
              </p>
              <Link
                href="/myaccount/adresses"
                className="inline-flex min-h-10 items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
              >
                Back to saved addresses
              </Link>
            </div>
          )}

        {showAddressForm && (
          <form onSubmit={submitAddress} className="space-y-4 rounded-md bg-muted/40 p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold">
                {editingAddressId ? "Edit address" : "Add a delivery address"}
              </h3>
              <button
                type="button"
                aria-label="Cancel address form"
                onClick={closeForm}
                disabled={isMutating}
                className="inline-flex size-9 items-center justify-center rounded-md hover:bg-muted disabled:opacity-50"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Address label *
                <input
                  required
                  maxLength={40}
                  value={form.label}
                  onChange={(event) =>
                    updateForm((current) => ({ ...current, label: event.target.value }))
                  }
                  placeholder="Home"
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium">
                Recipient name *
                <input
                  required
                  value={form.recipientName}
                  onChange={(event) =>
                    updateForm((current) => ({
                      ...current,
                      recipientName: event.target.value,
                    }))
                  }
                  autoComplete="name"
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium">
                Phone number *
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  maxLength={10}
                  value={form.phone}
                  onChange={(event) =>
                    updateForm((current) => ({
                      ...current,
                      phone: event.target.value.replace(/\D/g, "").slice(0, 10),
                    }))
                  }
                  placeholder="9876543210"
                  autoComplete="tel"
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium sm:col-span-2">
                Address line 1 *
                <input
                  required
                  value={form.addressLine1}
                  onChange={(event) =>
                    updateForm((current) => ({
                      ...current,
                      addressLine1: event.target.value,
                    }))
                  }
                  autoComplete="address-line1"
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium sm:col-span-2">
                Address line 2
                <input
                  value={form.addressLine2}
                  onChange={(event) =>
                    updateForm((current) => ({
                      ...current,
                      addressLine2: event.target.value,
                    }))
                  }
                  autoComplete="address-line2"
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium">
                City *
                <input
                  required
                  value={form.city}
                  onChange={(event) =>
                    updateForm((current) => ({ ...current, city: event.target.value }))
                  }
                  autoComplete="address-level2"
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium">
                State *
                <input
                  required
                  value={form.state}
                  onChange={(event) =>
                    updateForm((current) => ({ ...current, state: event.target.value }))
                  }
                  autoComplete="address-level1"
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium">
                Pincode *
                <input
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={form.postalCode}
                  onChange={(event) =>
                    updateForm((current) => ({
                      ...current,
                      postalCode: event.target.value.replace(/\D/g, "").slice(0, 6),
                    }))
                  }
                  autoComplete="postal-code"
                  className={fieldClass}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isMutating}
                className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isMutating
                  ? "Saving…"
                  : editingAddressId
                    ? "Save changes"
                    : "Save address"}
              </button>
              <button
                type="button"
                onClick={closeForm}
                disabled={isMutating}
                className="min-h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
