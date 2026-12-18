"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type ProjectFormValues = {
  client_name: string;
  client_company: string;
  client_email: string;
  client_phone: string;
  project_title: string;
  project_location: string;
  project_scope: string;
  contract_value: string;
  currency: string;
  internal_notes: string;
};

const initialValues: ProjectFormValues = {
  client_name: "",
  client_company: "",
  client_email: "",
  client_phone: "",
  project_title: "",
  project_location: "",
  project_scope: "",
  contract_value: "",
  currency: "NGN",
  internal_notes: "",
};

const inputClass =
  "mt-1.5 w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-[#172554] outline-none transition placeholder:text-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const labelClass = "block text-sm font-medium text-[#172554]";

export default function ProjectForm() {
  const router = useRouter();

  const [values, setValues] =
    useState<ProjectFormValues>(initialValues);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [referencePreview, setReferencePreview] = useState("");
  const [referenceLoading, setReferenceLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadReferencePreview() {
      try {
        const response = await fetch(
          "/api/admin/operations/projects/reference",
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          },
        );

        if (response.status === 401 || response.status === 403) {
          window.location.replace("/admin/login");
          return;
        }

        const result = await response.json();

        if (!response.ok || typeof result.project_reference !== "string") {
          throw new Error("Unable to load the next project reference.");
        }

        if (active) {
          setReferencePreview(result.project_reference);
        }
      } catch {
        if (active) {
          setError("Unable to load the automatic project reference. Please refresh and try again.");
        }
      } finally {
        if (active) {
          setReferenceLoading(false);
        }
      }
    }

    loadReferencePreview();

    return () => {
      active = false;
    };
  }, []);

  function updateField(
    field: keyof ProjectFormValues,
    value: string,
  ) {
    setValues((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const contractValue =
      values.contract_value.trim() === ""
        ? null
        : Number(values.contract_value);

    if (
      contractValue !== null &&
      (!Number.isFinite(contractValue) ||
        contractValue < 0 ||
        contractValue > 1_000_000_000_000_000)
    ) {
      setError("Enter a valid non-negative contract value.");
      return;
    }

    const payload = {
      client_name: values.client_name.trim(),
      client_company: values.client_company.trim() || null,
      client_email: values.client_email.trim() || null,
      client_phone: values.client_phone.trim(),
      project_title: values.project_title.trim(),
      project_location: values.project_location.trim(),
      project_scope: values.project_scope.trim(),
      contract_value: contractValue,
      currency: values.currency,
      internal_notes: values.internal_notes.trim() || null,
    };

    setSubmitting(true);

    try {
      const response = await fetch(
        "/api/admin/operations/projects",
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to register this project.",
        );
      }

      if (!result.project?.id) {
        throw new Error(
          "The project was submitted, but no project record was returned. Check the project register before retrying.",
        );
      }

      router.push("/admin/operations");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen w-full max-w-none bg-[#EFF6FF] px-4 py-6 text-[#172033] sm:px-6 lg:px-8">
      <div className="w-full max-w-none">
        <div className="mb-5">
          <a
            href="/admin/operations"
            className="inline-flex items-center text-sm font-semibold text-blue-700 transition hover:text-blue-900"
          >
            ← Back to Operations
          </a>
        </div>
        <header className="mb-7 border-b border-slate-200 pb-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">
            Samiz Tech Engineering Ltd
          </p>
          <h1 className="mt-2 text-2xl font-bold text-[#172554] sm:text-3xl">
            Register New Project
          </h1>
          <p className="mt-2 text-sm text-slate-700">
            Create a project record for engineering delivery,
            installation, commissioning and client handover.
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          className="space-y-6"
        >
          <section className="rounded-2xl border border-blue-300 bg-[#DBEAFE] p-5 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-[#172554]">
              Project information
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Identify the project and describe the agreed scope.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className={labelClass}>
                Project reference
                <div
                  className="mt-1.5 flex min-h-11 items-center rounded-lg border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-800"
                  aria-live="polite"
                >
                  {referenceLoading
                    ? "Generating preview..."
                    : referencePreview || "Preview unavailable"}
                </div>
                <p className="mt-1 text-sm font-normal text-slate-700">
                  Automatically assigned when the project is registered.
                </p>
              </div>
<label className={labelClass}>
                Project title *
                <input
                  required
                  minLength={3}
                  maxLength={200}
                  value={values.project_title}
                  onChange={(event) =>
                    updateField("project_title", event.target.value)
                  }
                  placeholder="e.g. Residential Solar Installation"
                  className={inputClass}
                />
              </label>

              <label className={`${labelClass} sm:col-span-2`}>
                Project location *
                <input
                  required
                  minLength={2}
                  maxLength={250}
                  value={values.project_location}
                  onChange={(event) =>
                    updateField("project_location", event.target.value)
                  }
                  placeholder="Full project location"
                  className={inputClass}
                />
              </label>

              <label className={`${labelClass} sm:col-span-2`}>
                Project scope *
                <textarea
                  required
                  minLength={5}
                  maxLength={10000}
                  rows={5}
                  value={values.project_scope}
                  onChange={(event) =>
                    updateField("project_scope", event.target.value)
                  }
                  placeholder="Describe the contracted engineering works, equipment supply, installation and deliverables..."
                  className={inputClass}
                />
              </label>
            </div>
          </section>

          <section className="rounded-2xl border border-blue-300 bg-[#DBEAFE] p-5 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-[#172554]">
              Client information
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Enter the client's contact details for project
              coordination and eventual handover.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <label className={labelClass}>
                Client name *
                <input
                  required
                  minLength={2}
                  maxLength={150}
                  value={values.client_name}
                  onChange={(event) =>
                    updateField("client_name", event.target.value)
                  }
                  placeholder="Client's full name"
                  className={inputClass}
                />
              </label>

              <label className={labelClass}>
                Client company
                <input
                  maxLength={200}
                  value={values.client_company}
                  onChange={(event) =>
                    updateField("client_company", event.target.value)
                  }
                  placeholder="Company or organisation (optional)"
                  className={inputClass}
                />
              </label>

              <label className={labelClass}>
                Client phone *
                <input
                  required
                  minLength={7}
                  maxLength={30}
                  type="tel"
                  value={values.client_phone}
                  onChange={(event) =>
                    updateField("client_phone", event.target.value)
                  }
                  placeholder="+234..."
                  className={inputClass}
                />
              </label>

              <label className={labelClass}>
                Client email
                <input
                  type="email"
                  maxLength={254}
                  value={values.client_email}
                  onChange={(event) =>
                    updateField("client_email", event.target.value)
                  }
                  placeholder="client@example.com"
                  className={inputClass}
                />
              </label>
            </div>
          </section>

          <section className="rounded-2xl border border-blue-300 bg-[#DBEAFE] p-5 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-[#172554]">
              Commercial information
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Contract value is optional and can be left blank if
              it has not yet been confirmed.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <label className={labelClass}>
                Contract value
                <input
                  type="number"
                  min="0"
                  max="1000000000000000"
                  step="0.01"
                  value={values.contract_value}
                  onChange={(event) =>
                    updateField("contract_value", event.target.value)
                  }
                  placeholder="e.g. 8500000"
                  className={inputClass}
                />
              </label>

              <label className={labelClass}>
                Currency
                <select
                  value={values.currency}
                  onChange={(event) =>
                    updateField("currency", event.target.value)
                  }
                  className={inputClass}
                >
                  <option value="NGN">NGN — Nigerian Naira</option>
                  <option value="USD">USD — US Dollar</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="EUR">EUR — Euro</option>
                </select>
              </label>

              <label className={`${labelClass} sm:col-span-2`}>
                Internal notes
                <textarea
                  rows={4}
                  maxLength={5000}
                  value={values.internal_notes}
                  onChange={(event) =>
                    updateField("internal_notes", event.target.value)
                  }
                  placeholder="Internal project notes. These are not client-facing."
                  className={inputClass}
                />
              </label>
            </div>
          </section>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={() => router.push("/admin/operations")}
              disabled={submitting}
              className="rounded-lg border border-blue-300 bg-[#DBEAFE] px-5 py-3 text-sm font-semibold text-[#172554] transition hover:bg-slate-100 disabled:opacity-60"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#1D4ED8] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Registering project..." : "Register project"}
            </button>
          </div>

          <p className="text-sm leading-5 text-slate-700">
            New projects are registered with Draft status. Registration
            does not mark installation, commissioning or client handover
            as completed.
          </p>
        </form>
      </div>
    </main>
  );
}