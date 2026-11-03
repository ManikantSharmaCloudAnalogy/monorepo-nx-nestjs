import { Suspense } from "react";
import WishlistClient from "./wishlist-client";

function WishlistLoading() {
  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl animate-pulse">
        <div className="h-4 w-32 rounded bg-muted" />
        <div className="mt-3 h-9 w-56 rounded bg-muted" />
        <div className="mt-8 space-y-4">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-36 rounded-lg bg-muted" />
          ))}
        </div>
      </div>
    </main>
  );
}

export default function WishlistPage() {
  return (
    <Suspense fallback={<WishlistLoading />}>
      <WishlistClient />
    </Suspense>
  );
}
