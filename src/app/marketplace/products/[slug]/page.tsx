import type { Metadata } from "next";
import type { ReactNode } from "react";
import MarketplaceProductGallery from "@/components/MarketplaceProductGallery";
import Link from "next/link";
import MarketplaceProductShare from "@/components/MarketplaceProductShare";
import MarketplaceProductQuoteForm from "@/components/MarketplaceProductQuoteForm";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const siteUrl = "https://www.samiztech.com.ng";

type PublicProduct = {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  brand: string | null;
  model_number: string | null;
  image_urls: string[] | null;
  price_type: "quote_only" | "indicative";
  indicative_price: number | null;
  currency: string;
  is_available: boolean;
  supplier_id: string;
};

async function getPublicProduct(slug: string) {
  const { data: product, error } = await supabaseServer
    .from("marketplace_products")
    .select(
      "id, name, slug, category, description, brand, model_number, image_urls, price_type, indicative_price, currency, is_available, supplier_id",
    )
    .eq("slug", slug)
    .eq("product_status", "approved")
    .eq("is_listed", true)
    .maybeSingle();

  if (error || !product) {
    return null;
  }

  const { data: supplier, error: supplierError } =
    await supabaseServer
      .from("marketplace_supplier_profiles")
      .select("id, business_name")
      .eq("id", product.supplier_id)
      .eq("verification_status", "approved")
      .maybeSingle();

  if (supplierError || !supplier) {
    return null;
  }

  return {
    product: product as PublicProduct,
    supplierName: supplier.business_name as string | null,
  };
}

function formatCategory(category: string) {
  return category
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatPrice(product: PublicProduct) {
  if (
    product.price_type !== "indicative" ||
    product.indicative_price == null ||
    !Number.isFinite(product.indicative_price) ||
    product.indicative_price <= 0
  ) {
    return "Price on request";
  }

  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: product.currency || "NGN",
      maximumFractionDigits: 2,
    }).format(product.indicative_price);
  } catch {
    return "Price on request";
  }
}

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const listing = await getPublicProduct(slug);

  if (!listing) {
    return {
      title: "Product Not Found | Samiz Tech Marketplace",
      robots: { index: false, follow: false },
    };
  }

  const { product, supplierName } = listing;
  const category = formatCategory(product.category);
  const productDetails = [
    product.brand ? `Brand: ${product.brand}.` : "",
    product.model_number ? `Model: ${product.model_number}.` : "",
  ].filter(Boolean).join(" ");

  const sourceDescription = product.description
    .replace(/\s+/g, " ")
    .trim();

  const description = [
    `${product.name} in ${category}.`,
    productDetails,
    sourceDescription,
    "Request product specifications, pricing and supply information from Samiz Tech Marketplace in Nigeria.",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 300);

  const canonical = `${siteUrl}/marketplace/products/${product.slug}`;
  const image = product.image_urls?.find(
    (url) => typeof url === "string" && /^https?:\/\//i.test(url),
  );

  const title = `${product.name} | Samiz Tech Marketplace`;
  const keywords = [
    product.name,
    product.brand ?? "",
    product.model_number ?? "",
    category,
    `${category} Nigeria`,
    `${product.name} supplier Nigeria`,
    `${product.name} price Nigeria`,
    "industrial equipment procurement Nigeria",
    "electrical equipment suppliers Nigeria",
    "Samiz Tech Marketplace",
    supplierName ?? "",
  ].filter(Boolean);

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      url: canonical,
      siteName: "Samiz Tech Engineering Ltd.",
      locale: "en_NG",
      title,
      description,
      ...(image ? { images: [{ url: image, alt: product.name }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    robots: { index: true, follow: true },
    keywords,
  };
}


function renderInlineMarkdown(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function ProductDescription({
  description,
}: {
  description: string;
}) {
  const lines = description.split(/\r?\n/);
  const elements: ReactNode[] = [];
  let bullets: string[] = [];

  const flushBullets = () => {
    if (bullets.length === 0) return;

    elements.push(
      <ul
        key={`list-${elements.length}`}
        className="my-3 list-disc space-y-2 pl-6 text-sm leading-7 text-slate-900 dark:text-slate-100"
      >
        {bullets.map((item, index) => (
          <li key={index}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>
    );

    bullets = [];
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();

    if (!line) {
      flushBullets();
      return;
    }

    const heading = line.match(/^\*\*(.+?):\*\*$/);

    if (heading) {
      flushBullets();
      elements.push(
        <h3
          key={`heading-${elements.length}`}
          className="mt-6 text-base font-bold text-slate-950 dark:text-white"
        >
          {heading[1]}
        </h3>
      );
      return;
    }

    if (/^[-ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢]\s+/.test(line)) {
      bullets.push(line.replace(/^[-ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢]\s+/, ""));
      return;
    }

    flushBullets();

    elements.push(
      <p
        key={`paragraph-${elements.length}`}
        className="my-3 text-sm leading-7 text-slate-900 dark:text-slate-100"
      >
        {renderInlineMarkdown(line)}
      </p>
    );
  });

  flushBullets();

  return <div className="mt-3">{elements}</div>;
}
export default async function MarketplaceProductPage({
  params,
}: PageProps) {
  const { slug } = await params;
  const listing = await getPublicProduct(slug);

  if (!listing) {
    notFound();
  }

  const { product, supplierName } = listing;
  const image = product.image_urls?.find(
    (url) => typeof url === "string" && /^https?:\/\//i.test(url),
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <nav
        aria-label="Breadcrumb"
        className="mb-8 text-sm text-slate-700 dark:text-slate-300"
      >
        <Link
          href="/marketplace"
          className="hover:text-blue-800 dark:hover:text-blue-200 hover:underline"
        >
          Marketplace
        </Link>
        <span className="mx-2" aria-hidden="true">/</span>
        <span aria-current="page" className="text-slate-900 dark:text-slate-100">
          {product.name}
        </span>
      </nav>

      <article className="grid gap-8 md:grid-cols-2 md:gap-12">
        <div className="relative min-h-72 overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 md:min-h-96">
          <MarketplaceProductGallery
            images={product.image_urls ?? []}
            alt={product.name}
            sizes="(max-width: 768px) 100vw, 50vw"
            priority
          />
        </div>

        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
            {formatCategory(product.category)}
          </p>

          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
            {product.name}
          </h1>

          <MarketplaceProductShare
            productName={product.name}
            slug={product.slug}
            priceLabel={formatPrice(product)}
          />

          {supplierName ? (
            <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">
              Listed by{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {supplierName}
              </span>
            </p>
          ) : null}

          {product.brand || product.model_number ? (
            <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">
              {[
                product.brand ? `Brand: ${product.brand}` : null,
                product.model_number
                  ? `Model: ${product.model_number}`
                  : null,
              ]
                .filter(Boolean)
                .join(" | ")}
            </p>
          ) : null}

          <p className="mt-6 text-2xl font-bold text-slate-950 dark:text-white">
            {formatPrice(product)}
          </p>

          <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
            {product.is_available
              ? "Confirm final specifications and availability with the supplier."
              : "Currently marked as unavailable. Contact Samiz Tech to enquire about alternatives."}
          </p>

          <div className="mt-8 border-t border-slate-200 dark:border-slate-700 pt-6">
            <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
              Product description
            </h2>
            <ProductDescription description={product.description} />
          </div>

          {product.price_type === "quote_only" && product.is_available ? (
            <div className="mt-8">
              <MarketplaceProductQuoteForm
                productId={product.id}
                productName={product.name}
                supplierName={supplierName}
              />
            </div>
          ) : (
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/marketplace"
                className="inline-flex items-center justify-center bg-blue-700 px-5 py-3 text-center text-sm font-semibold text-slate-950 dark:text-white hover:bg-blue-800"
              >
                {product.is_available
                  ? "Continue to marketplace to buy"
                  : "Browse marketplace for alternatives"}
              </Link>
              <Link
                href="/marketplace/how-it-works"
                className="inline-flex items-center justify-center border border-slate-300 dark:border-slate-600 px-5 py-3 text-center text-sm font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                How it works
              </Link>
            </div>
          )}
        </div>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Product",
              name: product.name,
              description: product.description,
              category: formatCategory(product.category),
              ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
              ...(product.model_number ? { model: product.model_number } : {}),
              ...(image ? { image: [image] } : {}),
              ...(product.price_type === "indicative" &&
              typeof product.indicative_price === "number" &&
              Number.isFinite(product.indicative_price) &&
              product.indicative_price > 0
                ? {
                    offers: {
                      "@type": "Offer",
                      price: product.indicative_price,
                      priceCurrency: product.currency || "NGN",
                      availability: product.is_available
                        ? "https://schema.org/InStock"
                        : "https://schema.org/OutOfStock",
                      url: `${siteUrl}/marketplace/products/${product.slug}`,
                    },
                  }
                : {}),
            }).replace(/</g, "\\u003c"),
          }}
        />
      </article>
    </main>
  );
}
