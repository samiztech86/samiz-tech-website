export type GrowthSectorId =
  | "cables_electrical_materials"
  | "solar_ess_battery_storage"
  | "generator_backup_power"
  | "electrical_engineering_installation"
  | "property_construction"
  | "infrastructure_public_projects";

export type DemandIntent =
  | "public_rfq"
  | "tender"
  | "quotation_request"
  | "announced_project"
  | "explicit_installation_requirement"
  | "maintenance_requirement"
  | "product_procurement"
  | "replacement_upgrade"
  | "early_stage_inferred_demand";

export type GrowthSector = {
  id: GrowthSectorId;
  name: string;
  description: string;
  keywords: string[];
  productCategories: string[];
  serviceCategories: string[];
};

export type SectorClassification = {
  sectorId: GrowthSectorId;
  sectorName: string;
  score: number;
  matchedTerms: string[];
  productCategories: string[];
  serviceCategories: string[];
};

export type GrowthDemandClassification = {
  sectors: SectorClassification[];
  intents: DemandIntent[];
  primarySector: GrowthSectorId | null;
  totalScore: number;
  buyingSignalScore: number;
  evidenceTerms: string[];
  demandStrength: "high" | "medium" | "early";
  requiresHumanReview: true;
};

export const GROWTH_SECTORS: GrowthSector[] = [
  {
    id: "cables_electrical_materials",
    name: "Cable & Electrical Materials",
    description: "Cable procurement, electrical materials and distribution equipment.",
    keywords: [
      "armoured cable", "armored cable", "power cable", "control cable",
      "cable supply", "cable procurement", "cable installation",
      "cable laying", "cable termination", "cable jointing",
      "cable accessories", "cable branch", "cable tray", "cable gland",
      "cable lug", "low voltage cable", "medium voltage cable",
      "high voltage cable", "lv cable", "mv cable", "electrical wire",
      "electrical materials", "electrical accessories", "conductors",
      "distribution board", "distribution panel", "circuit breaker",
      "switchgear", "electrical panel", "transformer"
    ],
    productCategories: [
      "cables_and_accessories", "electrical_materials",
      "switchgear_and_protection", "distribution_equipment"
    ],
    serviceCategories: [
      "cable_supply", "cable_installation", "electrical_materials_supply"
    ]
  },
  {
    id: "solar_ess_battery_storage",
    name: "Solar ESS & Battery Storage",
    description: "Solar PV, hybrid power and battery energy storage procurement.",
    keywords: [
      "solar power", "solar energy", "solar panel", "solar installation",
      "photovoltaic", "pv module", "energy storage", "battery energy storage",
      "battery storage", "battery bank", "lithium battery",
      "lithium storage", "ess", "bess", "hybrid inverter",
      "solar inverter", "off-grid solar", "solar backup",
      "hybrid power", "renewable energy", "solar epc",
      "energy storage system", "battery replacement"
    ],
    productCategories: [
      "solar_and_storage", "solar_panels", "inverters",
      "batteries_and_energy_storage"
    ],
    serviceCategories: [
      "solar_epc", "solar_installation", "battery_storage_installation",
      "energy_system_upgrade"
    ]
  },
  {
    id: "generator_backup_power",
    name: "Generator & Backup Power",
    description: "Generator procurement, standby power and backup systems.",
    keywords: [
      "generator", "generators", "diesel generator", "gas generator",
      "genset", "standby generator", "prime power",
      "backup generator", "generator procurement",
      "generator maintenance", "generator replacement",
      "backup power", "standby power", "power backup",
      "automatic transfer switch", "ats panel",
      "uninterruptible power supply", "ups system"
    ],
    productCategories: [
      "generators_and_backup_power", "power_switching_equipment"
    ],
    serviceCategories: [
      "generator_supply", "generator_installation",
      "backup_power_installation", "generator_maintenance"
    ]
  },
  {
    id: "electrical_engineering_installation",
    name: "Electrical Engineering & Installation",
    description: "Electrical contracting, EPC, installation and maintenance.",
    keywords: [
      "electrical contractor", "electrical contracting",
      "electrical installation", "electrical works",
      "electrical engineering", "electrical epc",
      "electrical subcontractor", "electrical maintenance",
      "electrical commissioning", "electrical testing",
      "building wiring", "house wiring", "industrial wiring",
      "power distribution", "substation installation",
      "electrical upgrade", "facility electrical",
      "earthing installation", "electrical inspection"
    ],
    productCategories: [
      "electrical_materials", "distribution_equipment",
      "switchgear_and_protection"
    ],
    serviceCategories: [
      "electrical_engineering", "electrical_epc",
      "electrical_installation", "testing_and_commissioning",
      "electrical_maintenance"
    ]
  },
  {
    id: "property_construction",
    name: "Property & Construction",
    description: "Property development, construction and private project demand.",
    keywords: [
      "property development", "real estate development",
      "estate development", "residential development",
      "commercial development", "new construction",
      "building construction", "construction project",
      "building renovation", "property renovation",
      "housing development", "industrial facility construction",
      "new facility", "building expansion",
      "property infrastructure", "estate electrification",
      "landlord", "homeowner", "private developer"
    ],
    productCategories: [
      "solar_and_storage", "generators_and_backup_power",
      "cables_and_accessories", "electrical_materials",
      "distribution_equipment"
    ],
    serviceCategories: [
      "electrical_engineering", "solar_epc",
      "building_electrical_installation", "energy_infrastructure"
    ]
  },
  {
    id: "infrastructure_public_projects",
    name: "Infrastructure & Public Projects",
    description: "Public procurement, electrification and infrastructure projects.",
    keywords: [
      "public infrastructure", "government project",
      "public procurement", "rural electrification",
      "community electrification", "street lighting",
      "streetlight", "solar streetlight", "streetlight installation",
      "public lighting", "electrification project",
      "power infrastructure", "infrastructure upgrade",
      "substation project", "transmission infrastructure",
      "distribution infrastructure", "public facility",
      "institutional electrification", "solar mini grid",
      "mini-grid", "mini grid"
    ],
    productCategories: [
      "solar_and_storage", "streetlighting",
      "cables_and_accessories", "electrical_materials",
      "distribution_equipment", "generators_and_backup_power"
    ],
    serviceCategories: [
      "infrastructure_epc", "public_electrification",
      "streetlighting_installation", "solar_epc",
      "electrical_infrastructure"
    ]
  }
];

const INTENT_RULES: Array<{
  intent: DemandIntent;
  terms: string[];
  weight: number;
}> = [
  {
    intent: "public_rfq",
    terms: ["request for quotation", "rfq", "request for quotes"],
    weight: 25
  },
  {
    intent: "tender",
    terms: ["invitation to tender", "invitation for bids", "tender notice", "tender", "procurement notice"],
    weight: 25
  },
  {
    intent: "quotation_request",
    terms: ["seeking quotation", "requesting quotation", "quotation required", "seeking quotes", "quote request"],
    weight: 25
  },
  {
    intent: "announced_project",
    terms: ["project announcement", "project commencement", "new facility", "facility expansion", "construction project", "project development"],
    weight: 15
  },
  {
    intent: "explicit_installation_requirement",
    terms: ["seeking contractor", "installation required", "contractor required", "installation of", "supply and installation", "looking for an installer"],
    weight: 25
  },
  {
    intent: "maintenance_requirement",
    terms: ["maintenance required", "maintenance contract", "servicing required", "repair required", "facility maintenance"],
    weight: 20
  },
  {
    intent: "product_procurement",
    terms: ["supply of", "purchase of", "procurement of", "required quantity", "sourcing for", "looking to buy"],
    weight: 20
  },
  {
    intent: "replacement_upgrade",
    terms: ["replacement of", "system upgrade", "upgrade existing", "battery replacement", "generator replacement", "equipment replacement"],
    weight: 15
  }
];

function normaliseText(value: string): string {
  return value
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/&#0*39;/g, "'")
    .replace(/[^a-z0-9+#./\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function calculateSectorScore(matchCount: number, matchedTerms: string[]): number {
  const specificity = matchedTerms.some((term) =>
    term.includes("procurement") ||
    term.includes("installation") ||
    term.includes("storage") ||
    term.includes("contractor") ||
    term.includes("armoured cable") ||
    term.includes("battery energy storage")
  ) ? 15 : 0;

  return Math.min(100, matchCount * 15 + specificity);
}

export function classifyGrowthDemand(
  title: string,
  excerpt = "",
  additionalTerms: string[] = []
): GrowthDemandClassification {
  const text = normaliseText(
    [title, excerpt, ...additionalTerms].filter(Boolean).join(" ")
  );

  const sectors: SectorClassification[] = [];

  for (const sector of GROWTH_SECTORS) {
    const matchedTerms = sector.keywords.filter((term) =>
      text.includes(normaliseText(term))
    );

    if (matchedTerms.length === 0) continue;

    sectors.push({
      sectorId: sector.id,
      sectorName: sector.name,
      score: calculateSectorScore(matchedTerms.length, matchedTerms),
      matchedTerms,
      productCategories: sector.productCategories,
      serviceCategories: sector.serviceCategories
    });
  }

  sectors.sort((a, b) => b.score - a.score);

  const intentMatches = INTENT_RULES.filter((rule) =>
    rule.terms.some((term) => text.includes(normaliseText(term)))
  );

  const intents = intentMatches.map((item) => item.intent);

  const buyingSignalScore = Math.min(
    100,
    intentMatches.reduce((total, item) => total + item.weight, 0)
  );

  const evidenceTerms = unique([
    ...sectors.flatMap((sector) => sector.matchedTerms),
    ...intentMatches.flatMap((item) =>
      item.terms.filter((term) => text.includes(normaliseText(term)))
    )
  ]);

  const totalScore = Math.min(
    100,
    Math.round(
      (sectors[0]?.score ?? 0) * 0.55 +
      buyingSignalScore * 0.45
    )
  );

  const demandStrength =
    intents.some((intent) =>
      ["public_rfq", "tender", "quotation_request",
       "explicit_installation_requirement", "product_procurement"]
        .includes(intent)
    ) && sectors.length > 0
      ? "high"
      : sectors.length > 0 && intents.length > 0
        ? "medium"
        : "early";

  return {
    sectors,
    intents: intents.length > 0
      ? intents
      : ["early_stage_inferred_demand"],
    primarySector: sectors[0]?.sectorId ?? null,
    totalScore,
    buyingSignalScore,
    evidenceTerms,
    demandStrength,
    requiresHumanReview: true
  };
}
