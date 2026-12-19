import type { Metadata } from "next";
import Image from "next/image";
import ManufacturerPartnershipForm from "./manufacturer-partnership-form";

export const metadata: Metadata = {
  title: "Manufacturer Partnership | Samiz Tech Marketplace",
  description:
    "Apply to join the Samiz Tech Manufacturer Partnership Programme and introduce your electrical, solar, power and energy technology products to the Nigerian market.",
};

export default function ManufacturerPartnershipPage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <section className="bg-slate-950 text-white">
        <div className="relative aspect-video w-full overflow-hidden bg-slate-100">
          <Image
            src="/images/manufacturer-partnership-hero.jpg"
            alt="Samiz Tech manufacturer partnership in electrical engineering and energy technology"
            fill
            priority
            sizes="100vw"
            className="object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent via-slate-950/60 to-slate-950 sm:h-40"
          />
        </div>

        <div className="px-5 py-14 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-6xl">
            <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-blue-300">
              Samiz Tech Marketplace
            </p>

            <h1 className="max-w-4xl text-4xl font-bold leading-tight sm:text-5xl">
              Take Your Brand Closer to the Nigerian Market
            </h1>

            <p className="mt-6 max-w-3xl text-lg leading-8 text-slate-100">
              Samiz Tech works with manufacturers and established brands
              across electrical engineering, cable solutions, solar
              technology, power distribution and energy storage. Through our
              marketplace, we help position approved brands and their products
              before Nigerian customers, electrical contractors, distributors
              and project buyers.
            </p>

            <div className="mt-9 flex flex-wrap gap-4">
              <a
                href="#manufacturer-enquiry"
                className="inline-flex items-center justify-center bg-blue-600 px-6 py-3 font-semibold text-white transition hover:bg-blue-500"
              >
                Apply for Manufacturer Partnership
              </a>

              <a
                href="/marketplace"
                className="inline-flex items-center justify-center border border-white/50 px-6 py-3 font-semibold text-white transition hover:bg-white/10"
              >
                Explore Marketplace
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="text-2xl font-bold">
            Manufacturer Partnership &amp; Market Entry Programme
          </h2>

          <p className="mt-4 leading-7 text-slate-600">
            Our manufacturer partnership programme provides a structured
            route for eligible manufacturers and established brands seeking
            to establish or strengthen their product presence in Nigeria.
            We work with each prospective partner to understand its business,
            product range and commercial objectives before agreeing on an
            onboarding scope.
          </p>

          <h3 className="mt-9 text-xl font-semibold">
            What the onboarding programme covers
          </h3>

          <ul className="mt-4 space-y-3 text-slate-700">
            <li>
              <strong>Business and brand review:</strong> Review of the
              manufacturer&apos;s company information, brand and product
              portfolio.
            </li>
            <li>
              <strong>Manufacturer profile:</strong> Setup of an approved
              manufacturer or brand profile on the Samiz Tech Marketplace.
            </li>
            <li>
              <strong>Product catalogue:</strong> Initial product information,
              categories, specifications and catalogue listing configuration.
            </li>
            <li>
              <strong>Marketplace access:</strong> Product enquiry visibility
              and access to prospective Nigerian customers and project buyers.
            </li>
            <li>
              <strong>Launch support:</strong> Initial brand visibility and
              marketplace launch support within the scope agreed by both
              parties.
            </li>
          </ul>

          <h3 className="mt-9 text-xl font-semibold">
            How the partnership process works
          </h3>

          <ol className="mt-4 list-inside list-decimal space-y-3 text-slate-700">
            <li>
              <strong>Submit your application.</strong> Provide your company
              details, product categories and business profile through the
              application form. No payment is required at this stage.
            </li>
            <li>
              <strong>Application review.</strong> Samiz Tech reviews the
              information submitted and may request additional company,
              product or verification documents.
            </li>
            <li>
              <strong>Agree on the partnership.</strong> Both parties discuss
              and confirm the onboarding scope, deliverables, fee and
              applicable commercial terms before payment is requested.
            </li>
            <li>
              <strong>Pay securely through Paystack.</strong> Once the
              agreement is confirmed, Samiz Tech issues a payment request
              with a secure Paystack checkout link sent to the manufacturer&apos;s
              registered email address. Payment is processed online through
              Paystack.
            </li>
            <li>
              <strong>Automatic payment verification and onboarding.</strong>
              Samiz Tech&apos;s system verifies the transaction directly with
              Paystack using its unique payment reference. Following
              successful verification, the agreed onboarding work proceeds,
              subject to the required company and product information.
            </li>
          </ol>

          <div className="mt-9 border-l-4 border-blue-600 bg-blue-50 p-5">
            <h3 className="font-semibold text-slate-900">
              Payment security and confirmation
            </h3>
            <p className="mt-2 leading-7 text-slate-700">
              Applications do not trigger an automatic charge. Payment is
              requested only after the partnership scope and terms have been
              agreed. Transactions are processed through Paystack and
              independently verified by the Samiz Tech system. A payment
              screenshot or transfer notification is not a substitute for
              successful transaction verification.
            </p>
          </div>
        </div>

        <aside className="h-fit border border-slate-200 bg-white p-7 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">
            Standard Commercial Terms
          </p>

          <div className="mt-5">
            <p className="text-sm text-slate-500">
              One-time manufacturer onboarding fee
            </p>
            <p className="mt-1 text-3xl font-bold">&#8358;250,000</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Payable after the onboarding scope and applicable terms have
              been reviewed and agreed by both parties.
            </p>
          </div>

          <div className="my-6 border-t border-slate-200" />

          <div>
            <p className="text-sm text-slate-500">
              Marketplace sales commission
            </p>
            <p className="mt-1 text-3xl font-bold">5%</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Applied to successfully completed marketplace sales.
            </p>
          </div>

          <div className="my-6 border-t border-slate-200" />

          <p className="text-sm leading-6 text-slate-600">
            The one-time onboarding fee is separate from the 5% marketplace
            sales commission. The onboarding fee, scope and applicable terms
            will be discussed and agreed before a payment request is issued.
            Existing manufacturer partnership agreements remain subject to
            their already agreed terms.
          </p>

          <a
            href="#manufacturer-enquiry"
            className="mt-7 flex w-full items-center justify-center bg-blue-600 px-5 py-3 text-center font-semibold text-white transition hover:bg-blue-500"
          >
            Apply for Manufacturer Partnership
          </a>
        </aside>
      </section>

      <ManufacturerPartnershipForm />

      <section className="border-t border-slate-200 bg-white px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-2xl font-bold">
            Who should apply?
          </h2>

          <p className="mt-4 max-w-4xl leading-7 text-slate-600">
            This programme is intended for manufacturers and established
            brands seeking a structured marketplace partnership in Nigeria.
            Distributors, resellers, contractors and individuals who simply
            want to list or source products should use the standard supplier
            registration or relevant marketplace process instead. The
            manufacturer partnership onboarding fee does not automatically
            apply to ordinary supplier registration.
          </p>

          <p className="mt-5 text-sm leading-6 text-slate-500">
            All applications and proposed products are subject to review.
            Product enquiries, availability, specifications, pricing and
            delivery arrangements are confirmed individually. Marketplace
            participation does not guarantee sales, customer demand or a
            particular level of commercial performance.
          </p>
        </div>
      </section>
    </main>
  );
}