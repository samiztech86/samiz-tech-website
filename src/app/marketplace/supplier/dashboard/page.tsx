"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type DashboardData = {
  profile: {
    business_name: string;
    verification_status: string;
    created_at: string;
    payout_status: string | null;
    payout_bank_name: string | null;
    payout_account_name: string | null;
    payout_account_last4: string | null;  } | null;
  products: Array<{
    id: string;
    name: string;
    category: string;
    description: string;
    brand: string | null;
    model_number: string | null;
    price_type: string;
    product_status: string;
    is_available: boolean;
    is_listed: boolean;
    indicative_price: number | null;
    currency: string;
    image_urls: string[] | null;
    created_at: string;
  }>;
  requests: Array<{
    id: string;
    product_id: string;
    organization_name: string | null;
    quantity: number | null;
    quantity_unit: string | null;
    delivery_location: string | null;
    customer_message: string | null;
    request_status: string;
    created_at: string;
  }>;
  orders: Array<{
    id: string;
    product_id: string;
    product_name: string;
    quantity: number;
    unit_price_kobo: number;
    subtotal_kobo: number;
    commission_kobo: number;
    supplier_amount_kobo: number;
    currency: string;
    payment_status: string;
    paid_at: string | null;
    created_at: string;
    fulfilment_status: string;
    fulfilment_updated_at: string | null;
    dispatched_at: string | null;
    delivered_at: string | null;
  }>;
  message?: string | null;
};

type SupplierAgreementData = {
  agreement_version: string;
  title: string;
  agreement_body: string;
  content_sha256: string;
  effective_at: string;
};

type SupplierAgreementPayload = {
  agreement?: SupplierAgreementData;
  acceptance_statement?: string;
  accepted?: boolean;
  acceptance?: {
    accepted_at: string;
    signatory_name: string;
  } | null;
  error?: string;
  success?: boolean;
  alreadyAccepted?: boolean;
  agreementVersion?: string;
  acceptedAt?: string;
};
export default function SupplierDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [agreementData, setAgreementData] = useState<SupplierAgreementPayload | null>(null);
  const [agreementLoading, setAgreementLoading] = useState(false);
  const [agreementError, setAgreementError] = useState("");
  const [agreementSubmitting, setAgreementSubmitting] = useState(false);
  const [agreementSignatoryName, setAgreementSignatoryName] = useState("");
  const [agreementChecked, setAgreementChecked] = useState(false);
  const [payoutBanks, setPayoutBanks] = useState<Array<{ name: string; code: string }>>([]);
  const [payoutBankCode, setPayoutBankCode] = useState("");
  const [payoutAccountNumber, setPayoutAccountNumber] = useState("");
  const [payoutBanksLoading, setPayoutBanksLoading] = useState(false);
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutBankError, setPayoutBankError] = useState("");
  const [payoutError, setPayoutError] = useState("");
  const [payoutSuccess, setPayoutSuccess] = useState("");
  const [payoutChangeMode, setPayoutChangeMode] = useState(false);
  const [internationalPayout, setInternationalPayout] = useState<{
    bankCountry: string;
    settlementCurrency: string;
    accountLast4: string;
    reviewStatus: string;
    submittedAt: string;
    reviewedAt: string | null;
  } | null>(null);
  const [internationalPayoutLoading, setInternationalPayoutLoading] = useState(false);
  const [internationalPayoutSubmitting, setInternationalPayoutSubmitting] = useState(false);
  const [internationalPayoutError, setInternationalPayoutError] = useState("");
  const [internationalPayoutSuccess, setInternationalPayoutSuccess] = useState("");

  const [beneficiaryName, setBeneficiaryName] = useState("");
  const [internationalBankCountry, setInternationalBankCountry] = useState("CN");
  const [internationalBankName, setInternationalBankName] = useState("");
  const [internationalBankBranch, setInternationalBankBranch] = useState("");
  const [internationalAccountNumber, setInternationalAccountNumber] = useState("");
  const [internationalIban, setInternationalIban] = useState("");
  const [internationalSwiftBic, setInternationalSwiftBic] = useState("");
  const [internationalBankAddress, setInternationalBankAddress] = useState("");
  const [beneficiaryAddress, setBeneficiaryAddress] = useState("");
  const [settlementCurrency, setSettlementCurrency] = useState("USD");
  const [productName, setProductName] = useState("");
  const [productCategory, setProductCategory] = useState("solar_backup_power");
  const [productCustomCategory, setProductCustomCategory] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [productBrand, setProductBrand] = useState("");
  const [productModel, setProductModel] = useState("");
  const [productPriceType, setProductPriceType] = useState("quote_only");
  const [productPrice, setProductPrice] = useState("");
  const [productSubmitting, setProductSubmitting] = useState(false);
  const [productError, setProductError] = useState("");
  const [productSuccess, setProductSuccess] = useState("");
  const [submittingProductId, setSubmittingProductId] = useState<string | null>(null);
  const [submissionErrors, setSubmissionErrors] = useState<Record<string, string>>({});
  const [managingProductId, setManagingProductId] = useState<string | null>(null);
  const [managementErrors, setManagementErrors] = useState<Record<string, string>>({});
  const [managementMessages, setManagementMessages] = useState<Record<string, string>>({});
  const [productImages, setProductImages] = useState<File[]>([]);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [existingProductImages, setExistingProductImages] = useState<string[]>([]);
  const [quoteSubmittingId, setQuoteSubmittingId] = useState<string | null>(null);
  const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({});
  const [quoteMessages, setQuoteMessages] = useState<Record<string, string>>({});
  const [fulfilmentNotes, setFulfilmentNotes] = useState<Record<string, string>>({});
  const [fulfilmentSubmittingId, setFulfilmentSubmittingId] = useState<string | null>(null);
  const [fulfilmentErrors, setFulfilmentErrors] = useState<Record<string, string>>({});
  const [fulfilmentMessages, setFulfilmentMessages] = useState<Record<string, string>>({});
  const imagePreviews = useMemo(
    () =>
      productImages.map((file) => ({
        file,
        url: URL.createObjectURL(file),
      })),
    [productImages],
  );

  const resetProductForm = () => {
    setEditingProductId(null);
    setExistingProductImages([]);
    setProductName("");
    setProductCategory("solar_backup_power");
    setProductCustomCategory("");
    setProductDescription("");
    setProductBrand("");
    setProductModel("");
    setProductPriceType("quote_only");
    setProductPrice("");
    setProductImages([]);
    setProductError("");
    setProductSuccess("");
  };

  const startEditingProduct = (product: DashboardData["products"][number]) => {
    setEditingProductId(product.id);
    setExistingProductImages(product.image_urls ?? []);
    setProductName(product.name);
    const standardCategories = [
      "solar_backup_power",
      "electrical_materials",
      "industrial_distribution",
      "smart_energy_automation",
      "tools_accessories",
      "generators_power_backup",
      "cables_wires_accessories",
      "transformers_substation",
      "switchgear_control_protection",
      "batteries_energy_storage",
      "solar_mounting_accessories",
      "charge_controllers_protection",
      "earthing_lightning_surge",
      "lighting_electrical_fixtures",
      "motors_pumps_drives",
      "metering_sensors_monitoring",
      "renewable_energy_equipment",
      "ev_charging_equipment",
      "networking_communication_control",
      "safety_equipment_ppe",
      "hvac_building_electrical",
      "installation_accessories",
      "engineering_components_spares",
      "cable_branch_systems",
      "cable_connectors",
      "insulation_piercing_connectors",
      "cable_jointing_systems",
    ];
    setProductCategory(
      standardCategories.includes(product.category) ? product.category : "other",
    );
    setProductCustomCategory(
      standardCategories.includes(product.category) ? "" : product.category,
    );
    setProductDescription(product.description ?? "");
    setProductBrand(product.brand ?? "");
    setProductModel(product.model_number ?? "");
    setProductPriceType(product.price_type);
    setProductPrice(
      product.indicative_price === null ? "" : String(product.indicative_price),
    );
    setProductImages([]);
    setProductError("");
    setProductSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submitProductListing = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setProductError("");
    setProductSuccess("");
    setProductSubmitting(true);

    try {
      const formData = new FormData();
      if (editingProductId) {
        formData.append("productId", editingProductId);
      }
      formData.append("name", productName);
      formData.append(
        "category",
        productCategory === "other"
          ? productCustomCategory.trim()
          : productCategory,
      );
      formData.append("description", productDescription);
      formData.append("brand", productBrand);
      formData.append("model_number", productModel);
      formData.append("price_type", productPriceType);
      formData.append(
        "indicative_price",
        productPriceType === "indicative" ? productPrice : "",
      );
      for (const file of productImages) {
        formData.append("images", file);
      }

      const endpoint = editingProductId
        ? "/api/marketplace/supplier/products/edit"
        : "/api/marketplace/supplier/products";

      const response = await fetch(endpoint, {
        method: "POST",
        cache: "no-store",
        body: formData,
      });

      const payload = await response.json();

      if (!response.ok) {
        setProductError(
          typeof payload.error === "string"
            ? payload.error
            : "Unable to save this product.",
        );
        return;
      }

      resetProductForm();
      setProductSuccess(
        typeof payload.message === "string"
          ? payload.message
          : "Product saved as a draft.",
      );

      await loadDashboard();
    } catch {
      setProductError("A network error occurred. Please try again.");
    } finally {
      setProductSubmitting(false);
    }
  };

  const submitProductForReview = async (productId: string) => {
    setSubmissionErrors((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
    setSubmittingProductId(productId);

    try {
      const response = await fetch("/api/marketplace/supplier/products/submit", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });

      const payload = await response.json();

      if (!response.ok) {
        setSubmissionErrors((current) => ({
          ...current,
          [productId]:
            typeof payload.error === "string"
              ? payload.error
              : "Unable to submit this product for review.",
        }));
        return;
      }

      setProductSuccess(
        typeof payload.message === "string"
          ? payload.message
          : "Product submitted for admin review.",
      );

      await loadDashboard();
    } catch {
      setSubmissionErrors((current) => ({
        ...current,
        [productId]: "A network error occurred. Please try again.",
      }));
    } finally {
      setSubmittingProductId(null);
    }
  };

  const manageProduct = async (
    productId: string,
    field: "is_available" | "is_listed",
    value: boolean,
  ) => {
    setManagementErrors((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
    setManagementMessages((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
    setManagingProductId(productId);

    try {
      const response = await fetch("/api/marketplace/supplier/products/manage", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, field, value }),
      });
      const payload = await response.json();

      if (!response.ok || payload?.success !== true) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "Unable to update this listing.",
        );
      }

      setData((current) =>
        current
          ? {
              ...current,
              products: current.products.map((item) =>
                item.id === productId
                  ? {
                      ...item,
                      is_available:
                        typeof payload.product?.is_available === "boolean"
                          ? payload.product.is_available
                          : field === "is_available"
                            ? value
                            : item.is_available,
                      is_listed:
                        typeof payload.product?.is_listed === "boolean"
                          ? payload.product.is_listed
                          : field === "is_listed"
                            ? value
                            : item.is_listed,
                    }
                  : item,
              ),
            }
          : current,
      );

      setManagementMessages((current) => ({
        ...current,
        [productId]:
          field === "is_available"
            ? value
              ? "Stock updated: available."
              : "Stock updated: out of stock."
            : value
              ? "Listing restored to the marketplace."
              : "Listing hidden from the marketplace.",
      }));
    } catch (err) {
      setManagementErrors((current) => ({
        ...current,
        [productId]:
          err instanceof Error
            ? err.message
            : "A network error occurred. Please try again.",
      }));
    } finally {
      setManagingProductId(null);
    }
  };

  const submitSupplierQuote = async (
    event: React.FormEvent<HTMLFormElement>,
    requestId: string,
  ) => {
    event.preventDefault();

    setQuoteErrors((current) => {
      const next = { ...current };
      delete next[requestId];
      return next;
    });
    setQuoteMessages((current) => {
      const next = { ...current };
      delete next[requestId];
      return next;
    });
    setQuoteSubmittingId(requestId);

    try {
      const form = event.currentTarget;
      const formData = new FormData(form);
      const response = await fetch("/api/marketplace/supplier/quotes", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          unitPrice: formData.get("unitPrice"),
          estimatedLeadTime: formData.get("estimatedLeadTime"),
          quoteValidUntil: formData.get("quoteValidUntil"),
          supplierMessage: formData.get("supplierMessage"),
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        setQuoteErrors((current) => ({
          ...current,
          [requestId]:
            typeof payload.error === "string"
              ? payload.error
              : "Unable to submit this quotation.",
        }));
        return;
      }

      setQuoteMessages((current) => ({
        ...current,
        [requestId]: "Quotation submitted successfully.",
      }));

      await loadDashboard();
    } catch {
      setQuoteErrors((current) => ({
        ...current,
        [requestId]:
          "A network error occurred. Refresh the dashboard before retrying.",
      }));
    } finally {
      setQuoteSubmittingId(null);
    }
  };

  const updateOrderFulfilment = async (
    orderId: string,
    status: string,
  ) => {
    setFulfilmentErrors((current) => ({ ...current, [orderId]: "" }));
    setFulfilmentMessages((current) => ({ ...current, [orderId]: "" }));
    setFulfilmentSubmittingId(orderId);

    try {
      const result = await fetch("/api/marketplace/supplier/orders/fulfilment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          status,
          note: fulfilmentNotes[orderId] ?? "",
        }),
      });

      const payload = await result.json();

      if (!result.ok) {
        setFulfilmentErrors((current) => ({
          ...current,
          [orderId]:
            typeof payload.error === "string"
              ? payload.error
              : "Unable to update fulfilment.",
        }));
        return;
      }

      setFulfilmentMessages((current) => ({
        ...current,
        [orderId]: "Fulfilment status updated.",
      }));
      setFulfilmentNotes((current) => ({ ...current, [orderId]: "" }));

      await loadDashboard();
    } catch {
      setFulfilmentErrors((current) => ({
        ...current,
        [orderId]: "A network error occurred. Please retry.",
      }));
    } finally {
      setFulfilmentSubmittingId(null);
    }
  };
  const loadSupplierAgreement = useCallback(async () => {
    setAgreementLoading(true);
    setAgreementError("");

    try {
      const response = await fetch("/api/marketplace/supplier/agreement", {
        method: "GET",
        cache: "no-store",
      });
      const payload = (await response.json()) as SupplierAgreementPayload;

      if (!response.ok || !payload.agreement) {
        setAgreementData(null);
        setAgreementError(
          typeof payload.error === "string"
            ? payload.error
            : "Unable to load the current Supplier Agreement.",
        );
        return;
      }

      setAgreementData(payload);
      if (payload.accepted && payload.acceptance?.signatory_name) {
        setAgreementSignatoryName(payload.acceptance.signatory_name);
      }
    } catch {
      setAgreementData(null);
      setAgreementError("A network error occurred while loading the agreement.");
    } finally {
      setAgreementLoading(false);
    }
  }, []);

  const submitAgreementAcceptance = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setAgreementError("");

    const agreement = agreementData?.agreement;
    const statement = agreementData?.acceptance_statement;

    if (!agreement || !statement || agreementData?.accepted) {
      setAgreementError("Reload the current agreement before continuing.");
      return;
    }

    if (!agreementChecked) {
      setAgreementError("Confirm that you have read and agree to the Supplier Agreement.");
      return;
    }

    setAgreementSubmitting(true);

    try {
      const response = await fetch("/api/marketplace/supplier/agreement", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accepted: true,
          signatoryName: agreementSignatoryName.trim(),
          acceptanceStatement: statement,
          agreementVersion: agreement.agreement_version,
          agreementSha256: agreement.content_sha256,
        }),
      });

      const payload = (await response.json()) as SupplierAgreementPayload;

      if (!response.ok) {
        setAgreementError(
          typeof payload.error === "string"
            ? payload.error
            : "Unable to record your agreement acceptance.",
        );
        return;
      }

      await loadSupplierAgreement();
    } catch {
      setAgreementError("A network error occurred. Please try again.");
    } finally {
      setAgreementSubmitting(false);
    }
  };
  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await fetch("/api/marketplace/supplier/dashboard", {
        method: "GET",
        cache: "no-store",
      });

      const payload = await result.json();

      if (!result.ok) {
        setError(
          typeof payload.error === "string"
            ? payload.error
            : "Unable to load your dashboard.",
        );
        setData(null);
        return;
      }

      setData(payload as DashboardData);
      void loadSupplierAgreement();
    } catch {
      setError("A network error occurred. Please try again.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [loadSupplierAgreement]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const payoutVerificationStatus = data?.profile?.verification_status;
  const payoutStatus = data?.profile?.payout_status;
  useEffect(() => {
    if (payoutVerificationStatus !== "approved") {
      setInternationalPayout(null);
      return;
    }

    let cancelled = false;

    const loadInternationalPayout = async () => {
      setInternationalPayoutLoading(true);
      setInternationalPayoutError("");

      try {
        const result = await fetch(
          "/api/marketplace/supplier/international-payout",
          { method: "GET", cache: "no-store" },
        );
        const payload = await result.json();

        if (!result.ok) {
          throw new Error(
            typeof payload.error === "string"
              ? payload.error
              : "Unable to load international payout status.",
          );
        }

        if (!cancelled) {
          setInternationalPayout(payload.payout ?? null);
        }
      } catch (cause) {
        if (!cancelled) {
          setInternationalPayoutError(
            cause instanceof Error
              ? cause.message
              : "Unable to load international payout status.",
          );
        }
      } finally {
        if (!cancelled) {
          setInternationalPayoutLoading(false);
        }
      }
    };

    void loadInternationalPayout();

    return () => {
      cancelled = true;
    };
  }, [payoutVerificationStatus]);

  useEffect(() => {
    if (
      payoutVerificationStatus !== "approved" ||
      (payoutStatus === "active" && !payoutChangeMode) ||
      payoutStatus === "pending"
    ) {
      return;
    }

    let cancelled = false;

    const loadPayoutBanks = async () => {
      setPayoutBanksLoading(true);
      setPayoutBankError("");

      try {
        const result = await fetch(
          "/api/marketplace/supplier/payout/banks",
          { method: "GET", cache: "no-store" },
        );
        const payload = await result.json();

        if (!result.ok) {
          throw new Error(
            typeof payload.error === "string"
              ? payload.error
              : "Unable to load supported banks.",
          );
        }

        if (!Array.isArray(payload.banks)) {
          throw new Error("The bank list response was invalid.");
        }

        if (!cancelled) {
          setPayoutBanks(payload.banks);
        }
      } catch (cause) {
        if (!cancelled) {
          setPayoutBankError(
            cause instanceof Error
              ? cause.message
              : "Unable to load supported banks.",
          );
        }
      } finally {
        if (!cancelled) {
          setPayoutBanksLoading(false);
        }
      }
    };

    void loadPayoutBanks();

    return () => {
      cancelled = true;
    };
  }, [payoutVerificationStatus, payoutStatus, payoutChangeMode]);

  const handlePayoutSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setPayoutError("");
    setPayoutSuccess("");

    if (!payoutBankCode || !/^\d{10}$/.test(payoutAccountNumber)) {
      setPayoutError("Select a bank and enter a valid 10-digit account number.");
      return;
    }

    setPayoutSubmitting(true);

    try {
      const payoutEndpoint = payoutChangeMode
        ? "/api/marketplace/supplier/payout/change"
        : "/api/marketplace/supplier/payout";
      const result = await fetch(payoutEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankCode: payoutBankCode,
          accountNumber: payoutAccountNumber,
        }),
      });

      const payload = await result.json();

      if (!result.ok || payload.success !== true) {
        throw new Error(
          typeof payload.error === "string"
            ? payload.error
            : "Payout setup could not be confirmed.",
        );
      }

      setPayoutAccountNumber("");
      setPayoutBankCode("");
      setPayoutChangeMode(false);
      setPayoutSuccess(
        typeof payload.message === "string"
          ? payload.message
          : "Payout account configured successfully.",
      );

      await loadDashboard();
    } catch (cause) {
      setPayoutError(
        cause instanceof Error
          ? cause.message
          : "A network error occurred. Check the dashboard before retrying.",
      );
    } finally {
      setPayoutSubmitting(false);
    }
  };
  const handleInternationalPayoutSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setInternationalPayoutError("");
    setInternationalPayoutSuccess("");
    setInternationalPayoutSubmitting(true);

    try {
      const result = await fetch(
        "/api/marketplace/supplier/international-payout",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            beneficiaryName,
            bankCountry: internationalBankCountry,
            bankName: internationalBankName,
            bankBranch: internationalBankBranch,
            accountNumber: internationalAccountNumber,
            iban: internationalIban || null,
            swiftBic: internationalSwiftBic,
            bankAddress: internationalBankAddress,
            beneficiaryAddress,
            settlementCurrency,
          }),
        },
      );

      const payload = await result.json();

      if (!result.ok || payload.success !== true) {
        throw new Error(
          typeof payload.error === "string"
            ? payload.error
            : "International payout details could not be submitted.",
        );
      }

      setInternationalPayout(payload.payout ?? null);
      setInternationalAccountNumber("");
      setInternationalIban("");
      setInternationalPayoutSuccess(
        typeof payload.message === "string"
          ? payload.message
          : "International payout details submitted for review.",
      );
    } catch (cause) {
      setInternationalPayoutError(
        cause instanceof Error
          ? cause.message
          : "A network error occurred. Please check the payout status before retrying.",
      );
    } finally {
      setInternationalPayoutSubmitting(false);
    }
  };
  useEffect(() => {
    return () => {
      for (const preview of imagePreviews) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [imagePreviews]);

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">
              Samiz Engineering Marketplace
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              Supplier dashboard
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Manage your supplier account, review your product listings and
              monitor eligible requests for quotations.
            </p>
          </div>

          <Link
            href="/marketplace"
            className="border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:border-blue-600"
          >
            View marketplace
          </Link>
          <Link
            href="/marketplace/advertising"
            className="border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:border-emerald-600"
          >
            Advertise your products
          </Link>
          <Link
            href="/support"
            className="border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 hover:border-blue-600"
          >
            Get Help
          </Link>
        </div>

        {loading ? (
          <p className="mt-10 text-slate-600">Loading supplier dashboard...</p>
        ) : error ? (
          <section className="mt-8 border border-red-200 bg-white p-6">
            <p className="font-semibold text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="mt-4 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
            >
              Try again
            </button>
            <p className="mt-4 text-sm text-slate-600">
              Need to sign in?{" "}
              <Link
                href="/marketplace/supplier/login"
                className="font-semibold text-blue-700 underline"
              >
                Supplier login
              </Link>
            </p>
          </section>
        ) : data ? (
          <>
            <section className="mt-8 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm shadow-slate-200/60">
              <h2 className="text-xl font-bold">
                {data.profile?.business_name ?? "Supplier account"}
              </h2>

              {data.profile ? (
                <p className="mt-3 text-sm text-slate-600">
                  Verification status:{" "}
                  <span className="font-semibold capitalize text-slate-900">
                    {data.profile.verification_status}
                  </span>
                </p>
              ) : null}

              {data.message ? (
                <p className="mt-4 border-l-4 border-amber-400 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  {data.message}
                </p>
              ) : null}

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200/80 bg-gradient-to-br from-white to-blue-50/40 p-4">
                  <p className="text-sm text-slate-600">Your products</p>
                  <p className="mt-1 text-2xl font-bold">
                    {data.products.length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-gradient-to-br from-white to-blue-50/40 p-4">
                  <p className="text-sm text-slate-600">
                    Available quote requests
                  </p>
                  <p className="mt-1 text-2xl font-bold">
                    {data.requests.length}
                  </p>
                </div>
              </div>
            </section>

                        <section className="mt-8 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm shadow-slate-200/60">
              <details className="group">
  <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
    <h2 className="text-xl font-bold">Supplier Agreement</h2>
    <span aria-hidden="true" className="text-xl text-slate-500 transition-transform duration-200 group-open:rotate-180">v</span>
  </summary>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Review and accept the current agreement for this supplier account.
                Product submission and quotation access will require acceptance.
              </p>

              {agreementLoading ? (
                <p className="mt-4 text-sm text-slate-600" role="status">
                  Loading the current Supplier Agreement...
                </p>
              ) : agreementError && !agreementData?.agreement ? (
                <div className="mt-4">
                  <p className="text-sm text-red-700" role="alert">{agreementError}</p>
                  <button
                    type="button"
                    onClick={() => void loadSupplierAgreement()}
                    className="mt-3 border border-slate-300 px-4 py-2 text-sm font-semibold"
                  >
                    Reload agreement
                  </button>
                </div>
              ) : agreementData?.agreement ? (
                <>
                  <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
                    <h3 className="font-semibold">{agreementData.agreement.title}</h3>
                    <p className="mt-1 text-xs text-slate-600">
                      Version {agreementData.agreement.agreement_version}
                      {" · Effective "}
                      {new Date(agreementData.agreement.effective_at).toLocaleString()}
                    </p>
                    <div className="mt-4 max-h-96 overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-slate-800">
                      {agreementData.agreement.agreement_body}
                    </div>
                  </div>

                  {agreementData.accepted ? (
                    <div className="mt-4 border border-emerald-200 bg-emerald-50 p-4">
                      <p className="font-semibold text-emerald-900">
                        Agreement accepted
                      </p>
                      <p className="mt-1 text-sm text-emerald-900">
                        Accepted by {agreementData.acceptance?.signatory_name}
                        {agreementData.acceptance?.accepted_at
                          ? ` on ${new Date(agreementData.acceptance.accepted_at).toLocaleString()}`
                          : ""}
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={submitAgreementAcceptance} className="mt-5 space-y-4">
                      <div>
                        <label htmlFor="agreement-signatory-name" className="block text-sm font-semibold">
                          Authorised signatory&apos;s full name
                        </label>
                        <input
                          id="agreement-signatory-name"
                          name="signatoryName"
                          type="text"
                          minLength={2}
                          maxLength={120}
                          required
                          autoComplete="name"
                          value={agreementSignatoryName}
                          onChange={(event) => setAgreementSignatoryName(event.target.value)}
                          className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        />
                      </div>

                      <label className="flex items-start gap-3 text-sm leading-6">
                        <input
                          type="checkbox"
                          checked={agreementChecked}
                          onChange={(event) => setAgreementChecked(event.target.checked)}
                          required
                          className="mt-1"
                        />
                        <span>{agreementData.acceptance_statement}</span>
                      </label>

                      {agreementError ? (
                        <p className="text-sm text-red-700" role="alert">
                          {agreementError}
                        </p>
                      ) : null}

                      <button
                        type="submit"
                        disabled={agreementSubmitting || agreementLoading || !agreementChecked}
                        className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-200 transition hover:-translate-y-0.5 hover:bg-blue-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {agreementSubmitting ? "Recording acceptance..." : "I Agree and Accept"}
                      </button>
                    </form>
                  )}
                </>
              ) : (
                <p className="mt-4 text-sm text-slate-600">
                  The agreement has not loaded yet.
                </p>
              )}
            </details>
</section>
<section className="mt-8 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm shadow-slate-200/60">
              <details className="group">
  <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
    <h2 className="text-xl font-bold">Supplier payout account</h2>
    <span aria-hidden="true" className="text-xl text-slate-500 transition-transform duration-200 group-open:rotate-180">v</span>
  </summary>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Configure the Nigerian bank account where marketplace proceeds
                will be settled. Your account must be verified before payouts
                can be enabled.
              </p>

              {data.profile?.verification_status !== "approved" ? (
                <p className="mt-4 border-l-4 border-amber-400 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  Payout setup is available only to approved suppliers.
                </p>
              ) : data.profile.payout_status === "active" && !payoutChangeMode ? (
                <div className="mt-5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-4">
                  <p className="font-semibold text-emerald-900">
                    Payout account active
                  </p>
                  <dl className="mt-3 space-y-2 text-sm text-slate-700">
                    <div>
                      <dt className="inline font-medium">Bank: </dt>
                      <dd className="inline">
                        {data.profile.payout_bank_name ?? "Verified bank"}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-medium">Account name: </dt>
                      <dd className="inline">
                        {data.profile.payout_account_name ?? "Verified account"}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-medium">Account ending: </dt>
                      <dd className="inline">
                        ****{data.profile.payout_account_last4 ?? "****"}
                      </dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    onClick={() => {
                      setPayoutChangeMode(true);
                      setPayoutBankCode("");
                      setPayoutAccountNumber("");
                      setPayoutError("");
                      setPayoutBankError("");
                      setPayoutSuccess("");
                    }}
                    className="mt-5 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-200 transition hover:-translate-y-0.5 hover:bg-blue-800 hover:shadow-md"
                  >
                    Change payout account
                  </button>
                </div>
              ) : data.profile.payout_status === "pending" ? (
                <p className="mt-4 border-l-4 border-amber-400 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  Payout setup is pending confirmation. Do not submit the
                  account again, because the payment provider may already have
                  created the subaccount. Contact Samiz support to check the
                  status before attempting any further setup.
                </p>
              ) : (
                <form onSubmit={handlePayoutSubmit} className="mt-5 space-y-4">
                  {payoutChangeMode ? (
                    <p className="border-l-4 border-amber-400 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                      You are changing the bank account linked to marketplace
                      payouts. Payouts may be temporarily unavailable while the
                      existing Paystack subaccount is updated and verified.
                      If confirmation fails, do not submit another change;
                      contact Samiz support.
                    </p>
                  ) : null}
                  <div>
                    <label htmlFor="payout-bank" className="mb-2 block text-sm font-medium">
                      Bank
                    </label>
                    <select
                      id="payout-bank"
                      value={payoutBankCode}
                      onChange={(event) => setPayoutBankCode(event.target.value)}
                      required
                      disabled={payoutBanksLoading || payoutSubmitting}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    >
                      <option value="">
                        {payoutBanksLoading ? "Loading banks..." : "Select your bank"}
                      </option>
                      {payoutBanks.map((bank) => (
                        <option key={bank.code} value={bank.code}>
                          {bank.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="payout-account-number" className="mb-2 block text-sm font-medium">
                      Account number
                    </label>
                    <input
                      id="payout-account-number"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={payoutAccountNumber}
                      onChange={(event) =>
                        setPayoutAccountNumber(
                          event.target.value.replace(/\D/g, "").slice(0, 10),
                        )
                      }
                      minLength={10}
                      maxLength={10}
                      pattern="\d{10}"
                      required
                      disabled={payoutSubmitting}
                      placeholder="Enter 10-digit account number"
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    />
                  </div>

                  {payoutBankError ? (
                    <p role="alert" className="text-sm text-red-700">
                      {payoutBankError}
                    </p>
                  ) : null}

                  {payoutError ? (
                    <p role="alert" className="border-l-4 border-red-400 bg-red-50 p-3 text-sm leading-6 text-red-800">
                      {payoutError}
                    </p>
                  ) : null}

                  {payoutSuccess ? (
                    <p role="status" className="border-l-4 border-emerald-400 bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">
                      {payoutSuccess}
                    </p>
                  ) : null}

                  <button
                    type="submit"
                    disabled={
                      payoutSubmitting ||
                      payoutBanksLoading ||
                      payoutBanks.length === 0
                    }
                    className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-200 transition hover:-translate-y-0.5 hover:bg-blue-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {payoutSubmitting ? "Verifying account..." : payoutChangeMode ? "Verify and update payout account" : "Verify and save payout account"}
                  </button>

                  {payoutChangeMode ? (
                    <button
                      type="button"
                      disabled={payoutSubmitting}
                      onClick={() => {
                        setPayoutChangeMode(false);
                        setPayoutBankCode("");
                        setPayoutAccountNumber("");
                        setPayoutError("");
                        setPayoutBankError("");
                        setPayoutSuccess("");
                      }}
                      className="ml-3 border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Cancel
                    </button>
                  ) : null}

                  <p className="text-xs leading-5 text-slate-500">
                    Your account number is sent to the server for verification.
                    Only masked account details are displayed after setup.
                  </p>
                </form>
              )}
            </details>
            </section>

            <section className="mt-8 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm shadow-slate-200/60">
              <details className="group">
  <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
    <h2 className="text-xl font-bold">International Bank Account</h2>
    <span aria-hidden="true" className="text-xl text-slate-500 transition-transform duration-200 group-open:rotate-180">v</span>
  </summary>

              <p className="mt-2 text-sm leading-6 text-slate-600">
                Suppliers with international bank accounts can submit their
                beneficiary and bank details here. Details are encrypted and
                submitted for Samiz admin review. This is separate from the
                Nigerian Paystack payout account above.
              </p>

              {data.profile?.verification_status !== "approved" ? (
                <p className="mt-4 border-l-4 border-amber-400 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  International payout setup is available only to approved suppliers.
                </p>
              ) : (
                <>
                  {internationalPayoutLoading ? (
                    <p className="mt-4 text-sm text-slate-600">
                      Loading international payout status...
                    </p>
                  ) : null}

                  {internationalPayout ? (
                    <div className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
                      <p className="font-semibold text-slate-900">
                        International payout details: {internationalPayout.reviewStatus}
                      </p>
                      <p className="mt-2 text-sm text-slate-600">
                        Bank country: {internationalPayout.bankCountry}
                      </p>
                      <p className="text-sm text-slate-600">
                        Settlement currency: {internationalPayout.settlementCurrency}
                      </p>
                      <p className="text-sm text-slate-600">
                        Account ending: ****{internationalPayout.accountLast4}
                      </p>
                      <p className="mt-2 text-xs leading-5 text-slate-500">
                        Submitted: {new Date(internationalPayout.submittedAt).toLocaleString()}
                      </p>
                      {internationalPayout.reviewStatus === "approved" ? (
                        <p className="mt-3 text-sm leading-6 text-emerald-800">
                          Your international bank details have been approved.
                        </p>
                      ) : internationalPayout.reviewStatus === "pending" ? (
                        <p className="mt-3 text-sm leading-6 text-amber-800">
                          Your details are awaiting admin review.
                        </p>
                      ) : (
                        <p className="mt-3 text-sm leading-6 text-slate-700">
                          You may submit corrected details below. A new submission
                          will return the record to pending review.
                        </p>
                      )}
                    </div>
                  ) : null}

                  {internationalPayoutError ? (
                    <p role="alert" className="mt-4 border-l-4 border-red-400 bg-red-50 p-3 text-sm leading-6 text-red-800">
                      {internationalPayoutError}
                    </p>
                  ) : null}

                  {internationalPayoutSuccess ? (
                    <p role="status" className="mt-4 border-l-4 border-emerald-400 bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">
                      {internationalPayoutSuccess}
                    </p>
                  ) : null}

                  <form
                    onSubmit={handleInternationalPayoutSubmit}
                    className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2"
                  >
                    <div>
                      <label htmlFor="international-beneficiary-name" className="mb-1 block text-sm font-semibold">
                        Beneficiary legal name *
                      </label>
                      <input
                        id="international-beneficiary-name"
                        required
                        maxLength={160}
                        value={beneficiaryName}
                        onChange={(event) => setBeneficiaryName(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        autoComplete="organization"
                      />
                    </div>

                    <div>
                      <label htmlFor="international-bank-country" className="mb-1 block text-sm font-semibold">
                        Bank country (2-letter ISO code) *
                      </label>
                      <input
                        id="international-bank-country"
                        required
                        minLength={2}
                        maxLength={2}
                        pattern="[A-Za-z]{2}"
                        value={internationalBankCountry}
                        onChange={(event) => setInternationalBankCountry(event.target.value.toUpperCase())}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="CN"
                      />
                    </div>

                    <div>
                      <label htmlFor="international-bank-name" className="mb-1 block text-sm font-semibold">
                        Bank name *
                      </label>
                      <input
                        id="international-bank-name"
                        required
                        maxLength={160}
                        value={internationalBankName}
                        onChange={(event) => setInternationalBankName(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        autoComplete="off"
                      />
                    </div>

                    <div>
                      <label htmlFor="international-bank-branch" className="mb-1 block text-sm font-semibold">
                        Bank branch *
                      </label>
                      <input
                        id="international-bank-branch"
                        required
                        maxLength={120}
                        value={internationalBankBranch}
                        onChange={(event) => setInternationalBankBranch(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      />
                    </div>

                    <div>
                      <label htmlFor="international-account-number" className="mb-1 block text-sm font-semibold">
                        Account number *
                      </label>
                      <input
                        id="international-account-number"
                        required
                        maxLength={64}
                        value={internationalAccountNumber}
                        onChange={(event) => setInternationalAccountNumber(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        autoComplete="off"
                      />
                    </div>

                    <div>
                      <label htmlFor="international-iban" className="mb-1 block text-sm font-semibold">
                        IBAN (if applicable)
                      </label>
                      <input
                        id="international-iban"
                        maxLength={34}
                        value={internationalIban}
                        onChange={(event) => setInternationalIban(event.target.value.toUpperCase())}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        autoComplete="off"
                      />
                    </div>

                    <div>
                      <label htmlFor="international-swift" className="mb-1 block text-sm font-semibold">
                        SWIFT / BIC *
                      </label>
                      <input
                        id="international-swift"
                        required
                        minLength={8}
                        maxLength={11}
                        value={internationalSwiftBic}
                        onChange={(event) => setInternationalSwiftBic(event.target.value.toUpperCase())}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="8 or 11 characters"
                        autoComplete="off"
                      />
                    </div>

                    <div>
                      <label htmlFor="international-currency" className="mb-1 block text-sm font-semibold">
                        Settlement currency (3-letter code) *
                      </label>
                      <input
                        id="international-currency"
                        required
                        minLength={3}
                        maxLength={3}
                        pattern="[A-Za-z]{3}"
                        value={settlementCurrency}
                        onChange={(event) => setSettlementCurrency(event.target.value.toUpperCase())}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="USD, CNY, EUR..."
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor="international-bank-address" className="mb-1 block text-sm font-semibold">
                        Bank address *
                      </label>
                      <textarea
                        id="international-bank-address"
                        required
                        maxLength={300}
                        rows={2}
                        value={internationalBankAddress}
                        onChange={(event) => setInternationalBankAddress(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor="international-beneficiary-address" className="mb-1 block text-sm font-semibold">
                        Beneficiary registered address *
                      </label>
                      <textarea
                        id="international-beneficiary-address"
                        required
                        maxLength={300}
                        rows={2}
                        value={beneficiaryAddress}
                        onChange={(event) => setBeneficiaryAddress(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={internationalPayoutSubmitting || internationalPayoutLoading}
                        className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-200 transition hover:-translate-y-0.5 hover:bg-blue-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {internationalPayoutSubmitting
                          ? "Submitting details..."
                          : internationalPayout
                            ? "Submit updated bank details for review"
                            : "Submit international bank details"}
                      </button>
                      <p className="mt-3 text-xs leading-5 text-slate-500">
                        Bank details are encrypted before storage. Only the
                        country, currency, last four account characters and
                        review status are shown in this dashboard. Do not submit
                        details until you have confirmed them with your bank.
                      </p>
                    </div>
                  </form>
                </>
              )}
            </details>
            </section>
            <section className="mt-8 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm shadow-slate-200/60">
              <h2 className="text-xl font-bold">{editingProductId ? "Edit product listing" : "Add a product listing"}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Create a product draft for review. Drafts are not publicly
                visible until the marketplace approval process is completed.
              </p>

              {data.profile?.verification_status !== "approved" ? (
                <p className="mt-4 border-l-4 border-amber-400 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  Product submission is available to approved suppliers.
                  Your current verification status is{" "}
                  <strong>
                    {data.profile?.verification_status ?? "not registered"}
                  </strong>.
                </p>
              ) : (
                <form
                  onSubmit={submitProductListing}
                  className="mt-6 grid gap-5 sm:grid-cols-2"
                >
                  <div>
                    <label htmlFor="product-name" className="mb-1 block text-sm font-semibold">
                      Product name *
                    </label>
                    <input
                      id="product-name"
                      required
                      minLength={3}
                      maxLength={180}
                      value={productName}
                      onChange={(event) => setProductName(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      placeholder="e.g. 5kVA Hybrid Inverter"
                    />
                  </div>

                  <div>
                    <label htmlFor="product-category" className="mb-1 block text-sm font-semibold">
                      Category *
                    </label>
                    <select
                      id="product-category"
                      required
                      value={productCategory}
                      onChange={(event) => {
                        setProductCategory(event.target.value);
                        if (event.target.value !== "other") {
                          setProductCustomCategory("");
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    >
                      <option value="solar_backup_power">Solar & Backup Power</option>
                      <option value="electrical_materials">Electrical Materials</option>
                      <option value="industrial_distribution">Industrial & Distribution</option>
                      <option value="smart_energy_automation">Smart Energy & Automation</option>
                      <option value="tools_accessories">Tools & Accessories</option>
                      <option value="generators_power_backup">Generators & Power Backup</option>
                      <option value="cables_wires_accessories">Cables, Wires & Cable Accessories</option>
                      <option value="transformers_substation">Transformers & Substation Equipment</option>
                      <option value="switchgear_control_protection">Switchgear, Control Panels & Protection</option>
                      <option value="batteries_energy_storage">Batteries & Energy Storage</option>
                      <option value="solar_mounting_accessories">Solar Mounting Structures & Accessories</option>
                      <option value="charge_controllers_protection">Charge Controllers & Solar Protection</option>
                      <option value="earthing_lightning_surge">Earthing, Lightning & Surge Protection</option>
                      <option value="lighting_electrical_fixtures">Lighting Systems & Electrical Fixtures</option>
                      <option value="motors_pumps_drives">Motors, Pumps & Industrial Drives</option>
                      <option value="metering_sensors_monitoring">Metering, Sensors & Energy Monitoring</option>
                      <option value="renewable_energy_equipment">Renewable Energy Equipment</option>
                      <option value="ev_charging_equipment">EV Charging Equipment</option>
                      <option value="networking_communication_control">Networking, Communication & Control Equipment</option>
                      <option value="safety_equipment_ppe">Safety Equipment & PPE</option>
                      <option value="hvac_building_electrical">HVAC & Building Electrical Systems</option>
                      <option value="installation_accessories">Electrical Installation Accessories</option>
                      <option value="engineering_components_spares">Engineering Components & Spare Parts</option>
                      <option value="cable_branch_systems">Cable Branch Systems</option>
                      <option value="cable_connectors">Cable Connectors</option>
                      <option value="insulation_piercing_connectors">Insulation Piercing Connectors</option>
                      <option value="cable_jointing_systems">Cable Jointing Systems</option>
                      <option value="other">Other / Specify</option>
                    </select>

                    {productCategory === "other" ? (
                      <div className="mt-3">
                        <label htmlFor="product-custom-category" className="mb-1 block text-sm font-semibold">
                          Enter product category *
                        </label>
                        <input
                          id="product-custom-category"
                          required
                          minLength={2}
                          maxLength={80}
                          value={productCustomCategory}
                          onChange={(event) => setProductCustomCategory(event.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                          placeholder="e.g. Industrial UPS Systems"
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          Enter a clear category name. Maximum 80 characters.
                        </p>
                      </div>
                    ) : null}
                  </div>

                  <div>
                    <label htmlFor="product-brand" className="mb-1 block text-sm font-semibold">
                      Brand
                    </label>
                    <input
                      id="product-brand"
                      maxLength={120}
                      value={productBrand}
                      onChange={(event) => setProductBrand(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      placeholder="Manufacturer or brand"
                    />
                  </div>

                  <div>
                    <label htmlFor="product-model" className="mb-1 block text-sm font-semibold">
                      Model number
                    </label>
                    <input
                      id="product-model"
                      maxLength={120}
                      value={productModel}
                      onChange={(event) => setProductModel(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      placeholder="Model or part number"
                    />
                  </div>

                  <div>
                    <label htmlFor="product-price-type" className="mb-1 block text-sm font-semibold">
                      Pricing method *
                    </label>
                    <select
                      id="product-price-type"
                      required
                      value={productPriceType}
                      onChange={(event) => setProductPriceType(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    >
                      <option value="quote_only">Request a quotation</option>
                      <option value="indicative">Show indicative price (NGN)</option>
                    </select>
                  </div>

                  {productPriceType === "indicative" ? (
                    <div>
                      <label htmlFor="product-price" className="mb-1 block text-sm font-semibold">
                        Indicative price in NGN *
                      </label>
                      <input
                        id="product-price"
                        required
                        type="number"
                        min="0"
                        max="999999999999"
                        step="0.01"
                        value={productPrice}
                        onChange={(event) => setProductPrice(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="0.00"
                      />
                    </div>
                  ) : null}

                  <div className="sm:col-span-2">
                    <label htmlFor="product-description" className="mb-1 block text-sm font-semibold">
                      Product description *
                    </label>
                    <textarea
                      id="product-description"
                      required
                      minLength={10}
                      maxLength={8000}
                      rows={5}
                      value={productDescription}
                      onChange={(event) => setProductDescription(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      placeholder="Describe the specifications, features, condition and intended use."
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="product-image-slot-0" className="mb-1 block text-sm font-semibold">
                      Product images (optional, up to 5)
                    </label>
                    <p className="mb-3 text-sm text-slate-600">
                      Add up to five images. JPEG, PNG or WebP; maximum 5 MB per image.
                    </p>

                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-700">
                        Image slots
                      </span>
                      <span className="text-sm text-slate-600">
                        {productImages.length} of 5 selected
                      </span>
                    </div>

                    {existingProductImages.length > 0 ? (
                      <div className="mb-4 rounded border border-slate-200 p-3">
                        <p className="mb-2 text-sm font-semibold text-slate-700">
                          Current product images
                        </p>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                          {existingProductImages.map((url, index) => (
                            <div key={`${url}-${index}`} className="border border-slate-200 p-2">
                              <img
                                src={url}
                                alt={`Current product image ${index + 1}`}
                                className="h-28 w-full object-contain"
                              />
                            </div>
                          ))}
                        </div>
                        <p className="mt-2 text-xs text-slate-600">
                          These images remain unchanged unless you select new images below. New uploads replace the current image set.
                        </p>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                      {Array.from({ length: 5 }, (_, index) => {
                        const preview = imagePreviews[index];

                        return (
                          <div
                            key={index}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                          >
                            <p className="mb-2 text-sm font-semibold text-slate-700">
                              Image {index + 1}
                              {index === 0 ? " (Primary)" : ""}
                            </p>

                            {preview ? (
                              <img
                                src={preview.url}
                                alt={`Product image ${index + 1}`}
                                className="mb-2 h-28 w-full rounded border border-slate-200 bg-white object-contain"
                              />
                            ) : (
                              <div className="mb-2 flex h-28 items-center justify-center rounded border border-dashed border-slate-300 bg-white text-sm text-slate-400">
                                No image selected
                              </div>
                            )}

                            <input
                              key={`${editingProductId ?? "new-product"}-${index}-${preview?.url ?? "empty"}`}
                              id={`product-image-slot-${index}`}
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={productSubmitting || index > productImages.length}
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (!file) return;

                                if (
                                  !["image/jpeg", "image/png", "image/webp"].includes(file.type)
                                ) {
                                  setProductError("Images must be JPEG, PNG, or WebP.");
                                  event.target.value = "";
                                  return;
                                }

                                if (file.size > 5 * 1024 * 1024) {
                                  setProductError("Each image must be 5 MB or smaller.");
                                  event.target.value = "";
                                  return;
                                }

                                if (index > productImages.length) {
                                  setProductError("Please fill the image slots in order.");
                                  event.target.value = "";
                                  return;
                                }

                                setProductImages((current) => {
                                  const next = [...current];

                                  if (index === next.length) {
                                    next.push(file);
                                  } else {
                                    next[index] = file;
                                  }

                                  return next;
                                });

                                setProductError("");
                              }}
                              className="block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-slate-200 file:px-2 file:py-2 file:text-xs file:font-semibold file:text-slate-700"
                            />

                            {preview ? (
                              <>
                                <p className="mt-2 break-all text-xs text-slate-600">
                                  {preview.file.name}
                                </p>
                                <button
                                  type="button"
                                  disabled={productSubmitting}
                                  onClick={() =>
                                    setProductImages((current) =>
                                      current.filter((_, itemIndex) => itemIndex !== index),
                                    )
                                  }
                                  className="mt-2 text-xs font-semibold text-red-700 underline"
                                >
                                  Remove image
                                </button>
                              </>
                            ) : (
                              <p className="mt-2 text-xs text-slate-500">
                                {index > productImages.length
                                  ? "Add the previous image first"
                                  : "Choose an image"}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {productError ? (
                    <p role="alert" className="sm:col-span-2 text-sm font-semibold text-red-700">
                      {productError}
                    </p>
                  ) : null}

                  {productSuccess ? (
                    <p role="status" className="sm:col-span-2 text-sm font-semibold text-green-700">
                      {productSuccess}
                    </p>
                  ) : null}

                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={productSubmitting}
                      className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-200 transition hover:-translate-y-0.5 hover:bg-blue-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {productSubmitting
                        ? "Saving product..."
                        : editingProductId
                          ? "Save changes"
                          : "Save product draft"}
                    </button>
                    {editingProductId ? (
                      <button
                        type="button"
                        disabled={productSubmitting}
                        onClick={resetProductForm}
                        className="ml-3 border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Cancel editing
                      </button>
                    ) : null}
                  </div>
                </form>
              )}
            </section>
            <section className="mt-8">
              <h2 className="text-xl font-bold">Your product listings</h2>
              {data.products.length ? (
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {data.products.map((product) => (
                    <article
                      key={product.id}
                      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-200/50 transition-shadow duration-200 hover:shadow-md"
                    >
                      {product.image_urls?.length ? (
                        <div className="mb-4 grid grid-cols-2 gap-2">
                          {product.image_urls.map((url, index) => (
                            <img
                              key={url}
                              src={url}
                              alt={`${product.name} image ${index + 1}`}
                              loading="lazy"
                              className="h-28 w-full border border-slate-100 object-contain"
                            />
                          ))}
                        </div>
                      ) : null}
                      <h3 className="font-bold">{product.name}</h3>
                      <p className="mt-2 text-sm text-slate-600">
                        {product.category}
                      </p>
                      {data.profile?.verification_status === "approved" &&
                      ["draft", "approved", "rejected"].includes(product.product_status) ? (
                        <button
                          type="button"
                          onClick={() => startEditingProduct(product)}
                          className="mt-3 w-full rounded-xl border border-blue-200 bg-blue-50/50 px-3 py-2 text-sm font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-50"
                        >
                          Edit listing
                        </button>
                      ) : null}
                      <p className="mt-3 text-sm">
                        Status:{" "}
                        <span className="font-semibold capitalize">
                          {product.product_status}
                        </span>
                      </p>
                      {product.indicative_price !== null ? (
                        <p className="mt-2 text-sm">
                          Indicative price: {product.currency}{" "}
                          {Number(product.indicative_price).toLocaleString()}
                        </p>
                      ) : null}
                      {data.profile?.verification_status === "approved" &&
                      product.product_status === "approved" ? (
                        <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
                          <p className="text-sm">
                            Stock:{" "}
                            <span className={product.is_available ? "font-semibold text-green-700" : "font-semibold text-red-700"}>
                              {product.is_available ? "Available" : "Out of stock"}
                            </span>
                          </p>
                          <button
                            type="button"
                            disabled={managingProductId === product.id}
                            onClick={() =>
                              void manageProduct(product.id, "is_available", !product.is_available)
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {managingProductId === product.id
                              ? "Updating..."
                              : product.is_available
                                ? "Mark out of stock"
                                : "Mark available"}
                          </button>

                          <p className="text-sm">
                            Marketplace visibility:{" "}
                            <span className={product.is_listed ? "font-semibold text-green-700" : "font-semibold text-amber-700"}>
                              {product.is_listed ? "Visible" : "Hidden"}
                            </span>
                          </p>
                          <button
                            type="button"
                            disabled={managingProductId === product.id}
                            onClick={() =>
                              void manageProduct(product.id, "is_listed", !product.is_listed)
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {managingProductId === product.id
                              ? "Updating..."
                              : product.is_listed
                                ? "Hide listing"
                                : "Restore listing"}
                          </button>

                          {managementErrors[product.id] ? (
                            <p className="text-sm text-red-700" role="alert">
                              {managementErrors[product.id]}
                            </p>
                          ) : null}
                          {managementMessages[product.id] ? (
                            <p className="text-sm text-green-700" role="status">
                              {managementMessages[product.id]}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      {product.product_status === "draft" ? (
                        <div className="mt-4">
                          <button
                            type="button"
                            disabled={submittingProductId === product.id}
                            onClick={() => void submitProductForReview(product.id)}
                            className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {submittingProductId === product.id
                              ? "Submitting..."
                              : "Submit for review"}
                          </button>
                          {submissionErrors[product.id] ? (
                            <p className="mt-2 text-sm text-red-700" role="alert">
                              {submissionErrors[product.id]}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-200/50 transition-shadow duration-200 hover:shadow-md text-sm text-slate-600">
                  You have no product listings yet. Use the form above to add your first product draft.
                </p>
              )}
            </section>

            <section className="mt-10">
              <h2 className="text-xl font-bold">Marketplace orders</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Orders for your products, including payment status and the
                calculated supplier share. The supplier share shown here is
                not confirmation that funds have been settled to your bank.
              </p>

              {data.orders.length ? (
                <div className="mt-4 space-y-4">
                  {data.orders.map((order) => {
                    const formatMoney = (amountKobo: number) =>
                      new Intl.NumberFormat("en-NG", {
                        style: "currency",
                        currency: order.currency || "NGN",
                      }).format(amountKobo / 100);

                    return (
                      <article
                        key={order.id}
                        className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-200/50 transition-shadow duration-200 hover:shadow-md"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="font-bold">{order.product_name}</h3>
                            <p className="mt-1 text-xs text-slate-500">
                              Order ID: {order.id}
                            </p>
                          </div>
                          <span className="inline-flex border border-slate-200 px-3 py-1 text-sm capitalize text-slate-700">
                            Payment: {order.payment_status}
                          </span>
                        </div>

                        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="text-slate-500">Quantity</dt>
                            <dd className="mt-1 font-medium">{order.quantity}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Unit price</dt>
                            <dd className="mt-1 font-medium">
                              {formatMoney(order.unit_price_kobo)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Order subtotal</dt>
                            <dd className="mt-1 font-medium">
                              {formatMoney(order.subtotal_kobo)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Marketplace commission</dt>
                            <dd className="mt-1 font-medium">
                              {formatMoney(order.commission_kobo)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Calculated supplier share</dt>
                            <dd className="mt-1 font-semibold">
                              {formatMoney(order.supplier_amount_kobo)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Order received</dt>
                            <dd className="mt-1">
                              {new Date(order.created_at).toLocaleString()}
                            </dd>
                          </div>
                          {order.paid_at ? (
                            <div>
                              <dt className="text-slate-500">Payment confirmed</dt>
                              <dd className="mt-1">
                                {new Date(order.paid_at).toLocaleString()}
                              </dd>
                            </div>
                          ) : null}
                        </dl>

                        <div className="mt-5 border-t border-slate-200 pt-4">
                          <h4 className="font-semibold">Order fulfilment</h4>
                          <p className="mt-1 text-sm text-slate-600">
                            Current status:{" "}
                            <span className="font-medium capitalize">
                              {(order.fulfilment_status || "not_started").replaceAll("_", " ")}
                            </span>
                          </p>

                          {order.payment_status === "paid" ? (
                            <>
                              <label
                                htmlFor={`fulfilment-note-${order.id}`}
                                className="mt-3 block text-sm font-medium text-slate-700"
                              >
                                Update note (required when reporting or resolving an issue)
                              </label>
                              <textarea
                                id={`fulfilment-note-${order.id}`}
                                value={fulfilmentNotes[order.id] ?? ""}
                                onChange={(event) =>
                                  setFulfilmentNotes((current) => ({
                                    ...current,
                                    [order.id]: event.target.value,
                                  }))
                                }
                                maxLength={1000}
                                rows={2}
                                className="mt-1 w-full border border-slate-300 p-2 text-sm"
                                placeholder="Add dispatch details, delivery information, or an issue note"
                                disabled={fulfilmentSubmittingId === order.id}
                              />

                              <div className="mt-3 flex flex-wrap gap-2">
                                {order.fulfilment_status === "not_started" ? (
                                  <button
                                    type="button"
                                    disabled={fulfilmentSubmittingId === order.id}
                                    onClick={() => void updateOrderFulfilment(order.id, "processing")}
                                    className="border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50"
                                  >
                                    Start processing
                                  </button>
                                ) : null}

                                {order.fulfilment_status === "processing" ||
                                order.fulfilment_status === "issue_reported" ? (
                                  <button
                                    type="button"
                                    disabled={fulfilmentSubmittingId === order.id}
                                    onClick={() => void updateOrderFulfilment(order.id, "ready_to_dispatch")}
                                    className="border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50"
                                  >
                                    Ready to dispatch
                                  </button>
                                ) : null}

                                {order.fulfilment_status === "ready_to_dispatch" ||
                                order.fulfilment_status === "issue_reported" ? (
                                  <button
                                    type="button"
                                    disabled={fulfilmentSubmittingId === order.id}
                                    onClick={() => void updateOrderFulfilment(order.id, "dispatched")}
                                    className="border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50"
                                  >
                                    Mark dispatched
                                  </button>
                                ) : null}

                                {order.fulfilment_status === "dispatched" ? (
                                  <button
                                    type="button"
                                    disabled={fulfilmentSubmittingId === order.id}
                                    onClick={() => void updateOrderFulfilment(order.id, "delivered")}
                                    className="border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50"
                                  >
                                    Mark delivered
                                  </button>
                                ) : null}

                                {["processing", "ready_to_dispatch", "dispatched"].includes(
                                  order.fulfilment_status,
                                ) ? (
                                  <button
                                    type="button"
                                    disabled={fulfilmentSubmittingId === order.id}
                                    onClick={() => {
                                      if (!(fulfilmentNotes[order.id] ?? "").trim()) {
                                        setFulfilmentErrors((current) => ({
                                          ...current,
                                          [order.id]: "Enter a note before reporting an issue.",
                                        }));
                                        return;
                                      }
                                      void updateOrderFulfilment(order.id, "issue_reported");
                                    }}
                                    className="border border-red-300 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-50"
                                  >
                                    Report issue
                                  </button>
                                ) : null}

                                {order.fulfilment_status === "issue_reported" ? (
                                  <button
                                    type="button"
                                    disabled={fulfilmentSubmittingId === order.id}
                                    onClick={() => {
                                      if (!(fulfilmentNotes[order.id] ?? "").trim()) {
                                        setFulfilmentErrors((current) => ({
                                          ...current,
                                          [order.id]: "Enter a note explaining how the issue is being resolved.",
                                        }));
                                        return;
                                      }
                                      void updateOrderFulfilment(order.id, "processing");
                                    }}
                                    className="border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50"
                                  >
                                    Resume processing
                                  </button>
                                ) : null}
                              </div>

                              {fulfilmentSubmittingId === order.id ? (
                                <p className="mt-2 text-sm text-slate-600" role="status">
                                  Saving fulfilment updateâ€¦
                                </p>
                              ) : null}
                              {fulfilmentErrors[order.id] ? (
                                <p className="mt-2 text-sm text-red-700" role="alert">
                                  {fulfilmentErrors[order.id]}
                                </p>
                              ) : null}
                              {fulfilmentMessages[order.id] ? (
                                <p className="mt-2 text-sm text-green-700" role="status">
                                  {fulfilmentMessages[order.id]}
                                </p>
                              ) : null}
                            </>
                          ) : (
                            <p className="mt-2 text-sm text-slate-600">
                              Fulfilment updates become available after payment is confirmed.
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-200/50 transition-shadow duration-200 hover:shadow-md text-sm text-slate-600">
                  No marketplace orders have been recorded for your products yet.
                </p>
              )}
            </section>
            <section className="mt-10">
              <h2 className="text-xl font-bold">Quote requests</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Customer names, email addresses and phone numbers are not
                exposed in this supplier view.
              </p>

              {data.requests.length ? (
                <div className="mt-4 space-y-4">
                  {data.requests.map((request) => {
                    const product = data.products.find(
                      (item) => item.id === request.product_id,
                    );

                    return (
                      <article
                        key={request.id}
                        className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-200/50 transition-shadow duration-200 hover:shadow-md"
                      >
                        <div className="flex flex-wrap justify-between gap-3">
                          <h3 className="font-bold">
                            {product?.name ?? "Product enquiry"}
                          </h3>
                          <span className="text-sm capitalize text-slate-600">
                            {request.request_status}
                          </span>
                        </div>
                        {request.organization_name ? (
                          <p className="mt-3 text-sm text-slate-700">
                            Organisation: {request.organization_name}
                          </p>
                        ) : null}
                        {request.quantity !== null ? (
                          <p className="mt-2 text-sm text-slate-700">
                            Quantity: {request.quantity}{" "}
                            {request.quantity_unit ?? ""}
                          </p>
                        ) : null}
                        {request.delivery_location ? (
                          <p className="mt-2 text-sm text-slate-700">
                            Delivery location: {request.delivery_location}
                          </p>
                        ) : null}
                        {request.customer_message ? (
                          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                            {request.customer_message}
                          </p>
                        ) : null}
                        <p className="mt-3 text-xs text-slate-500">
                          Received{" "}
                          {new Date(request.created_at).toLocaleDateString()}
                        </p>

                        {product?.price_type === "quote_only" &&
                        data.profile?.verification_status === "approved" &&
                        ["new", "viewed"].includes(request.request_status) ? (
                          <form
                            className="mt-5 space-y-4 border-t border-slate-200 pt-5"
                            onSubmit={(event) =>
                              void submitSupplierQuote(event, request.id)
                            }
                          >
                            <h4 className="font-semibold">Submit quotation</h4>
                            <p className="text-sm leading-6 text-slate-600">
                              Enter the price per unit in NGN. The marketplace
                              will calculate the total using the requested quantity.
                            </p>

                            <div>
                              <label
                                htmlFor={`quote-unit-price-${request.id}`}
                                className="mb-1 block text-sm font-medium"
                              >
                                Unit price (NGN)
                              </label>
                              <input
                                id={`quote-unit-price-${request.id}`}
                                name="unitPrice"
                                type="number"
                                min="0.01"
                                max="999999999999"
                                step="0.01"
                                required
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                placeholder="e.g. 189000"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`quote-lead-${request.id}`}
                                className="mb-1 block text-sm font-medium"
                              >
                                Estimated lead time
                              </label>
                              <input
                                id={`quote-lead-${request.id}`}
                                name="estimatedLeadTime"
                                type="text"
                                maxLength={200}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                placeholder="e.g. 7–10 working days"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`quote-expiry-${request.id}`}
                                className="mb-1 block text-sm font-medium"
                              >
                                Quotation valid until (optional)
                              </label>
                              <input
                                id={`quote-expiry-${request.id}`}
                                name="quoteValidUntil"
                                type="date"
                                min={new Date().toISOString().slice(0, 10)}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`quote-message-${request.id}`}
                                className="mb-1 block text-sm font-medium"
                              >
                                Quotation details and terms
                              </label>
                              <textarea
                                id={`quote-message-${request.id}`}
                                name="supplierMessage"
                                required
                                minLength={1}
                                maxLength={5000}
                                rows={4}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                placeholder="Describe what is included, delivery terms, warranty, and any exclusions."
                              />
                            </div>

                            {quoteErrors[request.id] ? (
                              <p className="text-sm text-red-700" role="alert">
                                {quoteErrors[request.id]}
                              </p>
                            ) : null}

                            {quoteMessages[request.id] ? (
                              <p className="text-sm text-green-700" role="status">
                                {quoteMessages[request.id]}
                              </p>
                            ) : null}

                            <button
                              type="submit"
                              disabled={quoteSubmittingId === request.id}
                              className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {quoteSubmittingId === request.id
                                ? "Submitting quotation..."
                                : "Submit quotation"}
                            </button>
                          </form>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-200/50 transition-shadow duration-200 hover:shadow-md text-sm text-slate-600">
                  No eligible quote requests are available for your products.
                </p>
              )}
            </section>

            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="mt-8 border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:border-blue-600"
            >
              Refresh dashboard
            </button>
          </>
        ) : null}
      </div>
    </main>
  );
}
