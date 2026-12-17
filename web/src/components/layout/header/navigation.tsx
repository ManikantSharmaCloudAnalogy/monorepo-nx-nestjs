"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Home" },
  { href: "/posters", label: "Posters" },
  { href: "/wishlist", label: "Wishlist" },
  { href: "/collections", label: "Collections" },
  { href: "/myorder", label: "My Orders" },
];

export default function Navigation() {
  return (
    <Suspense fallback={<NavigationItems />}>
      <PathAwareNavigation />
    </Suspense>
  );
}

function PathAwareNavigation() {
  const pathname = usePathname();
  return <NavigationItems pathname={pathname} />;
}

function NavigationItems({ pathname = "" }: { pathname?: string }) {
  return (
    <nav className="hidden md:flex" aria-label="Main navigation">
      <ul className="flex items-center gap-6 lg:gap-8">
        {links.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/" && pathname.startsWith(item.href));

          return (
            <li key={item.href}>
              <Link
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "text-base font-medium transition-colors text",
                  isActive  ? "!text-white"
                    : "!text-white/70 hover:text-white",
                )}
                href={item.href}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
