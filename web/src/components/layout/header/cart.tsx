"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Minus,
  Package,
  Plus,
  ShoppingBag,
  ShoppingCart,
  X,
} from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import {
  clearCart,
  updateQuantity,
} from "@/store/slices/cart.slice";

export default function Cart() {
  const [open, setOpen] = useState(false);
  const items = useSelector((state: RootState) => state.cart.items);
  const totalItems = useSelector((state: RootState) => state.cart.totalItems);
  const subtotal = useSelector((state: RootState) => state.cart.subtotal);
  const dispatch = useDispatch();
  const previousTotalItems = useRef(totalItems);

  useEffect(() => {
    if (totalItems > previousTotalItems.current) setOpen(true);
    previousTotalItems.current = totalItems;
  }, [totalItems]);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const cartDrawer = open && typeof document !== "undefined"
    ? createPortal(
        <div
          className="fixed inset-0 text-slate-950"
          style={{ zIndex: 10000 }}
          role="dialog"
          aria-modal="true"
          aria-label="Your cart"
        >
          <button
            className="absolute inset-0 backdrop-blur-[2px]"
            style={{ backgroundColor: "rgba(15, 23, 42, 0.58)" }}
            aria-label="Close cart"
            onClick={() => setOpen(false)}
          />

          <section
            className="absolute inset-y-0 right-0 flex w-full flex-col border-l border-slate-300 bg-white shadow-[-16px_0_40px_rgba(0,0,0,0.2)] sm:max-w-[min(32rem,100vw)]"
            style={{ zIndex: 1 }}
          >
            <header className="flex h-[68px] shrink-0 items-center justify-between border-b border-slate-200 px-5 shadow-[0_4px_10px_rgba(15,23,42,0.06)] sm:px-6">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="size-6 stroke-[2.3]" />
                <h2 className="text-[22px] font-bold leading-none">Your Cart</h2>
                {totalItems > 0 && (
                  <span className="text-sm text-slate-600">
                    {totalItems} {totalItems === 1 ? "item" : "items"}
                  </span>
                )}
              </div>
              <button
                className="rounded-md border border-slate-300 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                onClick={() => setOpen(false)}
                aria-label="Close cart"
              >
                <X className="size-5" />
              </button>
            </header>

            {items.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 pb-8 text-center">
                <div className="relative mb-7 flex size-32 items-center justify-center rounded-full bg-slate-50 text-slate-400">
                  <ShoppingBag className="size-16 stroke-[1.7]" />
                  <Package className="absolute bottom-1 right-1 size-7 rounded-full bg-white p-1 text-slate-400" />
                </div>
                <h3 className="text-[24px] font-medium leading-tight">
                  Your cart is empty
                </h3>
                <p className="mt-3 max-w-xs text-[16px] leading-6 text-slate-500">
                  Looks like you haven&apos;t added
                  <br />
                  any posters yet
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5">
                  {items.map((item) => (
                    <article
                      key={item.id}
                      className="flex gap-3 rounded-xl border border-slate-200 p-3"
                    >
                      <div className="size-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="size-full object-cover"
                          />
                        ) : (
                          <div className="flex size-full items-center justify-center text-slate-400">
                            <ShoppingBag className="size-8" />
                          </div>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold">
                            {item.title}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {[item.dimensions, item.material]
                              .filter(Boolean)
                              .join(" · ") || "Poster"}
                          </p>
                        </div>
                        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                          <div className="flex items-center rounded-full border border-slate-200">
                            <button
                              onClick={() =>
                                dispatch(
                                  updateQuantity({
                                    id: item.id,
                                    quantity: item.quantity - 1,
                                  }),
                                )
                              }
                              aria-label={`Decrease ${item.title} quantity`}
                              className="p-1.5 text-slate-600 hover:text-slate-950"
                            >
                              <Minus className="size-3.5" />
                            </button>
                            <span className="min-w-6 text-center text-sm font-medium">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() =>
                                dispatch(
                                  updateQuantity({
                                    id: item.id,
                                    quantity: item.quantity + 1,
                                  }),
                                )
                              }
                              disabled={item.quantity >= item.stock}
                              aria-label={`Increase ${item.title} quantity`}
                              className="p-1.5 text-slate-600 hover:text-slate-950 disabled:opacity-30"
                            >
                              <Plus className="size-3.5" />
                            </button>
                          </div>
                          <p className="whitespace-nowrap text-sm font-bold">
                            {"\u20b9"}
                            {(item.price * item.quantity).toLocaleString(
                              "en-IN",
                              { minimumFractionDigits: 2 },
                            )}
                          </p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                <footer className="shrink-0 border-t border-slate-200 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5">
                  <div className="mb-4 flex items-center justify-between text-base font-bold">
                    <span>Total</span>
                    <span>
                      {"\u20b9"}
                      {subtotal.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <Link
                    href="/cart"
                    onClick={() => setOpen(false)}
                    className="flex w-full items-center justify-center rounded-lg bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
                  >
                    Proceed to Checkout
                  </Link>
                  <button
                    onClick={() => dispatch(clearCart())}
                    className="mt-3 w-full py-1 text-center text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Clear Cart
                  </button>
                </footer>
              </>
            )}
          </section>
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button
        aria-label="Shopping cart"
        aria-expanded={open}
        className="relative inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10"
        onClick={() => setOpen(true)}
        type="button"
      >
        <ShoppingCart className="size-5" />
        {totalItems > 0 && (
          <span className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-foreground text-[10px] text-background">
            {totalItems > 9 ? "9+" : totalItems}
          </span>
        )}
      </button>
      {cartDrawer}
    </>
  );
}
