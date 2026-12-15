"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { CalendarDays, MapPin } from "lucide-react";
import {
  getEmptyDeliveryPincode,
  getEstimatedDeliveryWindow,
  isValidIndianPincode,
  readSavedDeliveryPincode,
  saveDeliveryPincode,
  subscribeToSavedDeliveryPincode,
} from "@/lib/delivery-estimate";

export default function DeliveryEstimateChecker() {
  const savedPincode = useSyncExternalStore(
    subscribeToSavedDeliveryPincode,
    readSavedDeliveryPincode,
    getEmptyDeliveryPincode,
  );
  const [editedPincode, setEditedPincode] = useState<string | null>(null);
  const [checkedPincode, setCheckedPincode] = useState("");
  const [error, setError] = useState("");
  const pincode = editedPincode ?? savedPincode;
  const lastCheckedPincode = checkedPincode || savedPincode;

  const checkDelivery = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedPincode = pincode.trim();

    if (!isValidIndianPincode(normalizedPincode)) {
      setCheckedPincode("");
      setError("Enter a 6-digit Indian pincode starting with 1–9.");
      return;
    }

    setError("");
    setEditedPincode(normalizedPincode);
    setCheckedPincode(normalizedPincode);
    saveDeliveryPincode(normalizedPincode);
  };

  return (
    <section
      aria-labelledby="delivery-estimate-heading"
      className="mt-5 rounded-lg border border-border bg-card p-4"
    >
      <h2
        id="delivery-estimate-heading"
        className="flex items-center gap-2 text-sm font-semibold"
      >
        <MapPin aria-hidden="true" className="size-4" />
        Check delivery estimate
      </h2>
      <form onSubmit={checkDelivery} className="mt-3 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="delivery-estimate-pincode">
          Indian pincode
        </label>
        <input
          id="delivery-estimate-pincode"
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          pattern="[1-9][0-9]{5}"
          title="Enter a 6-digit Indian pincode starting with 1–9."
          maxLength={6}
          value={pincode}
          onChange={(event) => {
            setEditedPincode(event.target.value.replace(/\D/g, "").slice(0, 6));
            setError("");
          }}
          placeholder="Enter 6-digit pincode"
          className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button
          type="submit"
          className="h-10 rounded-md border border-border px-4 text-sm font-semibold transition-colors hover:bg-muted"
        >
          Check
        </button>
      </form>
      <div aria-live="polite" className="mt-2 text-sm">
        {error ? (
          <p className="text-destructive">{error}</p>
        ) : lastCheckedPincode === pincode && lastCheckedPincode ? (
          <p className="flex items-start gap-2 text-foreground">
            <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              Estimated delivery: {getEstimatedDeliveryWindow()}.
              <span className="mt-1 block text-xs text-muted-foreground">
                Approximate estimate; weekends are excluded, but public holidays and courier timing may affect delivery.
              </span>
            </span>
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Enter your pincode to see an approximate delivery window.
          </p>
        )}
      </div>
    </section>
  );
}
