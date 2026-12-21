import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin/session";
import GrowthEngineDashboard from "./growth-engine-dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Growth Engine | Samiz Admin",
  description: "Prospect discovery, qualification and sales opportunities.",
  robots: { index: false, follow: false },
};

export default async function GrowthEnginePage() {
  if (!(await isAdminAuthenticated())) redirect("/admin/login");
  return <GrowthEngineDashboard />;
}
