import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedTable, KnowledgeDocumentChunk } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function normalizeWhitespace(text: string): string {
  return text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export function extractTablesFromHtml(html: string): ExtractedTable[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const tableElements = Array.from(doc.querySelectorAll('table'));

  return tableElements.map((tableEl) => {
    const trElements = Array.from(tableEl.querySelectorAll('tr'));
    const grid: string[][] = [];
    let hasMergedCells = false;
    let maxCols = 0;

    trElements.forEach((tr, rowIndex) => {
      if (!grid[rowIndex]) grid[rowIndex] = [];
      let colIndex = 0;
      const cells = Array.from(tr.children).filter(
        (el) => el.tagName === 'TD' || el.tagName === 'TH'
      );

      for (const cell of cells) {
        while (grid[rowIndex][colIndex] !== undefined) {
          colIndex++;
        }
        const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10));
        const rowspan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10));
        if (colspan > 1 || rowspan > 1) {
          hasMergedCells = true;
        }

        const cellText = normalizeWhitespace((cell as HTMLElement).innerText || cell.textContent || '');

        for (let r = 0; r < rowspan; r++) {
          if (!grid[rowIndex + r]) grid[rowIndex + r] = [];
          for (let c = 0; c < colspan; c++) {
            // Put actual text in the anchor cell; repeat value across merged cols/rows with clear marker for AI alignment
            grid[rowIndex + r][colIndex + c] = cellText;
          }
        }
        colIndex += colspan;
        if (colIndex > maxCols) maxCols = colIndex;
      }
    });

    const normalizedRows = grid.map((row) => {
      const filled = [...row];
      for (let c = 0; c < maxCols; c++) {
        if (filled[c] === undefined) filled[c] = '';
      }
      return filled;
    });

    return {
      rows: normalizedRows,
      rowCount: normalizedRows.length,
      colCount: maxCols,
      hasMergedCells,
    };
  });
}

export function chunkTextContent(
  text: string,
  maxChunkChars = 2400,
  titlePrefix?: string
): KnowledgeDocumentChunk[] {
  const cleaned = normalizeWhitespace(text);
  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n+/);
  const chunks: KnowledgeDocumentChunk[] = [];
  let buffer = '';
  let chunkIndex = 0;

  for (const para of paragraphs) {
    if ((buffer + '\n' + para).length > maxChunkChars && buffer.trim().length > 0) {
      chunks.push({
        id: `chk_${Date.now()}_${chunkIndex}_${Math.random().toString(36).slice(2, 6)}`,
        index: chunkIndex,
        title: titlePrefix ? `${titlePrefix} (Phần ${chunkIndex + 1})` : `Phần ${chunkIndex + 1}`,
        content: buffer.trim(),
      });
      chunkIndex++;
      buffer = para;
    } else {
      buffer = buffer ? `${buffer}\n${para}` : para;
    }
  }

  if (buffer.trim().length > 0) {
    chunks.push({
      id: `chk_${Date.now()}_${chunkIndex}_${Math.random().toString(36).slice(2, 6)}`,
      index: chunkIndex,
      title: titlePrefix ? `${titlePrefix} (Phần ${chunkIndex + 1})` : `Phần ${chunkIndex + 1}`,
      content: buffer.trim(),
    });
  }

  return chunks;
}

export interface DocxParseResult {
  rawText: string;
  htmlPreview: string;
  tables: ExtractedTable[];
  chunks: KnowledgeDocumentChunk[];
  charCount: number;
  rawData: ArrayBuffer;
}

export async function parseDocxFile(file: File): Promise<DocxParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  const [htmlResult, rawResult] = await Promise.all([
    mammoth.convertToHtml({ arrayBuffer }),
    mammoth.extractRawText({ arrayBuffer }),
  ]);

  const tables = extractTablesFromHtml(htmlResult.value);

  // Combine paragraph text + flattened table lines so nothing inside Word tables is missed
  const tableLines = tables
    .map((t, idx) => {
      const body = t.rows.map((r) => r.join(' | ')).join('\n');
      return `[Bảng ${idx + 1}]\n${body}`;
    })
    .join('\n\n');

  const rawText = normalizeWhitespace(rawResult.value);
  const combinedForChunks = tableLines
    ? `${rawText}\n\n${tableLines}`.trim()
    : rawText;

  const charCount = combinedForChunks.length;
  if (charCount === 0 && tables.length === 0) {
    throw new Error(
      `Tệp "${file.name}" không chứa nội dung văn bản hoặc bảng đọc được (có thể tệp rỗng hoặc chỉ chứa ảnh nhúng).`
    );
  }

  const chunks = chunkTextContent(combinedForChunks, 2400);

  return {
    rawText: combinedForChunks,
    htmlPreview: htmlResult.value,
    tables,
    chunks,
    charCount,
    rawData: arrayBuffer,
  };
}

export interface PdfParseResult {
  pageCount: number;
  charCount: number;
  isScanned: boolean;
  chunks: KnowledgeDocumentChunk[];
  rawData: ArrayBuffer;
}

export async function parsePdfFile(
  file: File,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<PdfParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  const pageChunks: KnowledgeDocumentChunk[] = [];
  let totalChars = 0;

  for (let p = 1; p <= pageCount; p++) {
    onProgress?.(p, pageCount);
    const page = await pdf.getPage(p);
    const textContent = await page.getTextContent();

    let lastY: number | null = null;
    let pageText = '';

    for (const item of textContent.items) {
      if ('str' in item) {
        const currentY = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 6) {
          pageText += '\n';
        } else if (pageText && !pageText.endsWith(' ') && !pageText.endsWith('\n')) {
          pageText += ' ';
        }
        pageText += item.str;
        lastY = currentY;
      }
    }

    const cleanedPage = normalizeWhitespace(pageText);
    totalChars += cleanedPage.length;

    if (cleanedPage.length > 0) {
      pageChunks.push({
        id: `pdf_p_${p}_${Date.now()}`,
        index: p - 1,
        pageNumber: p,
        title: `Trang ${p}`,
        content: cleanedPage,
      });
    }
  }

  // Detect scanned PDF: very few characters extracted relative to page count
  const avgCharsPerPage = pageCount > 0 ? totalChars / pageCount : 0;
  const isScanned = totalChars < 60 || avgCharsPerPage < 35;

  return {
    pageCount,
    charCount: totalChars,
    isScanned,
    chunks: pageChunks,
    rawData: arrayBuffer,
  };
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
