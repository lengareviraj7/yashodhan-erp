import type { PrintFormatOption } from "@/lib/format";

export interface PdfSlice {
  sourceYpx: number;
  sourceHeightPx: number;
  destHeightMm: number;
}

export interface PdfPageLayout {
  pageWidthMm: number;
  pageHeightMm: number;
  marginMm: number;
  contentWidthMm: number;
  contentHeightMm: number;
  totalRenderedHeightMm: number;
  slices: PdfSlice[];
}

const PAPER_SPECS_MM: Record<
  Exclude<PrintFormatOption, "THERMAL_80">,
  { widthMm: number; heightMm: number; marginMm: number }
> = {
  CLASSIC: { widthMm: 210, heightMm: 297, marginMm: 8 },
  A4: { widthMm: 210, heightMm: 297, marginMm: 8 },
  A5: { widthMm: 148, heightMm: 210, marginMm: 6 },
};

const THERMAL_SPEC_MM = {
  widthMm: 80,
  marginMm: 2.5,
  minHeightMm: 100,
};

/** Build a filesystem-safe `.pdf` filename matching the invoice and buyer shop. */
export function buildInvoicePdfFilename(
  invoiceNumber: string,
  customerName?: string
): string {
  const safeInv =
    invoiceNumber
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "invoice";
  const safeShop = (customerName || "")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `${safeInv}${safeShop ? `_${safeShop}` : ""}.pdf`;
}

/**
 * Compute target PDF page geometry and vertical canvas slices for a given print
 * format so A4/A5 invoices paginate cleanly and 80mm receipts render as a single roll.
 */
export function computePdfPageLayout(
  format: PrintFormatOption,
  canvasWidthPx: number,
  canvasHeightPx: number
): PdfPageLayout {
  if (canvasWidthPx <= 0 || canvasHeightPx <= 0) {
    throw new Error("Invoice canvas has invalid dimensions.");
  }

  if (format === "THERMAL_80") {
    const contentWidthMm =
      THERMAL_SPEC_MM.widthMm - THERMAL_SPEC_MM.marginMm * 2;
    const totalRenderedHeightMm =
      (canvasHeightPx * contentWidthMm) / canvasWidthPx;
    const pageHeightMm = Math.max(
      THERMAL_SPEC_MM.minHeightMm,
      Math.ceil((totalRenderedHeightMm + THERMAL_SPEC_MM.marginMm * 2) * 10) / 10
    );
    return {
      pageWidthMm: THERMAL_SPEC_MM.widthMm,
      pageHeightMm,
      marginMm: THERMAL_SPEC_MM.marginMm,
      contentWidthMm,
      contentHeightMm: pageHeightMm - THERMAL_SPEC_MM.marginMm * 2,
      totalRenderedHeightMm,
      slices: [
        {
          sourceYpx: 0,
          sourceHeightPx: canvasHeightPx,
          destHeightMm: totalRenderedHeightMm,
        },
      ],
    };
  }

  const spec = PAPER_SPECS_MM[format];
  const contentWidthMm = spec.widthMm - spec.marginMm * 2;
  const contentHeightMm = spec.heightMm - spec.marginMm * 2;
  const totalRenderedHeightMm =
    (canvasHeightPx * contentWidthMm) / canvasWidthPx;

  // Keep slight 1-page overflows (<= 0.5mm rounding) on a single clean sheet.
  if (totalRenderedHeightMm <= contentHeightMm + 0.5) {
    return {
      pageWidthMm: spec.widthMm,
      pageHeightMm: spec.heightMm,
      marginMm: spec.marginMm,
      contentWidthMm,
      contentHeightMm,
      totalRenderedHeightMm,
      slices: [
        {
          sourceYpx: 0,
          sourceHeightPx: canvasHeightPx,
          destHeightMm: Math.min(totalRenderedHeightMm, contentHeightMm),
        },
      ],
    };
  }

  const pxPerMm = canvasWidthPx / contentWidthMm;
  const maxSliceHeightPx = Math.max(1, Math.floor(contentHeightMm * pxPerMm));
  const slices: PdfSlice[] = [];
  let offsetY = 0;

  while (offsetY < canvasHeightPx) {
    const sourceHeightPx = Math.min(maxSliceHeightPx, canvasHeightPx - offsetY);
    const destHeightMm = (sourceHeightPx * contentWidthMm) / canvasWidthPx;
    slices.push({
      sourceYpx: offsetY,
      sourceHeightPx,
      destHeightMm,
    });
    offsetY += sourceHeightPx;
  }

  return {
    pageWidthMm: spec.widthMm,
    pageHeightMm: spec.heightMm,
    marginMm: spec.marginMm,
    contentWidthMm,
    contentHeightMm,
    totalRenderedHeightMm,
    slices,
  };
}

function sliceCanvasToPngDataUrl(
  sourceCanvas: HTMLCanvasElement,
  slice: PdfSlice
): string {
  if (
    slice.sourceYpx === 0 &&
    slice.sourceHeightPx === sourceCanvas.height
  ) {
    return sourceCanvas.toDataURL("image/png");
  }

  const pageCanvas = document.createElement("canvas");
  pageCanvas.width = sourceCanvas.width;
  pageCanvas.height = slice.sourceHeightPx;

  const ctx = pageCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create 2D canvas context for PDF page.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
  ctx.drawImage(
    sourceCanvas,
    0,
    slice.sourceYpx,
    sourceCanvas.width,
    slice.sourceHeightPx,
    0,
    0,
    sourceCanvas.width,
    slice.sourceHeightPx
  );

  return pageCanvas.toDataURL("image/png");
}

/**
 * Capture the rendered invoice `<article>` element and directly download a `.pdf`
 * file matching the selected paper format without opening the browser print dialog.
 */
export async function downloadInvoiceElementAsPdf(options: {
  element: HTMLElement;
  format: PrintFormatOption;
  invoiceNumber: string;
  customerName?: string;
}): Promise<string> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas-pro"),
    import("jspdf"),
  ]);

  const { element, format, invoiceNumber, customerName } = options;
  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    scrollX: 0,
    scrollY: 0,
    windowWidth: Math.max(
      element.scrollWidth + 32,
      typeof window !== "undefined" ? window.innerWidth : 1024
    ),
    onclone: (_clonedDoc, clonedElement) => {
      clonedElement.style.boxShadow = "none";
      clonedElement.style.margin = "0";
    },
  });

  const layout = computePdfPageLayout(format, canvas.width, canvas.height);
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [layout.pageWidthMm, layout.pageHeightMm],
    compress: true,
  });

  layout.slices.forEach((slice, index) => {
    if (index > 0) {
      pdf.addPage([layout.pageWidthMm, layout.pageHeightMm], "portrait");
    }
    const imgData = sliceCanvasToPngDataUrl(canvas, slice);
    pdf.addImage(
      imgData,
      "PNG",
      layout.marginMm,
      layout.marginMm,
      layout.contentWidthMm,
      slice.destHeightMm,
      undefined,
      "FAST"
    );
  });

  const filename = buildInvoicePdfFilename(invoiceNumber, customerName);
  pdf.save(filename);
  return filename;
}
