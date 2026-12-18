"use client";

import { useState } from "react";

type SubmissionStatus = "idle" | "submitting" | "success" | "error";

export default function ManufacturerPartnershipForm() {
  const [company, setCompany] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [productCategories, setProductCategories] = useState("");
  const [companyProfile, setCompanyProfile] = useState("");
  const [additionalInformation, setAdditionalInformation] = useState("");

  const [status, setStatus] = useState<SubmissionStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [reference, setReference] = useState("");

  async function submitApplication(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (status === "submitting") return;

    const message = [
      "MANUFACTURER PARTNERSHIP APPLICATION",
      "",
      `Country of registration: ${country.trim()}`,
      `Company website: ${companyWebsite.trim() || "Not provided"}`,
      "",
      "PRODUCT CATEGORIES",
      productCategories.trim(),
      "",
      "COMPANY AND PRODUCT PROFILE",
      companyProfile.trim(),
      "",
      "ADDITIONAL PARTNERSHIP INFORMATION",
      additionalInformation.trim() || "Not provided",
    ].join("\n");

    if (message.length > 5000) {
      setErrorMessage(
        "Your application is too long. Please shorten the product categories or company profile and try again.",
      );
      setStatus("error");
      return;
    }

    setStatus("submitting");
    setErrorMessage("");
    setReference("");

    try {
      const response = await fetch("/api/contact-enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactName.trim(),
          company: company.trim(),
          phone: phone.trim(),
          email: email.trim(),
          service: "Manufacturer Partnership",
          message,
          website: "",
        }),
      });

      const result: {
        success?: boolean;
        reference?: string;
        error?: string;
      } = await response.json().catch(() => ({}));

      if (!response.ok || !result.success || !result.reference) {
        throw new Error(
          result.error || "We could not submit your application. Please try again.",
        );
      }

      setReference(result.reference);
      setStatus("success");

      setCompany("");
      setContactName("");
      setEmail("");
      setPhone("");
      setCountry("");
      setCompanyWebsite("");
      setProductCategories("");
      setCompanyProfile("");
      setAdditionalInformation("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "A connection error occurred. Please try again.",
      );
      setStatus("error");
    }
  }

  const inputClass =
    "w-full border border-slate-300 bg-white px-4 py-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-600";

  const labelClass =
    "mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600";

  return (
    <section
      id="manufacturer-enquiry"
      className="scroll-mt-24 border-t border-slate-200 bg-white px-5 py-16 sm:px-8 sm:py-20"
    >
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">
            Manufacturer application
          </p>

          <h2 className="mt-4 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Start Your Manufacturer Partnership Application
          </h2>

          <p className="mt-5 leading-7 text-slate-600">
            Introduce your company, brand and product portfolio to Samiz Tech.
            Provide accurate business details and a clear overview of the
            products you manufacture. Our team will assess your submission
            and contact you about eligibility, verification requirements,
            partnership scope and next steps.
          </p>

          <div className="mt-8 border-l-4 border-blue-600 bg-slate-50 p-5">
            <p className="font-semibold text-slate-900">
              Apply first. Agree on terms. Pay securely.
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              There is no application payment. The standard one-time
              manufacturer onboarding fee is ₦250,000, separate from the
              5% commission on successfully completed marketplace sales.
              After your application is reviewed and the partnership scope
              and terms are agreed, a secure Paystack payment request will
              be sent to your registered email. Payment is verified
              automatically by our system.
            </p>
          </div>
        </div>

        <div className="border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <form
            onSubmit={submitApplication}
            className="space-y-6"
            aria-busy={status === "submitting"}
          >
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="absolute left-[-10000px] h-px w-px overflow-hidden"
            />

            <div>
              <label htmlFor="manufacturer-company" className={labelClass}>
                Registered company / manufacturer name *
              </label>
              <input
                id="manufacturer-company"
                required
                maxLength={160}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className={inputClass}
                placeholder="Registered business or manufacturer name"
              />
            </div>

            <div>
              <label htmlFor="manufacturer-contact" className={labelClass}>
                Contact person's full name *
              </label>
              <input
                id="manufacturer-contact"
                required
                maxLength={120}
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className={inputClass}
                placeholder="Full name"
              />
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="manufacturer-email" className={labelClass}>
                  Business email *
                </label>
                <input
                  id="manufacturer-email"
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  placeholder="name@company.com"
                />
              </div>

              <div>
                <label htmlFor="manufacturer-phone" className={labelClass}>
                  Phone / WhatsApp *
                </label>
                <input
                  id="manufacturer-phone"
                  type="tel"
                  required
                  minLength={7}
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputClass}
                  placeholder="+234..."
                />
              </div>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="manufacturer-country" className={labelClass}>
                  Country of registration *
                </label>
                <input
                  id="manufacturer-country"
                  required
                  maxLength={100}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. China, India, Nigeria"
                />
              </div>

              <div>
                <label htmlFor="manufacturer-website" className={labelClass}>
                  Company website
                </label>
                <input
                  id="manufacturer-website"
                  type="url"
                  maxLength={300}
                  value={companyWebsite}
                  onChange={(e) => setCompanyWebsite(e.target.value)}
                  className={inputClass}
                  placeholder="https://www.company.com"
                />
              </div>
            </div>

            <div>
              <label htmlFor="manufacturer-categories" className={labelClass}>
                Product categories *
              </label>
              <textarea
                id="manufacturer-categories"
                required
                rows={3}
                maxLength={1200}
                value={productCategories}
                onChange={(e) => setProductCategories(e.target.value)}
                className={inputClass}
                placeholder="List your product categories, for example: power cables, transformers, solar modules, inverters, energy storage systems, switchgear."
              />
            </div>

            <div>
              <label htmlFor="manufacturer-profile" className={labelClass}>
                Company and product profile *
              </label>
              <textarea
                id="manufacturer-profile"
                required
                rows={6}
                maxLength={2500}
                value={companyProfile}
                onChange={(e) => setCompanyProfile(e.target.value)}
                className={inputClass}
                placeholder="Tell us about your company, manufacturing capabilities, brands, certifications, product specifications and markets served."
              />
            </div>

            <div>
              <label htmlFor="manufacturer-additional" className={labelClass}>
                Additional partnership information
              </label>
              <textarea
                id="manufacturer-additional"
                rows={4}
                maxLength={1000}
                value={additionalInformation}
                onChange={(e) => setAdditionalInformation(e.target.value)}
                className={inputClass}
                placeholder="Any additional information, partnership objectives or questions for Samiz Tech."
              />
            </div>

            <button
              type="submit"
              disabled={status === "submitting"}
              className="w-full bg-blue-700 px-7 py-4 text-sm font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {status === "submitting"
                ? "Submitting Application..."
                : "Submit Manufacturer Application"}
            </button>

            {status === "error" && (
              <p role="alert" className="text-sm leading-6 text-red-700">
                {errorMessage}
              </p>
            )}

            {status === "success" && (
              <div
                role="status"
                aria-live="polite"
                className="space-y-3 border border-green-200 bg-green-50 p-5"
              >
                <p className="font-semibold text-green-900">
                  Your manufacturer application has been received.
                </p>
                <p className="text-sm text-green-900">
                  Application reference:{" "}
                  <span className="break-all font-bold">{reference}</span>
                </p>
                <p className="text-sm leading-6 text-green-800">
                  Our team will review your company and product information
                  and contact you using the details provided to discuss the
                  next steps.
                </p>
              </div>
            )}

            <p className="text-xs leading-5 text-slate-500">
              Your information will be submitted securely to Samiz Tech for
              partnership review. No payment is collected through this form.
            </p>
          </form>
        </div>
      </div>
    </section>
  );
}
