import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function AdminOrdersPage() {
  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-white text-zinc-950">
      <section className="mx-auto max-w-[1200px] px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-zinc-600 hover:text-zinc-950">
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to inventory
        </Link>
        
      </section>
    </main>
  );
}