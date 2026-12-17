import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  PDFDocument,
  PDFPage,
  PDFFont,
  StandardFonts,
  rgb,
  type RGB,
} from "pdf-lib";

export type OperationsCertificatePdfInput = {
  certificateNumber: string;
  verificationUrl: string;
  verificationReference: string;
  projectReference: string;
  projectTitle: string;
  clientName: string;
  projectLocation: string;
  projectScope: string;
  handoverDate: string;
  issuedAt: string;
  issuerName: string;
  signatoryName: string;
  signatoryTitle: string;
};

const PAGE_WIDTH = 841.89;
const PAGE_HEIGHT = 595.28;
const MARGIN = 48;

const COLORS = {
  ink: rgb(0.12, 0.19, 0.29),
  muted: rgb(0.39, 0.47, 0.56),
  blue: rgb(0.12, 0.39, 0.67),
  paleBlue: rgb(0.91, 0.95, 0.99),
  border: rgb(0.77, 0.85, 0.93),
  white: rgb(1, 1, 1),
  soft: rgb(0.97, 0.985, 1),
} satisfies Record<string, RGB>;

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Certificate contains an invalid date.");
  }

  return date.toLocaleDateString("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
}

function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color: RGB = COLORS.ink,
): void {
  page.drawText(text, {
    x,
    y,
    font,
    size,
    color,
  });
}

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const paragraphs = normalized.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }

    const words = paragraph.trim().split(/\s+/);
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

      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        line = word;
        continue;
      }

      let fragment = "";

      for (const character of word) {
        const next = fragment + character;

        if (
          fragment &&
          font.widthOfTextAtSize(next, size) > maxWidth
        ) {
          lines.push(fragment);
          fragment = character;
        } else {
          fragment = next;
        }
      }

      line = fragment;
    }

    if (line) {
      lines.push(line);
    }
  }

  return lines;
}

function drawLabelValue(
  page: PDFPage,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
  regular: PDFFont,
  bold: PDFFont,
): number {
  drawText(page, label.toUpperCase(), x, y, bold, 7.5, COLORS.muted);

  const displayValue = value.replaceAll("\u00D7", "x");
  const lines = wrapText(displayValue, regular, 10, width);
  let currentY = y - 17;

  for (const line of lines) {
    drawText(page, line, x, currentY, regular, 10);
    currentY -= 13;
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

function drawFooter(
  page: PDFPage,
  regular: PDFFont,
  certificateNumber: string,
  verificationReference: string,
  pageNumber: number,
): void {
  const footerY = 45;

  page.drawLine({
    start: { x: MARGIN, y: 69 },
    end: { x: PAGE_WIDTH - MARGIN, y: 69 },
    color: COLORS.border,
    thickness: 0.8,
  });

  drawText(
    page,
    `Certificate ${certificateNumber}`,
    MARGIN,
    footerY,
    regular,
    7,
    COLORS.muted,
  );

  drawText(
    page,
    `Verification reference: ${verificationReference}`,
    330,
    footerY,
    regular,
    7,
    COLORS.muted,
  );

  drawText(
    page,
    `Page ${pageNumber}`,
    PAGE_WIDTH - MARGIN - 40,
    footerY,
    regular,
    7,
    COLORS.muted,
  );
}

export async function generateOperationsCertificatePdf(
  details: OperationsCertificatePdfInput,
): Promise<Buffer> {
  const required = [
    details.certificateNumber,
    details.verificationUrl,
    details.verificationReference,
    details.projectReference,
    details.projectTitle,
    details.clientName,
    details.projectLocation,
    details.projectScope,
    details.handoverDate,
    details.issuedAt,
    details.issuerName,
    details.signatoryName,
    details.signatoryTitle,
  ];

  if (required.some((value) => !value || !value.trim())) {
    throw new Error("Certificate data is incomplete.");
  }

  const publicRoot = process.cwd();
  const logoPath = path.join(publicRoot, "public", "samiz-logo.png");
  const logoBytes = await readFile(logoPath);
  const signaturePath = path.join(publicRoot, "public", "images", "samiz-authorised-signature.png");
  const signatureBytes = await readFile(signaturePath);

  const document = await PDFDocument.create();

  document.setTitle(
    `Certificate of Installation and Handover - ${details.certificateNumber}`,
  );
  document.setAuthor(details.issuerName);
  document.setSubject(
    `Project ${details.projectReference} - ${details.projectTitle}`,
  );
  document.setCreator("Samiz Tech Engineering Ltd Operations");
  document.setProducer("Samiz Tech Engineering Ltd");

  const [regular, bold, logo, signature] = await Promise.all([
    document.embedFont(StandardFonts.Helvetica),
    document.embedFont(StandardFonts.HelveticaBold),
    document.embedPng(logoBytes),
    document.embedPng(signatureBytes),
  ]);

  const logoDimensions = logo.scale(1);
  const logoSize = 66;
  const logoScale = Math.min(
    logoSize / logoDimensions.width,
    logoSize / logoDimensions.height,
  );

  const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  drawFrame(page);

  page.drawRectangle({
    x: MARGIN,
    y: PAGE_HEIGHT - 116,
    width: PAGE_WIDTH - MARGIN * 2,
    height: 78,
    color: COLORS.soft,
  });

  page.drawImage(logo, {
    x: MARGIN + 9,
    y: PAGE_HEIGHT - 107,
    width: logoDimensions.width * logoScale,
    height: logoDimensions.height * logoScale,
  });

  drawText(
    page,
    details.issuerName,
    MARGIN + 86,
    PAGE_HEIGHT - 67,
    bold,
    17,
    COLORS.ink,
  );

  drawText(
    page,
    "Where Engineering Meets Energy.",
    MARGIN + 86,
    PAGE_HEIGHT - 87,
    regular,
    9,
    COLORS.muted,
  );

  drawText(
    page,
    "OFFICIAL PROJECT RECORD",
    PAGE_WIDTH - MARGIN - 155,
    PAGE_HEIGHT - 66,
    bold,
    7,
    COLORS.blue,
  );

  drawText(
    page,
    "Certificate of Installation and Handover",
    MARGIN,
    PAGE_HEIGHT - 151,
    bold,
    22,
    COLORS.blue,
  );

  drawText(
    page,
    "This certifies that the installation and final project handover recorded below",
    MARGIN,
    PAGE_HEIGHT - 175,
    regular,
    9,
    COLORS.muted,
  );

  drawText(
    page,
    "have been formally completed by Samiz Tech Engineering Ltd.",
    MARGIN,
    PAGE_HEIGHT - 189,
    regular,
    9,
    COLORS.muted,
  );

  page.drawRectangle({
    x: MARGIN,
    y: PAGE_HEIGHT - 245,
    width: PAGE_WIDTH - MARGIN * 2,
    height: 39,
    color: COLORS.paleBlue,
  });

  drawText(
    page,
    "CERTIFICATE NUMBER",
    MARGIN + 12,
    PAGE_HEIGHT - 222,
    bold,
    7,
    COLORS.muted,
  );

  drawText(
    page,
    details.certificateNumber,
    MARGIN + 145,
    PAGE_HEIGHT - 223,
    bold,
    11,
    COLORS.blue,
  );

  drawText(
    page,
    "ISSUED",
    PAGE_WIDTH - MARGIN - 170,
    PAGE_HEIGHT - 222,
    bold,
    7,
    COLORS.muted,
  );

  drawText(
    page,
    formatDate(details.issuedAt),
    PAGE_WIDTH - MARGIN - 128,
    PAGE_HEIGHT - 223,
    regular,
    9,
  );

  const leftX = MARGIN + 12;
  const rightX = 440;
  const fieldWidth = 340;

  drawLabelValue(
    page,
    "Project reference",
    details.projectReference,
    leftX,
    PAGE_HEIGHT - 273,
    fieldWidth,
    regular,
    bold,
  );

  drawLabelValue(
    page,
    "Project title",
    details.projectTitle,
    rightX,
    PAGE_HEIGHT - 273,
    fieldWidth,
    regular,
    bold,
  );

  drawLabelValue(
    page,
    "Client",
    details.clientName,
    leftX,
    PAGE_HEIGHT - 322,
    fieldWidth,
    regular,
    bold,
  );

  drawLabelValue(
    page,
    "Project location",
    details.projectLocation,
    rightX,
    PAGE_HEIGHT - 322,
    fieldWidth,
    regular,
    bold,
  );

  const scopeHeadingY = PAGE_HEIGHT - 373;

  drawText(
    page,
    "INSTALLATION DESCRIPTION",
    leftX,
    scopeHeadingY,
    bold,
    7.5,
    COLORS.muted,
  );

  const scopeWidth = 505;
  const scopeSize = 9;
  const displayProjectScope = details.projectScope.replace(/(\d)\s*[^\p{L}\p{N}\s]\s*(?=\d)/gu, "$1 x ");

  const scopeLines = wrapText(
    displayProjectScope,
    regular,
    scopeSize,
    scopeWidth,
  );

  const firstPageScopeCapacity = 3;
  const firstPageLines = scopeLines.slice(0, firstPageScopeCapacity);
  let scopeY = scopeHeadingY - 17;

  for (const line of firstPageLines) {
    drawText(page, line, leftX, scopeY, regular, scopeSize);
    scopeY -= 13;
  }

  if (scopeLines.length > firstPageLines.length) {
    drawText(
      page,
      "Installation description continues on the following page.",
      leftX,
      scopeY,
      regular,
      7.5,
      COLORS.blue,
    );
  }

  page.drawRectangle({
    x: 615,
    y: 123,
    width: 170,
    height: 116,
    borderColor: COLORS.border,
    borderWidth: 1,
  });

  drawText(
    page,
    "AUTHORISED SIGNATORY",
    627,
    222,
    bold,
    7,
    COLORS.muted,
  );

  page.drawImage(signature, {
    x: 686,
    y: 169,
    width: 42,
    height: 43,
  });

  drawText(
    page,
    details.signatoryName,
    627,
    154,
    bold,
    9,
  );

  const signatoryTitleLines = wrapText(
    details.signatoryTitle,
    regular,
    7.5,
    146,
  );

  let signatoryTitleY = 139;

  for (const line of signatoryTitleLines) {
    drawText(
      page,
      line,
      627,
      signatoryTitleY,
      regular,
      7.5,
    );

    signatoryTitleY -= 10;
  }

  drawText(
    page,
    details.issuerName,
    627,
    signatoryTitleY - 2,
    regular,
    7,
    COLORS.muted,
  );

  page.drawRectangle({
    x: 710,
    y: 132,
    width: 65,
    height: 18,
    borderColor: COLORS.border,
    borderWidth: 0.7,
  });

  drawText(
    page,
    "SEAL POSITION",
    714,
    138,
    regular,
    5.5,
    COLORS.muted,
  );

  drawLabelValue(
    page,
    "Date of final handover",
    formatDate(details.handoverDate),
    leftX,
    146,
    230,
    regular,
    bold,
  );

  drawText(
    page,
    `Verify authenticity: ${details.verificationUrl}`,
    leftX,
    111,
    regular,
    6.5,
    COLORS.blue,
  );

  drawText(
    page,
    "This certificate records the completed installation and handover. It does not replace contractual warranty terms.",
    leftX,
    91,
    regular,
    6.5,
    COLORS.muted,
  );

  drawFooter(
    page,
    regular,
    details.certificateNumber,
    details.verificationReference,
    1,
  );

  let remainingLines = scopeLines.slice(firstPageLines.length);
  let continuationPageNumber = 2;

  while (remainingLines.length > 0) {
    const continuationPage = document.addPage([
      PAGE_WIDTH,
      PAGE_HEIGHT,
    ]);

    drawFrame(continuationPage);

    drawText(
      continuationPage,
      "INSTALLATION DESCRIPTION — CONTINUED",
      MARGIN,
      PAGE_HEIGHT - 85,
      bold,
      17,
      COLORS.blue,
    );

    drawText(
      continuationPage,
      `Certificate ${details.certificateNumber} · Project ${details.projectReference}`,
      MARGIN,
      PAGE_HEIGHT - 108,
      regular,
      9,
      COLORS.muted,
    );

    continuationPage.drawLine({
      start: { x: MARGIN, y: PAGE_HEIGHT - 125 },
      end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - 125 },
      color: COLORS.border,
      thickness: 1,
    });

    const capacity = 31;
    const lines = remainingLines.slice(0, capacity);
    let y = PAGE_HEIGHT - 153;

    for (const line of lines) {
      drawText(continuationPage, line, MARGIN, y, regular, 9);
      y -= 13;
    }

    remainingLines = remainingLines.slice(lines.length);

    drawFooter(
      continuationPage,
      regular,
      details.certificateNumber,
      details.verificationReference,
      continuationPageNumber,
    );

    continuationPageNumber += 1;
  }

  const pdfBytes = await document.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  return Buffer.from(pdfBytes);
}
