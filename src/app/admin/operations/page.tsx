import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin/session";
import OperationsDashboard from "./dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Operations | Samiz Admin",
  description: "Samiz project operations and handover management.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function OperationsPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  return <OperationsDashboard />;
}