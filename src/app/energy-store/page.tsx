
"use client";

import { useEffect, useState, type FormEvent } from "react";

const WHATSAPP_NUMBER = "2348155721739";
const HERO_IMAGE = "/images/samiz-energycare-hero.jpg";

const serviceOptions = [
  "Energy Infrastructure Maintenance",
  "Technical Facility Management",
  "Solar PV and Battery Maintenance",
  "Inverter and Backup Power Maintenance",
  "Electrical Infrastructure Maintenance",
  "Energy Performance Assessment",
  "Preventive Maintenance Programme",
  "Full Facility Technical Assessment",
];

const facilityTypes = [
  "Commercial building",
  "Real estate development",
  "Residential estate",
  "Office / corporate facility",
  "Hotel / hospitality facility",
  "Hospital / healthcare facility",
  "School / educational institution",
  "Warehouse / industrial facility",
  "Retail / shopping facility",
  "Other",
];

const serviceAreas = [
  {
    number: "01",
    title: "Energy Infrastructure Maintenance",
    description:
      "Professional technical inspection and maintenance of the electrical and energy systems supporting your property and operations.",
    items: [
      "Solar PV system inspection and maintenance",
      "Hybrid and standalone inverter servicing",
      "Battery energy storage inspection",
      "Generator and backup power system maintenance",
      "Electrical distribution and protection systems",
      "Power infrastructure condition assessments",
    ],
  },
  {
    number: "02",
    title: "Technical Facility Management",
    description:
      "Structured technical oversight of your building's electrical infrastructure, energy assets and maintenance requirements.",
    items: [
      "Building electrical system inspections",
      "Electrical infrastructure maintenance planning",
      "Facility electrical asset registers",
      "Maintenance schedules and documentation",
      "Technical contractor coordination",
      "Fault diagnosis and corrective maintenance coordination",
    ],
  },
  {
    number: "03",
    title: "Energy Performance Management",
    description:
      "Technical reviews to help property owners and operators understand how their existing energy infrastructure performs.",
    items: [
      "Energy consumption assessments",
      "Energy system performance reviews",
      "Identification of energy inefficiencies",
      "Electrical load and usage assessments",
      "Energy optimisation recommendations",
      "Monitoring solutions where compatible infrastructure exists",
    ],
  },
  {
    number: "04",
    title: "Preventive & Corrective Maintenance",
    description:
      "A planned approach to identifying equipment issues, assessing infrastructure condition and recommending corrective action.",
    items: [
      "Scheduled technical inspections",
      "Equipment condition assessments",
      "Electrical fault investigation",
      "Maintenance reports and technical findings",
      "Repair and upgrade recommendations",
      "Follow-up maintenance coordination",
    ],
  },
];

const engagementOptions = [
  {
    number: "01",
    title: "EnergyCare Assessment",
    description:
      "A one-time technical assessment of your facility's existing electrical systems, energy infrastructure and backup power arrangements.",
    detail:
      "For property owners and operators who need to understand the condition of their existing infrastructure.",
    cta: "Request an assessment",
  },
  {
    number: "02",
    title: "EnergyCare Maintenance",
    description:
      "Scheduled preventive maintenance, equipment inspections and technical support under an agreed maintenance arrangement.",
    detail:
      "For facilities that need a more structured approach to maintaining their electrical and energy assets.",
    cta: "Discuss a maintenance plan",
  },
  {
    number: "03",
    title: "EnergyCare Facility Management",
    description:
      "Ongoing technical oversight, maintenance planning, asset documentation and coordination of electrical and energy infrastructure.",
    detail:
      "For organisations seeking ongoing technical management of their facility's energy and electrical systems.",
    cta: "Discuss facility management",
  },
];

const customerTypes = [
  "Real estate developers",
  "Commercial property owners",
  "Residential estate managers",
  "Facility management companies",
  "Corporate offices",
  "Hotels and hospitality businesses",
  "Hospitals and healthcare facilities",
  "Schools and educational institutions",
  "Warehouses and logistics facilities",
  "Industrial and manufacturing operators",
  "Retail and commercial centres",
  "Property management organisations",
];

const problems = [
  {
    title: "Recurring electrical faults",
    description:
      "Electrical faults that repeatedly disrupt building operations need proper technical investigation and corrective action.",
  },
  {
    title: "Unplanned equipment breakdowns",
    description:
      "Inadequate inspection and maintenance planning can leave critical power equipment vulnerable to avoidable failures.",
  },
  {
    title: "Poor maintenance documentation",
    description:
      "Without maintenance records and equipment information, facility operators can struggle to track asset condition and maintenance requirements.",
  },
  {
    title: "Unclear energy system performance",
    description:
      "Poor visibility into existing energy infrastructure makes it harder to identify inefficiencies and plan improvements.",
  },
];

const processSteps = [
  {
    number: "01",
    title: "Initial discussion",
    description:
      "We understand your facility, the infrastructure involved and the technical support you require.",
  },
  {
    number: "02",
    title: "Facility assessment",
    description:
      "Where required, we agree an assessment scope to review relevant electrical and energy infrastructure.",
  },
  {
    number: "03",
    title: "Technical recommendations",
    description:
      "We identify relevant maintenance requirements, findings and recommended corrective or improvement actions.",
  },
  {
    number: "04",
    title: "Agreed service delivery",
    description:
      "We agree the scope, responsibilities, schedule and commercial terms before proceeding with the service.",
  },
];

const faqs = [
  {
    question: "What is Samiz EnergyCare?",
    answer:
      "Samiz EnergyCare is the technical facility management and energy infrastructure maintenance service of Samiz Tech Engineering Ltd. It focuses on electrical systems, solar PV, inverters, battery storage, backup power and related building infrastructure.",
  },
  {
    question: "Does Samiz EnergyCare serve commercial buildings and estates?",
    answer:
      "Yes. The service is designed for commercial property owners, real estate developers, residential estates, facility management companies, corporate facilities, hotels, healthcare facilities, schools, warehouses and industrial operators.",
  },
  {
    question: "Can Samiz maintain existing solar and inverter installations?",
    answer:
      "Yes. Existing solar PV, inverter and battery installations can be considered for technical inspection and maintenance, subject to equipment condition, system compatibility and an agreed scope of work.",
  },
  {
    question: "Do you provide ongoing facility management?",
    answer:
      "Yes. Ongoing technical facility management can be discussed under an agreed service arrangement covering relevant electrical and energy infrastructure, maintenance planning, documentation and technical coordination.",
  },
  {
    question: "Does EnergyCare include cleaning and security services?",
    answer:
      "No. Samiz EnergyCare focuses on technical facility management and energy infrastructure. General cleaning, housekeeping and security services are outside its stated service scope.",
  },
  {
    question: "How do I request an assessment?",
    answer:
      "Complete the EnergyCare enquiry form with your facility details and requirements. The form opens WhatsApp with your enquiry prepared for review and submission to Samiz Tech Engineering Ltd.",
  },
  {
    question: "Where does Samiz EnergyCare operate?",
    answer:
      "Samiz Tech Engineering Ltd is based in Nigeria and targets projects in Lagos and other locations across the country. Project location, technical requirements and service availability are discussed during the initial enquiry.",
  },
];

const inputClass =
  "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://www.samiztech.com.ng/#organization",
      name: "Samiz Tech Engineering Ltd",
      url: "https://www.samiztech.com.ng/",
      email: "info@samiztech.com.ng",
      telephone: "+2348155721739",
      description:
        "Electrical engineering, solar energy, energy infrastructure and technical facility management services in Nigeria.",
    },
    {
      "@type": "Service",
      "@id": "https://www.samiztech.com.ng/energy-store#energycare",
      name: "Samiz EnergyCare",
      serviceType:
        "Energy Infrastructure Maintenance and Technical Facility Management",
      description:
        "Technical facility management, electrical infrastructure maintenance, solar PV maintenance, inverter and battery inspection, backup power maintenance and energy performance assessment.",
      url: "https://www.samiztech.com.ng/energy-store",
      provider: {
        "@id": "https://www.samiztech.com.ng/#organization",
      },
      areaServed: {
        "@type": "Country",
        name: "Nigeria",
      },
      audience: {
        "@type": "BusinessAudience",
        audienceType:
          "Property owners, real estate developers, facility managers, commercial buildings and industrial facilities",
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    },
  ],
};

export default function EnergyCarePage() {
  const [form, setForm] = useState({
    name: "",
    organisation: "",
    phone: "",
    email: "",
    facilityType: "",
    location: "",
    service: "",
    infrastructure: "",
    requirements: "",
  });

  const [formError, setFormError] = useState("");

  useEffect(() => {
    document.title =
      "Samiz EnergyCare | Electrical Maintenance & Technical Facility Management Nigeria";

    const description =
      "Samiz EnergyCare provides electrical infrastructure maintenance, solar and battery maintenance, inverter servicing and technical facility management for commercial buildings, estates and industrial facilities in Nigeria.";

    let metaDescription = document.querySelector(
      'meta[name="description"]'
    ) as HTMLMetaElement | null;

    if (!metaDescription) {
      metaDescription = document.createElement("meta");
      metaDescription.name = "description";
      document.head.appendChild(metaDescription);
    }

    metaDescription.content = description;

    const setMeta = (attribute: string, key: string, content: string) => {
      let element = document.querySelector(
        `meta[${attribute}="${key}"]`
      ) as HTMLMetaElement | null;

      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }

      element.content = content;
    };

    setMeta(
      "property",
      "og:title",
      "Samiz EnergyCare | Technical Facility Management"
    );
    setMeta("property", "og:description", description);
    setMeta("property", "og:type", "website");
    setMeta(
      "property",
      "og:url",
      "https://www.samiztech.com.ng/energy-store"
    );
    setMeta(
      "property",
      "og:image",
      "https://www.samiztech.com.ng/images/samiz-energycare-hero.jpg"
    );
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta(
      "name",
      "twitter:title",
      "Samiz EnergyCare | Technical Facility Management"
    );
    setMeta("name", "twitter:description", description);
  }, []);

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    if (
      !form.name.trim() ||
      !form.phone.trim() ||
      !form.facilityType ||
      !form.location.trim() ||
      !form.service
    ) {
      setFormError(
        "Please complete your name, phone number, facility type, location and service required."
      );
      return;
    }

    const message = [
      "Hello Samiz Tech Engineering Ltd,",
      "",
      "I would like to make a Samiz EnergyCare enquiry.",
      "",
      `Name: ${form.name.trim()}`,
      `Organisation: ${form.organisation.trim() || "Not provided"}`,
      `Phone / WhatsApp: ${form.phone.trim()}`,
      `Email: ${form.email.trim() || "Not provided"}`,
      `Facility type: ${form.facilityType}`,
      `Facility location: ${form.location.trim()}`,
      `Service required: ${form.service}`,
      `Existing energy infrastructure: ${
        form.infrastructure.trim() || "Not provided"
      }`,
      "",
      "Facility requirements:",
      form.requirements.trim() ||
        "I would like to discuss my facility requirements.",
    ].join("\n");

    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
      message
    )}`;

    window.open(whatsappUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <main className="min-h-screen overflow-hidden bg-white text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData),
        }}
      />

      {/* HERO - MOBILE IMAGE */}
      <section className="bg-slate-950 md:hidden">
        <div className="relative aspect-video w-full overflow-hidden">
          <img
            src={HERO_IMAGE}
            alt="Commercial energy infrastructure and technical facility environment"
            className="h-full w-full object-cover object-center"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/50 via-transparent to-slate-950/10" />
        </div>

        <div className="px-6 pb-12 pt-9">
          <p className="inline-block rounded-lg border-2 border-[#F5D98E] bg-[#101827] px-5 py-3 text-xl font-black tracking-[0.14em] text-[#FFE4A3] shadow-xl">
            SAMIZ ENERGYCARE
          </p>

          <p className="mt-5 block w-fit max-w-full rounded-lg border-l-4 border-[#F5D98E] bg-[#101827] px-5 py-3 text-sm font-extrabold uppercase leading-7 tracking-[0.12em] text-white shadow-xl sm:text-base">
            Energy Infrastructure & Technical Facility Management
          </p>

          <h1 className="mt-4 font-serif text-3xl font-extrabold leading-tight tracking-tight text-white drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)] sm:text-4xl">
            Technical Care for the Infrastructure That Keeps Your Facility
            Running.
          </h1>

          <p className="mt-5 text-sm leading-7 text-slate-300">
            Professional electrical maintenance, solar and backup power
            servicing, energy infrastructure assessments and technical
            facility management for businesses, property owners and
            organisations.
          </p>

          <div className="mt-7 flex flex-col gap-3">
            <a
              href="#energycare-enquiry"
              className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-4 text-sm font-bold text-white transition hover:bg-blue-500"
            >
              Request a Facility Assessment <span className="ml-2">→</span>
            </a>
            <a
              href="#engagement-options"
              className="inline-flex items-center justify-center rounded-xl border border-white/30 bg-white/5 px-5 py-4 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              Explore Our Services
            </a>
          </div>
        </div>
      </section>

      {/* HERO - DESKTOP */}
      <section
        className="relative hidden min-h-[690px] items-center overflow-hidden bg-slate-950 md:flex lg:min-h-[740px]"
        style={{
          backgroundImage: `url('${HERO_IMAGE}')`,
          backgroundSize: "cover",
          backgroundPosition: "center right",
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/15" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/45 via-transparent to-slate-950/10" />

        <div className="relative mx-auto w-full max-w-7xl px-8 py-28 lg:px-10">
          <div className="max-w-2xl">
            <p className="inline-block rounded-lg border-2 border-[#F5D98E] bg-[#101827] px-6 py-3 text-2xl font-black tracking-[0.16em] text-[#FFE4A3] shadow-xl">
              SAMIZ ENERGYCARE
            </p>

            <p className="mt-7 block w-fit max-w-full rounded-lg border-l-4 border-[#F5D98E] bg-[#101827] px-6 py-3 text-base font-extrabold uppercase leading-7 tracking-[0.14em] text-white shadow-xl">
              Energy Infrastructure & Technical Facility Management
            </p>

            <h1 className="mt-5 font-serif text-5xl font-extrabold leading-[1.12] tracking-tight text-white drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)] lg:text-6xl">
              Technical Care for the Infrastructure That Keeps Your Facility
              Running.
            </h1>

            <p className="mt-7 max-w-xl text-lg leading-8 text-slate-200">
              Professional electrical maintenance, solar and backup power
              servicing, energy infrastructure assessments and technical
              facility management for businesses, property owners and
              organisations.
            </p>

            <div className="mt-9 flex flex-wrap gap-4">
              <a
                href="#energycare-enquiry"
                className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-7 py-4 text-sm font-bold text-white transition hover:bg-blue-500"
              >
                Request a Facility Assessment <span className="ml-3">→</span>
              </a>
              <a
                href="#engagement-options"
                className="inline-flex items-center justify-center rounded-xl border border-white/40 bg-white/10 px-7 py-4 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                Explore Our Services
              </a>
            </div>

            <p className="mt-8 text-sm font-medium text-slate-300">
              Where Engineering Meets Energy.
            </p>
          </div>
        </div>
      </section>

      {/* SERVICE POSITIONING */}
      <section className="border-b border-slate-100 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-6 py-12 sm:px-8 md:grid-cols-3">
          <div>
            <p className="text-sm font-bold text-blue-700">
              ENGINEERING-LED
            </p>
            <h2 className="mt-2 text-lg font-bold">
              Technical expertise
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Electrical and energy infrastructure support informed by
              engineering principles.
            </p>
          </div>
          <div>
            <p className="text-sm font-bold text-blue-700">
              PLANNED MAINTENANCE
            </p>
            <h2 className="mt-2 text-lg font-bold">
              Structured oversight
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Inspection, maintenance planning and technical documentation
              for relevant facility assets.
            </p>
          </div>
          <div>
            <p className="text-sm font-bold text-blue-700">
              INTEGRATED ENERGY
            </p>
            <h2 className="mt-2 text-lg font-bold">
              Connected infrastructure
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Support across solar, inverters, batteries, generators and
              electrical distribution systems.
            </p>
          </div>
        </div>
      </section>

      {/* INTRODUCTION */}
      <section className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
              About Samiz EnergyCare
            </p>
            <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              Your facility needs more than repairs. It needs technical
              oversight.
            </h2>
          </div>

          <div className="space-y-5 text-base leading-8 text-slate-600">
            <p>
              Commercial buildings, residential estates and industrial
              facilities depend on electrical infrastructure and energy
              systems that must be properly inspected, maintained and
              managed.
            </p>
            <p>
              When maintenance is reactive, equipment problems can go
              unnoticed, recurring faults can remain unresolved and facility
              operators may lack the technical information needed to make
              sound maintenance decisions.
            </p>
            <p>
              <strong className="text-slate-900">
                Samiz EnergyCare
              </strong>{" "}
              brings electrical engineering support, energy infrastructure
              maintenance and technical facility management together. We help
              clients assess existing systems, plan maintenance, investigate
              faults and make informed decisions about repairs and upgrades.
            </p>
            <p>
              Our focus is the technical side of facility management:
              electrical systems, energy assets, backup power and related
              infrastructure. General cleaning, security and housekeeping are
              outside this service scope.
            </p>
          </div>
        </div>
      </section>

      {/* PROBLEMS WE ADDRESS */}
      <section className="bg-slate-50 py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-6 sm:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
              The Facility Challenges
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              Is your facility's electrical infrastructure receiving the
              attention it needs?
            </h2>
            <p className="mt-5 leading-8 text-slate-600">
              Managing a property means managing the systems behind its
              operation. EnergyCare addresses common technical maintenance
              and infrastructure management challenges.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {problems.map((problem, index) => (
              <article
                key={problem.title}
                className="rounded-2xl border border-slate-200 bg-white p-7"
              >
                <span className="text-sm font-bold text-blue-700">
                  CHALLENGE 0{index + 1}
                </span>
                <h3 className="mt-4 text-xl font-bold">
                  {problem.title}
                </h3>
                <p className="mt-3 text-sm leading-7 text-slate-600">
                  {problem.description}
                </p>
              </article>
            ))}
          </div>

          <div className="mt-9 rounded-2xl bg-blue-950 p-7 text-white sm:p-9">
            <h3 className="text-xl font-bold sm:text-2xl">
              Move from reactive repairs to a more structured maintenance
              approach.
            </h3>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-blue-100">
              Start with an assessment of your facility's electrical and
              energy infrastructure. We can discuss the findings and the
              appropriate service arrangement for your requirements.
            </p>
            <a
              href="#energycare-enquiry"
              className="mt-6 inline-flex items-center font-semibold text-white hover:text-blue-200"
            >
              Discuss your facility requirements <span className="ml-2">→</span>
            </a>
          </div>
        </div>
      </section>

            {/* SERVICE AREAS */}
      <section id="services" className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:py-24">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
            Our Technical Services
          </p>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Integrated electrical maintenance and energy infrastructure
            services.
          </h2>
          <p className="mt-5 leading-8 text-slate-600">
            From individual equipment inspections to ongoing technical
            facility management, our services address the infrastructure
            supporting your property and business operations.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {serviceAreas.map((service, index) => {
            const serviceImages = [
              {
                src: "/images/energycare-infrastructure-maintenance.png.jpeg",
                alt: "Electrical engineer inspecting commercial electrical infrastructure",
              },
              {
                src: "/images/energycare-technical-facility-management.png.jpeg",
                alt: "Technical facility management and electrical maintenance",
              },
              {
                src: "/images/energycare-solar-battery-maintenance.png.jpeg",
                alt: "Solar PV and battery energy storage maintenance",
              },
              {
                src: "/images/energycare-backup-power-maintenance.png.jpeg",
                alt: "Standby generator and backup power system maintenance",
              },
            ];

            const image = serviceImages[index];

            return (
              <article
                key={service.number}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
              >
                {image && (
                  <div className="aspect-video w-full overflow-hidden bg-slate-100">
                    <img
                      src={image.src}
                      alt={image.alt}
                      className="h-full w-full object-cover transition duration-500 hover:scale-105"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                )}

                <div className="p-7 sm:p-8">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-sm font-bold text-blue-700">
                    {service.number}
                  </span>

                  <h3 className="mt-6 text-xl font-bold">
                    {service.title}
                  </h3>

                  <p className="mt-3 text-sm leading-7 text-slate-600">
                    {service.description}
                  </p>

                  <ul className="mt-6 space-y-3">
                    {service.items.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-3 text-sm leading-6 text-slate-700"
                      >
                        <span className="mt-0.5 font-bold text-blue-600">
                          ✓
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <a
                    href="#energycare-enquiry"
                    className="mt-7 inline-flex text-sm font-bold text-blue-700 hover:text-blue-900"
                  >
                    Enquire about this service <span className="ml-2">→</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>
{/* BENEFITS */}
      <section className="bg-blue-50 py-20 lg:py-24">
        <div className="mx-auto grid max-w-7xl gap-12 px-6 sm:px-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
              The EnergyCare Approach
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              Better-informed maintenance decisions start with technical
              understanding.
            </h2>
            <p className="mt-5 leading-8 text-slate-600">
              Every facility has different infrastructure, operating
              requirements and maintenance priorities. Our approach begins
              with understanding the systems in place and agreeing the right
              technical scope.
            </p>
          </div>

          <div className="space-y-4">
            {[
              [
                "Understand your assets",
                "Identify relevant electrical and energy infrastructure and its maintenance requirements.",
              ],
              [
                "Plan maintenance activities",
                "Establish appropriate inspection and preventive maintenance priorities.",
              ],
              [
                "Document technical findings",
                "Support better maintenance decisions with agreed technical records and recommendations.",
              ],
              [
                "Coordinate corrective action",
                "Identify repair, replacement or upgrade requirements and agree the next steps.",
              ],
            ].map(([title, description], index) => (
              <div
                key={title}
                className="flex gap-4 rounded-xl border border-blue-100 bg-white p-5"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-sm font-bold text-blue-800">
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-bold">{title}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ENGAGEMENT OPTIONS */}
      <section
        id="engagement-options"
        className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:py-24"
      >
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
            Service Arrangements
          </p>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Choose the level of technical support your facility requires.
          </h2>
          <p className="mt-5 leading-8 text-slate-600">
            Engagements are structured around the size, condition and
            maintenance requirements of the facility. Scope, schedule and
            commercial terms are agreed following discussion and assessment.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {engagementOptions.map((option) => (
            <article
              key={option.number}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
            >
              <span className="text-sm font-bold tracking-wider text-blue-700">
                OPTION {option.number}
              </span>
              <h3 className="mt-5 text-xl font-bold">
                {option.title}
              </h3>
              <p className="mt-4 flex-1 text-sm leading-7 text-slate-600">
                {option.description}
              </p>
              <p className="mt-6 border-t border-slate-100 pt-5 text-sm leading-6 text-slate-500">
                {option.detail}
              </p>
              <a
                href="#energycare-enquiry"
                className="mt-6 inline-flex text-sm font-bold text-blue-700 hover:text-blue-900"
              >
                {option.cta} <span className="ml-2">→</span>
              </a>
            </article>
          ))}
        </div>
      </section>

      {/* PROCESS */}
      <section className="bg-slate-950 py-20 text-white lg:py-24">
        <div className="mx-auto max-w-7xl px-6 sm:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-300">
              Our Process
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              A clear process from initial enquiry to service delivery.
            </h2>
            <p className="mt-5 leading-8 text-slate-300">
              We establish your requirements first, then agree the appropriate
              technical scope and service arrangement before work begins.
            </p>
          </div>

          <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {processSteps.map((step) => (
              <div
                key={step.number}
                className="border-t border-blue-400/40 pt-6"
              >
                <span className="text-sm font-bold text-blue-300">
                  STEP {step.number}
                </span>
                <h3 className="mt-4 text-lg font-bold">{step.title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-300">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* INDUSTRIES */}
      <section className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:py-24">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
            Industries & Facilities
          </p>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Technical facility management for properties and businesses.
          </h2>
          <p className="mt-5 leading-8 text-slate-600">
            We engage with organisations responsible for buildings,
            infrastructure and energy assets that require professional
            technical attention.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {customerTypes.map((client) => (
            <div
              key={client}
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-5"
            >
              <span className="text-lg font-bold text-blue-600">✓</span>
              <span className="text-sm font-semibold text-slate-800">
                {client}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* COVERAGE */}
      <section className="border-y border-slate-100 bg-slate-50 py-16">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-3xl">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
              Service Location
            </p>
            <h2 className="mt-3 text-2xl font-bold sm:text-3xl">
              EnergyCare for facilities in Lagos and across Nigeria.
            </h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              Tell us where your facility is located and what infrastructure
              needs attention. Project location and service requirements will
              be reviewed as part of the initial discussion.
            </p>
          </div>
          <a
            href="#energycare-enquiry"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-blue-700 px-6 py-4 text-sm font-bold text-white hover:bg-blue-800"
          >
            Discuss Your Location <span className="ml-2">→</span>
          </a>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-5xl px-6 py-20 sm:px-8 lg:py-24">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
            Frequently Asked Questions
          </p>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Questions about Samiz EnergyCare.
          </h2>
        </div>

        <div className="mt-10 divide-y divide-slate-200 border-y border-slate-200">
          {faqs.map((faq) => (
            <details key={faq.question} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-5 text-left font-semibold text-slate-900">
                {faq.question}
                <span className="shrink-0 text-xl text-blue-700 transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-600">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      {/* ENQUIRY */}
      <section
        id="energycare-enquiry"
        className="scroll-mt-24 bg-slate-50 px-6 py-20 sm:px-8 lg:py-24"
      >
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">
              Start Your EnergyCare Enquiry
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              Let's understand what your facility needs.
            </h2>
            <p className="mt-5 leading-8 text-slate-600">
              Whether you manage a commercial building, residential estate,
              industrial facility or business premises, tell us about your
              infrastructure and the technical support you require.
            </p>

            <div className="mt-8 space-y-5">
              <div>
                <h3 className="font-bold text-slate-900">
                  Existing infrastructure
                </h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Solar panels, inverters, battery storage, generators,
                  electrical distribution systems and related assets.
                </p>
              </div>
              <div>
                <h3 className="font-bold text-slate-900">
                  Planned or recurring maintenance
                </h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Discuss equipment inspections, recurring faults, preventive
                  maintenance and technical facility management requirements.
                </p>
              </div>
              <div>
                <h3 className="font-bold text-slate-900">
                  Direct enquiry
                </h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  +234 815 572 1739
                </p>
                <p className="text-sm text-slate-600">
                  info@samiztech.com.ng
                </p>
              </div>
            </div>

            <div className="mt-8 rounded-2xl border border-blue-100 bg-blue-50 p-6">
              <p className="font-bold text-slate-900">
                What happens after you enquire?
              </p>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                We review the information you provide and discuss your
                facility, service requirements and appropriate next steps.
                Any assessment or maintenance engagement is subject to an
                agreed scope.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9"
          >
            <div className="mb-8">
              <h3 className="text-xl font-bold">
                Request an EnergyCare Assessment
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Complete the details below so we can understand your facility
                and enquiry.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-800">
                Your full name *
                <input
                  className={inputClass}
                  value={form.name}
                  onChange={(event) => updateField("name", event.target.value)}
                  placeholder="Enter your full name"
                  autoComplete="name"
                  required
                />
              </label>

              <label className="block text-sm font-semibold text-slate-800">
                Company / organisation
                <input
                  className={inputClass}
                  value={form.organisation}
                  onChange={(event) =>
                    updateField("organisation", event.target.value)
                  }
                  placeholder="Company or organisation"
                  autoComplete="organization"
                />
              </label>

              <label className="block text-sm font-semibold text-slate-800">
                Phone / WhatsApp *
                <input
                  className={inputClass}
                  type="tel"
                  value={form.phone}
                  onChange={(event) => updateField("phone", event.target.value)}
                  placeholder="Your phone number"
                  autoComplete="tel"
                  required
                />
              </label>

              <label className="block text-sm font-semibold text-slate-800">
                Business email
                <input
                  className={inputClass}
                  type="email"
                  value={form.email}
                  onChange={(event) => updateField("email", event.target.value)}
                  placeholder="you@company.com"
                  autoComplete="email"
                />
              </label>

              <label className="block text-sm font-semibold text-slate-800">
                Facility type *
                <select
                  className={inputClass}
                  value={form.facilityType}
                  onChange={(event) =>
                    updateField("facilityType", event.target.value)
                  }
                  required
                >
                  <option value="">Select facility type</option>
                  {facilityTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-semibold text-slate-800">
                Facility location *
                <input
                  className={inputClass}
                  value={form.location}
                  onChange={(event) =>
                    updateField("location", event.target.value)
                  }
                  placeholder="Area, city and state"
                  required
                />
              </label>

              <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">
                Service required *
                <select
                  className={inputClass}
                  value={form.service}
                  onChange={(event) =>
                    updateField("service", event.target.value)
                  }
                  required
                >
                  <option value="">Select the service you need</option>
                  {serviceOptions.map((service) => (
                    <option key={service} value={service}>
                      {service}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">
                Existing energy and electrical infrastructure
                <textarea
                  className={inputClass}
                  rows={3}
                  value={form.infrastructure}
                  onChange={(event) =>
                    updateField("infrastructure", event.target.value)
                  }
                  placeholder="For example: solar PV, inverter capacity, battery storage, generator, distribution boards or other electrical systems."
                />
              </label>

              <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">
                Describe your facility requirements
                <textarea
                  className={inputClass}
                  rows={5}
                  value={form.requirements}
                  onChange={(event) =>
                    updateField("requirements", event.target.value)
                  }
                  placeholder="Tell us about the property, current electrical or energy issues, maintenance needs, project requirements or the technical support you are looking for."
                />
              </label>
            </div>

            {formError && (
              <p
                role="alert"
                className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="mt-7 inline-flex w-full items-center justify-center rounded-xl bg-blue-700 px-6 py-4 text-sm font-bold text-white transition hover:bg-blue-800"
            >
              Send Facility Enquiry via WhatsApp
              <span className="ml-3">→</span>
            </button>

            <p className="mt-4 text-xs leading-6 text-slate-500">
              This form prepares your enquiry in WhatsApp. It does not submit
              or store your details in a website database. Review the message
              and press Send in WhatsApp to complete your enquiry.
            </p>
          </form>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="bg-blue-800 px-6 py-16 text-white sm:px-8 lg:py-20">
        <div className="mx-auto flex max-w-7xl flex-col gap-7 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-3xl">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-200">
              SAMIZ ENERGYCARE
            </p>
            <h2 className="mt-4 text-2xl font-bold leading-tight sm:text-3xl">
              Your facility's infrastructure deserves professional technical
              attention.
            </h2>
            <p className="mt-4 text-sm leading-7 text-blue-100">
              Talk to Samiz Tech Engineering Ltd about electrical maintenance,
              solar and backup power systems, energy infrastructure and
              technical facility management.
            </p>
          </div>
          <a
            href="#energycare-enquiry"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-white px-7 py-4 text-sm font-bold text-blue-800 transition hover:bg-blue-50"
          >
            Request an Assessment <span className="ml-3">→</span>
          </a>
        </div>
      </section>
    </main>
  );
}
