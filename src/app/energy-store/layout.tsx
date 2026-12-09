import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    absolute: "Facility Management Services in Nigeria | Samiz EnergyCare",
  },
  description:
    "Samiz EnergyCare provides technical facility management, electrical infrastructure maintenance, solar and battery servicing, inverter and backup power maintenance for commercial buildings, estates and industrial facilities in Nigeria.",
  alternates: {
    canonical: "/energy-store",
  },
  openGraph: {
    type: "website",
    title: "Facility Management Services in Nigeria | Samiz EnergyCare",
    description:
      "Engineering-led technical facility management, electrical maintenance, solar and backup power servicing for commercial properties, estates and industrial facilities in Nigeria.",
    url: "https://www.samiztech.com.ng/energy-store",
    siteName: "Samiz Tech Engineering Ltd",
    images: [
      {
        url: "/images/samiz-energycare-hero.jpg",
        alt: "Samiz EnergyCare technical facility management services",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Facility Management Services in Nigeria | Samiz EnergyCare",
    description:
      "Technical facility management, electrical infrastructure maintenance and energy systems servicing by Samiz Tech Engineering Ltd.",
    images: ["/images/samiz-energycare-hero.jpg"],
  },
};

export default function EnergyCareLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
