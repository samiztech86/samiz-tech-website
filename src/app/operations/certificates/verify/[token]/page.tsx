import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ token: string }>;
};

function dateLabel(value: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";

  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(date);
}

export default async function CertificateVerificationPage({ params }: PageProps) {
  const { token } = await params;

  if (!/^[a-f0-9]{64}$/i.test(token)) notFound();

  const tokenHash = createHash("sha256").update(token).digest("hex");

  const { data: certificate, error } = await supabaseAdmin
    .from("operations_project_certificates")
    .select(
      "certificate_number, project_reference, project_title, issued_at, handover_date, issuer_name",
    )
    .eq("verification_token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    console.error("Certificate verification lookup failed:", error.message);
    notFound();
  }

  if (!certificate) notFound();

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-16">
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-green-100 text-xl font-bold text-green-800">
            ✓
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-green-700">
              Certificate verified
            </p>
            <h1 className="text-2xl font-bold text-slate-900">
              Valid installation certificate
            </h1>
          </div>
        </div>

        <p className="mt-6 text-sm leading-6 text-slate-600">
          This certificate number is recorded in the Samiz Tech Engineering Ltd
          certificate register.
        </p>

        <dl className="mt-8 grid gap-5 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Certificate number</dt>
            <dd className="mt-1 font-semibold text-slate-900">{certificate.certificate_number}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Issuing organisation</dt>
            <dd className="mt-1 font-semibold text-slate-900">{certificate.issuer_name}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Project reference</dt>
            <dd className="mt-1 font-semibold text-slate-900">{certificate.project_reference}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Project</dt>
            <dd className="mt-1 font-semibold text-slate-900">{certificate.project_title}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Handover date</dt>
            <dd className="mt-1 font-semibold text-slate-900">{dateLabel(certificate.handover_date)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Issue date</dt>
            <dd className="mt-1 font-semibold text-slate-900">{dateLabel(certificate.issued_at)}</dd>
          </div>
        </dl>

        <div className="mt-8 border-t border-slate-200 pt-5 text-xs text-slate-500">
          Samiz Tech Engineering Ltd · Where Engineering Meets Energy.
        </div>
      </div>
    </main>
  );
}
