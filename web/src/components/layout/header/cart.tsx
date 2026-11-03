"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Minus,
  Package,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { OPEN_CART_EVENT } from "@/features/cart/use-cart";
import { isCartItemUnavailable } from "@/features/cart/cart-availability";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCart } from "@/features/cart/use-cart";
import type { CartItemCardProps } from "@/types/header-types";

const subscribeToMount = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

const formatPrice = (price: number) =>
  `₹${price.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;

function CartItemCard({ item, onIncrement, onDecrement, onRemove }: CartItemCardProps) {
  return (
    <article className="group relative flex gap-3 rounded-xl border border-border p-3 transition-colors hover:bg-muted/30">
      <div className="size-20 shrink-0 overflow-hidden rounded-lg bg-muted">
        {item.imageUrl ? (
          // Cart image URLs may come from the API, so keep this as a plain img.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt={item.title} className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ShoppingBag className="size-8" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="truncate pr-7 text-sm font-semibold">{item.title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {[item.dimensions, item.material].filter(Boolean).join(" · ") || "Poster"}
        </p>
        {item.availabilityIssue && (
          <p role="alert" className="mt-2 text-xs font-medium text-destructive">
            {item.availabilityIssue}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <div className="flex items-center rounded-full border border-border">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              onClick={() => onDecrement(item.id)}
              disabled={item.quantity <= 1}
              aria-label={`Decrease ${item.title} quantity`}
            >
              <Minus />
            </Button>
            <span className="min-w-7 text-center text-sm font-medium">{item.quantity}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              onClick={() => onIncrement(item.id)}
              disabled={item.quantity >= item.stock}
              aria-label={`Increase ${item.title} quantity`}
            >
              <Plus />
            </Button>
          </div>
          <p className="whitespace-nowrap text-sm font-bold">
            {formatPrice(item.price * item.quantity)}
          </p>
        </div>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="absolute right-2 top-2 text-muted-foreground opacity-100 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        onClick={() => onRemove(item.id)}
        aria-label={`Remove ${item.title} from cart`}
      >
        <X />
      </Button>
    </article>
  );
}

export default function Cart() {
  const [open, setOpen] = useState(false);
  const hasMounted = useSyncExternalStore(
    subscribeToMount,
    getMountedSnapshot,
    getServerMountedSnapshot,
  );
  const {
    items,
    totalItems,
    subtotal,
    hasHydrated,
    incrementQuantity,
    decrementQuantity,
    removeFromCart,
    clearCart,
  } = useCart();
  const hasUnavailableItems = items.some(isCartItemUnavailable);
  const previousTotalItems = useRef(totalItems);
  const hasSeenHydration = useRef(false);

  useEffect(() => {
    if (!hasHydrated) return;
    if (hasSeenHydration.current && totalItems > previousTotalItems.current) setOpen(true);
    previousTotalItems.current = totalItems;
    hasSeenHydration.current = true;
  }, [hasHydrated, totalItems]);

  useEffect(() => {
    const openCart = () => setOpen(true);
    window.addEventListener(OPEN_CART_EVENT, openCart);
    return () => window.removeEventListener(OPEN_CART_EVENT, openCart);
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <button
        type="button"
        aria-label="Shopping cart"
        aria-expanded={open}
        className="relative inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-white/10"
        onClick={() => setOpen(true)}
      >
        <ShoppingCart className="size-5" aria-hidden="true" />
        {hasMounted && totalItems > 0 && (
          <span className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-foreground text-[10px] text-background">
            {totalItems > 99 ? "99+" : totalItems}
          </span>
        )}
      </button>

      <SheetContent aria-describedby="cart-description" className="sm:max-w-md">
        <SheetHeader className="shrink-0 border-b px-5 py-5 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <SheetTitle className="flex items-center gap-2 text-xl">
              <ShoppingBag className="size-5" aria-hidden="true" />
              Your Cart
            </SheetTitle>
            <SheetClose
              render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Close cart" />}
            >
              <X />
            </SheetClose>
          </div>
          <SheetDescription id="cart-description">
            {totalItems} {totalItems === 1 ? "item" : "items"} in your shopping cart
          </SheetDescription>
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 pb-8 text-center">
            <div className="relative mb-7 flex size-32 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <ShoppingBag className="size-16 stroke-[1.7]" aria-hidden="true" />
              <Package className="absolute bottom-1 right-1 size-7 rounded-full bg-background p-1" aria-hidden="true" />
            </div>
            <h3 className="text-2xl font-medium leading-tight">Your cart is empty</h3>
            <p className="mt-3 max-w-xs text-sm leading-6 text-muted-foreground">
              Looks like you haven&apos;t added any posters yet.
            </p>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-5 sm:px-5">
              {items.map((item) => (
                <CartItemCard
                  key={item.id}
                  item={item}
                  onIncrement={incrementQuantity}
                  onDecrement={decrementQuantity}
                  onRemove={removeFromCart}
                />
              ))}
            </div>

            <SheetFooter className="shrink-0 border-t bg-background px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 sm:px-6">
              <div className="flex items-center justify-between text-base font-bold">
                <span>Total</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              {hasUnavailableItems ? (
                <Button type="button" className="w-full" disabled>
                  Remove unavailable posters to continue
                </Button>
              ) : (
                <Link
                  href="/checkout"
                  onClick={() => setOpen(false)}
                  className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  Proceed to Checkout
                </Link>
              )}
              <Button
                type="button"
                variant="ghost"
                className="w-full text-muted-foreground hover:text-destructive"
                onClick={clearCart}
              >
                <Trash2 />
                Clear Cart
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
