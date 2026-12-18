import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";

export type ManufacturerOnboardingReceiptPdfInput = {
  receiptNumber: string;
  companyName: string;
  customerName: string;
  customerEmail: string;
  amountKobo: number;
  currency: string;
  paymentMethod: string;
  paystackReference: string;
  paidAt: string;
  description: string;
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;

const COLORS = {
  ink: rgb(0.12, 0.19, 0.29),
  muted: rgb(0.39, 0.47, 0.56),
  blue: rgb(0.12, 0.39, 0.67),
  paleBlue: rgb(0.91, 0.95, 0.99),
  border: rgb(0.77, 0.85, 0.93),
  white: rgb(1, 1, 1),
  green: rgb(0.12, 0.42, 0.29),
  paleGreen: rgb(0.91, 0.97, 0.93),
};

function safePdfText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\s+/g, " ")
    .trim();
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Receipt contains an invalid payment date.");
  }

  return date.toLocaleString("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Lagos",
  }) + " WAT";
}

function formatAmount(amountKobo: number, currency: string): string {
  if (!Number.isSafeInteger(amountKobo) || amountKobo !== 25_000_000) {
    throw new Error("Receipt contains an invalid payment amount.");
  }

  if (currency !== "NGN") {
    throw new Error("Receipt contains an unsupported currency.");
  }

  return `NGN ${(amountKobo / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function drawText(
  page: PDFPage,
  value: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color = COLORS.ink,
): void {
  page.drawText(safePdfText(value), {
    x,
    y,
    font,
    size,
    color,
  });
}

function wrapText(
  value: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const words = safePdfText(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;

    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }

    if (line) {
      lines.push(line);
    }

    line = word;
  }

  if (line) {
    lines.push(line);
  }

  return lines;
}

function drawField(
  page: PDFPage,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
  regular: PDFFont,
  bold: PDFFont,
): number {
  drawText(page, label.toUpperCase(), x, y, bold, 8, COLORS.muted);

  const lines = wrapText(value, regular, 10, width);
  let currentY = y - 19;

  for (const line of lines) {
    drawText(page, line, x, currentY, regular, 10);
    currentY -= 15;
  }

  return currentY;
}

function drawFrame(page: PDFPage): void {
  page.drawRectangle({
    x: 20,
    y: 20,
    width: PAGE_WIDTH - 40,
    height: PAGE_HEIGHT - 40,
    borderColor: COLORS.border,
    borderWidth: 1,
  });

  page.drawRectangle({
    x: 25,
    y: 25,
    width: PAGE_WIDTH - 50,
    height: PAGE_HEIGHT - 50,
    borderColor: COLORS.paleBlue,
    borderWidth: 1,
  });
}

export async function generateManufacturerOnboardingReceiptPdf(
  details: ManufacturerOnboardingReceiptPdfInput,
): Promise<Buffer> {
  const required = [
    details.receiptNumber,
    details.companyName,
    details.customerName,
    details.customerEmail,
    details.paymentMethod,
    details.paystackReference,
    details.paidAt,
    details.description,
  ];

  if (required.some((value) => !value || !value.trim())) {
    throw new Error("Receipt is missing required payment details.");
  }

  if (details.paymentMethod !== "Paystack") {
    throw new Error("Receipt payment method is invalid.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.customerEmail)) {
    throw new Error("Receipt customer email is invalid.");
  }

  const document = await PDFDocument.create();

  document.setTitle(`Payment Receipt ${details.receiptNumber}`);
  document.setAuthor("Samiz Tech Engineering Ltd");
  document.setSubject("Verified manufacturer onboarding payment receipt");
  document.setCreator("Samiz Tech Engineering Ltd");

  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  drawFrame(page);

  const logoBytes = await readFile(
    join(process.cwd(), "public", "samiz-logo.png"),
  );
  const logo = await document.embedPng(logoBytes);

  const logoSize = 58;
  page.drawImage(logo, {
    x: MARGIN,
    y: PAGE_HEIGHT - 116,
    width: logoSize,
    height: logoSize,
  });

  drawText(
    page,
    "SAMIZ TECH ENGINEERING LTD",
    MARGIN + 72,
    PAGE_HEIGHT - 83,
    bold,
    17,
    COLORS.blue,
  );

  drawText(
    page,
    "Where Engineering Meets Energy",
    MARGIN + 72,
    PAGE_HEIGHT - 103,
    regular,
    9,
    COLORS.muted,
  );
  page.drawLine({
    start: { x: MARGIN, y: PAGE_HEIGHT - 124 },
    end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - 124 },
    color: COLORS.border,
    thickness: 1,
  });

  drawText(
    page,
    "OFFICIAL PAYMENT RECEIPT",
    MARGIN,
    PAGE_HEIGHT - 166,
    bold,
    19,
    COLORS.blue,
  );

  page.drawRectangle({
    x: MARGIN,
    y: PAGE_HEIGHT - 238,
    width: PAGE_WIDTH - MARGIN * 2,
    height: 54,
    color: COLORS.paleGreen,
  });

  drawText(
    page,
    "PAYMENT VERIFIED",
    MARGIN + 15,
    PAGE_HEIGHT - 207,
    bold,
    9,
    COLORS.green,
  );

  drawText(
    page,
    formatAmount(details.amountKobo, details.currency),
    MARGIN + 15,
    PAGE_HEIGHT - 225,
    bold,
    17,
    COLORS.ink,
  );

  drawField(
    page,
    "Receipt number",
    details.receiptNumber,
    MARGIN + 5,
    PAGE_HEIGHT - 273,
    230,
    regular,
    bold,
  );

  drawField(
    page,
    "Payment date",
    formatDate(details.paidAt),
    315,
    PAGE_HEIGHT - 273,
    225,
    regular,
    bold,
  );

  drawField(
    page,
    "Registered company",
    details.companyName,
    MARGIN + 5,
    PAGE_HEIGHT - 333,
    230,
    regular,
    bold,
  );

  drawField(
    page,
    "Customer name",
    details.customerName,
    315,
    PAGE_HEIGHT - 333,
    225,
    regular,
    bold,
  );

  drawField(
    page,
    "Customer email",
    details.customerEmail,
    MARGIN + 5,
    PAGE_HEIGHT - 393,
    230,
    regular,
    bold,
  );

  drawField(
    page,
    "Payment method",
    details.paymentMethod,
    315,
    PAGE_HEIGHT - 393,
    225,
    regular,
    bold,
  );

  drawField(
    page,
    "Payment description",
    details.description,
    MARGIN + 5,
    PAGE_HEIGHT - 453,
    PAGE_WIDTH - MARGIN * 2 - 10,
    regular,
    bold,
  );

  drawField(
    page,
    "Paystack transaction reference",
    details.paystackReference,
    MARGIN + 5,
    PAGE_HEIGHT - 513,
    PAGE_WIDTH - MARGIN * 2 - 10,
    regular,
    bold,
  );

  page.drawRectangle({
    x: MARGIN,
    y: 170,
    width: PAGE_WIDTH - MARGIN * 2,
    height: 105,
    color: COLORS.paleBlue,
    borderColor: COLORS.border,
    borderWidth: 0.7,
  });

  drawText(
    page,
    "IMPORTANT PAYMENT CONFIRMATION",
    MARGIN + 14,
    251,
    bold,
    9,
    COLORS.blue,
  );

  const disclaimer =
    "This receipt confirms that Samiz Tech Engineering Ltd has received the manufacturer onboarding fee stated above through Paystack. It confirms payment only. It does not constitute completion of manufacturer onboarding, approval of business credentials, product certification, or authorisation to publish products on the marketplace. Those activities remain subject to separate Samiz Tech review and approval.";

  const disclaimerLines = wrapText(
    disclaimer,
    regular,
    7.5,
    PAGE_WIDTH - MARGIN * 2 - 28,
  );

  const disclaimerLineHeight = 9;
  const disclaimerStartY = 232;
  const disclaimerBottomLimit = 184;

  if (
    disclaimerStartY -
      (disclaimerLines.length - 1) * disclaimerLineHeight <
    disclaimerBottomLimit
  ) {
    throw new Error(
      "Receipt disclaimer does not fit inside its blue confirmation box.",
    );
  }

  let disclaimerY = disclaimerStartY;

  for (const line of disclaimerLines) {
    drawText(
      page,
      line,
      MARGIN + 14,
      disclaimerY,
      regular,
      7.5,
      COLORS.ink,
    );
    disclaimerY -= disclaimerLineHeight;
  }
  page.drawLine({
    start: { x: MARGIN, y: 105 },
    end: { x: PAGE_WIDTH - MARGIN, y: 105 },
    color: COLORS.border,
    thickness: 0.8,
  });

  drawText(
    page,
    "Samiz Tech Engineering Ltd",
    MARGIN,
    83,
    bold,
    8,
    COLORS.blue,
  );

  drawText(
    page,
    "Where Engineering Meets Energy",
    MARGIN,
    69,
    regular,
    7,
    COLORS.muted,
  );

  drawText(
    page,
    "This is a computer-generated payment receipt.",
    PAGE_WIDTH - MARGIN - 205,
    69,
    regular,
    7,
    COLORS.muted,
  );

  const pdfBytes = await document.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  return Buffer.from(pdfBytes);
}
