"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  useGetCartReminderPreferenceQuery,
  useUpdateCartReminderPreferenceMutation,
} from "@/store/api/cart.api";

export default function CartReminderPreference() {
  const { data, error, isLoading, refetch } =
    useGetCartReminderPreferenceQuery();
  const [updatePreference, { isLoading: isSaving }] =
    useUpdateCartReminderPreferenceMutation();
  const [saveError, setSaveError] = useState(false);

  const update = async (enabled: boolean) => {
    setSaveError(false);
    try {
      await updatePreference({ enabled }).unwrap();
      toast.success(
        enabled
          ? "Cart reminder emails are enabled."
          : "Cart reminder emails are turned off.",
      );
    } catch (updateError) {
      console.error("Could not update cart reminder preference:", updateError);
      setSaveError(true);
      toast.error("Could not update your cart reminder preference.");
    }
  };

  if (isLoading) {
    return (
      <section
        aria-label="Cart reminder email preference"
        className="mt-6 h-24 animate-pulse rounded-lg border border-border bg-muted/60"
      />
    );
  }

  if (error || !data) {
    return (
      <section className="mt-6 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
        <h2 className="font-semibold">Cart reminder emails</h2>
        <p role="alert" className="mt-2 text-sm text-muted-foreground">
          Your email preference could not be loaded.
          <button
            type="button"
            onClick={() => void refetch()}
            className="ml-1 font-semibold text-foreground underline"
          >
            Try again
          </button>
        </p>
      </section>
    );
  }

  return (
    <section className="mt-6 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
      <h2 className="font-semibold">Cart reminder emails</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose whether Poster Parlor may email you one reminder about an
        unfinished cart. This is not a promotion, and you can turn it off at
        any time.
      </p>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          checked={data.enabled}
          disabled={isSaving}
          onChange={(event) => void update(event.target.checked)}
          className="size-4 accent-emerald-800"
        />
        Email me one cart reminder
        {isSaving && <span className="text-xs text-muted-foreground">Saving…</span>}
      </label>
      {saveError && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          The preference may not have been updated. Please check the current
          setting and try again.
        </p>
      )}
    </section>
  );
}
