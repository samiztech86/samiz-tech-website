"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

type VerificationResult = {
  success?: boolean;
  verified?: boolean;
  error?: string;
  message?: string;
  reference?: string;
  paymentRequestId?: string;
  paymentStatus?: string;
  transactionStatus?: string;
  paidAt?: string | null;
};

function CallbackContent() {
  const searchParams = useSearchParams();

  const reference =
    searchParams.get("reference")?.trim() ||
    searchParams.get("trxref")?.trim() ||
    "";

  const [result, setResult] = useState<VerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  const verifyPayment = useCallback(async () => {
    if (!reference) {
      setResult({
        verified: false,
        error: "No payment reference was supplied. Please check your payment link or contact Samiz support.",
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const response = await fetch(
        "/api/marketplace/manufacturer-partnership/verify",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ reference }),
        },
      );

      const data = await response.json() as VerificationResult;

      if (!response.ok) {
        setResult({
          ...data,
          verified: data.verified === true,
          error:
            data.error ||
            "We could not verify this payment. Please try again.",
        });
        return;
      }

      setResult(data);
    } catch {
      setResult({
        verified: false,
        reference,
        error:
          "We could not connect to the verification service. Your payment status has not been confirmed. Please retry.",
      });
    } finally {
      setLoading(false);
    }
  }, [reference]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void verifyPayment();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [verifyPayment, attempt]);

  const paymentConfirmed = result?.verified === true;

  const paymentPending =
    result?.verified === false &&
    result?.paymentStatus === "pending" &&
    !result?.error;

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-16">
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-9">
        <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">
          Samiz Tech Engineering Ltd
        </p>

        <h1 className="mt-3 text-2xl font-bold text-gray-900">
          Manufacturer onboarding payment
        </h1>

        {loading ? (
          <div className="mt-6" role="status" aria-live="polite">
            <p className="font-medium text-gray-900">
              Verifying your payment…
            </p>
            <p className="mt-2 text-sm text-gray-600">
              Please wait while we check the transaction directly with
              Paystack. Do not make another payment while verification is in
              progress.
            </p>
          </div>
        ) : paymentConfirmed ? (
          <div className="mt-6" aria-live="polite">
            <p className="font-semibold text-green-700">
              Payment confirmed
            </p>
            <p className="mt-2 text-gray-700">
              Your manufacturer onboarding payment has been verified.
              Samiz Tech will proceed with the agreed onboarding review.
            </p>
            <p className="mt-2 text-sm text-gray-600">
              Payment confirmation does not automatically approve your
              company, verify your business credentials, or publish your
              company profile or products.
            </p>
            {result?.paidAt ? (
              <p className="mt-3 text-sm text-gray-600">
                Payment date: {new Date(result.paidAt).toLocaleString()}
              </p>
            ) : null}
          </div>
        ) : paymentPending ? (
          <div className="mt-6" aria-live="polite">
            <p className="font-semibold text-amber-700">
              Payment not confirmed yet
            </p>
            <p className="mt-2 text-gray-700">
              Paystack has not reported a successful transaction yet.
              You can retry verification. Please do not make another payment
              while the transaction is being checked.
            </p>
          </div>
        ) : (
          <div className="mt-6" aria-live="polite">
            <p className="font-semibold text-red-700">
              Verification needs attention
            </p>
            <p className="mt-2 text-gray-700">
              {result?.error ||
                "We could not confirm the payment status. This does not by itself mean the payment failed."}
            </p>
          </div>
        )}

        {reference ? (
          <p className="mt-4 break-all text-sm text-gray-600">
            Payment reference: {reference}
          </p>
        ) : null}

        {!loading && !paymentConfirmed ? (
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="mt-6 rounded-lg bg-gray-900 px-5 py-3 font-medium text-white hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-offset-2"
          >
            Retry verification
          </button>
        ) : null}

        <div className="mt-8 space-y-4 border-t border-gray-200 pt-5">
          {paymentConfirmed ? (
            <div className="space-y-3">
              <p className="text-sm leading-6 text-gray-700">
                Continue by creating your supplier account. Use the same email
                address that received the payment request so Samiz Tech can
                match your registration with this payment during its review.
              </p>
              <a
                href="/marketplace/supplier/register"
                className="inline-flex rounded-lg bg-blue-700 px-5 py-3 font-medium text-white hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
              >
                Continue to Supplier Registration
              </a>
              <p className="text-sm text-gray-600">
                Your account and business will still undergo Samiz Tech's
                registration and verification process. Payment does not
                automatically approve your supplier profile or products.
              </p>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <a
              href="/marketplace"
              className="font-medium text-blue-700 underline underline-offset-4"
            >
              Return to Marketplace
            </a>
            <a
              href="/marketplace/manufacturer-partnership"
              className="font-medium text-blue-700 underline underline-offset-4"
            >
              Manufacturer partnership information
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function ManufacturerPaymentCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-2xl px-5 py-16">
          Loading payment details…
        </main>
      }
    >
      <CallbackContent />
    </Suspense>
  );
}