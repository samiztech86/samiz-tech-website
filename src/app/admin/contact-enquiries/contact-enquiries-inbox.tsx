"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type EnquiryStatus = "new" | "reviewing" | "contacted" | "closed";

type ContactEnquiry = {
  id: string;
  full_name: string;
  company: string | null;
  phone: string;
  email: string | null;
  service: string | null;
  message: string;
  status: EnquiryStatus;
  created_at: string;
  updated_at: string;
};

type ManufacturerPaymentRequest = {
  id: string;
  contact_enquiry_id: string;
  customer_email: string;
  amount_kobo: number;
  currency: string;
  agreed_scope: string;
  agreed_terms: string;
  payment_status: "pending" | "paid" | "failed" | "cancelled" | "expired";
  paystack_reference: string;
  checkout_url: string | null;
  notification_status: "pending" | "sending" | "sent" | "failed";
  notification_sent_at: string | null;
  paid_at: string | null;
  receipt_number: string | null;
  receipt_email_status: "pending" | "sending" | "sent" | "failed" | null;
  created_at: string;
  updated_at: string;
};
const statusOptions: { value: EnquiryStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "reviewing", label: "Reviewing" },
  { value: "contacted", label: "Contacted" },
  { value: "closed", label: "Closed" },
];

function formatDate(value: string | null | undefined) {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleString("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function statusStyle(status: EnquiryStatus) {
  switch (status) {
    case "new":
      return "bg-blue-100 text-blue-800";
    case "reviewing":
      return "bg-amber-100 text-amber-800";
    case "contacted":
      return "bg-green-100 text-green-800";
    case "closed":
      return "bg-slate-200 text-slate-700";
  }
}

function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");

  if (!digits) return "";

  if (digits.startsWith("0")) return `234${digits.slice(1)}`;

  return digits;
}

export default function ContactEnquiriesInbox() {
  const [enquiries, setEnquiries] = useState<ContactEnquiry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | EnquiryStatus>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [changingStatus, setChangingStatus] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [paymentRequest, setPaymentRequest] = useState<ManufacturerPaymentRequest | null>(null);
  const [paymentRequestLoading, setPaymentRequestLoading] = useState(false);
  const [paymentRequestCreating, setPaymentRequestCreating] = useState(false);
  const [receiptRetrying, setReceiptRetrying] = useState(false);
  const [paymentNotificationRetrying, setPaymentNotificationRetrying] = useState(false);
  const [agreedScope, setAgreedScope] = useState("");
  const [agreedTerms, setAgreedTerms] = useState("");
  const [agreementConfirmed, setAgreementConfirmed] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");

  const selected = enquiries.find((item) => item.id === selectedId) ?? null;

  const loadEnquiries = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/contact-enquiries", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load contact enquiries.");
      }

      const next = Array.isArray(data.enquiries)
        ? (data.enquiries as ContactEnquiry[])
        : [];

      setEnquiries(next);
      setSelectedId((current) => {
        if (current && next.some((item) => item.id === current)) return current;
        return current ? null : (next[0]?.id ?? null);
      });
      setError("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load contact enquiries.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadEnquiries();
    });
  }, [loadEnquiries]);
  useEffect(() => {
    if (!selected || selected.service !== "Manufacturer Partnership") {
      setPaymentRequest(null);
      setPaymentRequestLoading(false);
      setAgreedScope("");
      setAgreedTerms("");
      setAgreementConfirmed(false);
      setPaymentError("");
      setPaymentNotice("");
      return;
    }

    const enquiryId = selected.id;
    const controller = new AbortController();

    setPaymentRequest(null);
    setPaymentRequestLoading(true);
    setAgreedScope("");
    setAgreedTerms("");
    setAgreementConfirmed(false);
    setPaymentError("");
    setPaymentNotice("");

    async function loadPaymentRequest() {
      try {
        const response = await fetch(
          `/api/admin/manufacturer-onboarding-payments?enquiryId=${encodeURIComponent(enquiryId)}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          },
        );

        if (response.status === 401 || response.status === 403) {
          window.location.replace("/admin/login");
          return;
        }

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Unable to load payment request.");
        }

        if (!controller.signal.aborted) {
          setPaymentRequest(data.paymentRequest ?? null);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setPaymentError(
            err instanceof Error ? err.message : "Unable to load payment request.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setPaymentRequestLoading(false);
        }
      }
    }

    void loadPaymentRequest();

    return () => controller.abort();
  }, [selected?.id, selected?.service]);

  const visibleEnquiries = useMemo(() => {
    const query = search.trim().toLowerCase();

    return enquiries.filter((enquiry) => {
      const matchesStatus =
        filter === "all" || enquiry.status === filter;

      const searchable = [
        enquiry.full_name,
        enquiry.company ?? "",
        enquiry.email ?? "",
        enquiry.phone,
        enquiry.service ?? "",
        enquiry.message,
      ]
        .join(" ")
        .toLowerCase();

      return matchesStatus && (!query || searchable.includes(query));
    });
  }, [enquiries, filter, search]);

  async function createManufacturerPaymentRequest() {
    if (
      !selected ||
      selected.service !== "Manufacturer Partnership" ||
      !selected.email ||
      paymentRequest ||
      paymentRequestCreating ||
      !agreementConfirmed
    ) {
      return;
    }

    setPaymentRequestCreating(true);
    setPaymentError("");
    setPaymentNotice("");

    try {
      const response = await fetch("/api/admin/manufacturer-onboarding-payments", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enquiryId: selected.id,
          agreedScope,
          agreedTerms,
          agreementConfirmed: true,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to create payment request.");
      }

      const lookupResponse = await fetch(
        `/api/admin/manufacturer-onboarding-payments?enquiryId=${encodeURIComponent(selected.id)}`,
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        },
      );

      if (lookupResponse.status === 401 || lookupResponse.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const lookupData = await lookupResponse.json();

      if (!lookupResponse.ok || !lookupData.paymentRequest) {
        throw new Error(
          "The request was created, but its saved details could not be reloaded. Refresh the enquiry before proceeding.",
        );
      }

      setPaymentRequest(lookupData.paymentRequest as ManufacturerPaymentRequest);
      setPaymentNotice(data.message || "Manufacturer payment request created.");
      setAgreementConfirmed(false);
    } catch (err) {
      setPaymentError(
        err instanceof Error ? err.message : "Unable to create payment request.",
      );
    } finally {
      setPaymentRequestCreating(false);
    }
  }

  async function retryManufacturerPaymentNotification() {
    if (
      !paymentRequest ||
      paymentRequest.payment_status !== "pending" ||
      !paymentRequest.checkout_url ||
      paymentRequest.notification_status === "sent" ||
      paymentNotificationRetrying
    ) {
      return;
    }

    setPaymentNotificationRetrying(true);
    setPaymentError("");
    setPaymentNotice("");

    try {
      const response = await fetch(
        "/api/admin/manufacturer-onboarding-payments/retry-notification",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            paymentRequestId: paymentRequest.id,
          }),
        },
      );

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to retry payment email.");
      }

      if (selected?.id) {
        const lookupResponse = await fetch(
          `/api/admin/manufacturer-onboarding-payments?enquiryId=${encodeURIComponent(selected.id)}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            headers: { Accept: "application/json" },
          },
        );

        if (lookupResponse.status === 401 || lookupResponse.status === 403) {
          window.location.replace("/admin/login");
          return;
        }

        const lookupData = await lookupResponse.json();

        if (lookupResponse.ok && lookupData.paymentRequest) {
          setPaymentRequest(
            lookupData.paymentRequest as ManufacturerPaymentRequest,
          );
        }
      }

      setPaymentNotice(data.message || "Payment email retry processed.");
    } catch (err) {
      setPaymentError(
        err instanceof Error ? err.message : "Unable to retry payment email.",
      );
    } finally {
      setPaymentNotificationRetrying(false);
    }
  }
  async function retryManufacturerReceiptEmail() {
    if (
      !paymentRequest ||
      paymentRequest.payment_status !== "paid" ||
      receiptRetrying ||
      paymentRequest.receipt_email_status === "sending"
    ) {
      return;
    }

    setReceiptRetrying(true);
    setPaymentError("");
    setPaymentNotice("");

    try {
      const response = await fetch(
        "/api/admin/manufacturer-onboarding-receipts/retry",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            paymentRequestId: paymentRequest.id,
            resendSentReceipt: paymentRequest.receipt_email_status === "sent",
          }),
        },
      );

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to retry receipt email.");
      }

      if (selected?.id) {
        const lookupResponse = await fetch(
          `/api/admin/manufacturer-onboarding-payments?enquiryId=${encodeURIComponent(selected.id)}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            headers: { Accept: "application/json" },
          },
        );

        if (lookupResponse.status === 401 || lookupResponse.status === 403) {
          window.location.replace("/admin/login");
          return;
        }

        const lookupData = await lookupResponse.json();

        if (lookupResponse.ok && lookupData.paymentRequest) {
          setPaymentRequest(lookupData.paymentRequest as ManufacturerPaymentRequest);
        }
      }

      setPaymentNotice(data.message || "Receipt email retry processed.");
    } catch (err) {
      setPaymentError(
        err instanceof Error ? err.message : "Unable to retry receipt email.",
      );
    } finally {
      setReceiptRetrying(false);
    }
  }

  async function updateStatus(nextStatus: EnquiryStatus) {
    if (!selected || changingStatus || selected.status === nextStatus) return;


    setChangingStatus(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/contact-enquiries", {
        method: "PATCH",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: selected.id,
          status: nextStatus,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to update enquiry status.");
      }

      setEnquiries((current) =>
        current.map((item) =>
          item.id === selected.id
            ? {
                ...item,
                status: data.enquiry.status,
                updated_at: data.enquiry.updated_at,
              }
            : item,
        ),
      );

      setNotice("Contact enquiry status updated.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update enquiry status.",
      );
    } finally {
      setChangingStatus(false);
    }
  }

  async function signOut() {
    try {
      const response = await fetch("/api/admin/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) throw new Error("Unable to sign out.");

      window.location.replace("/admin/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign out.");
    }
  }

  const phoneLink = selected ? whatsappNumber(selected.phone) : "";

  return (
    <main className="min-h-screen w-full max-w-none bg-[#EFF6FF] px-4 py-8 text-[#172033] sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-800">
            Samiz Tech Engineering Ltd
          </p>
          <h1 className="mt-2 text-3xl font-bold">Contact Enquiries</h1>
          <p className="mt-2 text-sm text-[#172554]">
            Review website project enquiries and manage follow-up status.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a href="/admin" className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold hover:border-blue-400">
            Admin dashboard
          </a>
          <a href="/admin/marketplace" className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold hover:border-blue-400">
            Marketplace
          </a>
          <a href="/admin/support" className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold hover:border-blue-400">
            Support
          </a>
          <a href="/admin/team-applications" className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold hover:border-blue-400">
            Team Applications
          </a>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadEnquiries();
            }}
            disabled={loading}
            className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold hover:border-blue-400 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded-lg bg-[#DBEAFE] px-3 py-2 text-sm font-semibold text-[#172554] hover:bg-[#BFDBFE]"
          >
            Sign out
          </button>
        </div>
      </header>

      <section className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statusOptions.map((option) => (
          <div key={option.value} className="rounded-xl border border-blue-300 bg-[#DBEAFE] p-4">
            <p className="text-sm font-bold uppercase tracking-wider text-slate-700">
              {option.label}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {enquiries.filter((item) => item.status === option.value).length}
            </p>
          </div>
        ))}
      </section>

      {error && (
        <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          {notice}
        </p>
      )}

      <section className="mt-6 grid min-h-[600px] gap-4 lg:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.6fr)]">
        <aside className="overflow-hidden rounded-xl border border-blue-300 bg-[#DBEAFE]">
          <div className="border-b border-blue-200 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold">Enquiries</h2>
              <span className="rounded-full bg-[#EFF6FF] px-2.5 py-1 text-sm text-[#172554]">
                {visibleEnquiries.length}
              </span>
            </div>

            <label htmlFor="contact-enquiry-search" className="mt-3 block text-sm font-semibold text-slate-700">
              Search enquiries
            </label>
            <input
              id="contact-enquiry-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name, email, phone or message"
              className="mt-1 min-h-11 w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2 text-sm text-[#172033] placeholder:text-slate-700"
            />

            <label htmlFor="contact-enquiry-filter" className="mt-3 block text-sm font-semibold text-slate-700">
              Filter by status
            </label>
            <select
              id="contact-enquiry-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value as "all" | EnquiryStatus)}
              className="mt-1 min-h-11 w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2 text-sm text-[#172033]"
            >
              <option value="all">All enquiries</option>
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <p className="p-5 text-sm text-slate-700">Loading enquiries...</p>
          ) : visibleEnquiries.length === 0 ? (
            <div className="p-5">
              <p className="text-sm font-semibold text-[#172554]">No enquiries found</p>
              <p className="mt-1 text-sm text-slate-700">
                Website project enquiries will appear here after submission.
              </p>
            </div>
          ) : (
            <ul className="max-h-[720px] overflow-y-auto">
              {visibleEnquiries.map((enquiry) => (
                <li key={enquiry.id} className="border-b border-blue-200 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(enquiry.id);
                      setNotice("");
                    }}
                    aria-pressed={selectedId === enquiry.id}
                    className={`w-full p-4 text-left hover:bg-[#EFF6FF] ${
                      selectedId === enquiry.id
                        ? "bg-[#EFF6FF] ring-1 ring-inset ring-blue-500"
                        : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words font-semibold text-[#172033]">
                        {enquiry.full_name}
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase ${statusStyle(enquiry.status)}`}>
                        {enquiry.status}
                      </span>
                    </div>
                    <p className="mt-1 break-all text-sm text-slate-700">
                      {enquiry.email || enquiry.phone}
                    </p>
                    <p className="mt-2 text-sm text-[#172554]">
                      {enquiry.service || "General enquiry"}
                    </p>
                    <p className="mt-2 line-clamp-2 text-sm text-slate-700">
                      {enquiry.message}
                    </p>
                    <p className="mt-2 text-sm text-slate-700">
                      Received {formatDate(enquiry.created_at)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="min-w-0 overflow-hidden rounded-xl border border-blue-300 bg-[#DBEAFE]">
          {!selected ? (
            <div className="flex min-h-[400px] items-center justify-center p-8 text-center">
              <div>
                <h2 className="text-lg font-semibold">Select an enquiry</h2>
                <p className="mt-2 text-sm text-slate-700">
                  Choose an enquiry from the list to review its details.
                </p>
              </div>
            </div>
          ) : (
            <article>
              <header className="border-b border-blue-200 p-4 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-bold uppercase tracking-wider text-blue-800">
                      Customer details
                    </p>
                    <h2 className="mt-2 break-words text-2xl font-bold">
                      {selected.full_name}
                    </h2>
                    <p className="mt-2 break-all text-sm text-[#172554]">
                      {selected.email || "Email not provided"}
                    </p>
                    <p className="mt-1 text-sm text-[#172554]">{selected.phone}</p>
                    <p className="mt-1 text-sm text-slate-700">
                      {selected.company || "Company not provided"}
                    </p>
                  </div>

                  <div className="w-full sm:w-56">
                    <label htmlFor="contact-enquiry-status" className="text-sm font-semibold text-slate-700">
                      Enquiry status
                    </label>
                    <select
                      id="contact-enquiry-status"
                      value={selected.status}
                      disabled={changingStatus}
                      onChange={(event) => void updateStatus(event.target.value as EnquiryStatus)}
                      className="mt-1 min-h-11 w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2 text-sm text-[#172033] disabled:opacity-60"
                    >
                      {statusOptions.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    {changingStatus && (
                      <p className="mt-2 text-sm text-slate-700">Updating status...</p>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  {selected.email && (
                    <a
                      href={`mailto:${selected.email}`}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      Email customer
                    </a>
                  )}
                  {phoneLink && (
                    <a
                      href={`https://wa.me/${phoneLink}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-blue-300 px-4 py-2 text-sm font-semibold hover:border-green-400"
                    >
                      WhatsApp
                    </a>
                  )}
                </div>
              </header>

              <div className="space-y-6 p-4 sm:p-6">
                <div>
                  <p className="text-sm font-bold uppercase tracking-wider text-slate-700">
                    Requested service
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[#172554]">
                    {selected.service || "Not specified"}
                  </p>
                </div>

                <div>
                  <p className="text-sm font-bold uppercase tracking-wider text-slate-700">
                    Project details
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[#172554]">
                    {selected.message}
                  </p>
                </div>

                <div className="grid gap-4 border-t border-blue-200 pt-5 sm:grid-cols-2">
                  <div>
                    <p className="text-sm font-bold uppercase tracking-wider text-slate-700">
                      Enquiry received
                    </p>
                    <p className="mt-2 text-sm text-[#172554]">
                      {formatDate(selected.created_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-bold uppercase tracking-wider text-slate-700">
                      Last status update
                    </p>
                    <p className="mt-2 text-sm text-[#172554]">
                      {formatDate(selected.updated_at)}
                    </p>
                  </div>
                </div>

                {selected.service === "Manufacturer Partnership" && (

                  <section className="rounded-xl border border-blue-800 bg-[#DBEAFE] p-4 sm:p-5">

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">

                      <div>

                        <h3 className="text-base font-bold text-[#172033]">Manufacturer onboarding payment</h3>

                        <p className="mt-1 text-sm text-slate-700">

                          One-time onboarding fee: <strong className="text-[#172033]">₦250,000</strong>.

                          The 5% marketplace sales commission is separate and applies to successfully completed marketplace sales.

                        </p>

                      </div>

                      <span className="shrink-0 rounded-full bg-[#EFF6FF] px-3 py-1 text-sm font-semibold text-[#172554]">

                        Admin payment request

                      </span>

                    </div>



                    {paymentError && (

                      <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">

                        {paymentError}

                      </p>

                    )}



                    {paymentNotice && (

                      <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">

                        {paymentNotice}

                      </p>

                    )}



                    {paymentRequestLoading ? (

                      <p className="mt-4 text-sm text-slate-700">Checking existing payment requests...</p>

                    ) : paymentRequest ? (

                      <div className="mt-4 space-y-3 rounded-lg border border-blue-300 bg-[#DBEAFE] p-4">

                        <div className="flex flex-wrap items-center justify-between gap-2">

                          <p className="font-semibold text-[#172033]">Payment request record</p>

                          <span className="rounded-full bg-[#EFF6FF] px-3 py-1 text-sm font-bold uppercase text-[#172554]">

                            {paymentRequest.payment_status}

                          </span>

                        </div>

                        <dl className="grid gap-3 text-sm sm:grid-cols-2">

                          <div>

                            <dt className="text-sm text-slate-700">Amount</dt>

                            <dd className="mt-1 font-semibold text-[#172033]">₦250,000 NGN</dd>

                          </div>

                          <div>

                            <dt className="text-sm text-slate-700">Customer email</dt>

                            <dd className="mt-1 break-all text-[#172554]">{paymentRequest.customer_email}</dd>

                          </div>

                          <div>

                            <dt className="text-sm text-slate-700">Payment reference</dt>

                            <dd className="mt-1 break-all font-mono text-sm text-[#172554]">{paymentRequest.paystack_reference}</dd>

                          </div>

                          <div>

                            <dt className="text-sm text-slate-700">Payment email notification</dt>

                            <dd className="mt-1 text-[#172554]">{paymentRequest.notification_status}</dd>

                          </div>

                        </dl>

                        <div className="border-t border-blue-200 pt-3">

                          <p className="text-sm font-semibold uppercase tracking-wide text-slate-700">Agreed onboarding scope</p>

                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#172554]">{paymentRequest.agreed_scope}</p>

                          <p className="mt-3 text-sm font-semibold uppercase tracking-wide text-slate-700">Agreed commercial terms</p>

                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#172554]">{paymentRequest.agreed_terms}</p>

                        </div>

                        {paymentRequest.paid_at && (

                          <p className="text-sm text-green-800">Payment confirmed: {formatDate(paymentRequest.paid_at)}</p>

                        )}

                        {paymentRequest.payment_status === "paid" && (

                          <div className="space-y-3 rounded-lg border border-blue-200 bg-[#DBEAFE] p-4">

                            <p className="text-sm font-semibold text-[#172033]">Official payment receipt</p>

                            <dl className="grid gap-3 text-sm sm:grid-cols-2">

                              <div>
                                <dt className="text-sm text-slate-700">Receipt number</dt>
                                <dd className="mt-1 break-all font-mono text-[#172554]">
                                  {paymentRequest.receipt_number || "Not generated yet"}
                                </dd>
                              </div>

                              <div>
                                <dt className="text-sm text-slate-700">Receipt email status</dt>
                                <dd className="mt-1 text-[#172554]">
                                  {paymentRequest.receipt_email_status || "Not processed"}
                                </dd>
                              </div>

                            </dl>

                            <p className="text-sm leading-5 text-slate-700">
                              The receipt confirms payment only. It does not confirm completion of manufacturer onboarding, credential approval or product publication.
                            </p>

                            <button
                              type="button"
                              onClick={retryManufacturerReceiptEmail}
                              disabled={
                                receiptRetrying ||
                                paymentRequest.receipt_email_status === "sending"
                              }
                              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {receiptRetrying
                                ? "—"
                                : paymentRequest.receipt_email_status === "sent"
                                  ? "—"
                                  : paymentRequest.receipt_email_status === "failed"
                                    ? "—"
                                    : paymentRequest.receipt_email_status === "sending"
                                      ? "—"
                                      : "Generate and send receipt"}
                            </button>

                          </div>

                        )}

                        {paymentRequest.payment_status === "pending" && paymentRequest.checkout_url && (

                          <div className="flex flex-wrap gap-3">
  {paymentRequest.notification_status !== "sent" && (
    <button
      type="button"
      onClick={() => void retryManufacturerPaymentNotification()}
      disabled={paymentNotificationRetrying || paymentRequest.notification_status === "sending"}
      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-blue-500 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {paymentNotificationRetrying
        ? "—"
        : paymentRequest.notification_status === "failed"
          ? "—"
          : paymentRequest.notification_status === "sending"
            ? "—"
            : "Send payment instructions"}
    </button>
  )}
<a

                            href={paymentRequest.checkout_url}

                            target="_blank"

                            rel="noopener noreferrer"

                            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"

                          >

                            Open Paystack checkout

                          </a>
</div>

                        )}

                        {paymentRequest.payment_status !== "paid" && (

                          <p className="text-sm leading-5 text-amber-800">

                            An existing request is recorded. Do not create another request or send a new checkout link until this payment has been reconciled.

                          </p>

                        )}

                      </div>

                    ) : (

                      <div className="mt-4 space-y-4">

                        {!selected.email ? (

                          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">

                            This enquiry has no customer email address. A payment request cannot be created until the correct customer email is available.

                          </p>

                        ) : (

                          <>

                            <p className="text-sm text-[#172554]">

                              The payment request will be sent to <strong className="break-all text-[#172033]">{selected.email}</strong>.

                              Confirm the scope and commercial terms with the manufacturer before initiating payment.

                            </p>

                            <div>

                              <label htmlFor="manufacturer-agreed-scope" className="block text-sm font-semibold text-[#172554]">

                                Agreed onboarding scope

                              </label>

                              <textarea

                                id="manufacturer-agreed-scope"

                                value={agreedScope}

                                onChange={(event) => setAgreedScope(event.target.value)}

                                minLength={10}

                                maxLength={3000}

                                rows={4}

                                placeholder="Describe the onboarding deliverables and agreed scope..."

                                className="mt-2 w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2 text-sm text-[#172033] placeholder:text-slate-700"

                              />

                              <p className="mt-1 text-sm text-slate-700">{agreedScope.trim().length}/3000 characters (minimum 10)</p>

                            </div>

                            <div>

                              <label htmlFor="manufacturer-agreed-terms" className="block text-sm font-semibold text-[#172554]">

                                Agreed commercial terms

                              </label>

                              <textarea

                                id="manufacturer-agreed-terms"

                                value={agreedTerms}

                                onChange={(event) => setAgreedTerms(event.target.value)}

                                minLength={10}

                                maxLength={3000}

                                rows={4}

                                placeholder="Record the fee, payment understanding, responsibilities and any agreed conditions..."

                                className="mt-2 w-full rounded-lg border border-blue-300 bg-[#DBEAFE] px-3 py-2 text-sm text-[#172033] placeholder:text-slate-700"

                              />

                              <p className="mt-1 text-sm text-slate-700">{agreedTerms.trim().length}/3000 characters (minimum 10)</p>

                            </div>

                            <label className="flex items-start gap-3 text-sm leading-6 text-[#172554]">

                              <input

                                type="checkbox"

                                checked={agreementConfirmed}

                                onChange={(event) => setAgreementConfirmed(event.target.checked)}

                                className="mt-1 size-4 shrink-0 accent-blue-500"

                              />

                              <span>

                                I confirm that Samiz Tech Engineering Ltd and this manufacturer have discussed and agreed to the onboarding scope, the ₦250,000 one-time fee and the commercial terms recorded above. I am authorised to initiate this payment request.

                              </span>

                            </label>

                            <button

                              type="button"

                              onClick={() => void createManufacturerPaymentRequest()}

                              disabled={

                                paymentRequestCreating ||

                                !agreementConfirmed ||

                                agreedScope.trim().length < 10 ||

                                agreedScope.trim().length > 3000 ||

                                agreedTerms.trim().length < 10 ||

                                agreedTerms.trim().length > 3000

                              }

                              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"

                            >

                              {paymentRequestCreating ? "Creating payment request..." : "Create and email payment request"}

                            </button>

                          </>

                        )}

                      </div>

                    )}



                    <p className="mt-4 border-t border-blue-200 pt-3 text-sm leading-5 text-slate-700">

                      Payment confirmation does not automatically approve the manufacturer, verify company credentials, or publish its profile or products. Those steps remain subject to Samiz Tech's onboarding review. Existing manufacturer agreements remain subject to their original terms.

                    </p>

                  </section>

                )}


              </div>
            </article>
          )}
        </section>
      </section>

      <p className="mt-4 text-sm leading-5 text-slate-700">
        Customer enquiry information is available only in this authenticated admin area.
        The inbox displays the latest 100 enquiries.
      </p>
    </main>
  );
}
