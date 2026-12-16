import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin/session";
import ProjectWorkspace from "./project-workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Project Workspace | Samiz Operations",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function OperationsProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!(await isAdminAuthenticated())) {
    redirect("/admin/login");
  }

  const { id } = await params;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
  ) {
    notFound();
  }

  return <ProjectWorkspace projectId={id} />;
}