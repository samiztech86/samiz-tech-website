"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import SupportChat from "@/components/support/SupportChat";
import StructuredData from "@/components/StructuredData";

export default function SiteChrome({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith("/admin") ?? false;

  if (isAdminRoute) {
    return <main className="flex-1">{children}</main>;
  }

  return (
    <>
      <StructuredData />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <SupportChat compact />
    </>
  );
}
