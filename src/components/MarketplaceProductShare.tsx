"use client";

import { useState } from "react";

type Props = {
  productName: string;
  slug: string;
  priceLabel?: string;
  compact?: boolean;
};

export default function MarketplaceProductShare({
  productName,
  slug,
  priceLabel,
  compact = false,
}: Props) {
  const [status, setStatus] = useState("");

  const productUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/marketplace/products/${encodeURIComponent(slug)}`
      : `https://www.samiztech.com.ng/marketplace/products/${encodeURIComponent(slug)}`;

  const message = [
    `Check out ${productName} on Samiz Tech Marketplace.`,
    priceLabel ? `Listed price: ${priceLabel}` : "Price: On request",
    productUrl,
  ].join("\n");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(productUrl);
      setStatus("Product link copied.");
    } catch {
      setStatus("Copy failed. Please try WhatsApp or Share.");
    }
  }

  async function shareProduct() {
    if (!navigator.share) {
      setStatus("Native sharing is not supported in this browser. Use WhatsApp or Copy link.");
      return;
    }

    try {
      await navigator.share({
        title: `${productName} | Samiz Tech Marketplace`,
        text: message,
        url: productUrl,
      });
      setStatus("");
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") {
        setStatus("Sharing was unsuccessful. Please try again.");
      }
    }
  }

  const iconButtonClass =
    "inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 transition hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-slate-700 hover:text-blue-700 dark:hover:text-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2";

  return (
    <div className={compact ? "mt-3" : "mt-6 border-t border-slate-200 dark:border-slate-700 pt-5"}>
      {!compact && (
        <p className="mb-3 text-sm font-semibold text-slate-950 dark:text-white">
          Share this product
        </p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={copyLink}
          className={iconButtonClass}
          aria-label="Copy product link"
          title="Copy link"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
          </svg>
        </button>

        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={iconButtonClass}
          aria-label="Share product on WhatsApp"
          title="WhatsApp"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <path d="M20 11.5a8.5 8.5 0 0 1-12.6 7.4L4 20l1.1-3.3A8.5 8.5 0 1 1 20 11.5Z" />
            <path d="M9 8.5c.3-.5.6-.5.9-.5.2 0 .4 0 .5.4l.7 1.6c.1.3.1.5-.1.7l-.6.7c.7 1.3 1.5 2.1 2.8 2.8l.7-.6c.2-.2.4-.2.7-.1l1.6.7c.3.1.4.3.4.5 0 .3 0 .6-.5.9-.5.4-1.2.5-1.9.3-2.4-.7-4.8-3.1-5.5-5.5-.2-.7-.1-1.4.3-1.9Z" />
          </svg>
        </a>

        <button
          type="button"
          onClick={shareProduct}
          className={iconButtonClass}
          aria-label="Share product"
          title="Share"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4" />
          </svg>
        </button>
      </div>

      {status ? (
        <p role="status" aria-live="polite" className="mt-2 text-xs text-slate-600 dark:text-slate-400">
          {status}
        </p>
      ) : null}
    </div>
  );
}