import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin/session";
import ProjectForm from "./project-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Register Project | Samiz Operations",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function NewOperationsProjectPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  return <ProjectForm />;
}