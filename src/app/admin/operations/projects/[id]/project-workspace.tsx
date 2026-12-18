"use client";

import { useEffect, useState } from "react";

type Project = {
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

type RecordItem = Record<string, unknown> & { id: string };

type EquipmentDraft = {
  rowId: number;
  equipment_category: string;
  equipment_name: string;
  manufacturer: string;
  model: string;
  serial_number: string;
  quantity: string;
  capacity_rating: string;
  installation_location: string;
  warranty_start_date: string;
  warranty_end_date: string;
  notes: string;
};

function createEquipmentDraft(rowId: number): EquipmentDraft {
  return {
    rowId,
    equipment_category: "",
    equipment_name: "",
    manufacturer: "",
    model: "",
    serial_number: "",
    quantity: "1",
    capacity_rating: "",
    installation_location: "",
    warranty_start_date: "",
    warranty_end_date: "",
    notes: "",
  };
}

type ChecklistDraft = {
  rowId: number;
  checklist_stage: string;
  item_description: string;
  notes: string;
};

type ChecklistUpdateDraft = {
  status: string;
  completed_by: string;
  notes: string;
};

function createChecklistDraft(rowId: number): ChecklistDraft {
  return {
    rowId,
    checklist_stage: "installation",
    item_description: "",
    notes: "",
  };
}
type OperationsCertificate = {
  id: string;
  certificate_number: string;
  project_reference: string;
  project_title: string;
  client_name: string;
  handover_date: string;
  issued_at: string;
  issuer_name: string;
  signatory_name: string;
  signatory_title: string;
};

type CertificateEmailDelivery = {
  status: "pending" | "sending" | "sent" | "failed" | "unknown";
  attempt_count: number;
  last_attempt_at: string | null;
  sent_at: string | null;
  last_error: string | null;
} | null;

type WorkspaceData = {
  project: Project;
  equipment: RecordItem[];
  checklist: RecordItem[];
  handoverRequests: RecordItem[];
  signoffs: RecordItem[];
  auditEvents: RecordItem[];
  certificate: OperationsCertificate | null;
  certificateEmailDelivery: CertificateEmailDelivery;
};

const panelClass =
  "rounded-2xl border border-blue-300 bg-[#DBEAFE] p-5 shadow-sm sm:p-6";

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "Not recorded";
  }

  return String(value);
}

function dateLabel(value: unknown): string {
  if (!value) return "Not recorded";

  const date = new Date(String(value));

  if (Number.isNaN(date.getTime())) return "Not recorded";

  return date.toLocaleString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function moneyLabel(project: Project): string {
  if (project.contract_value === null) return "Not specified";

  const amount = Number(project.contract_value);

  if (!Number.isFinite(amount)) return "Not specified";

  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: project.currency || "NGN",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${project.currency} ${amount.toLocaleString("en-NG")}`;
  }
}

function headingLabel(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className={panelClass}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-[#172554]">{title}</h2>
        {count !== undefined && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
            {count}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg bg-[#EFF6FF] px-4 py-5 text-sm text-slate-700">
      {children}
    </p>
  );
}

export default function ProjectWorkspace({
  projectId,
}: {
  projectId: string;
}) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [equipmentFormOpen, setEquipmentFormOpen] = useState(false);
  const [editingEquipmentId, setEditingEquipmentId] = useState<string | null>(null);
  const [equipmentSaving, setEquipmentSaving] = useState(false);
  const [equipmentError, setEquipmentError] = useState("");
  const [equipmentMessage, setEquipmentMessage] = useState("");
  const [scopeEditOpen, setScopeEditOpen] = useState(false);
  const [scopeDraft, setScopeDraft] = useState("");
  const [scopeSaving, setScopeSaving] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopeMessage, setScopeMessage] = useState("");
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [handoverRecipientName, setHandoverRecipientName] = useState("");
  const [handoverRecipientEmail, setHandoverRecipientEmail] = useState("");
  const [handoverExpiryDays, setHandoverExpiryDays] = useState("7");
  const [handoverSaving, setHandoverSaving] = useState(false);
  const [handoverError, setHandoverError] = useState("");
  const [handoverMessage, setHandoverMessage] = useState("");
  const [handoverUrl, setHandoverUrl] = useState("");
  const [certificateEmailRetrying, setCertificateEmailRetrying] = useState(false);
  const [certificateGenerating, setCertificateGenerating] = useState(false);
  const [certificateActionError, setCertificateActionError] = useState("");
  const [certificateActionMessage, setCertificateActionMessage] = useState("");

  const emptyEquipmentForm = {
    equipment_category: "",
    equipment_name: "",
    manufacturer: "",
    model: "",
    serial_number: "",
    quantity: "1",
    capacity_rating: "",
    installation_location: "",
    warranty_start_date: "",
    warranty_end_date: "",
    notes: "",
  };

  const [equipmentForm, setEquipmentForm] = useState(emptyEquipmentForm);
  const [equipmentBatchOpen, setEquipmentBatchOpen] = useState(false);
  const [equipmentBatchTableCollapsed, setEquipmentBatchTableCollapsed] = useState(false);
  const [equipmentBatchRows, setEquipmentBatchRows] = useState<EquipmentDraft[]>([
    createEquipmentDraft(1),
  ]);
  const [nextEquipmentRowId, setNextEquipmentRowId] = useState(2);
  const [equipmentBatchSaving, setEquipmentBatchSaving] = useState(false);
  const [equipmentBatchError, setEquipmentBatchError] = useState("");

  const [checklistBatchOpen, setChecklistBatchOpen] = useState(false);
  const [checklistBatchCollapsed, setChecklistBatchCollapsed] = useState(false);
  const [checklistBatchRows, setChecklistBatchRows] = useState<ChecklistDraft[]>([
    createChecklistDraft(1),
  ]);
  const [nextChecklistRowId, setNextChecklistRowId] = useState(2);
  const [checklistBatchSaving, setChecklistBatchSaving] = useState(false);
  const [checklistBatchError, setChecklistBatchError] = useState("");
  const [checklistMessage, setChecklistMessage] = useState("");
  const [editingChecklistId, setEditingChecklistId] = useState<string | null>(null);
  const [checklistUpdateDraft, setChecklistUpdateDraft] = useState<ChecklistUpdateDraft>({
    status: "pending",
    completed_by: "",
    notes: "",
  });
  const [checklistUpdateSaving, setChecklistUpdateSaving] = useState(false);
  const [checklistUpdateError, setChecklistUpdateError] = useState("");

  function updateChecklistBatchField(
    rowId: number,
    field: keyof Omit<ChecklistDraft, "rowId">,
    value: string,
  ) {
    setChecklistBatchRows((current) =>
      current.map((row) =>
        row.rowId === rowId ? { ...row, [field]: value } : row,
      ),
    );
  }

  function addChecklistBatchRow() {
    setChecklistBatchRows((current) => [
      ...current,
      createChecklistDraft(nextChecklistRowId),
    ]);
    setNextChecklistRowId((current) => current + 1);
  }

  function removeChecklistBatchRow(rowId: number) {
    setChecklistBatchRows((current) =>
      current.length > 1
        ? current.filter((row) => row.rowId !== rowId)
        : current,
    );
  }

  function startChecklistBatch() {
    setChecklistBatchRows([createChecklistDraft(nextChecklistRowId)]);
    setNextChecklistRowId((current) => current + 1);
    setChecklistBatchError("");
    setChecklistMessage("");
    setChecklistBatchCollapsed(false);
    setChecklistBatchOpen(true);
    setEditingChecklistId(null);
  }

  function cancelChecklistBatch() {
    setChecklistBatchOpen(false);
    setChecklistBatchRows([createChecklistDraft(nextChecklistRowId)]);
    setNextChecklistRowId((current) => current + 1);
    setChecklistBatchError("");
  }

  async function refreshChecklistWorkspace() {
    const response = await fetch(
      `/api/admin/operations/projects/${encodeURIComponent(projectId)}`,
      { cache: "no-store" },
    );
    const refreshed = await response.json();

    if (!response.ok) {
      throw new Error(refreshed.error || "Unable to refresh project checklist.");
    }

    setData(refreshed as WorkspaceData);
  }

  async function transitionProjectStatus(nextStatus: string) {
    if (statusSaving) return;

    const labels: Record<string, string> = {
      active: "Start project",
      installation_completed: "Mark installation completed",
      commissioning_completed: "Mark commissioning completed",
    };

    const action = labels[nextStatus];

    if (!action) {
      setStatusError("This status transition is not available.");
      return;
    }

    const confirmed = window.confirm(
      `${action} for ${data?.project.project_reference}?\n\nOnly proceed if this project milestone has actually been achieved.`
    );

    if (!confirmed) return;

    setStatusSaving(true);
    setStatusError("");
    setStatusMessage("");

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/status`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ next_status: nextStatus }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to update project status."
        );
      }

      await refreshChecklistWorkspace();
      setStatusMessage("Project status updated successfully.");
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : "Unable to update project status."
      );
    } finally {
      setStatusSaving(false);
    }
  }

  async function closeProjectHandover() {
    if (statusSaving || !data) return;

    if (
      data.project.status !== "client_accepted" ||
      data.project.handed_over_at
    ) {
      setStatusError("This project is not eligible for final closure.");
      return;
    }

    const confirmed = window.confirm(
      `Close final handover for ${data.project.project_reference}?\n\nConfirm that the client genuinely accepted the handover, the sign-off is valid, and all installation, commissioning and handover checklist records have been reviewed.\n\nThis action permanently records the project as handed over.`
    );

    if (!confirmed) return;

    setStatusSaving(true);
    setStatusError("");
    setStatusMessage("");

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/close`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to close final project handover."
        );
      }

      await refreshChecklistWorkspace();
      setStatusMessage(
        result.certificatePending
          ? "Final handover closed successfully. Certificate issuance is pending; use the certificate panel recovery action."
          : result.certificate
            ? `Final handover closed. Certificate ${result.certificate.certificateNumber} was issued.`
            : "Final handover closed successfully. The project is now handed over."
      );
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : "Unable to close final project handover."
      );
    } finally {
      setStatusSaving(false);
    }
  }
  async function retryCertificateEmail() {
    if (certificateEmailRetrying || !data?.certificate) return;
    if (data.certificateEmailDelivery?.status !== "failed") return;

    setCertificateEmailRetrying(true);
    setCertificateActionError("");
    setCertificateActionMessage("");

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/certificate/email`,
        { method: "POST" },
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to retry certificate email.");
      }

      await refreshChecklistWorkspace();
      setCertificateActionMessage(
        result.alreadySent
          ? "The certificate was already recorded as sent."
          : "Certificate email retry processed. Check the delivery status below.",
      );
    } catch (err) {
      setCertificateActionError(
        err instanceof Error ? err.message : "Unable to retry certificate email.",
      );
    } finally {
      setCertificateEmailRetrying(false);
    }
  }
  async function generateProjectCertificate() {
    if (certificateGenerating || !data) return;
    if (data.project.status !== "handed_over" || data.certificate) return;

    const confirmed = window.confirm(
      `Generate the installation certificate for ${data.project.project_reference}?\n\nThis is available only after final handover closure. The certificate will be archived and sent to the client's registered email where configured.`
    );

    if (!confirmed) return;

    setCertificateGenerating(true);
    setCertificateActionError("");
    setCertificateActionMessage("");

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/certificate/issue`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
        },
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to generate the certificate.");
      }

      await refreshChecklistWorkspace();
      setCertificateActionMessage(
        result.certificateEmailStatus === "sent"
          ? "Certificate generated, archived and emailed successfully."
          : "Certificate generated and archived. Check the client email delivery status below.",
      );
    } catch (err) {
      setCertificateActionError(
        err instanceof Error ? err.message : "Unable to generate the certificate.",
      );
      await refreshChecklistWorkspace().catch(() => undefined);
    } finally {
      setCertificateGenerating(false);
    }
  }
  async function createHandoverRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (handoverSaving || !data) return;

    const hasActiveInvitation = data.handoverRequests.some(
      (item) => item.status === "pending" && !item.revoked_at,
    );

    const hasPreviousInvitation = data.handoverRequests.some(
      (item) => item.status === "revoked" || item.status === "expired",
    );

    const isReplacement =
      data.project.status === "handover_requested" &&
      hasActiveInvitation;

    const isReissue =
      data.project.status === "handover_requested" &&
      !hasActiveInvitation &&
      hasPreviousInvitation;

    const registeredEmail = data.project.client_email?.trim();

    if (!registeredEmail) {
      setHandoverError("This project has no registered client email. Update the project details before sending an invitation.");
      return;
    }

    const actionDescription = isReplacement
      ? "Replace the existing active invitation"
      : isReissue
        ? "Reissue the revoked or expired invitation"
        : "Create a new client handover invitation";

    const confirmed = window.confirm(
      `${actionDescription} for ${data.project.project_reference}?\n\nThe invitation email will be sent to the registered client address: ${registeredEmail}.\n\nOnly proceed when the installation, commissioning and handover requirements have actually been completed.`
    );

    if (!confirmed) return;

    setHandoverSaving(true);
    setHandoverError("");
    setHandoverMessage("");
    setHandoverUrl("");

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/handover`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipient_name: data.project.client_name,
            recipient_email: registeredEmail,
            expires_in_days: Number(handoverExpiryDays),
            replace_pending: isReplacement,
            reissue: isReissue,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to create the client handover invitation.");
      }

      if (!result.handover_url) {
        throw new Error("The request was created, but no handover link was returned. Refresh the workspace before proceeding.");
      }

      setHandoverUrl(String(result.handover_url));
      setHandoverMessage(
        result.email_sent === true
          ? `Handover invitation email sent successfully to ${registeredEmail}.`
          : result.email_sent === false
            ? `The invitation was created, but email delivery to ${registeredEmail} failed: ${result.email_error || "Unknown email error"}. The secure link is shown below.`
            : "Secure handover link created. Email delivery was not confirmed."
      );

      await refreshChecklistWorkspace();
    } catch (err) {
      setHandoverError(
        err instanceof Error ? err.message : "Unable to create the handover request."
      );
    } finally {
      setHandoverSaving(false);
    }
  }
  async function saveChecklistBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecklistBatchError("");
    setChecklistMessage("");

    if (checklistBatchRows.length < 1 || checklistBatchRows.length > 100) {
      setChecklistBatchError("Enter between 1 and 100 checklist tasks.");
      return;
    }

    for (let index = 0; index < checklistBatchRows.length; index += 1) {
      const row = checklistBatchRows[index];

      if (!["installation", "commissioning", "handover"].includes(row.checklist_stage)) {
        setChecklistBatchError(`Select a valid stage for row ${index + 1}.`);
        return;
      }

      if (row.item_description.trim().length < 3 || row.item_description.trim().length > 1000) {
        setChecklistBatchError(`Task description in row ${index + 1} must contain 3â€“1000 characters.`);
        return;
      }

      if (row.notes.trim().length > 2000) {
        setChecklistBatchError(`Notes in row ${index + 1} cannot exceed 2000 characters.`);
        return;
      }
    }

    setChecklistBatchSaving(true);

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/checklist`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: checklistBatchRows.map((row) => ({
              checklist_stage: row.checklist_stage,
              item_description: row.item_description.trim(),
              notes: row.notes.trim() || null,
            })),
          }),
        },
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to save checklist tasks.");
      }

      await refreshChecklistWorkspace();
      setChecklistMessage(`${result.count} checklist task(s) added successfully.`);
      setChecklistBatchOpen(false);
      setChecklistBatchRows([createChecklistDraft(nextChecklistRowId)]);
      setNextChecklistRowId((current) => current + 1);
    } catch (err) {
      setChecklistBatchError(
        err instanceof Error ? err.message : "Unable to save checklist tasks.",
      );
    } finally {
      setChecklistBatchSaving(false);
    }
  }

  function startChecklistEdit(item: RecordItem) {
    setChecklistMessage("");
    setChecklistUpdateError("");
    setChecklistBatchOpen(false);
    setEditingChecklistId(item.id);
    setChecklistUpdateDraft({
      status: String(item.status || "pending"),
      completed_by: String(item.completed_by || ""),
      notes: String(item.notes || ""),
    });
  }

  async function saveChecklistUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecklistUpdateError("");
    setChecklistMessage("");

    if (
      checklistUpdateDraft.status !== "pending" &&
      checklistUpdateDraft.completed_by.trim().length < 2
    ) {
      setChecklistUpdateError("Enter the name of the person who checked this task.");
      return;
    }

    setChecklistUpdateSaving(true);

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/checklist/${encodeURIComponent(editingChecklistId || "")}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: checklistUpdateDraft.status,
            completed_by: checklistUpdateDraft.completed_by.trim() || null,
            notes: checklistUpdateDraft.notes.trim() || null,
          }),
        },
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to update checklist task.");
      }

      await refreshChecklistWorkspace();
      setEditingChecklistId(null);
      setChecklistMessage("Checklist task updated successfully.");
    } catch (err) {
      setChecklistUpdateError(
        err instanceof Error ? err.message : "Unable to update checklist task.",
      );
    } finally {
      setChecklistUpdateSaving(false);
    }
  }
  function updateEquipmentBatchField(
    rowId: number,
    field: keyof Omit<EquipmentDraft, "rowId">,
    value: string,
  ) {
    setEquipmentBatchRows((current) =>
      current.map((row) =>
        row.rowId === rowId ? { ...row, [field]: value } : row,
      ),
    );
  }

  function addEquipmentBatchRow() {
    setEquipmentBatchRows((current) => [
      ...current,
      createEquipmentDraft(nextEquipmentRowId),
    ]);
    setNextEquipmentRowId((current) => current + 1);
  }

  function removeEquipmentBatchRow(rowId: number) {
    setEquipmentBatchRows((current) =>
      current.length > 1
        ? current.filter((row) => row.rowId !== rowId)
        : current,
    );
  }

  function startEquipmentBatch() {
    setEquipmentFormOpen(false);
    setEditingEquipmentId(null);
    setEquipmentBatchRows([createEquipmentDraft(nextEquipmentRowId)]);
    setNextEquipmentRowId((current) => current + 1);
    setEquipmentBatchError("");
    setEquipmentError("");
    setEquipmentMessage("");
    setEquipmentBatchTableCollapsed(false);
    setEquipmentBatchOpen(true);
  }

  function cancelEquipmentBatch() {
    setEquipmentBatchOpen(false);
    setEquipmentBatchRows([createEquipmentDraft(nextEquipmentRowId)]);
    setNextEquipmentRowId((current) => current + 1);
    setEquipmentBatchError("");
  }

  async function saveEquipmentBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEquipmentBatchError("");
    setEquipmentMessage("");

    if (equipmentBatchRows.length === 0 || equipmentBatchRows.length > 100) {
      setEquipmentBatchError("Enter between 1 and 100 equipment or material rows.");
      return;
    }

    for (let index = 0; index < equipmentBatchRows.length; index += 1) {
      const row = equipmentBatchRows[index];
      const rowNumber = index + 1;
      const quantity = Number(row.quantity);

      if (row.equipment_category.trim().length < 2) {
        setEquipmentBatchError(`Row ${rowNumber}: enter a category.`);
        return;
      }

      if (row.equipment_name.trim().length < 2) {
        setEquipmentBatchError(`Row ${rowNumber}: enter an equipment or material name.`);
        return;
      }

      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1000000) {
        setEquipmentBatchError(`Row ${rowNumber}: enter a valid positive quantity.`);
        return;
      }

      if (
        row.warranty_start_date &&
        row.warranty_end_date &&
        row.warranty_end_date < row.warranty_start_date
      ) {
        setEquipmentBatchError(`Row ${rowNumber}: warranty end date cannot be earlier than the start date.`);
        return;
      }
    }

    const items = equipmentBatchRows.map((row) => ({
      equipment_category: row.equipment_category.trim(),
      equipment_name: row.equipment_name.trim(),
      manufacturer: row.manufacturer.trim() || null,
      model: row.model.trim() || null,
      serial_number: row.serial_number.trim() || null,
      quantity: Number(row.quantity),
      capacity_rating: row.capacity_rating.trim() || null,
      installation_location: row.installation_location.trim() || null,
      warranty_start_date: row.warranty_start_date || null,
      warranty_end_date: row.warranty_end_date || null,
      notes: row.notes.trim() || null,
    }));

    setEquipmentBatchSaving(true);

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}/equipment/bulk`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items }),
        },
      );

      const result = await response.json();

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Unable to save the equipment batch.");
      }

      const refreshResponse = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}`,
        {
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      const refreshed = await refreshResponse.json();

      if (!refreshResponse.ok) {
        throw new Error(
          refreshed.error || "The batch was saved, but the workspace could not be refreshed. Reload the page.",
        );
      }

      setData(refreshed as WorkspaceData);
      setEquipmentMessage(`${items.length} equipment or material record(s) saved successfully.`);
      setEquipmentBatchOpen(false);
      setEquipmentBatchRows([createEquipmentDraft(nextEquipmentRowId)]);
      setNextEquipmentRowId((current) => current + 1);
    } catch (err) {
      setEquipmentBatchError(
        err instanceof Error ? err.message : "Unable to save the equipment batch.",
      );
    } finally {
      setEquipmentBatchSaving(false);
    }
  }

  function updateEquipmentField(
    field: keyof typeof emptyEquipmentForm,
    value: string,
  ) {
    setEquipmentForm((current) => ({
      ...current,
      [field]: value,
    }));
  }


  function startEquipmentEdit(item: RecordItem) {
    setEditingEquipmentId(item.id);
    setEquipmentForm({
      equipment_category: String(item.equipment_category ?? ""),
      equipment_name: String(item.equipment_name ?? ""),
      manufacturer: String(item.manufacturer ?? ""),
      model: String(item.model ?? ""),
      serial_number: String(item.serial_number ?? ""),
      quantity: String(item.quantity ?? "1"),
      capacity_rating: String(item.capacity_rating ?? ""),
      installation_location: String(item.installation_location ?? ""),
      warranty_start_date: String(item.warranty_start_date ?? ""),
      warranty_end_date: String(item.warranty_end_date ?? ""),
      notes: String(item.notes ?? ""),
    });
    setEquipmentError("");
    setEquipmentMessage("");
    setEquipmentFormOpen(true);
  }

  function cancelEquipmentEdit() {
    setEquipmentFormOpen(false);
    setEditingEquipmentId(null);
    setEquipmentForm(emptyEquipmentForm);
    setEquipmentError("");
  }

  async function saveEquipment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEquipmentError("");
    setEquipmentMessage("");

    const quantity = Number(equipmentForm.quantity);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setEquipmentError("Enter a valid positive equipment quantity.");
      return;
    }

    if (
      equipmentForm.warranty_start_date &&
      equipmentForm.warranty_end_date &&
      equipmentForm.warranty_end_date < equipmentForm.warranty_start_date
    ) {
      setEquipmentError("Warranty end date cannot be earlier than warranty start date.");
      return;
    }

    const payload = {
      ...equipmentForm,
      quantity,
      manufacturer: equipmentForm.manufacturer || null,
      model: equipmentForm.model || null,
      serial_number: equipmentForm.serial_number || null,
      capacity_rating: equipmentForm.capacity_rating || null,
      installation_location: equipmentForm.installation_location || null,
      warranty_start_date: equipmentForm.warranty_start_date || null,
      warranty_end_date: equipmentForm.warranty_end_date || null,
      notes: equipmentForm.notes || null,
    };

    setEquipmentSaving(true);

    try {
      const endpoint = editingEquipmentId
        ? `/api/admin/operations/projects/${encodeURIComponent(projectId)}/equipment/${encodeURIComponent(editingEquipmentId)}`
        : `/api/admin/operations/projects/${encodeURIComponent(projectId)}/equipment`;

      const response = await fetch(endpoint, {
        method: editingEquipmentId ? "PATCH" : "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Unable to save equipment.");
      }

      const refreshResponse = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}`,
        {
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      const refreshed = await refreshResponse.json();

      if (!refreshResponse.ok) {
        throw new Error(
          refreshed.error || "Equipment was saved, but the workspace could not be refreshed. Reload the page.",
        );
      }

      setData(refreshed as WorkspaceData);
      setEquipmentMessage(
        editingEquipmentId
          ? "Equipment record updated successfully."
          : "Equipment registered successfully.",
      );
      setEquipmentFormOpen(false);
      setEditingEquipmentId(null);
      setEquipmentForm(emptyEquipmentForm);
    } catch (err) {
      setEquipmentError(
        err instanceof Error ? err.message : "Unable to save equipment.",
      );
    } finally {
      setEquipmentSaving(false);
    }
  }

  function startScopeEdit(currentScope: string) {
    setScopeDraft(
      currentScope.includes("10kVA inverter")
        ? currentScope.replace("10kVA inverter", "10kW hybrid inverter")
        : currentScope,
    );
    setScopeError("");
    setScopeMessage("");
    setScopeEditOpen(true);
  }

  function cancelScopeEdit() {
    setScopeEditOpen(false);
    setScopeDraft("");
    setScopeError("");
  }

  async function saveScope(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setScopeError("");
    setScopeMessage("");

    const currentScope = data?.project.project_scope;

    if (!currentScope) {
      setScopeError("The current project scope could not be loaded.");
      return;
    }

    if (scopeDraft.trim().length < 3 || scopeDraft.length > 5000) {
      setScopeError("Enter a project scope between 3 and 5,000 characters.");
      return;
    }

    if (scopeDraft.trim() === currentScope.trim()) {
      setScopeError("The proposed scope is unchanged.");
      return;
    }

    setScopeSaving(true);

    try {
      const response = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            expected_scope: currentScope,
            new_scope: scopeDraft,
          }),
        },
      );

      const result = await response.json();

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Unable to update project scope.");
      }

      const refreshResponse = await fetch(
        `/api/admin/operations/projects/${encodeURIComponent(projectId)}`,
        {
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      const refreshed = await refreshResponse.json();

      if (!refreshResponse.ok) {
        throw new Error(
          refreshed.error ||
            "Scope was saved, but the workspace could not refresh. Reload the page.",
        );
      }

      setData(refreshed as WorkspaceData);
      setScopeEditOpen(false);
      setScopeDraft("");
      setScopeMessage("Project scope corrected and audit entry recorded.");
    } catch (err) {
      setScopeError(
        err instanceof Error
          ? err.message
          : "Unable to update project scope.",
      );
    } finally {
      setScopeSaving(false);
    }
  }
  useEffect(() => {
    let active = true;

    async function loadProject() {
      try {
        const response = await fetch(
          `/api/admin/operations/projects/${encodeURIComponent(projectId)}`,
          {
            credentials: "same-origin",
            cache: "no-store",
          },
        );

        if (response.status === 401 || response.status === 403) {
          window.location.replace("/admin/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error || "Unable to load project workspace.",
          );
        }

        if (active) setData(result as WorkspaceData);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load project workspace.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProject();

    return () => {
      active = false;
    };
  }, [projectId]);

  if (loading) {
    return (
      <main className="min-h-screen w-full max-w-none bg-[#EFF6FF] px-4 py-10 text-[#172033]">
        <div className="w-full max-w-none text-sm text-slate-700">
          Loading project workspace...
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="min-h-screen w-full max-w-none bg-[#EFF6FF] px-4 py-10 text-[#172033]">
        <div className="w-full max-w-none">
          <a
            href="/admin/operations"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Operations
          </a>
          <div
            role="alert"
            className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
          >
            {error || "Project record unavailable."}
          </div>
        </div>
      </main>
    );
  }

  const project = data.project;
  const stages = ["installation", "commissioning", "handover"];

  const handoverStageReadiness = stages.map((stage) => {
    const items = data.checklist.filter(
      (item) => item.checklist_stage === stage,
    );
    const readinessItems = items.filter(
      (item) =>
        !(
          stage === "handover" &&
          String(item.item_description).trim() === "Obtain client handover acknowledgement."
        ),
    );

    const ready =
      readinessItems.length > 0 &&
      readinessItems.every(
        (item) =>
          item.status === "passed" || item.status === "not_applicable",
      );

    return { stage, total: items.length, ready };
  });

  const allHandoverStagesReady = handoverStageReadiness.every(
    (stage) => stage.ready,
  );

  const hasPendingHandoverRequest = data.handoverRequests.some(
    (item) => item.status === "pending" && !item.revoked_at,
  );

  const hasPreviousHandoverInvitation = data.handoverRequests.some(
    (item) => item.status === "revoked" || item.status === "expired",
  );

  const canCreateHandoverRequest =
    allHandoverStagesReady &&
    (
      (project.status === "commissioning_completed" && !hasPendingHandoverRequest) ||
      project.status === "handover_requested" &&
        (hasPendingHandoverRequest || hasPreviousHandoverInvitation)
    );

  return (
    <main className="min-h-screen w-full max-w-none bg-[#EFF6FF] px-4 py-6 text-[#172033] sm:px-6 lg:px-8">
      <div className="w-full max-w-none">
        <a
          href="/admin/operations"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Operations
        </a>

        <header className="mt-5 mb-7 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">
              Samiz Tech Engineering Ltd · Project Workspace
            </p>
            <h1 className="mt-2 text-2xl font-bold text-[#172554] sm:text-3xl">
              {project.project_title}
            </h1>
            <p className="mt-2 text-sm text-slate-700">
              Reference: {project.project_reference}
            </p>
          </div>
          <span className="inline-flex w-fit rounded-full bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800">
            {headingLabel(project.status)}
          </span>
        </header>

        <section className="mb-5 rounded-2xl border border-blue-300 bg-[#DBEAFE] p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[#172554]">
                Project lifecycle
              </h2>
              <p className="mt-1 text-sm text-slate-700">
                Current status: {headingLabel(project.status)}
              </p>
            </div>

            {project.status === "draft" && (
              <button
                type="button"
                disabled={statusSaving}
                onClick={() => void transitionProjectStatus("active")}
                className="rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {statusSaving ? "Updating..." : "Start project"}
              </button>
            )}

            {project.status === "active" && (
              <button
                type="button"
                disabled={statusSaving}
                onClick={() => void transitionProjectStatus("installation_completed")}
                className="rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {statusSaving ? "Updating..." : "Mark installation completed"}
              </button>
            )}

            {project.status === "installation_completed" && (
              <button
                type="button"
                disabled={statusSaving}
                onClick={() => void transitionProjectStatus("commissioning_completed")}
                className="rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {statusSaving ? "Updating..." : "Mark commissioning completed"}
              </button>
            )}

            {project.status === "client_accepted" && !project.handed_over_at && (
              <button
                type="button"
                disabled={statusSaving}
                onClick={() => void closeProjectHandover()}
                className="rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {statusSaving ? "Closing handover..." : "Complete final handover"}
              </button>
            )}
            {project.status === "commissioning_completed" && (
              <p className="text-sm font-medium text-slate-700">
                Commissioning completed. Handover invitation is managed separately.
              </p>
            )}

            {![
              "draft",
              "active",
              "installation_completed",
              "commissioning_completed",
            ].includes(project.status) && (
              <p className="text-sm text-slate-700">
                No direct lifecycle transition is available for this status.
              </p>
            )}
          </div>

          {statusError && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {statusError}
            </p>
          )}

          {statusMessage && (
            <p role="status" className="mt-3 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
              {statusMessage}
            </p>
          )}
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Section title="Project information">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-slate-700">Project reference</dt>
                <dd className="mt-1 text-sm font-semibold text-[#172554]">
                  {project.project_reference}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-700">Contract value</dt>
                <dd className="mt-1 text-sm font-semibold text-[#172554]">
                  {moneyLabel(project)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-sm text-slate-700">Location</dt>
                <dd className="mt-1 text-sm text-[#172033]">
                  {project.project_location}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <dt className="text-sm text-slate-700">Agreed project scope</dt>
                  {!scopeEditOpen && (
                    <button
                      type="button"
                      onClick={() => startScopeEdit(project.project_scope)}
                      className="rounded-lg border border-blue-200 px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      Edit scope
                    </button>
                  )}
                </div>

                {!scopeEditOpen ? (
                  <dd className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#172033]">
                    {project.project_scope}
                  </dd>
                ) : (
                  <form onSubmit={saveScope} className="mt-3 space-y-3">
                    <label
                      htmlFor="project-scope-editor"
                      className="block text-sm font-semibold text-slate-700"
                    >
                      Revised project scope
                    </label>

                    <textarea
                      id="project-scope-editor"
                      value={scopeDraft}
                      onChange={(event) => setScopeDraft(event.target.value)}
                      maxLength={5000}
                      rows={5}
                      required
                      disabled={scopeSaving}
                      className="w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-3 text-sm leading-6 text-[#172033] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                    />

                    <p className="text-sm leading-5 text-amber-800">
                      Saving updates the project record and creates an immutable audit entry.
                      Review the revised wording before confirming.
                    </p>

                    {scopeError && (
                      <p role="alert" className="text-sm text-red-700">
                        {scopeError}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={scopeSaving}
                        className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {scopeSaving ? "Saving..." : "Save corrected scope"}
                      </button>

                      <button
                        type="button"
                        onClick={cancelScopeEdit}
                        disabled={scopeSaving}
                        className="rounded-lg border border-blue-300 bg-[#DBEAFE] px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-[#EFF6FF] disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {scopeMessage && (
                  <p role="status" className="mt-2 text-sm text-green-700">
                    {scopeMessage}
                  </p>
                )}
              </div>
              <div>
                <dt className="text-sm text-slate-700">Created</dt>
                <dd className="mt-1 text-sm text-[#172033]">
                  {dateLabel(project.created_at)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-700">Last updated</dt>
                <dd className="mt-1 text-sm text-[#172033]">
                  {dateLabel(project.updated_at)}
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Client information">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-slate-700">Client name</dt>
                <dd className="mt-1 text-sm font-semibold text-[#172554]">
                  {project.client_name}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-700">Company</dt>
                <dd className="mt-1 text-sm text-[#172033]">
                  {display(project.client_company)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-700">Phone</dt>
                <dd className="mt-1 text-sm text-[#172033]">
                  {project.client_phone}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-700">Email</dt>
                <dd className="mt-1 break-all text-sm text-[#172033]">
                  {display(project.client_email)}
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Project milestones">
            <dl className="space-y-4">
              <div>
                <dt className="text-sm text-slate-700">
                  Installation completed
                </dt>
                <dd className="mt-1 text-sm font-medium text-[#172033]">
                  {dateLabel(project.installation_completed_at)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-700">
                  Commissioning completed
                </dt>
                <dd className="mt-1 text-sm font-medium text-[#172033]">
                  {dateLabel(project.commissioning_completed_at)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-700">Handed over</dt>
                <dd className="mt-1 text-sm font-medium text-[#172033]">
                  {dateLabel(project.handed_over_at)}
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Internal notes">
            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {project.internal_notes || "No internal notes recorded."}
            </p>
            <p className="mt-3 text-sm text-amber-700">
              Internal information â€” not intended for client display.
            </p>
          </Section>

          <div className="lg:col-span-2">
            <Section title="Installed equipment" count={data.equipment.length}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-700">
                  Record the equipment supplied or installed for this project.
                </p>
                <button
                  type="button"
                  onClick={startEquipmentBatch}
                  className="rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                >
                  Add equipment / materials
                </button>
              </div>

              {equipmentMessage ? (
                <p className="mb-4 rounded-md bg-green-50 p-3 text-sm text-green-800">
                  {equipmentMessage}
                </p>
              ) : null}

              {equipmentBatchOpen ? (

                <form

                  onSubmit={saveEquipmentBatch}

                  className="mb-6 space-y-4 rounded-lg border border-blue-200 bg-[#EFF6FF] p-4"

                >

                  <div className="flex flex-wrap items-center justify-between gap-3">

                    <div>

                      <h3 className="font-semibold text-[#172554]">Bulk equipment and materials registration</h3>

                      <p className="mt-1 text-sm text-slate-700">

                        Add multiple equipment and material records below, then save them together.

                        This register supports all engineering categories, not only solar.

                      </p>

                    </div>

                    <span className="text-sm text-slate-700">{equipmentBatchRows.length} row(s)</span>

                  </div>



                  {equipmentBatchError ? (

                    <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{equipmentBatchError}</p>

                  ) : null}



                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-300 bg-[#DBEAFE] p-3">
                    <div>
                      <p className="text-sm font-semibold text-[#172033]">Equipment and materials input table</p>
                      <p className="text-sm text-slate-700">
                        {equipmentBatchRows.length} row(s) entered. Your entries are preserved when collapsed.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEquipmentBatchTableCollapsed((current) => !current)}
                      aria-expanded={!equipmentBatchTableCollapsed}
                      className="rounded-md border border-blue-300 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      {equipmentBatchTableCollapsed ? "Show input table" : "Hide input table"}
                    </button>
                  </div>

                  {!equipmentBatchTableCollapsed ? (                  <div className="overflow-x-auto rounded-lg border border-blue-300 bg-[#DBEAFE]">

                    <table className="min-w-[1900px] w-full text-left text-sm">

                      <thead className="bg-slate-100 text-slate-700">

                        <tr>

                          <th className="p-2">#</th>

                          <th className="p-2">Category *</th>

                          <th className="p-2">Equipment / material *</th>

                          <th className="p-2">Manufacturer</th>

                          <th className="p-2">Model</th>

                          <th className="p-2">Serial number</th>

                          <th className="p-2">Quantity *</th>

                          <th className="p-2">Capacity / specification</th>

                          <th className="p-2">Installation location</th>

                          <th className="p-2">Warranty start</th>

                          <th className="p-2">Warranty end</th>

                          <th className="p-2">Notes</th>

                          <th className="p-2">Action</th>

                        </tr>

                      </thead>

                      <tbody>

                        {equipmentBatchRows.map((row, index) => (

                          <tr key={row.rowId} className="border-t border-slate-200 align-top">

                            <td className="p-2">{index + 1}</td>

                            <td className="p-2">

                              <input required maxLength={100} value={row.equipment_category}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "equipment_category", event.target.value)}

                                placeholder="e.g. Cables" className="w-32 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input required minLength={2} maxLength={180} value={row.equipment_name}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "equipment_name", event.target.value)}

                                placeholder="Item name" className="w-44 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input maxLength={150} value={row.manufacturer}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "manufacturer", event.target.value)}

                                className="w-32 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input maxLength={150} value={row.model}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "model", event.target.value)}

                                className="w-32 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input maxLength={150} value={row.serial_number}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "serial_number", event.target.value)}

                                className="w-32 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input required type="number" min="0.01" max="1000000" step="0.01"

                                value={row.quantity}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "quantity", event.target.value)}

                                className="w-20 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input maxLength={100} value={row.capacity_rating}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "capacity_rating", event.target.value)}

                                placeholder="e.g. 10kW, 4mmÂ²" className="w-36 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input maxLength={200} value={row.installation_location}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "installation_location", event.target.value)}

                                className="w-36 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input type="date" value={row.warranty_start_date}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "warranty_start_date", event.target.value)}

                                className="w-36 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <input type="date" value={row.warranty_end_date}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "warranty_end_date", event.target.value)}

                                className="w-36 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <textarea rows={2} maxLength={2000} value={row.notes}

                                onChange={(event) => updateEquipmentBatchField(row.rowId, "notes", event.target.value)}

                                className="w-44 rounded border border-blue-300 bg-[#DBEAFE] px-2 py-2" />

                            </td>

                            <td className="p-2">

                              <button type="button" onClick={() => removeEquipmentBatchRow(row.rowId)}

                                disabled={equipmentBatchRows.length === 1 || equipmentBatchSaving}

                                className="rounded border border-red-200 px-2 py-2 text-red-700 disabled:opacity-40">

                                Remove

                              </button>

                            </td>

                          </tr>

                        ))}

                      </tbody>

                    </table>

                  </div>
                  ) : null}



                  <p className="text-sm text-slate-700">

                    Examples: Inverters, batteries, solar modules, cables, breakers, distribution boards,

                    house wiring, earthing, generators, lighting, HVAC, mechanical and civil materials.

                  </p>



                  <div className="flex flex-wrap gap-3">

                    <button type="button" onClick={addEquipmentBatchRow}

                      disabled={equipmentBatchRows.length >= 100 || equipmentBatchSaving}

                      className="rounded-md border border-blue-300 px-4 py-2 text-sm font-semibold text-blue-700 disabled:opacity-50">

                      + Add another row

                    </button>

                    <button type="submit" disabled={equipmentBatchSaving}

                      className="rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">

                      {equipmentBatchSaving ? "Saving all records..." : `Save all ${equipmentBatchRows.length} record(s)`}

                    </button>

                    <button type="button" onClick={cancelEquipmentBatch}

                      disabled={equipmentBatchSaving}

                      className="rounded-md border border-blue-300 bg-[#DBEAFE] px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">

                      Cancel

                    </button>

                  </div>

                </form>

              ) : null}


              {equipmentFormOpen ? (
                <form
                  onSubmit={saveEquipment}
                  className="mb-6 space-y-4 rounded-lg border border-blue-200 bg-[#EFF6FF] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-[#172554]">
                      {editingEquipmentId ? "Edit equipment record" : "Register equipment"}
                    </h3>
                    <span className="text-sm text-slate-700">Required fields are marked *</span>
                  </div>

                  {equipmentError ? (
                    <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                      {equipmentError}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-slate-700">
                      Equipment category *
                      <input
                        required
                        maxLength={100}
                        value={equipmentForm.equipment_category}
                        onChange={(event) => updateEquipmentField("equipment_category", event.target.value)}
                        placeholder="e.g. Inverter, Battery, Solar panel"
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Equipment name *
                      <input
                        required
                        minLength={2}
                        maxLength={180}
                        value={equipmentForm.equipment_name}
                        onChange={(event) => updateEquipmentField("equipment_name", event.target.value)}
                        placeholder="Equipment name"
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Manufacturer
                      <input
                        maxLength={150}
                        value={equipmentForm.manufacturer}
                        onChange={(event) => updateEquipmentField("manufacturer", event.target.value)}
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Model
                      <input
                        maxLength={150}
                        value={equipmentForm.model}
                        onChange={(event) => updateEquipmentField("model", event.target.value)}
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Serial number
                      <input
                        maxLength={150}
                        value={equipmentForm.serial_number}
                        onChange={(event) => updateEquipmentField("serial_number", event.target.value)}
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Quantity *
                      <input
                        required
                        type="number"
                        min="0.01"
                        max="1000000"
                        step="0.01"
                        value={equipmentForm.quantity}
                        onChange={(event) => updateEquipmentField("quantity", event.target.value)}
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Capacity rating
                      <input
                        maxLength={100}
                        value={equipmentForm.capacity_rating}
                        onChange={(event) => updateEquipmentField("capacity_rating", event.target.value)}
                        placeholder="e.g. 10kW, 15kWh, 550W each"
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Installation location
                      <input
                        maxLength={200}
                        value={equipmentForm.installation_location}
                        onChange={(event) => updateEquipmentField("installation_location", event.target.value)}
                        placeholder="Where the equipment is installed"
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Warranty start date
                      <input
                        type="date"
                        value={equipmentForm.warranty_start_date}
                        onChange={(event) => updateEquipmentField("warranty_start_date", event.target.value)}
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>

                    <label className="block text-sm font-medium text-slate-700">
                      Warranty end date
                      <input
                        type="date"
                        value={equipmentForm.warranty_end_date}
                        onChange={(event) => updateEquipmentField("warranty_end_date", event.target.value)}
                        className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                      />
                    </label>
                  </div>

                  <label className="block text-sm font-medium text-slate-700">
                    Equipment notes
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={equipmentForm.notes}
                      onChange={(event) => updateEquipmentField("notes", event.target.value)}
                      placeholder="Additional equipment details"
                      className="mt-1 w-full rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-2"
                    />
                  </label>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="submit"
                      disabled={equipmentSaving}
                      className="rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {equipmentSaving ? "Saving..." : editingEquipmentId ? "Update equipment" : "Save equipment"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEquipmentEdit}
                      disabled={equipmentSaving}
                      className="rounded-md border border-blue-300 bg-[#DBEAFE] px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-[#DBEAFE] disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}
              {data.equipment.length === 0 ? (
                <Empty>No equipment has been registered for this project.</Empty>
              ) : (
                <div className="space-y-3">
                  {data.equipment.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-lg border border-slate-200 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-semibold text-[#172554]">
                          {display(item.equipment_name)}
                        </h3>
                        <div className="flex items-center gap-3">
                          <span className="text-sm text-slate-700">
                            {display(item.equipment_category)}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEquipmentEdit(item)}
                            className="rounded-md border border-blue-300 bg-[#DBEAFE] px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                      <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                        <div>
                          <dt className="text-sm text-slate-700">Manufacturer / model</dt>
                          <dd className="mt-1 text-[#172033]">
                            {[item.manufacturer, item.model].filter(Boolean).join(" / ") || "Not recorded"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-sm text-slate-700">Serial number</dt>
                          <dd className="mt-1 text-[#172033]">
                            {display(item.serial_number)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-sm text-slate-700">Quantity / capacity</dt>
                          <dd className="mt-1 text-[#172033]">
                            {display(item.quantity)} / {display(item.capacity_rating)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-sm text-slate-700">Installation location</dt>
                          <dd className="mt-1 text-[#172033]">
                            {display(item.installation_location)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-sm text-slate-700">Warranty start</dt>
                          <dd className="mt-1 text-[#172033]">
                            {display(item.warranty_start_date)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-sm text-slate-700">Warranty end</dt>
                          <dd className="mt-1 text-[#172033]">
                            {display(item.warranty_end_date)}
                          </dd>
                        </div>
                      </dl>
                      {item.notes ? (
                        <p className="mt-3 text-sm text-slate-700">
                          {String(item.notes)}
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </Section>
          </div>

          <div className="lg:col-span-2">
            <Section title="Installation and commissioning checklist" count={data.checklist.length}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-700">Register work activities and record inspection outcomes.</p>
                  <button type="button" onClick={startChecklistBatch} className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white">
                    Add checklist tasks
                  </button>
                </div>

                {checklistMessage ? <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">{checklistMessage}</p> : null}

                {checklistBatchOpen ? (
                  <form onSubmit={saveChecklistBatch} className="space-y-3 rounded-xl border border-blue-200 bg-[#EFF6FF] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-[#172554]">Bulk task registration</h3>
                      <button type="button" onClick={() => setChecklistBatchCollapsed((v) => !v)} className="rounded-lg border bg-[#DBEAFE] px-3 py-2 text-sm text-blue-700">
                        {checklistBatchCollapsed ? "Show input table" : "Hide input table"} ({checklistBatchRows.length})
                      </button>
                    </div>

                    {!checklistBatchCollapsed ? checklistBatchRows.map((row, index) => (
                      <div key={row.rowId} className="grid gap-3 rounded-lg border bg-[#DBEAFE] p-3 md:grid-cols-2">
                        <div className="flex items-center justify-between md:col-span-2">
                          <strong className="text-sm">Task {index + 1}</strong>
                          <button type="button" disabled={checklistBatchRows.length === 1} onClick={() => removeChecklistBatchRow(row.rowId)} className="text-sm text-red-700 disabled:opacity-40">Remove</button>
                        </div>
                        <label className="text-sm font-medium text-slate-700">
                          Stage
                          <select value={row.checklist_stage} onChange={(e) => updateChecklistBatchField(row.rowId, "checklist_stage", e.target.value)} className="mt-1 w-full rounded-lg border p-2">
                            <option value="installation">Installation</option>
                            <option value="commissioning">Commissioning</option>
                            <option value="handover">Handover</option>
                          </select>
                        </label>
                        <label className="text-sm font-medium text-slate-700">
                          Task description
                          <input required minLength={3} maxLength={1000} value={row.item_description} onChange={(e) => updateChecklistBatchField(row.rowId, "item_description", e.target.value)} placeholder="Describe work or inspection" className="mt-1 w-full rounded-lg border p-2" />
                        </label>
                        <label className="text-sm font-medium text-slate-700 md:col-span-2">
                          Instructions / notes
                          <textarea maxLength={2000} rows={2} value={row.notes} onChange={(e) => updateChecklistBatchField(row.rowId, "notes", e.target.value)} className="mt-1 w-full rounded-lg border p-2" />
                        </label>
                      </div>
                    )) : <p className="rounded-lg border bg-[#DBEAFE] p-3 text-sm text-slate-700">Input table hidden. Your entries are preserved.</p>}

                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={checklistBatchRows.length >= 100} onClick={addChecklistBatchRow} className="rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2 text-sm text-blue-700">Add another task</button>
                      <button type="submit" disabled={checklistBatchSaving} className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white">{checklistBatchSaving ? "Saving..." : `Save all ${checklistBatchRows.length} tasks`}</button>
                      <button type="button" onClick={cancelChecklistBatch} disabled={checklistBatchSaving} className="rounded-lg border bg-[#DBEAFE] px-4 py-2 text-sm">Cancel</button>
                    </div>
                    {checklistBatchError ? <p className="text-sm text-red-700">{checklistBatchError}</p> : null}
                  </form>
                ) : null}

                {data.checklist.length === 0 ? <Empty>No checklist items have been added yet.</Empty> : null}

                {stages.map((stage) => {
                  const items = data.checklist.filter((item) => item.checklist_stage === stage);
                  const passed = items.filter((item) => item.status === "passed").length;
                  const failed = items.filter((item) => item.status === "failed").length;
                  const pending = items.filter((item) => item.status === "pending").length;
                  const na = items.filter((item) => item.status === "not_applicable").length;

                  return (
                    <div key={stage} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-semibold text-[#172554]">{headingLabel(stage)}</h3>
                        <span className="text-sm text-slate-700">{items.length} tasks</span>
                      </div>
                      <div className="my-3 flex flex-wrap gap-2 text-sm">
                        <span className="rounded-full bg-green-50 px-3 py-1 text-green-800">Passed: {passed}</span>
                        <span className="rounded-full bg-red-50 px-3 py-1 text-red-800">Failed: {failed}</span>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">Pending: {pending}</span>
                        <span className="rounded-full bg-blue-50 px-3 py-1 text-blue-800">N/A: {na}</span>
                      </div>

                      {items.length === 0 ? <p className="text-sm text-slate-700">No tasks in this stage.</p> : null}

                      {items.map((item) => (
                        <article key={item.id} className="mb-3 rounded-lg border border-slate-200 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-[#172554]">{display(item.item_description)}</p>
                              {item.notes ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{String(item.notes)}</p> : null}
                              {item.completed_by ? <p className="mt-2 text-sm text-slate-700">Checked by {String(item.completed_by)}</p> : null}
                              {item.completed_at ? <p className="mt-1 text-sm text-slate-700">Recorded: {dateLabel(item.completed_at)}</p> : null}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`rounded-full px-3 py-1 text-sm font-semibold ${String(item.item_description).trim().toLowerCase() === "obtain client handover acknowledgement." && String(item.status) === "passed" ? "bg-green-50 text-green-800" : "bg-slate-100 text-slate-700"}`}>{String(item.item_description).trim().toLowerCase() === "obtain client handover acknowledgement." ? (String(item.status) === "passed" ? "Acknowledgement received" : "Awaiting client acknowledgement") : headingLabel(String(item.status))}</span>
                              {String(item.item_description).trim().toLowerCase() !== "obtain client handover acknowledgement." ? <button type="button" onClick={() => startChecklistEdit(item)} className="rounded-lg border border-blue-200 px-3 py-1.5 text-sm font-semibold text-blue-700">Update</button> : null}
                            </div>
                          </div>

                          {String(item.item_description).trim().toLowerCase() === "obtain client handover acknowledgement." ? (
                            <p className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                              {String(item.status) === "passed" ? "The client acknowledgement has been recorded through the secure handover process." : "Awaiting client acknowledgement. The client must review the handover documentation and provide their acceptance through the secure client handover link. This item will be completed automatically when the client accepts."}
                            </p>
                          ) : null}

                          {editingChecklistId === item.id && String(item.item_description).trim().toLowerCase() !== "obtain client handover acknowledgement." ? (
                            <form onSubmit={saveChecklistUpdate} className="mt-4 space-y-3 rounded-lg bg-[#EFF6FF] p-3">
                              <label className="block text-sm font-medium">
                                Status
                                <select value={checklistUpdateDraft.status} onChange={(e) => setChecklistUpdateDraft((v) => ({ ...v, status: e.target.value }))} className="mt-1 w-full rounded-lg border bg-[#DBEAFE] p-2">
                                  <option value="pending">Pending</option>
                                  <option value="passed">Passed</option>
                                  <option value="failed">Failed</option>
                                  <option value="not_applicable">Not applicable</option>
                                </select>
                              </label>
                              <label className="block text-sm font-medium">
                                Checked by {checklistUpdateDraft.status !== "pending" ? "*" : ""}
                                <input required={checklistUpdateDraft.status !== "pending"} maxLength={180} value={checklistUpdateDraft.completed_by} onChange={(e) => setChecklistUpdateDraft((v) => ({ ...v, completed_by: e.target.value }))} placeholder="Technician / engineer name" className="mt-1 w-full rounded-lg border bg-[#DBEAFE] p-2" />
                              </label>
                              <label className="block text-sm font-medium">
                                Remarks / findings
                                <textarea rows={2} maxLength={2000} value={checklistUpdateDraft.notes} onChange={(e) => setChecklistUpdateDraft((v) => ({ ...v, notes: e.target.value }))} className="mt-1 w-full rounded-lg border bg-[#DBEAFE] p-2" />
                              </label>
                              {checklistUpdateError ? <p className="text-sm text-red-700">{checklistUpdateError}</p> : null}
                              <div className="flex gap-2">
                                <button type="submit" disabled={checklistUpdateSaving} className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm text-white">{checklistUpdateSaving ? "Saving..." : "Save update"}</button>
                                <button type="button" disabled={checklistUpdateSaving} onClick={() => setEditingChecklistId(null)} className="rounded-lg border bg-[#DBEAFE] px-4 py-2 text-sm">Cancel</button>
                              </div>
                            </form>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  );
                })}
              </div>
            </Section>
          </div>
<Section title="Client handover requests" count={data.handoverRequests.length}>
            <div className="mb-4 rounded-lg border border-blue-300 bg-[#EFF6FF] p-4">
              <h3 className="font-semibold text-[#172554]">Handover readiness</h3>
              <p className="mt-1 text-sm text-slate-700">
                The project must have completed commissioning and all ordinary installation, commissioning and handover checklist tasks. A revoked or expired invitation can be reissued while the project awaits handover.
              </p>

              <div className="mt-3 space-y-2">
                {handoverStageReadiness.map((stage) => (
                  <div key={stage.stage} className="flex items-center justify-between gap-3 text-sm">
                    <span>{headingLabel(stage.stage)} ({stage.total} tasks)</span>
                    <span className={stage.ready ? "font-semibold text-green-700" : "font-semibold text-amber-700"}>
                      {stage.ready ? "Ready" : "Incomplete"}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 border-t pt-2 text-sm">
                  <span>Project status</span>
                  <span className="font-semibold">{headingLabel(project.status)}</span>
                </div>
              </div>

              {hasPendingHandoverRequest ? (
                <p className="mt-3 text-sm text-amber-700">
                  A pending, non-revoked handover request already exists.
                </p>
              ) : null}

              {!allHandoverStagesReady ? (
                <p className="mt-3 text-sm text-amber-700">
                  Complete all three checklist stages before creating a handover request.
                </p>
              ) : null}

              {project.status !== "commissioning_completed" &&
              project.status !== "handover_requested" ? (
                <p className="mt-2 text-sm text-amber-700">
                  The project must reach Commissioning completed or be awaiting handover before an invitation can be issued.
                </p>
              ) : null}

              <form onSubmit={createHandoverRequest} className="mt-4 space-y-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Registered client
                  </label>
                  <input
                    value={project.client_name}
                    readOnly
                    className="mt-1 w-full rounded-lg border bg-slate-100 p-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Registered client email
                  </label>
                  <input
                    value={project.client_email || ""}
                    readOnly
                    className="mt-1 w-full rounded-lg border bg-slate-100 p-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Link expiry
                  </label>
                  <select
                    value={handoverExpiryDays}
                    onChange={(event) => setHandoverExpiryDays(event.target.value)}
                    className="mt-1 w-full rounded-lg border bg-[#DBEAFE] p-2 text-sm"
                  >
                    <option value="1">1 day</option>
                    <option value="3">3 days</option>
                    <option value="7">7 days</option>
                    <option value="14">14 days</option>
                    <option value="30">30 days</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={!canCreateHandoverRequest || handoverSaving}
                  className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {handoverSaving ? "Processing invitation..." : hasPendingHandoverRequest ? "Replace invitation & email client" : project.status === "handover_requested" ? "Reissue client handover invitation" : "Create & email client handover invitation"}
                </button>

                {handoverError ? (
                  <p className="text-sm text-red-700">{handoverError}</p>
                ) : null}

                {handoverMessage ? (
                  <p className="text-sm text-green-700">{handoverMessage}</p>
                ) : null}

                {handoverUrl ? (
                  <div className="rounded-lg border border-green-200 bg-green-50 p-3">
                    <label className="block text-sm font-semibold text-[#172033]">
                      Secure client handover link
                    </label>
                    <textarea
                      readOnly
                      rows={3}
                      value={handoverUrl}
                      onFocus={(event) => event.currentTarget.select()}
                      className="mt-2 w-full rounded-lg border bg-[#DBEAFE] p-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(handoverUrl);
                        setHandoverMessage("Handover link copied. Share it directly with the registered client.");
                      }}
                      className="mt-2 rounded-lg border border-green-300 bg-[#DBEAFE] px-3 py-2 text-sm font-semibold text-green-800"
                    >
                      Copy secure link
                    </button>
                    <p className="mt-2 text-sm text-slate-700">
                      This is a private bearer link. The invitation is emailed to the registered client address. Share the link separately only when necessary.
                    </p>
                  </div>
                ) : null}
              </form>
            </div>

            {data.handoverRequests.length === 0 ? (
              <Empty>No handover requests have been created.</Empty>
            ) : (
              <div className="space-y-3">
                {data.handoverRequests.map((item) => (
                  <article key={item.id} className="rounded-lg border border-slate-200 p-4">
                    <p className="font-semibold text-[#172554]">
                      {display(item.recipient_name)}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      {display(item.recipient_email)}
                    </p>
                    <p className="mt-2 text-sm text-slate-700">
                      Status: {headingLabel(String(item.status))}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      Created: {dateLabel(item.created_at)}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      Expires: {dateLabel(item.expires_at)}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </Section>

          <Section title="Client sign-offs" count={data.signoffs.length}>
            {data.signoffs.length === 0 ? (
              <Empty>No client sign-offs have been recorded.</Empty>
            ) : (
              <div className="space-y-3">
                {data.signoffs.map((item) => (
                  <article key={item.id} className="rounded-lg border border-slate-200 p-4">
                    <p className="font-semibold text-[#172554]">
                      {display(item.signer_name)}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      {display(item.signer_email)}
                    </p>
                    <p className="mt-2 text-sm text-slate-700">
                      Acceptance confirmed: {item.acceptance_confirmed ? "Yes" : "No"}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      Signed: {dateLabel(item.signed_at)}
                    </p>
                    {item.client_observations ? (
                      <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">
                        {String(item.client_observations)}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </Section>

          <div className="lg:col-span-2">
          <div className="lg:col-span-2">
            <Section title="Installation certificate">
              {data.certificate ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-sm font-medium uppercase tracking-wide text-slate-700">
                        Certificate number
                      </p>
                      <p className="mt-1 font-semibold text-[#172554]">
                        {data.certificate.certificate_number}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-medium uppercase tracking-wide text-slate-700">
                        Issue date
                      </p>
                      <p className="mt-1 font-semibold text-[#172554]">
                        {dateLabel(data.certificate.issued_at)}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-sm text-slate-700">
                      {data.certificate.project_title} · {data.certificate.project_reference}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      Issued by {data.certificate.issuer_name}
                    </p>
                  </div>

                  <div className="rounded-lg border border-blue-300 bg-[#EFF6FF] p-4">
                    <p className="text-sm font-semibold text-[#172033]">
                      Client email delivery
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      Status: {headingLabel(data.certificateEmailDelivery?.status || "pending")}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      Attempts: {data.certificateEmailDelivery?.attempt_count ?? 0}
                      {" · "}
                      Last attempt: {dateLabel(data.certificateEmailDelivery?.last_attempt_at)}
                    </p>

                    {data.certificateEmailDelivery?.status === "unknown" ? (
                      <p className="mt-2 text-sm text-amber-700">
                        Delivery outcome is uncertain. Reconcile with the email provider before attempting another send.
                      </p>
                    ) : null}

                    {data.certificateEmailDelivery?.status === "sending" ? (
                      <p className="mt-2 text-sm text-slate-700">
                        Email delivery is currently being processed.
                      </p>
                    ) : null}

                    {data.certificateEmailDelivery?.status === "failed" ? (
                      <button
                        type="button"
                        disabled={certificateEmailRetrying}
                        onClick={() => void retryCertificateEmail()}
                        className="mt-3 rounded-lg border border-blue-300 bg-[#DBEAFE] px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {certificateEmailRetrying ? "Retrying email..." : "Retry certificate email"}
                      </button>
                    ) : null}

                    {data.certificateEmailDelivery?.status === "sent" ? (
                      <p className="mt-2 text-sm font-medium text-green-700">
                        Sent: {dateLabel(data.certificateEmailDelivery.sent_at)}
                      </p>
                    ) : null}
                  </div>

                  <a
                    href={`/api/admin/operations/projects/${encodeURIComponent(projectId)}/certificate`}
                    className="inline-flex rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    Download certificate PDF
                  </a>

                  {certificateActionError ? (
                    <p className="text-sm text-red-700">{certificateActionError}</p>
                  ) : null}
                  {certificateActionMessage ? (
                    <p className="text-sm text-green-700">{certificateActionMessage}</p>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-slate-700">
                    {data.project.status === "handed_over"
                      ? "Final handover is recorded, but no certificate record exists yet. Generate the certificate now."
                      : "The certificate becomes available after final handover closure."}
                  </p>
                  <button
                    type="button"
                    disabled={certificateGenerating || data.project.status !== "handed_over"}
                    onClick={() => void generateProjectCertificate()}
                    className="rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {certificateGenerating
                      ? "Generating certificate..."
                      : data.project.status === "handed_over"
                        ? "Generate installation certificate"
                        : "Generate installation certificate — available after final handover"}
                  </button>
                  {certificateActionError ? (
                    <p role="alert" className="text-sm text-red-700">{certificateActionError}</p>
                  ) : null}
                  {certificateActionMessage ? (
                    <p className="text-sm text-green-700">{certificateActionMessage}</p>
                  ) : null}
                </div>
              )}
            </Section>
          </div>
            <Section title="Project audit history" count={data.auditEvents.length}>
              {data.auditEvents.length === 0 ? (
                <Empty>No project audit events have been recorded.</Empty>
              ) : (
                <ol className="space-y-4">
                  {data.auditEvents.map((event) => (
                    <li
                      key={event.id}
                      className="border-l-2 border-blue-200 pl-4"
                    >
                      <p className="text-sm font-semibold text-[#172554]">
                        {display(event.description)}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        {headingLabel(String(event.event_type))} · {display(event.actor_type)}
                        {event.actor_reference ? ` · ${String(event.actor_reference)}` : ""}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        {dateLabel(event.created_at)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </Section>
          </div>
        </div>

        <footer className="mt-8 border-t border-slate-200 py-5 text-center text-sm text-slate-700">
          Samiz Tech Engineering Ltd · Internal Project Workspace
        </footer>
      </div>
    </main>
  );
}
