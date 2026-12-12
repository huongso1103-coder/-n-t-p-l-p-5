import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  Loader2,
  ScanText,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  DOCUMENT_CATEGORY_LABELS,
  type AppSettings,
  type DocumentCategory,
  type KnowledgeDocumentRecord,
  type MatrixFileRecord,
} from '../types';
import {
  arrayBufferToBase64,
  chunkTextContent,
  parseDocxFile,
  parsePdfFile,
} from '../services/fileParsers';
import { extractPdfWithGemini } from '../services/aiClient';
import { ConfirmModal } from './ConfirmModal';

interface DocumentsViewProps {
  matrices: MatrixFileRecord[];
  documents: KnowledgeDocumentRecord[];
  settings: AppSettings;
  onSaveMatrix: (matrix: MatrixFileRecord) => Promise<void>;
  onDeleteMatrix: (id: string) => Promise<void>;
  onSaveDocument: (doc: KnowledgeDocumentRecord) => Promise<void>;
  onDeleteDocument: (id: string) => Promise<void>;
  onAnalyzeMatrix: (matrixId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  matrices,
  documents,
  settings,
  onSaveMatrix,
  onDeleteMatrix,
  onSaveDocument,
  onDeleteDocument,
  onAnalyzeMatrix,
  onNotify,
}) => {
  const matrixInputRef = useRef<HTMLInputElement | null>(null);
  const replaceMatrixInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory>('sgk');
  const [matrixDragging, setMatrixDragging] = useState(false);
  const [docDragging, setDocDragging] = useState(false);
  const [readingMatrix, setReadingMatrix] = useState(false);
  const [readingDocLabel, setReadingDocLabel] = useState<string | null>(null);
  const [replacingMatrixId, setReplacingMatrixId] = useState<string | null>(null);
  const [ocrRunningId, setOcrRunningId] = useState<string | null>(null);

  const [previewMatrix, setPreviewMatrix] = useState<MatrixFileRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<KnowledgeDocumentRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'matrix' | 'doc';
    id: string;
    name: string;
  } | null>(null);

  const handleMatrixUpload = async (file: File, replaceId?: string) => {
    if (!file.name.toLowerCase().endsWith('.docx')) {
      onNotify('error', 'Ma trận đề kiểm tra chỉ hỗ trợ định dạng Word (.docx).');
      return;
    }
    setReadingMatrix(true);
    try {
      const parsed = await parseDocxFile(file);
      const record: MatrixFileRecord = {
        id: replaceId || `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        fileSize: file.size,
        uploadedAt: Date.now(),
        rawText: parsed.rawText,
        htmlPreview: parsed.htmlPreview,
        tables: parsed.tables,
        rawData: parsed.rawData,
        confirmed: false,
      };
      await onSaveMatrix(record);
      onNotify(
        'success',
        `Đã đọc ma trận "${file.name}" (${parsed.tables.length} bảng, ${parsed.charCount.toLocaleString('vi-VN')} ký tự).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không đọc được tệp Word ma trận.');
    } finally {
      setReadingMatrix(false);
      setReplacingMatrixId(null);
    }
  };

  const handleDocumentsUpload = async (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    for (const file of fileArray) {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.docx') && !lower.endsWith('.pdf')) {
        onNotify('error', `Tệp "${file.name}" không đúng định dạng (.docx hoặc .pdf).`);
        continue;
      }

      const id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const fileType: 'docx' | 'pdf' = lower.endsWith('.pdf') ? 'pdf' : 'docx';

      setReadingDocLabel(`Đang đọc "${file.name}"...`);

      try {
        if (fileType === 'docx') {
          const parsed = await parseDocxFile(file);
          const record: KnowledgeDocumentRecord = {
            id,
            fileName: file.name,
            fileType: 'docx',
            fileSize: file.size,
            category: selectedCategory,
            uploadedAt: Date.now(),
            status: 'ready',
            statusMessage: `Đã trích xuất ${parsed.chunks.length} phần (${parsed.charCount.toLocaleString('vi-VN')} ký tự).`,
            charCount: parsed.charCount,
            chunks: parsed.chunks,
            rawData: parsed.rawData,
          };
          await onSaveDocument(record);
          onNotify('success', `Đã đọc tài liệu Word "${file.name}".`);
        } else {
          const parsed = await parsePdfFile(file, (cur, total) => {
            setReadingDocLabel(`Đang đọc "${file.name}" (trang ${cur}/${total})...`);
          });

          if (parsed.isScanned) {
            const record: KnowledgeDocumentRecord = {
              id,
              fileName: file.name,
              fileType: 'pdf',
              fileSize: file.size,
              category: selectedCategory,
              uploadedAt: Date.now(),
              status: 'needs_ocr',
              statusMessage: `Phát hiện PDF scan hoặc ít chữ (${parsed.charCount} ký tự / ${parsed.pageCount} trang). Cần dùng Gemini OCR để đọc nội dung.`,
              pageCount: parsed.pageCount,
              charCount: parsed.charCount,
              isScanned: true,
              chunks: parsed.chunks,
              rawData: parsed.rawData,
            };
            await onSaveDocument(record);
            onNotify(
              'info',
              `"${file.name}" là PDF scan hoặc ảnh. Hãy nhấn "Nhận diện bằng Gemini" để đọc nội dung.`
            );
          } else {
            const record: KnowledgeDocumentRecord = {
              id,
              fileName: file.name,
              fileType: 'pdf',
              fileSize: file.size,
              category: selectedCategory,
              uploadedAt: Date.now(),
              status: 'ready',
              statusMessage: `Đã đọc ${parsed.pageCount} trang (${parsed.charCount.toLocaleString('vi-VN')} ký tự).`,
              pageCount: parsed.pageCount,
              charCount: parsed.charCount,
              isScanned: false,
              chunks: parsed.chunks,
              rawData: parsed.rawData,
            };
            await onSaveDocument(record);
            onNotify('success', `Đã đọc PDF "${file.name}" (${parsed.pageCount} trang).`);
          }
        }
      } catch (err) {
        const errorDoc: KnowledgeDocumentRecord = {
          id,
          fileName: file.name,
          fileType,
          fileSize: file.size,
          category: selectedCategory,
          uploadedAt: Date.now(),
          status: 'error',
          statusMessage:
            err instanceof Error ? err.message : 'Không thể đọc nội dung tệp này.',
          charCount: 0,
          chunks: [],
        };
        await onSaveDocument(errorDoc);
        onNotify('error', `Lỗi đọc tệp "${file.name}": ${errorDoc.statusMessage}`);
      }
    }

    setReadingDocLabel(null);
  };

  const handleRunGeminiOcr = async (doc: KnowledgeDocumentRecord) => {
    if (!doc.rawData) {
      onNotify('error', 'Không còn dữ liệu tệp PDF gốc để gửi Gemini OCR.');
      return;
    }
    if (doc.fileSize > 18 * 1024 * 1024) {
      onNotify(
        'error',
        'Tệp PDF vượt quá 18 MB. Vui lòng tách nhỏ tệp trước khi gửi Gemini OCR.'
      );
      return;
    }

    setOcrRunningId(doc.id);
    onNotify('info', `Đang gửi "${doc.fileName}" tới Google Gemini để nhận diện văn bản...`);

    try {
      const base64Data = arrayBufferToBase64(doc.rawData);
      const res = await extractPdfWithGemini({
        fileName: doc.fileName,
        base64Data,
        model: settings.geminiModel,
      });

      const extractedPages = (res.pages ?? []).filter((p) => p.text && p.text.trim().length > 0);
      const totalChars = extractedPages.reduce((s, p) => s + p.text.length, 0);

      if (!res.readable || totalChars === 0) {
        await onSaveDocument({
          ...doc,
          status: 'error',
          statusMessage:
            res.note || 'Gemini không thể đọc được chữ trong tệp PDF này (ảnh quá mờ hoặc trống).',
        });
        onNotify('error', 'Không trích xuất được văn bản từ PDF.');
        return;
      }

      const chunks = extractedPages.flatMap((p) =>
        chunkTextContent(p.text, 2400, p.title || `Trang ${p.pageNumber}`).map((c) => ({
          ...c,
          pageNumber: p.pageNumber,
        }))
      );

      await onSaveDocument({
        ...doc,
        status: 'ready',
        isScanned: true,
        charCount: totalChars,
        chunks,
        statusMessage: `Gemini OCR đã trích xuất ${extractedPages.length} trang (${totalChars.toLocaleString('vi-VN')} ký tự).`,
      });
      onNotify('success', `Đã trích xuất xong nội dung từ "${doc.fileName}".`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Lỗi khi nhận diện PDF bằng Gemini.'
      );
    } finally {
      setOcrRunningId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quản lý tài liệu</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tải lên ma trận đề kiểm tra Word (.docx) và kho tài liệu Tiếng Việt lớp 5 (.docx, .pdf).
          Hệ thống đọc trực tiếp văn bản, bảng có ô gộp và phát hiện PDF scan.
        </p>
      </div>

      {/* Section 1: Matrix Upload */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              1. Ma trận đề kiểm tra (Word .docx)
            </h2>
            <p className="text-xs text-slate-500">
              Giữ nguyên thứ tự đoạn văn, bảng, hàng cột và nhận diện ô gộp trong tệp Word.
            </p>
          </div>
          <button
            type="button"
            onClick={() => matrixInputRef.current?.click()}
            disabled={readingMatrix}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap self-start"
          >
            <FileUp className="h-4 w-4" />
            <span>Chọn file ma trận (.docx)</span>
          </button>
          <input
            ref={matrixInputRef}
            type="file"
            accept=".docx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleMatrixUpload(f);
              e.target.value = '';
            }}
          />
          <input
            ref={replaceMatrixInputRef}
            type="file"
            accept=".docx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && replacingMatrixId) void handleMatrixUpload(f, replacingMatrixId);
              e.target.value = '';
            }}
          />
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setMatrixDragging(true);
          }}
          onDragLeave={() => setMatrixDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setMatrixDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleMatrixUpload(f);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
            matrixDragging ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          {readingMatrix ? (
            <div className="flex items-center gap-2.5 text-sm font-medium text-blue-700">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Đang đọc cấu trúc bảng và nội dung tệp Word...</span>
            </div>
          ) : (
            <>
              <UploadCloud className="h-8 w-8 text-blue-600" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                Kéo thả tệp ma trận <span className="font-semibold text-blue-700">.docx</span> vào
                đây hoặc nhấn nút Chọn file
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Chỉ nhận định dạng Word (.docx) theo chuẩn ma trận kiểm tra
              </p>
            </>
          )}
        </div>

        {matrices.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {matrices.map((m) => (
              <div
                key={m.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4.5 w-4.5 shrink-0 text-blue-700" />
                    <span className="font-semibold text-sm text-slate-900 truncate">
                      {m.fileName}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                    <span>{formatBytes(m.fileSize)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{m.tables.length} bảng</span>
                    {m.tables.some((t) => t.hasMergedCells) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Có ô gộp (đã xử lý)</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={m.confirmed ? 'font-medium text-emerald-700' : 'text-slate-600'}>
                      {m.confirmed
                        ? 'Đã xác nhận ma trận'
                        : m.parsedMatrix
                        ? 'Đã phân tích AI (chờ xác nhận)'
                        : 'Chưa phân tích AI'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewMatrix(m)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Xem trước</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplacingMatrixId(m.id);
                      replaceMatrixInputRef.current?.click();
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Thay thế
                  </button>
                  <button
                    type="button"
                    onClick={() => onAnalyzeMatrix(m.id)}
                    className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    Phân tích ma trận
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({ type: 'matrix', id: m.id, name: m.fileName })
                    }
                    className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                    aria-label={`Xóa ${m.fileName}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Knowledge Documents */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              2. Tài liệu kiến thức nguồn (Word .docx & PDF .pdf)
            </h2>
            <p className="text-xs text-slate-500">
              Chọn đúng nhóm tài liệu trước khi tải lên. Có thể chọn hoặc kéo thả nhiều tệp cùng lúc.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label
                htmlFor="doc-category-select"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Nhóm tài liệu
              </label>
              <select
                id="doc-category-select"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value as DocumentCategory)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {(Object.keys(DOCUMENT_CATEGORY_LABELS) as DocumentCategory[]).map((key) => (
                  <option key={key} value={key}>
                    {DOCUMENT_CATEGORY_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => docInputRef.current?.click()}
              disabled={Boolean(readingDocLabel)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap self-end"
            >
              <FileUp className="h-4 w-4" />
              <span>Tải nhiều tài liệu</span>
            </button>
            <input
              ref={docInputRef}
              type="file"
              accept=".docx,.pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleDocumentsUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDocDragging(true);
          }}
          onDragLeave={() => setDocDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDocDragging(false);
            if (e.dataTransfer.files) void handleDocumentsUpload(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
            docDragging ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          {readingDocLabel ? (
            <div className="flex items-center gap-2.5 text-sm font-medium text-blue-700">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>{readingDocLabel}</span>
            </div>
          ) : (
            <>
              <UploadCloud className="h-8 w-8 text-blue-600" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                Kéo thả nhiều tệp <span className="font-semibold text-blue-700">.docx / .pdf</span>{' '}
                vào đây (nhóm: {DOCUMENT_CATEGORY_LABELS[selectedCategory]})
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tài liệu dài tự động được chia thành các phần nhỏ để AI xử lý chính xác.
              </p>
            </>
          )}
        </div>

        {documents.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Chưa có tài liệu kiến thức nào. Hãy tải sách giáo khoa Tiếng Việt lớp 5 hoặc văn bản đọc
            hiểu để AI sử dụng làm nguồn ra đề.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {doc.status === 'ready' ? (
                      <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-600" />
                    ) : doc.status === 'needs_ocr' ? (
                      <ScanText className="h-4.5 w-4.5 shrink-0 text-amber-600" />
                    ) : (
                      <AlertCircle className="h-4.5 w-4.5 shrink-0 text-red-600" />
                    )}
                    <span className="font-semibold text-sm text-slate-900 truncate">
                      {doc.fileName}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                    <span className="font-medium text-blue-800">
                      {DOCUMENT_CATEGORY_LABELS[doc.category]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(doc.fileSize)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{doc.statusMessage}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {doc.status === 'needs_ocr' && (
                    <button
                      type="button"
                      disabled={ocrRunningId === doc.id}
                      onClick={() => void handleRunGeminiOcr(doc)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap"
                    >
                      {ocrRunningId === doc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ScanText className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {ocrRunningId === doc.id ? 'Đang nhận diện...' : 'Nhận diện bằng Gemini'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Xem nội dung</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({ type: 'doc', id: doc.id, name: doc.fileName })
                    }
                    className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                    aria-label={`Xóa ${doc.fileName}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Matrix Preview Modal */}
      {previewMatrix && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Xem trước ma trận: {previewMatrix.fileName}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewMatrix.tables.length} bảng đã trích xuất
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMatrix(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-6 space-y-6 text-sm">
              {previewMatrix.tables.map((t, idx) => (
                <div key={idx} className="space-y-2">
                  <h4 className="font-semibold text-slate-800">
                    Bảng {idx + 1} ({t.rowCount} hàng × {t.colCount} cột
                    {t.hasMergedCells ? ', đã trải phẳng ô gộp' : ''})
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {t.rows.map((row, rIdx) => (
                          <tr key={rIdx} className={rIdx === 0 ? 'bg-blue-50 font-semibold' : ''}>
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="border border-slate-200 px-2.5 py-2 text-slate-700 align-top"
                              >
                                {cell || '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
              {previewMatrix.rawText && (
                <div>
                  <h4 className="font-semibold text-slate-800 mb-2">Văn bản thô trích xuất</h4>
                  <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 font-sans leading-relaxed">
                    {previewMatrix.rawText}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Document Content Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">{previewDoc.fileName}</h3>
                <p className="text-xs text-slate-500">{previewDoc.statusMessage}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-6 space-y-4">
              {previewDoc.chunks.length === 0 ? (
                <p className="text-sm text-slate-600">
                  Chưa có văn bản trích xuất. Nếu đây là PDF scan, vui lòng chạy "Nhận diện bằng
                  Gemini".
                </p>
              ) : (
                previewDoc.chunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="text-xs font-semibold text-blue-800 mb-1.5">
                      {chunk.title || `Phần ${chunk.index + 1}`}
                      {chunk.pageNumber ? ` · Trang ${chunk.pageNumber}` : ''}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                      {chunk.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Xác nhận xóa tài liệu"
        message={`Thầy/cô có chắc chắn muốn xóa "${confirmDelete?.name}"? Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          if (confirmDelete.type === 'matrix') {
            await onDeleteMatrix(confirmDelete.id);
          } else {
            await onDeleteDocument(confirmDelete.id);
          }
          setConfirmDelete(null);
          onNotify('success', `Đã xóa "${confirmDelete.name}".`);
        }}
      />
    </div>
  );
};
