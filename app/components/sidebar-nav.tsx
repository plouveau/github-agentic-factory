"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "./icons";

const navigation: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Vue d’ensemble", icon: "grid" },
  { href: "/workflows", label: "Workflows", icon: "workflow" },
  { href: "/executions", label: "Exécutions", icon: "activity" },
];

export function SidebarNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const repository = searchParams.get("repository");
  const repoQuery = repository && /^\d+$/.test(repository) ? `?repository=${encodeURIComponent(repository)}` : "";

  return (
    <nav aria-label="Sections du tableau de bord">
      {navigation.map((item) => {
        const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            className={`nav-link ${isActive ? "nav-link-current" : ""}`}
            href={`${item.href}${repoQuery}`}
            aria-current={isActive ? "page" : undefined}
          >
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarNavFallback() {
  return (
    <nav aria-label="Sections du tableau de bord">
      {navigation.map((item) => (
        <Link key={item.href} className="nav-link" href={item.href}>
          <Icon name={item.icon} size={19} />
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
