import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import HandoverForm from "./handover-form";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Project Handover | Samiz Tech Engineering Ltd",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
  },
};

type HandoverPreview = {
  request_id: string;
  recipient_name: string;
  recipient_email: string | null;
  expires_at: string;
  project_reference: string;
  project_title: string;
  project_location: string | null;
  project_scope: string | null;
  client_name: string;
  client_company: string | null;
};

export default async function PublicHandoverPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    notFound();
  }

  const tokenHash = createHash("sha256")
    .update(token, "utf8")
    .digest("hex");

  const { data, error } = await supabaseAdmin.rpc(
    "get_operations_handover_preview",
    { p_token_hash: tokenHash },
  );

  if (error) {
    console.error("Handover preview lookup failed:", error.message);
    notFound();
  }

  const preview = (
    Array.isArray(data) ? data[0] : data
  ) as HandoverPreview | null;

  if (
    !preview ||
    !preview.request_id ||
    !preview.project_reference ||
    !preview.project_title
  ) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8">
          <p className="text-sm font-bold tracking-wide text-blue-700">
            SAMIZ TECH ENGINEERING LTD
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight">
            Project handover and acceptance
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Review the project information below. If the work has been
            satisfactorily completed, you may confirm acceptance and sign
            electronically.
          </p>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-lg font-bold">Project information</h2>

          <dl className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Project reference
              </dt>
              <dd className="mt-1 font-semibold">
                {preview.project_reference}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Project title
              </dt>
              <dd className="mt-1 font-semibold">
                {preview.project_title}
              </dd>
            </div>

            {preview.project_location && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Project location
                </dt>
                <dd className="mt-1">{preview.project_location}</dd>
              </div>
            )}

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Prepared for
              </dt>
              <dd className="mt-1">{preview.recipient_name}</dd>
            </div>

            {preview.client_company && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Client organisation
                </dt>
                <dd className="mt-1">{preview.client_company}</dd>
              </div>
            )}
          </dl>

          {preview.project_scope && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-semibold">Project scope</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                {preview.project_scope}
              </p>
            </div>
          )}

          <div className="mt-6 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">
            This acceptance should only be submitted after you have reviewed
            the completed work. If there are outstanding defects or concerns,
            record them in the observations field instead of confirming
            acceptance.
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-lg font-bold">Client acceptance</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Invitation recipient: {preview.recipient_name}
          </p>

          <HandoverForm
            token={token}
            projectReference={preview.project_reference}
            requiresEmail={Boolean(preview.recipient_email)}
          />
        </section>

        <footer className="mt-8 text-center text-xs leading-5 text-slate-500">
          Samiz Tech Engineering Ltd · Where Engineering Meets Energy.
          <br />
          This secure invitation expires on{" "}
          {new Date(preview.expires_at).toLocaleString("en-NG", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Africa/Lagos",
          })}
          .
        </footer>
      </div>
    </main>
  );
}