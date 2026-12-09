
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

const oukamuSeo: Record<
  string,
  {
    title: string;
    description: string;
    keywords: string[];
  }
> = {
  "OKJX-240": {
    title: "OUKAMU OKJX-240 Straight-Through Cable Joint Nigeria",
    description:
      "Source the OUKAMU OKJX-240 straight-through cable joint in Nigeria. For 0.6/1kV cables, with a listed 70–240 mm² range. Request specifications and a supply quotation from Samiz Tech.",
    keywords: [
      "OUKAMU OKJX-240 Nigeria",
      "OKJX-240 cable joint",
      "straight-through cable joint Nigeria",
      "0.6/1kV cable joint",
      "70-240 mm2 cable joint",
      "cable joint supplier Nigeria",
    ],
  },
  "D-JFZ-300/50": {
    title: "OUKAMU D-JFZ-300/50 Cable Splitter Nigeria",
    description:
      "Source the OUKAMU D-JFZ-300/50 single-core cable splitter in Nigeria. Listed for 240–300 mm² main cables and 6–50 mm² branch cables. Request project pricing and supply details.",
    keywords: [
      "OUKAMU D-JFZ-300/50 Nigeria",
      "D-JFZ-300/50 cable splitter",
      "single-core cable splitter Nigeria",
      "240-300 mm2 main cable splitter",
      "6-50 mm2 branch cable",
      "cable splitter supplier Nigeria",
    ],
  },
  "FH-YFQ-70/16": {
    title: "OUKAMU FH-YFQ-70/16 Fire-Resistant Cable Joint",
    description:
      "Enquire about the OUKAMU FH-YFQ-70/16 fire-resistant cable branch joint in Nigeria. A 0.6/1kV product listed with an integrated T-connector. Request specifications and a quotation.",
    keywords: [
      "OUKAMU FH-YFQ-70/16",
      "FH-YFQ-70/16 Nigeria",
      "fire-resistant cable joint Nigeria",
      "fire-resistant cable branch joint",
      "0.6/1kV cable branch joint",
      "OUKAMU cable products Nigeria",
    ],
  },
  "ZR-YFQ-95/35": {
    title: "OUKAMU ZR-YFQ-95/35 Flame-Retardant Cable Joint",
    description:
      "Enquire about the OUKAMU ZR-YFQ-95/35 flame-retardant low-voltage cable branch joint in Nigeria. Contact Samiz Tech for model-specific specifications, pricing and project supply.",
    keywords: [
      "OUKAMU ZR-YFQ-95/35",
      "ZR-YFQ-95/35 Nigeria",
      "flame-retardant cable joint Nigeria",
      "low-voltage cable branch joint",
      "0.6/1kV cable branch joint",
      "industrial cable accessories Nigeria",
    ],
  },
  "T-GJFZ-50/35": {
    title: "OUKAMU T-GJFZ-50/35 Underground Waterproof Cable Joint",
    description:
      "Enquire about the OUKAMU T-GJFZ-50/35 underground waterproof cable branch joint in Nigeria. Request the manufacturer datasheet, confirmed cable compatibility, pricing and project supply details.",
    keywords: [
      "OUKAMU T-GJFZ-50/35",
      "T-GJFZ-50/35 Nigeria",
      "underground waterproof cable joint",
      "waterproof cable branch joint Nigeria",
      "underground cable accessories Nigeria",
      "OUKAMU cable joint supplier Nigeria",
    ],
  },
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

  const modelNumber = product.model_number?.trim().toUpperCase() ?? "";

  const isOukamu =
    product.brand?.trim().toUpperCase() === "OUKAMU";

  const specificSeo = isOukamu
    ? oukamuSeo[modelNumber]
    : undefined;

  const sourceDescription = product.description
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const productDetails = [
    product.brand ? `Brand: ${product.brand}.` : "",
    product.model_number ? `Model: ${product.model_number}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const description = specificSeo?.description ??
    [
      `${product.name} in ${category}.`,
      productDetails,
      sourceDescription,
      "Request product specifications, pricing and supply information from Samiz Tech Engineering Ltd in Nigeria.",
    ]
      .filter(Boolean)
      .join(" ")
      .slice(0, 300);

  const canonical = `${siteUrl}/marketplace/products/${product.slug}`;

  const image = product.image_urls?.find(
    (url) => typeof url === "string" && /^https?:\/\//i.test(url),
  );

  const title =
    specificSeo?.title ??
    `${product.name} | Samiz Tech Marketplace`;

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
    "electrical contractors Nigeria",
    "electrical EPC companies Nigeria",
    "industrial facilities Nigeria",
    "real estate developers Nigeria",
    "building contractors Nigeria",
    "MEP contractors Nigeria",
    "electrical wholesalers Nigeria",
    "Samiz Tech Engineering Ltd",
    supplierName ?? "",
    ...(specificSeo?.keywords ?? []),
  ].filter(Boolean);

  return {
    title,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      type: "website",
      url: canonical,
      siteName: "Samiz Tech Engineering Ltd",
      locale: "en_NG",
      title,
      description,
      ...(image
        ? {
            images: [
              {
                url: image,
                alt: product.name,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    robots: {
      index: true,
      follow: true,
    },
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

    if (/^[-•]\s+/.test(line)) {
      bullets.push(line.replace(/^[-•]\s+/, ""));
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

        <span className="mx-2" aria-hidden="true">
          /
        </span>

        <span
          aria-current="page"
          className="text-slate-900 dark:text-slate-100"
        >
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
              ...(product.brand
                ? {
                    brand: {
                      "@type": "Brand",
                      name: product.brand,
                    },
                  }
                : {}),
              ...(product.model_number
                ? { model: product.model_number }
                : {}),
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
