"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/slices";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Home" },
  { href: "/posters", label: "Posters" },
  { href: "/myorder", label: "My Orders" },
];

export default function Navigation() {
  const pathname = usePathname();
  const user = useSelector((state: RootState) => state.auth.user);
  const navigation = [
    ...links,
    ...(user?.role === "ADMIN" ? [{ href: "/dashboard", label: "Dashboard" }] : []),
  ];

  return (
    <nav className="hidden md:flex" aria-label="Main navigation">
      <ul className="flex items-center gap-6 lg:gap-8">
        {navigation.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/" && pathname.startsWith(item.href));

          return (
            <li key={item.href}>
              <Link
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "text-sm font-medium transition-colors hover:text-white",
                  isActive ? "text-white" : "text-white/70",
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
