"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

type OperationsProject = {
  id: string;
  project_reference: string;
  client_name: string;
  client_company: string | null;
  client_email: string | null;
  client_phone: string;
  project_title: string;
  project_location: string;
  project_scope: string;
  contract_value: number | string | null;
  currency: string;
  status: string;
  installation_completed_at: string | null;
  commissioning_completed_at: string | null;
  handed_over_at: string | null;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
};

const statusLabels: Record<string, string> = {
  draft: "Draft",
  active: "Active",
  installation_completed: "Installation completed",
  commissioning_completed: "Commissioning completed",
  handover_requested: "Handover requested",
  client_accepted: "Client accepted",
  defects_outstanding: "Defects outstanding",
  handed_over: "Handed over",
  on_hold: "On hold",
  cancelled: "Cancelled",
};

const statusStyles: Record<string, string> = {
  draft: "bg-slate-100 text-[#172554]",
  active: "bg-blue-100 text-blue-800",
  installation_completed: "bg-cyan-100 text-cyan-800",
  commissioning_completed: "bg-indigo-100 text-indigo-800",
  handover_requested: "bg-amber-100 text-amber-800",
  client_accepted: "bg-teal-100 text-teal-800",
  defects_outstanding: "bg-orange-100 text-orange-800",
  handed_over: "bg-green-100 text-green-800",
  on_hold: "bg-yellow-100 text-yellow-800",
  cancelled: "bg-red-100 text-red-800",
};

function formatDate(value: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatAmount(
  amount: number | string | null,
  currency: string,
) {
  if (amount === null || amount === undefined || amount === "") {
    return "Not specified";
  }

  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount)) {
    return "Not specified";
  }

  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      maximumFractionDigits: 2,
    }).format(numericAmount);
  } catch {
    return `${currency || "NGN"} ${numericAmount.toLocaleString("en-NG")}`;
  }
}

function StatusBadge({ status }: { status: string }) {
  const label = statusLabels[status] || status.replaceAll("_", " ");

  const style =
    statusStyles[status] || "bg-slate-100 text-[#172554]";

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${style}`}
    >
      {label}
    </span>
  );
}

export default function OperationsDashboard() {
  const [projects, setProjects] = useState<OperationsProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editingProject, setEditingProject] = useState<OperationsProject | null>(null);
  const [clientDraft, setClientDraft] = useState({
    client_name: "",
    client_company: "",
    client_email: "",
    client_phone: "",
    project_location: "",
  });
  const [clientSaveError, setClientSaveError] = useState("");
  const [savingClient, setSavingClient] = useState(false);

  function openClientEditor(project: OperationsProject) {
    setEditingProject(project);
    setClientDraft({
      client_name: project.client_name ?? "",
      client_company: project.client_company ?? "",
      client_email: project.client_email ?? "",
      client_phone: project.client_phone ?? "",
      project_location: project.project_location ?? "",
    });
    setClientSaveError("");
  }

  async function saveClientDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingProject || savingClient) return;

    setSavingClient(true);
    setClientSaveError("");

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${editingProject.id}/client`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            expected_updated_at: editingProject.updated_at,
            ...clientDraft,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to update client details.");
      }

      if (!data.project) {
        throw new Error("The server did not return the updated project.");
      }

      setEditingProject(null);
      await loadProjects(true);
    } catch (err) {
      setClientSaveError(
        err instanceof Error ? err.message : "Unable to update client details.",
      );
    } finally {
      setSavingClient(false);
    }
  }

  const loadProjects = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const response = await fetch(
        "/api/admin/operations/projects",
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

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to load operations projects.",
        );
      }

      setProjects(
        Array.isArray(data.projects) ? data.projects : [],
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load operations projects.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const counts = useMemo(() => {
    const result: Record<string, number> = {
      total: projects.length,
      active: 0,
      handover: 0,
      completed: 0,
      attention: 0,
    };

    for (const project of projects) {
      if (
        project.status === "active" ||
        project.status === "installation_completed" ||
        project.status === "commissioning_completed"
      ) {
        result.active += 1;
      }

      if (
        project.status === "handover_requested" ||
        project.status === "client_accepted"
      ) {
        result.handover += 1;
      }

      if (project.status === "handed_over") {
        result.completed += 1;
      }

      if (
        project.status === "defects_outstanding" ||
        project.status === "on_hold"
      ) {
        result.attention += 1;
      }
    }

    return result;
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase();

    return projects.filter((project) => {
      const matchesStatus =
        statusFilter === "all" ||
        project.status === statusFilter;

      const searchableText = [
        project.project_reference,
        project.client_name,
        project.client_company || "",
        project.project_title,
        project.project_location,
        project.client_phone,
      ]
        .join(" ")
        .toLowerCase();

      return (
        matchesStatus &&
        (!query || searchableText.includes(query))
      );
    });
  }, [projects, search, statusFilter]);

  return (
    <main className="min-h-screen w-full max-w-none bg-[#EFF6FF] px-4 py-6 text-[#172033] sm:px-6 lg:px-8">
      <div className="w-full max-w-none">
        <header className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">
              Samiz Tech Engineering Ltd
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Operations Management
            </h1>
            <p className="mt-2 text-sm text-slate-700">
              Project delivery, installation, commissioning and
              client handover.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/admin/operations/projects/new"
              className="inline-flex items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E40AF]"
            >
              + New Project
            </a>
            <a
              href="/admin"
              className="inline-flex items-center justify-center rounded-lg border border-blue-300 bg-[#DBEAFE] px-4 py-2.5 text-sm font-semibold text-[#172554] transition hover:bg-slate-100"
            >
              Engineering Orders
            </a>

            <button
              type="button"
              onClick={() => void loadProjects(true)}
              disabled={loading || refreshing}
              className="inline-flex items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </header>

        <section aria-label="Project summary">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Project overview
            </h2>
            <span className="text-sm text-slate-700">
              Based on the latest 200 project records
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <SummaryCard
              label="Total projects"
              value={counts.total}
              description="Registered projects"
            />
            <SummaryCard
              label="In progress"
              value={counts.active}
              description="Active delivery stages"
            />
            <SummaryCard
              label="Handover pipeline"
              value={counts.handover}
              description="Awaiting or received acceptance"
            />
            <SummaryCard
              label="Handed over"
              value={counts.completed}
              description="Completed client handovers"
            />
            <SummaryCard
              label="Needs attention"
              value={counts.attention}
              description="Defects or projects on hold"
            />
          </div>
        </section>

        <section className="mt-8 overflow-hidden rounded-2xl border border-blue-300 bg-[#DBEAFE] shadow-sm">
          <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Project register
                </h2>
                <p className="mt-1 text-sm text-slate-700">
                  Search and monitor registered engineering projects.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700">
                    Search projects
                  </span>
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Reference, client, location..."
                    className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700">
                    Filter by status
                  </span>
                  <select
                    value={statusFilter}
                    onChange={(event) =>
                      setStatusFilter(event.target.value)
                    }
                    className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All statuses</option>
                    {Object.entries(statusLabels).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="m-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="px-6 py-16 text-center text-sm text-slate-700">
              Loading operations projects...
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-700">
                —
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                {projects.length === 0
                  ? "No projects registered yet"
                  : "No matching projects"}
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-700">
                {projects.length === 0
                  ? "New engineering projects will appear here after they are registered in Operations."
                  : "Try changing your search term or status filter."}
              </p>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-[#EFF6FF] text-sm uppercase tracking-wide text-slate-700">
                    <tr>
                      <th className="px-5 py-4 font-semibold">
                        Project
                      </th>
                      <th className="px-5 py-4 font-semibold">
                        Client
                      </th>
                      <th className="px-5 py-4 font-semibold">
                        Location
                      </th>
                      <th className="px-5 py-4 font-semibold">
                        Contract value
                      </th>
                      <th className="px-5 py-4 font-semibold">
                        Status
                      </th>
                      <th className="px-5 py-4 font-semibold">
                        Created
                      </th>
                      <th className="px-5 py-4 font-semibold">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProjects.map((project) => (
                      <tr
                        key={project.id}
                        className="transition hover:bg-[#EFF6FF]"
                      >
                        <td className="px-5 py-4">
                          <a
                            href={`/admin/operations/projects/${project.id}`}
                            className="group inline-block"
                          >
                            <p className="font-semibold text-blue-700 group-hover:underline">
                              {project.project_title}
                            </p>
                            <p className="mt-1 text-sm text-slate-700">
                              {project.project_reference}
                            </p>
                          </a>
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-medium text-slate-800">
                            {project.client_name}
                          </p>
                          {project.client_company && (
                            <p className="mt-1 text-sm text-slate-700">
                              {project.client_company}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-4 text-slate-700">
                          {project.project_location}
                        </td>
                        <td className="px-5 py-4 font-medium text-slate-800">
                          {formatAmount(
                            project.contract_value,
                            project.currency,
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge status={project.status} />
                        </td>
                        <td className="px-5 py-4 text-slate-700">
                          {formatDate(project.created_at)}
                        </td>
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            onClick={() => openClientEditor(project)}
                            className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
                          >
                            Edit Client
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-slate-100 md:hidden">
                {filteredProjects.map((project) => (
                  <article
                    key={project.id}
                    className="space-y-3 px-5 py-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <a
                          href={`/admin/operations/projects/${project.id}`}
                          className="group inline-block"
                        >
                          <h3 className="font-semibold text-blue-700 group-hover:underline">
                            {project.project_title}
                          </h3>
                          <p className="mt-1 text-sm text-slate-700">
                            {project.project_reference}
                          </p>
                        </a>
                      </div>
                      <StatusBadge status={project.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-sm text-slate-700">Client</p>
                        <p className="mt-1 font-medium text-slate-800">
                          {project.client_name}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-slate-700">Location</p>
                        <p className="mt-1 font-medium text-slate-800">
                          {project.project_location}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-slate-700">
                          Contract value
                        </p>
                        <p className="mt-1 font-medium text-slate-800">
                          {formatAmount(
                            project.contract_value,
                            project.currency,
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-slate-700">Created</p>
                        <p className="mt-1 font-medium text-slate-800">
                          {formatDate(project.created_at)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openClientEditor(project)}
                      className="w-full rounded-lg border border-blue-200 bg-white px-4 py-2.5 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
                    >
                      Edit Client Details
                    </button>
                  </article>
                ))}
              </div>
            </>
          )}

          <div className="border-t border-slate-200 bg-[#EFF6FF] px-5 py-3 text-sm text-slate-700">
            Showing {filteredProjects.length} of {projects.length} loaded
            projects.
          </div>
        </section>

        {editingProject && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-client-title"
              className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2
                    id="edit-client-title"
                    className="text-xl font-bold text-slate-900"
                  >
                    Edit client details
                  </h2>
                  <p className="mt-1 text-sm text-slate-700">
                    {editingProject.project_reference} · {editingProject.project_title}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={savingClient}
                  onClick={() => {
                    setEditingProject(null);
                    setClientSaveError("");
                  }}
                  aria-label="Close editor"
                  className="rounded-lg px-3 py-2 text-xl text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  ×
                </button>
              </div>

              <form onSubmit={saveClientDetails} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="edit-client-name" className="mb-1 block text-sm font-semibold text-[#172554]">
                    Client name *
                  </label>
                  <input
                    id="edit-client-name"
                    required
                    minLength={2}
                    maxLength={160}
                    value={clientDraft.client_name}
                    onChange={(event) =>
                      setClientDraft((current) => ({
                        ...current,
                        client_name: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label htmlFor="edit-client-company" className="mb-1 block text-sm font-semibold text-[#172554]">
                    Company name
                  </label>
                  <input
                    id="edit-client-company"
                    maxLength={160}
                    value={clientDraft.client_company}
                    onChange={(event) =>
                      setClientDraft((current) => ({
                        ...current,
                        client_company: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-client-email" className="mb-1 block text-sm font-semibold text-[#172554]">
                      Email address
                    </label>
                    <input
                      id="edit-client-email"
                      type="email"
                      maxLength={254}
                      value={clientDraft.client_email}
                      onChange={(event) =>
                        setClientDraft((current) => ({
                          ...current,
                          client_email: event.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-client-phone" className="mb-1 block text-sm font-semibold text-[#172554]">
                      Phone number *
                    </label>
                    <input
                      id="edit-client-phone"
                      type="tel"
                      required
                      minLength={7}
                      maxLength={40}
                      value={clientDraft.client_phone}
                      onChange={(event) =>
                        setClientDraft((current) => ({
                          ...current,
                          client_phone: event.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-project-location" className="mb-1 block text-sm font-semibold text-[#172554]">
                    Project location *
                  </label>
                  <input
                    id="edit-project-location"
                    required
                    minLength={3}
                    maxLength={300}
                    value={clientDraft.project_location}
                    onChange={(event) =>
                      setClientDraft((current) => ({
                        ...current,
                        project_location: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                {clientSaveError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  >
                    {clientSaveError}
                  </div>
                )}

                <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={savingClient}
                    onClick={() => {
                      setEditingProject(null);
                      setClientSaveError("");
                    }}
                    className="rounded-lg border border-blue-300 bg-[#DBEAFE] px-5 py-2.5 text-sm font-semibold text-[#172554] hover:bg-[#EFF6FF] disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={savingClient}
                    className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {savingClient ? "Saving..." : "Save Client Details"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        <footer className="mt-8 border-t border-slate-200 py-5 text-center text-sm text-slate-700">
          Samiz Tech Engineering Ltd · Operations Management
        </footer>
      </div>
    </main>
  );
}

function SummaryCard({
  label,
  value,
  description,
}: {
  label: string;
  value: number;
  description: string;
}) {
  return (
    <article className="rounded-xl border border-blue-300 bg-[#DBEAFE] p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
        {value.toLocaleString("en-NG")}
      </p>
      <p className="mt-2 text-sm text-slate-700">{description}</p>
    </article>
  );
}