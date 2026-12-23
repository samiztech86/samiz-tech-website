# SAMIZ GROWTH ENGINE 2.0
## Unified Demand Intelligence & Customer Acquisition System

Company: Samiz Tech Engineering Ltd
Tagline: Where Engineering Meets Energy.
Platform: Existing Samiz Next.js, Supabase and Vercel application.
Development approach: Unified architecture, incremental implementation and deployment.

## 1. MISSION

Transform the existing Growth Engine from primarily an opportunity discovery
system into a multi-sector demand intelligence and customer acquisition platform.

The system must proactively discover potential buyers, identify evidence of
their purchasing requirements, classify demand, match requirements to Samiz
marketplace products and engineering services, prioritise qualified prospects,
and support human-controlled sales conversion.

Success is measured by qualified buyers, enquiries, quotations, purchases and
attributable revenue, not merely the volume of collected records.

## 2. SIX SPECIALISED SECTOR ENGINES

### 2.1 Cable and Electrical Materials
Discover demand for:
- Armoured, control, power and other electrical cables.
- Cable branch systems and cable accessories.
- Circuit breakers and protection equipment.
- Distribution boards and electrical panels.
- Electrical materials and installation supplies.
- Cable procurement, replacement and project requirements.

### 2.2 Solar ESS and Battery Storage
Discover demand for:
- Energy Storage Systems (ESS) and Battery Energy Storage Systems (BESS).
- Lithium batteries and battery banks.
- Hybrid and solar inverters.
- Solar PV modules and panels.
- Commercial, industrial and residential backup power.
- Solar EPC contractors sourcing equipment.
- Energy storage upgrades and replacement requirements.

### 2.3 Generator and Backup Power
Discover demand for:
- Standby and prime power generators.
- Generator procurement and replacement.
- Commercial and industrial backup power.
- Generator maintenance and power-system upgrades.
- Associated switching and distribution equipment.

### 2.4 Electrical Engineering and Installation
Discover demand for:
- Electrical contractors and subcontractors.
- Building electrical installations.
- Testing, commissioning and maintenance.
- Electrical distribution and infrastructure upgrades.
- Industrial electrical works.
- Engineering procurement and construction requirements.

### 2.5 Property and Construction
Discover demand from:
- Property developers and estate developers.
- Homeowners, landlords and private property owners.
- Commercial property owners and facility managers.
- New construction and renovation projects.
- Building expansions and electrical upgrade projects.
- Projects requiring solar, backup power or electrical installations.

### 2.6 Infrastructure and Public Projects
Discover demand for:
- Public procurement and tenders.
- Streetlighting and solar streetlights.
- Public electrification and rural energy.
- Institutional and government infrastructure.
- Commercial and community energy projects.
- Electrical infrastructure supply and installation.

All engines must support nationwide Nigerian discovery, with initial
commercial priority for Lagos and Ogun.

## 3. SHARED DEMAND INTELLIGENCE

### 3.1 Multi-source Demand Radar
Support pluggable discovery sources, including:
- Public procurement portals and tender feeds.
- RSS and public announcements.
- Public project and construction announcements.
- Company websites and newsrooms.
- Publicly accessible contractor and procurement requests.
- Industry association and business information sources.
- Public documents and procurement notices.
- Existing Samiz marketplace enquiries and contact enquiries.

Each source adapter must have source identification, retrieval timestamps,
error handling, rate controls, source health and evidence references.

Respect website terms, robots restrictions, access controls, rate limits and
applicable law. No bypassing logins, paywalls or technical restrictions.

### 3.2 Demand Classification
Classify records into:
- Public RFQ.
- Tender.
- Quotation request.
- Announced project.
- Explicit installation requirement.
- Maintenance requirement.
- Product procurement.
- Replacement or upgrade requirement.
- Early-stage inferred demand.

Distinguish verified buying intent from inferred potential demand.

### 3.3 Buyer and Contact Intelligence
Identify and maintain:
- Buyer or organisation identity.
- Buyer type and sector.
- Project and procurement context.
- Location and coverage area.
- Official website and public business contact channels.
- Relevant department or publicly identified decision-maker, where available.
- Evidence URLs and discovery timestamps.
- Contact verification and confidence status.

Do not invent identities, contact details or decision-makers.
Do not treat public contact information as consent for bulk marketing.

### 3.4 Evidence and Verification
Every candidate must preserve:
- Original source and source URL.
- Original title or requirement.
- Supporting excerpt or document reference.
- First discovered and last checked timestamps.
- Classification rationale.
- Confidence and evidence quality.
- Duplicate and verification status.

### 3.5 Duplicate Detection
Recognise repeated records across sources using organisation, project,
title, location, reference number and source evidence.
Keep source history rather than losing evidence when records are merged.

## 4. MARKETPLACE AND SERVICE INTELLIGENCE

### 4.1 Marketplace Product Matching
Match discovered requirements against the live Samiz marketplace catalogue.

Use actual catalogue records and current product information:
- Product name and category.
- Manufacturer and brand.
- Description and specifications.
- Model and capacity.
- Voltage and relevant technical attributes.
- Availability and supplier.
- Published price where available.
- Product page and enquiry route.

Do not invent stock, prices, capacity or technical compatibility.

### 4.2 Engineering Service Matching
Match requirements to Samiz services:
- Electrical engineering and EPC.
- Solar PV and hybrid systems.
- ESS and BESS.
- Electrical installation and commissioning.
- Infrastructure and maintenance.
- Monitoring and maintenance intelligence.

### 4.3 Demand Gap Intelligence
Identify repeated buyer requirements for products or specifications that
are missing, unavailable or insufficiently represented in the marketplace.

Produce supplier acquisition and manufacturer partnership recommendations
based on evidenced demand.

## 5. BUYER SCORING AND PRIORITISATION

Use explainable, configurable scoring rules.
Prioritise:
- Explicit procurement requirements.
- Recent and active buying signals.
- Technical specificity.
- Project scale where evidenced.
- Buyer and project verification.
- Location and commercial relevance.
- Marketplace product or service fit.
- Contact-channel verification.

Keep inferred demand separate from confirmed procurement.
Record scoring reasons and allow authorised manual review.

## 6. ACQUISITION DESK

Provide a human-controlled workflow for:
- Reviewing qualified buyers.
- Approving or rejecting candidates.
- Assigning prospects to responsible users.
- Recording contact verification.
- Preparing tailored outreach drafts.
- Recording approved contact attempts and responses.
- Managing follow-up dates and tasks.
- Recording meetings and sales conversations.
- Preparing quotations and tracking quotation status.
- Linking opportunities to marketplace products and engineering services.

No automatic unsolicited messaging, bulk email, bulk WhatsApp or bidding.
Require human approval and applicable consent or lawful basis before outreach.
Maintain opt-outs and contact restrictions.

## 7. REVENUE AND CONVERSION INTELLIGENCE

Track:
- Discovery source and sector.
- Qualified prospects.
- Approved prospects.
- Contact attempts and responses.
- Meetings and enquiries.
- Quotations prepared and submitted.
- Won and lost opportunities.
- Marketplace orders and engineering contracts.
- Actual attributable revenue.
- Conversion rates and cost per qualified opportunity.

Attribute results to the discovery engine and source wherever evidence permits.
Do not represent estimated pipeline value as realised revenue.

## 8. UNIFIED ADMIN DASHBOARD

Integrate the following into the existing Growth Engine:
- Demand Radar.
- Six Sector Engines.
- Buyer Intelligence.
- Evidence Review.
- Product and Service Matching.
- Demand Gap Intelligence.
- Acquisition Desk.
- Follow-up Management.
- Revenue Intelligence.
- Source Health and Worker Runs.

Provide filters for sector, location, source, intent, score, date and status.
Support nationwide coverage and prioritised Lagos/Ogun campaigns.

## 9. TECHNICAL AND FINANCIAL CONSTRAINTS

- No paid OpenAI API.
- No mandatory paid AI inference service.
- Prefer deterministic TypeScript classification and scoring.
- Use open-source parsers and libraries where appropriate.
- Reuse existing Next.js, Supabase and Vercel infrastructure.
- Reuse existing Growth Engine tables, APIs and workers where appropriate.
- Avoid duplicate database structures and unnecessary dependencies.
- Use controlled batches, retries, idempotency and source-specific rate limits.
- Keep secrets server-side.
- Preserve existing admin authentication, role checks and RLS.
- Add auditable database migrations for new capabilities.
- Do not automatically create or contact unverified prospects.
- Never deploy untested schema or code changes.

## 10. IMPLEMENTATION PROGRAMME

Build all capabilities under this single specification.

A. Shared data model, source adapters and six sector configurations.
B. Demand classification, evidence, deduplication and buyer intelligence.
C. Product/service matching, scoring and demand gap intelligence.
D. Acquisition Desk, quotation workflow and follow-up management.
E. Revenue analytics, dashboard integration and operational controls.

These are coordinated implementation stages, not separate products.
Each stage must be tested and integrated before the next deployment.

## 11. ACCEPTANCE CRITERIA

The completed platform must demonstrate that:
1. All six sector engines can discover and classify relevant records.
2. Each candidate retains traceable source evidence.
3. Duplicate records are identified without destroying source history.
4. Buyers and contacts are not fabricated.
5. Demand is matched to actual marketplace products or Samiz services.
6. Missing catalogue products can be identified as demand gaps.
7. Scoring is explainable and configurable.
8. Prospects require human review and approval.
9. Outreach respects applicable legal requirements and opt-outs.
10. Enquiries, quotations, orders and revenue can be tracked.
11. Workers are monitored and failures can be retried safely.
12. Existing Growth Engine functionality remains operational.
13. TypeScript, build and relevant tests pass before deployment.
14. Git-backed deployments remain traceable to their source commits.

## 12. CORE PRINCIPLE

The Growth Engine must consistently help Samiz Tech discover real demand,
identify relevant buyers, connect that demand to products and services,
support responsible customer acquisition, and convert opportunities into
measurable commercial results.
