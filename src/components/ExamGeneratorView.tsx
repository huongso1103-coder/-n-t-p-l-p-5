import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  FileCheck2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  COGNITIVE_LEVEL_LABELS,
  DOCUMENT_CATEGORY_LABELS,
  QUESTION_TYPE_LABELS,
  type AppSettings,
  type BankQuestionRecord,
  type ExamQuestion,
  type ExamRecord,
  type KnowledgeDocumentRecord,
  type MatrixFileRecord,
  type MatrixRow,
} from '../types';
import {
  auditExamWithAi,
  buildKnowledgeMapWithAi,
  generateExamBatchWithAi,
  regenerateQuestionWithAi,
} from '../services/aiClient';
import {
  exportQuestionsToExcel,
  exportStudentDocx,
  exportStudentPdf,
  exportTeacherDocx,
  exportTeacherPdf,
  validateExamForExport,
} from '../services/exporters';
import { ConfirmModal } from './ConfirmModal';
import { QuestionEditModal } from './QuestionEditModal';

interface ExamGeneratorViewProps {
  matrices: MatrixFileRecord[];
  documents: KnowledgeDocumentRecord[];
  activeExam: ExamRecord | null;
  selectedMatrixId: string | null;
  settings: AppSettings;
  onSelectMatrixId: (id: string) => void;
  onSaveExam: (exam: ExamRecord) => Promise<void>;
  onSaveToBank: (questions: BankQuestionRecord[]) => Promise<void>;
  onGoToMatrix: () => void;
  onGoToDocuments: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const ExamGeneratorView: React.FC<ExamGeneratorViewProps> = ({
  matrices,
  documents,
  activeExam,
  selectedMatrixId,
  settings,
  onSelectMatrixId,
  onSaveExam,
  onSaveToBank,
  onGoToMatrix,
  onGoToDocuments,
  onNotify,
}) => {
  const confirmedMatrices = useMemo(() => matrices.filter((m) => m.confirmed && m.parsedMatrix), [matrices]);
  const readyDocs = useMemo(() => documents.filter((d) => d.status === 'ready'), [documents]);

  const currentMatrix = useMemo(() => {
    if (selectedMatrixId) {
      const found = confirmedMatrices.find((m) => m.id === selectedMatrixId);
      if (found) return found;
    }
    if (activeExam) {
      const linked = confirmedMatrices.find((m) => m.id === activeExam.matrixId);
      if (linked) return linked;
    }
    return confirmedMatrices[0] ?? null;
  }, [confirmedMatrices, selectedMatrixId, activeExam]);

  const [selectedDocIds, setSelectedDocIds] = useState<string[]>(() =>
    readyDocs.map((d) => d.id)
  );
  const [generating, setGenerating] = useState(false);
  const [progressStep, setProgressStep] = useState<string>('');
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [genError, setGenError] = useState<string | null>(null);

  const [expandedQuestionIds, setExpandedQuestionIds] = useState<Record<string, boolean>>({});
  const [editingQuestion, setEditingQuestion] = useState<ExamQuestion | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [exportingLabel, setExportingLabel] = useState<string | null>(null);

  const [confirmRegen, setConfirmRegen] = useState<ExamQuestion | null>(null);
  const [confirmDeleteQ, setConfirmDeleteQ] = useState<ExamQuestion | null>(null);

  const effectiveSelectedDocIds = useMemo(() => {
    if (selectedDocIds.length > 0) {
      return selectedDocIds.filter((id) => readyDocs.some((d) => d.id === id));
    }
    return readyDocs.map((d) => d.id);
  }, [selectedDocIds, readyDocs]);

  const linkedMatrixForActiveExam = useMemo(
    () =>
      activeExam
        ? matrices.find((m) => m.id === activeExam.matrixId)
        : currentMatrix ?? undefined,
    [activeExam, matrices, currentMatrix]
  );

  const exportValidation = useMemo(() => {
    if (!activeExam) return null;
    return validateExamForExport(activeExam, linkedMatrixForActiveExam);
  }, [activeExam, linkedMatrixForActiveExam]);

  const toggleDocSelection = (id: string) => {
    setSelectedDocIds((prev) => {
      const base = prev.length ? prev : readyDocs.map((d) => d.id);
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    });
  };

  const buildDocumentExcerpts = (docs: KnowledgeDocumentRecord[]): string => {
    return docs
      .map((d) => {
        const chunkText = d.chunks
          .slice(0, 10)
          .map(
            (c) =>
              `[${d.fileName} | ${c.pageNumber ? `Trang ${c.pageNumber}` : c.title || `Phần ${c.index + 1}`}]\n${c.content.slice(0, 1400)}`
          )
          .join('\n');
        return `=== ${d.fileName} (${DOCUMENT_CATEGORY_LABELS[d.category]}) ===\n${chunkText}`;
      })
      .join('\n\n')
      .slice(0, 22000);
  };

  const handleGenerateExam = async () => {
    if (!currentMatrix?.parsedMatrix) {
      onNotify('error', 'Vui lòng xác nhận một ma trận trước khi tạo đề.');
      return;
    }
    const chosenDocs = readyDocs.filter((d) => effectiveSelectedDocIds.includes(d.id));
    if (chosenDocs.length === 0) {
      onNotify(
        'error',
        'Chưa có tài liệu kiến thức nào sẵn sàng. Vui lòng tải lên sách giáo khoa hoặc tài liệu ôn tập trước.'
      );
      return;
    }

    setGenerating(true);
    setGenError(null);
    setProgressPercent(10);
    setProgressStep('Bước 1/4: Đang gửi ma trận và tài liệu tới Google Gemini để lập bản đồ kiến thức...');

    try {
      const parsedMatrix = currentMatrix.parsedMatrix;

      // Step 1: Build knowledge map
      const knowledgeMap = await buildKnowledgeMapWithAi({
        matrix: parsedMatrix,
        documents: chosenDocs,
        model: settings.geminiModel,
      });

      if (knowledgeMap.missingMaterials.length > 0) {
        onNotify(
          'info',
          `Lưu ý: ${knowledgeMap.missingMaterials[0]}`
        );
      }

      // Step 2: Batch rows (2 rows per batch to stay well under model token limits)
      const activeRows = parsedMatrix.rows.filter(
        (r) => (r.level1Count || 0) + (r.level2Count || 0) + (r.level3Count || 0) > 0
      );
      const batches: MatrixRow[][] = [];
      for (let i = 0; i < activeRows.length; i += 2) {
        batches.push(activeRows.slice(i, i + 2));
      }

      const allQuestions: ExamQuestion[] = [];
      const docExcerpts = buildDocumentExcerpts(chosenDocs);

      for (let bIdx = 0; bIdx < batches.length; bIdx++) {
        const batch = batches[bIdx];
        const pct = 25 + Math.round(((bIdx + 1) / Math.max(1, batches.length)) * 50);
        setProgressPercent(pct);
        setProgressStep(
          `Bước 2/4: Đang tạo câu hỏi và đáp án đợt ${bIdx + 1}/${batches.length} (${batch
            .map((r) => r.topic)
            .join(', ')})...`
        );

        const existingSummary = allQuestions
          .map((q) => `Câu ${q.order}: ${q.content.slice(0, 90)}`)
          .join('\n');

        const generatedBatch = await generateExamBatchWithAi({
          matrixTitle: parsedMatrix.title,
          batchRows: batch,
          startOrder: allQuestions.length + 1,
          existingQuestionsSummary: existingSummary,
          readingPassages: knowledgeMap.readingPassages,
          documentExcerpts: docExcerpts,
          model: settings.geminiModel,
        });

        allQuestions.push(...generatedBatch);
      }

      // Re-index cleanly 1..N
      const numberedQuestions = allQuestions.map((q, idx) => ({
        ...q,
        order: idx + 1,
      }));

      // Step 3: Quality Audit
      setProgressPercent(85);
      setProgressStep('Bước 3/4: AI đang tự kiểm tra chất lượng, đáp án và đối chiếu ma trận...');

      const usedPassageTitles = new Set(
        numberedQuestions
          .map((q) => q.readingPassageTitle)
          .filter((t): t is string => Boolean(t && t.trim()))
      );
      const attachedPassages = knowledgeMap.readingPassages
        .filter((p) => usedPassageTitles.size === 0 || usedPassageTitles.has(p.title))
        .map((p) => ({
          title: p.title,
          text: p.fullText || p.excerpt,
          sourceDocName: p.sourceDocName,
          location: p.location,
        }));

      const qualityReport = await auditExamWithAi({
        matrix: parsedMatrix,
        questions: numberedQuestions,
        readingPassages: attachedPassages,
        model: settings.geminiModel,
      });

      const flaggedSet = new Set(qualityReport.flaggedQuestionIds);
      const finalQuestions = numberedQuestions.map((q) =>
        flaggedSet.has(q.id)
          ? {
              ...q,
              qualityFlags: [...(q.qualityFlags ?? []), 'AI đánh dấu cần giáo viên kiểm tra lại'],
            }
          : q
      );

      const totalPoints =
        Math.round(finalQuestions.reduce((s, q) => s + (Number(q.points) || 0), 0) * 100) / 100;

      const newExam: ExamRecord = {
        id: `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: parsedMatrix.title || `Đề ôn tập Tiếng Việt lớp 5`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        matrixId: currentMatrix.id,
        matrixName: currentMatrix.fileName,
        documentIds: chosenDocs.map((d) => d.id),
        documentNames: chosenDocs.map((d) => d.fileName),
        durationMinutes: settings.durationMinutes,
        readingPassages: attachedPassages,
        questions: finalQuestions,
        totalQuestions: finalQuestions.length,
        totalPoints,
        approvedCount: 0,
        isFullyApproved: false,
        knowledgeMap,
        qualityReport,
      };

      setProgressPercent(100);
      setProgressStep('Bước 4/4: Đã hoàn tất và lưu đề ôn tập!');
      await onSaveExam(newExam);
      onNotify(
        'success',
        `Đã tạo thành công bộ đề gồm ${newExam.totalQuestions} câu (${newExam.totalPoints} điểm). Vui lòng rà soát và duyệt từng câu trước khi xuất file.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi tạo đề bằng AI.';
      setGenError(msg);
      onNotify('error', msg);
    } finally {
      setGenerating(false);
    }
  };

  const updateExamQuestions = async (nextQuestions: ExamQuestion[]) => {
    if (!activeExam) return;
    const renumbered = nextQuestions.map((q, idx) => ({ ...q, order: idx + 1 }));
    const approvedCount = renumbered.filter((q) => q.approved).length;
    const totalPoints =
      Math.round(renumbered.reduce((s, q) => s + (Number(q.points) || 0), 0) * 100) / 100;

    await onSaveExam({
      ...activeExam,
      updatedAt: Date.now(),
      questions: renumbered,
      totalQuestions: renumbered.length,
      totalPoints,
      approvedCount,
      isFullyApproved: renumbered.length > 0 && approvedCount === renumbered.length,
    });
  };

  const executeRegenerateQuestion = async (q: ExamQuestion) => {
    if (!activeExam) return;
    setRegeneratingId(q.id);
    onNotify('info', `Đang yêu cầu Gemini tạo lại Câu ${q.order}...`);
    try {
      const chosenDocs = readyDocs.filter((d) => activeExam.documentIds.includes(d.id));
      const matrixRow = linkedMatrixForActiveExam?.parsedMatrix?.rows.find(
        (r) => r.id === q.matrixRowId || r.topic === q.topic
      );
      const regenerated = await regenerateQuestionWithAi({
        question: q,
        matrixRow,
        readingPassages: activeExam.knowledgeMap?.readingPassages ?? [],
        documentExcerpts: buildDocumentExcerpts(chosenDocs.length ? chosenDocs : readyDocs),
        model: settings.geminiModel,
      });

      const nextList = activeExam.questions.map((item) =>
        item.id === q.id
          ? {
              ...item,
              ...regenerated,
              id: item.id,
              order: item.order,
              approved: false,
              teacherEdited: false,
              qualityFlags: [],
            }
          : item
      );
      await updateExamQuestions(nextList);
      onNotify('success', `Đã tạo lại Câu ${q.order}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không tạo lại được câu hỏi.');
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleReAudit = async () => {
    if (!activeExam || !linkedMatrixForActiveExam?.parsedMatrix) return;
    setAuditing(true);
    try {
      const report = await auditExamWithAi({
        matrix: linkedMatrixForActiveExam.parsedMatrix,
        questions: activeExam.questions,
        readingPassages: activeExam.readingPassages,
        model: settings.geminiModel,
      });
      await onSaveExam({
        ...activeExam,
        updatedAt: Date.now(),
        qualityReport: report,
      });
      onNotify('success', 'Đã cập nhật báo cáo kiểm tra chất lượng đề.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi kiểm tra chất lượng.');
    } finally {
      setAuditing(false);
    }
  };

  const handleSaveApprovedToBank = async () => {
    if (!activeExam) return;
    const approvedList = activeExam.questions.filter((q) => q.approved);
    if (approvedList.length === 0) {
      onNotify('error', 'Chưa có câu hỏi nào được đánh dấu duyệt để lưu vào ngân hàng.');
      return;
    }
    const records: BankQuestionRecord[] = approvedList.map((q) => ({
      ...q,
      savedAt: Date.now(),
      sourceExamTitle: activeExam.title,
    }));
    await onSaveToBank(records);
    onNotify('success', `Đã lưu ${records.length} câu hỏi đã duyệt vào Ngân hàng câu hỏi.`);
  };

  const runExport = async (
    label: string,
    fn: () => Promise<void> | void
  ) => {
    if (!activeExam || !exportValidation?.valid) {
      onNotify(
        'error',
        exportValidation?.errors[0] || 'Vui lòng duyệt toàn bộ câu hỏi và đảm bảo khớp ma trận trước khi xuất.'
      );
      return;
    }
    setExportingLabel(label);
    try {
      await fn();
      onNotify('success', `Đã xuất thành công ${label}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : `Lỗi khi xuất ${label}.`);
    } finally {
      setExportingLabel(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tạo đề ôn tập bằng AI</h1>
        <p className="mt-1 text-sm text-slate-600">
          AI tạo duy nhất một đề chuẩn ma trận đã xác nhận, sử dụng đúng văn bản đọc hiểu trong tài
          liệu giáo viên cung cấp.
        </p>
      </div>

      {/* Generation Setup Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3 flex-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ma trận đã xác nhận
              </label>
              {confirmedMatrices.length === 0 ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <span>Chưa có ma trận nào được xác nhận.</span>
                  <button
                    type="button"
                    onClick={onGoToMatrix}
                    className="font-semibold text-blue-800 underline"
                  >
                    Đi tới Phân tích ma trận
                  </button>
                </div>
              ) : (
                <select
                  value={currentMatrix?.id || ''}
                  onChange={(e) => onSelectMatrixId(e.target.value)}
                  className="w-full max-w-xl rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {confirmedMatrices.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.parsedMatrix?.title} ({m.parsedMatrix?.totalQuestions} câu ·{' '}
                      {m.parsedMatrix?.totalPoints} điểm)
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between max-w-xl mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Tài liệu kiến thức sử dụng ({effectiveSelectedDocIds.length}/{readyDocs.length})
                </label>
                {readyDocs.length === 0 && (
                  <button
                    type="button"
                    onClick={onGoToDocuments}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Tải tài liệu
                  </button>
                )}
              </div>
              {readyDocs.length === 0 ? (
                <p className="text-xs text-amber-700">
                  Chưa có tài liệu kiến thức nào sẵn sàng. Vui lòng tải lên Sách giáo khoa Tiếng
                  Việt lớp 5 hoặc Văn bản đọc hiểu.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 max-w-2xl sm:grid-cols-2">
                  {readyDocs.map((doc) => {
                    const checked = effectiveSelectedDocIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                          checked
                            ? 'border-blue-300 bg-blue-50/60 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDocSelection(doc.id)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700"
                        />
                        <span className="truncate font-medium">{doc.fileName}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 lg:pt-5">
            <button
              type="button"
              disabled={generating || !currentMatrix || readyDocs.length === 0}
              onClick={() => void handleGenerateExam()}
              className="inline-flex items-center gap-2.5 rounded-lg bg-blue-700 px-6 py-3.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              {generating ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Sparkles className="h-5 w-5" />
              )}
              <span>{generating ? 'AI đang tạo đề...' : 'TẠO ĐỀ ÔN TẬP BẰNG AI'}</span>
            </button>
          </div>
        </div>

        {/* AI Progress Bar */}
        {generating && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-blue-900">
              <span>{progressStep}</span>
              <span className="tabular-nums">{progressPercent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
              <div
                className="h-full bg-blue-700 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {genError && (
          <div className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-red-600" />
              <span>{genError}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerateExam()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        )}
      </section>

      {/* Active Exam Workspace */}
      {activeExam && (
        <>
          {/* Knowledge Map & Reading Passages */}
          {(activeExam.readingPassages.length > 0 ||
            (activeExam.knowledgeMap?.missingMaterials?.length ?? 0) > 0) && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">
                Văn bản đọc hiểu nguồn & Đối chiếu tài liệu
              </h2>

              {(activeExam.knowledgeMap?.missingMaterials?.length ?? 0) > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
                  <div className="font-semibold">Tài liệu cần bổ sung hoặc lưu ý:</div>
                  <ul className="list-disc pl-5 space-y-1">
                    {activeExam.knowledgeMap?.missingMaterials.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              {activeExam.readingPassages.map((passage, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Văn bản: {passage.title}
                    </h3>
                    <span className="text-xs text-slate-500">
                      Nguồn: {passage.sourceDocName}
                      {passage.location ? ` · ${passage.location}` : ''}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {passage.text}
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* Quality Audit Report */}
          {activeExam.qualityReport && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Báo cáo kiểm tra chất lượng đề
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">{activeExam.qualityReport.summary}</p>
                </div>
                <button
                  type="button"
                  disabled={auditing}
                  onClick={() => void handleReAudit()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
                >
                  <ShieldCheck className="h-4 w-4 text-blue-700" />
                  <span>{auditing ? 'Đang kiểm tra...' : 'Kiểm tra lại chất lượng'}</span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                      <th className="p-3 font-semibold w-40">Tiêu chí</th>
                      <th className="p-3 font-semibold w-36">Trạng thái</th>
                      <th className="p-3 font-semibold">Chi tiết đánh giá</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeExam.qualityReport.criteria.map((c) => (
                      <tr key={c.key}>
                        <td className="p-3 font-semibold text-slate-900">{c.label}</td>
                        <td className="p-3">
                          {c.status === 'pass' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Đạt
                            </span>
                          ) : c.status === 'warning' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Cần xem lại
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-red-700">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Chưa đạt
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-slate-600">{c.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Question Review & Edit List */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{activeExam.title}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span>{activeExam.totalQuestions} câu hỏi</span>
                  <span aria-hidden="true">·</span>
                  <span>Tổng điểm: {activeExam.totalPoints}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeExam.isFullyApproved ? 'font-semibold text-emerald-700' : 'text-amber-700'
                    }
                  >
                    Đã duyệt {activeExam.approvedCount}/{activeExam.totalQuestions} câu
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void updateExamQuestions(
                      activeExam.questions.map((q) => ({ ...q, approved: true }))
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                >
                  <FileCheck2 className="h-4 w-4" />
                  <span>Duyệt toàn bộ câu hỏi</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveApprovedToBank()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <BookmarkPlus className="h-4 w-4 text-blue-700" />
                  <span>Lưu câu đã duyệt vào Ngân hàng</span>
                </button>
              </div>
            </div>

            {linkedMatrixForActiveExam?.parsedMatrix &&
              (activeExam.totalQuestions !== linkedMatrixForActiveExam.parsedMatrix.totalQuestions ||
                Math.abs(
                  activeExam.totalPoints - linkedMatrixForActiveExam.parsedMatrix.totalPoints
                ) > 0.01) && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Cảnh báo lệch ma trận: Đề hiện tại có {activeExam.totalQuestions} câu (
                    {activeExam.totalPoints} điểm), trong khi ma trận đã xác nhận quy định{' '}
                    {linkedMatrixForActiveExam.parsedMatrix.totalQuestions} câu (
                    {linkedMatrixForActiveExam.parsedMatrix.totalPoints} điểm).
                  </span>
                </div>
              )}

            <div className="space-y-4">
              {activeExam.questions.map((q) => {
                const expanded = Boolean(expandedQuestionIds[q.id]);
                const hasFlags = (q.qualityFlags?.length ?? 0) > 0;
                return (
                  <div
                    key={q.id}
                    className={`rounded-xl border p-5 transition-colors ${
                      hasFlags
                        ? 'border-amber-300 bg-amber-50/30'
                        : q.approved
                        ? 'border-emerald-200 bg-white'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                          <span className="font-bold text-slate-900">Câu {q.order}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-800">{q.points} điểm</span>
                          <span aria-hidden="true">·</span>
                          <span>{QUESTION_TYPE_LABELS[q.type]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{COGNITIVE_LEVEL_LABELS[q.level]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{q.topic}</span>
                          <span aria-hidden="true">·</span>
                          <span className={q.approved ? 'font-semibold text-emerald-700' : 'text-amber-700'}>
                            {q.approved ? 'Đã duyệt' : 'Chờ duyệt'}
                          </span>
                        </div>

                        <p className="text-sm font-medium leading-relaxed text-slate-900">
                          {q.content}
                        </p>

                        {q.options && q.options.length > 0 && (
                          <div className="grid grid-cols-1 gap-1.5 pl-3 pt-1 sm:grid-cols-2">
                            {q.options.map((opt, idx) => (
                              <div key={idx} className="text-sm text-slate-700">
                                {opt}
                              </div>
                            ))}
                          </div>
                        )}

                        {q.matchingPairs && q.matchingPairs.length > 0 && (
                          <div className="overflow-x-auto rounded border border-slate-200 mt-2 max-w-xl">
                            <table className="w-full border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                  <th className="p-2 text-left">Cột A</th>
                                  <th className="p-2 text-left">Cột B</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {q.matchingPairs.map((p, i) => (
                                  <tr key={i}>
                                    <td className="p-2">
                                      {i + 1}. {p.left}
                                    </td>
                                    <td className="p-2">
                                      {String.fromCharCode(97 + i)}. {p.right}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {hasFlags && (
                          <p className="text-xs font-medium text-amber-800">
                            Lưu ý kiểm tra: {q.qualityFlags?.join('; ')}
                          </p>
                        )}
                      </div>

                      {/* Question Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void updateExamQuestions(
                              activeExam.questions.map((item) =>
                                item.id === q.id ? { ...item, approved: !item.approved } : item
                              )
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                            q.approved
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>{q.approved ? 'Đã duyệt' : 'Duyệt câu'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedQuestionIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          {expanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          <span>Chi tiết</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEditingQuestion(q)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Sửa</span>
                        </button>

                        <button
                          type="button"
                          disabled={regeneratingId === q.id}
                          onClick={() => {
                            if (q.teacherEdited) {
                              setConfirmRegen(q);
                            } else {
                              void executeRegenerateQuestion(q);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${regeneratingId === q.id ? 'animate-spin' : ''}`}
                          />
                          <span>Tạo lại</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const cloned: ExamQuestion = {
                              ...q,
                              id: `q_${Date.now()}_clone`,
                              approved: false,
                            };
                            const idx = activeExam.questions.findIndex((i) => i.id === q.id);
                            const next = [...activeExam.questions];
                            next.splice(idx + 1, 0, cloned);
                            void updateExamQuestions(next);
                            onNotify('success', `Đã nhân bản Câu ${q.order}.`);
                          }}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                          title="Nhân bản câu hỏi"
                          aria-label="Nhân bản câu hỏi"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteQ(q)}
                          className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                          title="Xóa câu hỏi"
                          aria-label="Xóa câu hỏi"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="mt-4 border-t border-slate-100 pt-3.5 text-xs leading-relaxed text-slate-700 space-y-1.5">
                        <div>
                          <strong className="text-emerald-800">Đáp án đúng:</strong>{' '}
                          {q.correctAnswers?.length ? q.correctAnswers.join('; ') : q.correctAnswer}
                        </div>
                        <div>
                          <strong>Giải thích:</strong> {q.explanation}
                        </div>
                        {q.gradingGuide && (
                          <div>
                            <strong>Hướng dẫn chấm:</strong> {q.gradingGuide}
                          </div>
                        )}
                        <div>
                          <strong>Yêu cầu cần đạt:</strong> {q.learningOutcome}
                        </div>
                        <div className="text-slate-500">
                          <strong>Nguồn tài liệu:</strong> {q.sourceDocName}
                          {q.sourceLocation ? ` (${q.sourceLocation})` : ''}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Export Section: Two Separate Files */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Xuất đề chính thức (2 tệp riêng biệt)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Tệp học sinh hoàn toàn không chứa đáp án hay lời giải. Chỉ cho phép xuất sau khi
                giáo viên duyệt toàn bộ câu hỏi và khớp ma trận.
              </p>
            </div>

            {exportValidation && !exportValidation.valid && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
                <div className="font-semibold">Điều kiện cần hoàn tất trước khi xuất tệp:</div>
                <ul className="list-disc pl-5 space-y-1">
                  {exportValidation.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* File 1: Student Exam */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  TỆP 1: ĐỀ DÀNH CHO HỌC SINH
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Khổ A4, font {settings.fontFamily} cỡ {settings.fontSize}pt, có khung Trường / Họ
                  tên / Lớp, đánh số câu tự động, giữ liền mạch câu hỏi và phương án. Không kèm đáp
                  án.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={!exportValidation?.valid || Boolean(exportingLabel)}
                    onClick={() =>
                      void runExport('Đề học sinh (.docx)', () =>
                        exportStudentDocx(activeExam, settings)
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {exportingLabel === 'Đề học sinh (.docx)'
                        ? 'Đang tạo Word...'
                        : 'Xuất Word (.docx)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!exportValidation?.valid || Boolean(exportingLabel)}
                    onClick={() =>
                      void runExport('Đề học sinh (.pdf)', () =>
                        exportStudentPdf(activeExam, settings)
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {exportingLabel === 'Đề học sinh (.pdf)'
                        ? 'Đang tạo PDF...'
                        : 'Xuất PDF (.pdf)'}
                    </span>
                  </button>
                </div>
              </div>

              {/* File 2: Teacher Answer Key */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  TỆP 2: ĐÁP ÁN DÀNH CHO GIÁO VIÊN
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Bao gồm bảng đáp án nhanh, đáp án chi tiết từng câu, giải thích, điểm số, chủ đề,
                  mức độ, yêu cầu cần đạt, nguồn tài liệu và hướng dẫn chấm.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={!exportValidation?.valid || Boolean(exportingLabel)}
                    onClick={() =>
                      void runExport('Đáp án giáo viên (.docx)', () =>
                        exportTeacherDocx(activeExam, settings)
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {exportingLabel === 'Đáp án giáo viên (.docx)'
                        ? 'Đang tạo Word...'
                        : 'Xuất Word (.docx)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!exportValidation?.valid || Boolean(exportingLabel)}
                    onClick={() =>
                      void runExport('Đáp án giáo viên (.pdf)', () =>
                        exportTeacherPdf(activeExam, settings)
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {exportingLabel === 'Đáp án giáo viên (.pdf)'
                        ? 'Đang tạo PDF...'
                        : 'Xuất PDF (.pdf)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!exportValidation?.valid || Boolean(exportingLabel)}
                    onClick={() =>
                      void runExport('Bảng Excel (.xlsx)', () =>
                        exportQuestionsToExcel(
                          activeExam.questions,
                          `${activeExam.title.replace(/\s+/g, '_')}_DapAn.xlsx`
                        )
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>Xuất Excel</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {editingQuestion && (
        <QuestionEditModal
          question={editingQuestion}
          onClose={() => setEditingQuestion(null)}
          onSave={async (updated) => {
            if (!activeExam) return;
            const next = activeExam.questions.map((q) =>
              q.id === updated.id ? updated : q
            );
            await updateExamQuestions(next);
            setEditingQuestion(null);
            onNotify('success', `Đã cập nhật Câu ${updated.order}.`);
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(confirmRegen)}
        title="Xác nhận tạo lại câu hỏi đã chỉnh sửa"
        message={`Câu ${confirmRegen?.order} đã được thầy/cô chỉnh sửa thủ công. Tạo lại bằng AI sẽ thay thế nội dung hiện tại. Thầy/cô có muốn tiếp tục không?`}
        confirmLabel="Tạo lại bằng AI"
        onCancel={() => setConfirmRegen(null)}
        onConfirm={() => {
          const target = confirmRegen;
          setConfirmRegen(null);
          if (target) void executeRegenerateQuestion(target);
        }}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteQ)}
        title="Xác nhận xóa câu hỏi"
        message={`Thầy/cô có chắc chắn muốn xóa Câu ${confirmDeleteQ?.order} khỏi đề này không?`}
        confirmLabel="Xóa câu hỏi"
        danger
        onCancel={() => setConfirmDeleteQ(null)}
        onConfirm={async () => {
          if (!confirmDeleteQ || !activeExam) return;
          const next = activeExam.questions.filter((q) => q.id !== confirmDeleteQ.id);
          setConfirmDeleteQ(null);
          await updateExamQuestions(next);
          onNotify('success', 'Đã xóa câu hỏi.');
        }}
      />
    </div>
  );
};
