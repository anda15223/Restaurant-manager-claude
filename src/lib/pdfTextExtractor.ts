/**
 * PDF Text Layer Extractor
 * Uses PDF.js to extract text items with x/y positions from PDF pages.
 * This enables coordinate-based table parsing instead of OCR guessing.
 */
import * as pdfjsLib from "pdfjs-dist";

export interface TextToken {
  text: string;
  x: number;       // left edge
  y: number;       // top edge (normalized: 0 = top of page)
  width: number;
  height: number;
  page: number;
}

export interface PageTextData {
  page: number;
  width: number;
  height: number;
  tokens: TextToken[];
}

/**
 * Extract all text tokens with positions from a PDF file.
 */
export async function extractPdfTextLayer(file: File): Promise<PageTextData[]> {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs`;

  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const pagesData: PageTextData[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1 }); // Use scale 1 for actual coordinates
    const textContent = await page.getTextContent();

    const tokens: TextToken[] = [];

    for (const item of textContent.items) {
      if (!("str" in item) || !item.str.trim()) continue;

      const tx = item.transform;
      // transform: [scaleX, skewY, skewX, scaleY, translateX, translateY]
      const x = tx[4];
      const rawY = tx[5];
      const itemHeight = Math.abs(tx[3]) || item.height || 10;
      const itemWidth = item.width || 0;

      // PDF Y is bottom-up; convert to top-down
      const y = viewport.height - rawY;

      tokens.push({
        text: item.str.trim(),
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        width: Math.round(itemWidth * 100) / 100,
        height: Math.round(itemHeight * 100) / 100,
        page: i,
      });
    }

    pagesData.push({
      page: i,
      width: Math.round(viewport.width),
      height: Math.round(viewport.height),
      tokens,
    });
  }

  return pagesData;
}
