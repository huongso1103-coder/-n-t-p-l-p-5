import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AppSettings, MatrixFileRecord, MatrixRow, ParsedMatrix } from '../types';
import { analyzeMatrixWithAi } from '../services/aiClient';

interface MatrixAnalysisViewProps {
  matrices: MatrixFileRecord[];
  selectedMatrixId: string | null;
  settings: AppSettings;
  onSelectMatrixId: (id: string) => void;
  onSaveMatrix: (matrix: MatrixFileRecord) => Promise<void>;
  onConfirmedProceed: (matrixId: string) => void;
  onGoToDocuments: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export interface MatrixValidationReport {
  valid: boolean;
  warnings: string[];
  computedTotalQuestions: number;
  computedTotalPoints: number;
  level1Total: number;
  level2Total: number;
  level3Total: number;
}

export function validateParsedMatrix(parsed?: ParsedMatrix): MatrixValidationReport {
  if (!parsed || parsed.rows.length === 0) {
    return {
      valid: false,
      warnings: ['Ma trận chưa có dữ liệu hàng nào.'],
      computedTotalQuestions: 0,
      computedTotalPoints: 0,
      level1Total: 0,
      level2Total: 0,
      level3Total: 0,
    };
  }

  const warnings: string[] = [...(parsed.aiWarnings ?? [])];
  let computedTotalQuestions = 0;
  let computedTotalPoints = 0;
  let level1Total = 0;
  let level2Total = 0;
  let level3Total = 0;

  parsed.rows.forEach((row, idx) => {
    const label = row.topic?.trim() || `Hàng ${idx + 1}`;
    const levelSum = (row.level1Count || 0) + (row.level2Count || 0) + (row.level3Count || 0);
    level1Total += row.level1Count || 0;
    level2Total += row.level2Count || 0;
    level3Total += row.level3Count || 0;
    computedTotalQuestions += row.totalCount || 0;
    computedTotalPoints += Number(row.totalPoints) || 0;

    if (!row.topic?.trim()) {
      warnings.push(`Hàng ${idx + 1}: Thiếu tên Chủ đề.`);
    }
    if (!row.learningOutcome?.trim()) {
      warnings.push(`"${label}": Thiếu Yêu cầu cần đạt.`);
    }
    if (levelSum !== (row.totalCount || 0)) {
      warnings.push(
        `"${label}": Tổng 3 mức độ (${levelSum} câu) không khớp cột Tổng câu (${row.totalCount} câu).`
      );
    }
    if ((row.totalCount || 0) > 0 && (Number(row.totalPoints) || 0) <= 0) {
      warnings.push(`"${label}": Có ${row.totalCount} câu nhưng Tổng điểm đang bằng 0.`);
    }
    if ((row.totalCount || 0) === 0 && (Number(row.totalPoints) || 0) > 0) {
      warnings.push(`"${label}": Có ${row.totalPoints} điểm nhưng số câu bằng 0.`);
    }
  });

  computedTotalPoints = Math.round(computedTotalPoints * 100) / 100;

  if (parsed.totalQuestions !== computedTotalQuestions) {
    warnings.push(
      `Tổng số câu khai báo ở bảng (${parsed.totalQuestions}) khác tổng các hàng (${computedTotalQuestions}).`
    );
  }
  if (Math.abs((parsed.totalPoints || 0) - computedTotalPoints) > 0.01) {
    warnings.push(
      `Tổng điểm khai báo ở bảng (${parsed.totalPoints}) khác tổng điểm các hàng (${computedTotalPoints}).`
    );
  }
  if (computedTotalQuestions === 0) {
    warnings.push('Tổng số câu hỏi của ma trận đang bằng 0.');
  }

  return {
    valid: warnings.length === 0 && computedTotalQuestions > 0,
    warnings,
    computedTotalQuestions,
    computedTotalPoints,
    level1Total,
    level2Total,
    level3Total,
  };
}

export const MatrixAnalysisView: React.FC<MatrixAnalysisViewProps> = ({
  matrices,
  selectedMatrixId,
  settings,
  onSelectMatrixId,
  onSaveMatrix,
  onConfirmedProceed,
  onGoToDocuments,
  onNotify,
}) => {
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const activeMatrix = useMemo(
    () => matrices.find((m) => m.id === selectedMatrixId) ?? matrices[0] ?? null,
    [matrices, selectedMatrixId]
  );

  const validation = useMemo(
    () => validateParsedMatrix(activeMatrix?.parsedMatrix),
    [activeMatrix?.parsedMatrix]
  );

  const handleAnalyze = async () => {
    if (!activeMatrix) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    onNotify(
      'info',
      `Đang gửi cấu trúc tệp "${activeMatrix.fileName}" tới Google Gemini để phân tích ma trận...`
    );

    try {
      const parsed = await analyzeMatrixWithAi({
        fileName: activeMatrix.fileName,
        rawText: activeMatrix.rawText,
        tables: activeMatrix.tables,
        model: settings.geminiModel,
      });

      await onSaveMatrix({
        ...activeMatrix,
        parsedMatrix: parsed,
        confirmed: false,
      });
      onNotify('success', 'Đã phân tích xong ma trận. Vui lòng kiểm tra kỹ trước khi xác nhận.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi phân tích ma trận.';
      setAnalyzeError(msg);
      onNotify('error', msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const updateParsed = async (updater: (prev: ParsedMatrix) => ParsedMatrix) => {
    if (!activeMatrix?.parsedMatrix) return;
    const next = updater(activeMatrix.parsedMatrix);
    await onSaveMatrix({
      ...activeMatrix,
      parsedMatrix: next,
      confirmed: false,
    });
  };

  const handleRowChange = async (
    rowId: string,
    field: keyof MatrixRow,
    value: string | number
  ) => {
    await updateParsed((prev) => {
      const nextRows = prev.rows.map((r) => {
        if (r.id !== rowId) return r;
        const updated = { ...r, [field]: value };
        if (field === 'level1Count' || field === 'level2Count' || field === 'level3Count') {
          updated.totalCount =
            (Number(updated.level1Count) || 0) +
            (Number(updated.level2Count) || 0) +
            (Number(updated.level3Count) || 0);
        }
        return updated;
      });
      const totalQuestions = nextRows.reduce((s, r) => s + (Number(r.totalCount) || 0), 0);
      const totalPoints =
        Math.round(nextRows.reduce((s, r) => s + (Number(r.totalPoints) || 0), 0) * 100) / 100;
      return {
        ...prev,
        rows: nextRows,
        totalQuestions,
        totalPoints,
        aiWarnings: [], // teacher has manually reviewed/edited
      };
    });
  };

  const handleAddRow = async () => {
    await updateParsed((prev) => ({
      ...prev,
      rows: [
        ...prev.rows,
        {
          id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          topic: 'Chủ đề mới',
          knowledgeContent: '',
          learningOutcome: '',
          level1Count: 1,
          level2Count: 0,
          level3Count: 0,
          questionTypes: '',
          totalCount: 1,
          totalPoints: 1,
        },
      ],
      totalQuestions: prev.totalQuestions + 1,
      totalPoints: Math.round((prev.totalPoints + 1) * 100) / 100,
    }));
  };

  const handleDeleteRow = async (rowId: string) => {
    await updateParsed((prev) => {
      const nextRows = prev.rows.filter((r) => r.id !== rowId);
      return {
        ...prev,
        rows: nextRows,
        totalQuestions: nextRows.reduce((s, r) => s + (Number(r.totalCount) || 0), 0),
        totalPoints:
          Math.round(nextRows.reduce((s, r) => s + (Number(r.totalPoints) || 0), 0) * 100) / 100,
      };
    });
  };

  const handleConfirmAndProceed = async () => {
    if (!activeMatrix?.parsedMatrix) return;
    await onSaveMatrix({
      ...activeMatrix,
      confirmed: true,
      confirmedAt: Date.now(),
    });
    onNotify('success', 'Đã xác nhận ma trận. Chuyển sang bước Tạo đề ôn tập.');
    onConfirmedProceed(activeMatrix.id);
  };

  if (matrices.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <h1 className="text-xl font-bold text-slate-900">Phân tích ma trận</h1>
        <p className="mt-2 text-sm text-slate-600">
          Chưa có tệp ma trận Word (.docx) nào. Vui lòng tải lên tệp ma trận trước.
        </p>
        <button
          type="button"
          onClick={onGoToDocuments}
          className="mt-5 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800"
        >
          Đi tới Quản lý tài liệu
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Phân tích & Xác nhận ma trận</h1>
          <p className="mt-1 text-sm text-slate-600">
            AI trích xuất dữ liệu ma trận theo đúng 3 mức độ: Nhận biết – Kết nối – Vận dụng. Thầy/cô
            có thể chỉnh sửa mọi ô trước khi xác nhận.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeMatrix?.id || ''}
            onChange={(e) => onSelectMatrixId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            {matrices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fileName} {m.confirmed ? '(Đã xác nhận)' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={analyzing || !activeMatrix}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
          >
            {analyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {analyzing
                ? 'Đang phân tích ma trận...'
                : activeMatrix?.parsedMatrix
                ? 'Phân tích lại bằng AI'
                : 'Phân tích ma trận bằng AI'}
            </span>
          </button>
        </div>
      </div>

      {analyzeError && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-red-600" />
            <span>{analyzeError}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      {!activeMatrix?.parsedMatrix ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            Ma trận "{activeMatrix?.fileName}" chưa được phân tích.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Nhấn nút "Phân tích ma trận bằng AI" ở góc trên để đọc dữ liệu bảng và 3 mức độ nhận
            thức.
          </p>
        </div>
      ) : (
        <>
          {/* Metadata Header */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-500">Tên đề / Ma trận</label>
              <input
                type="text"
                value={activeMatrix.parsedMatrix.title}
                onChange={(e) =>
                  void updateParsed((p) => ({ ...p, title: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Môn học</label>
              <input
                type="text"
                value={activeMatrix.parsedMatrix.subject}
                onChange={(e) =>
                  void updateParsed((p) => ({ ...p, subject: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Khối lớp</label>
              <input
                type="text"
                value={activeMatrix.parsedMatrix.grade}
                onChange={(e) =>
                  void updateParsed((p) => ({ ...p, grade: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div className="flex flex-col justify-center rounded-lg bg-slate-50 px-4 py-2 text-sm tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-600">Tổng số câu:</span>
                <strong className="text-slate-900">{validation.computedTotalQuestions}</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-600">Tổng điểm:</span>
                <strong className="text-blue-800">{validation.computedTotalPoints}</strong>
              </div>
            </div>
          </div>

          {/* Validation Panel */}
          <div
            className={`rounded-xl border p-4 ${
              validation.warnings.length > 0
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-emerald-200 bg-emerald-50/70'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              {validation.warnings.length > 0 ? (
                <>
                  <AlertTriangle className="h-4.5 w-4.5 text-amber-700" />
                  <span className="text-amber-900">
                    Cảnh báo kiểm tra ma trận ({validation.warnings.length} điểm cần xem lại)
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4.5 w-4.5 text-emerald-700" />
                  <span className="text-emerald-900">
                    Ma trận hợp lệ: {validation.computedTotalQuestions} câu (Nhận biết:{' '}
                    {validation.level1Total} · Kết nối: {validation.level2Total} · Vận dụng:{' '}
                    {validation.level3Total}) · Tổng {validation.computedTotalPoints} điểm
                  </span>
                </>
              )}
            </div>
            {validation.warnings.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs leading-relaxed text-amber-900 space-y-1">
                {validation.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Editable Matrix Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Bảng chi tiết ma trận (Nhấp trực tiếp vào ô để chỉnh sửa)
              </h2>
              <button
                type="button"
                onClick={() => void handleAddRow()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm hàng</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                    <th className="p-3 font-semibold min-w-[140px]">Chủ đề</th>
                    <th className="p-3 font-semibold min-w-[180px]">Nội dung kiến thức</th>
                    <th className="p-3 font-semibold min-w-[200px]">Yêu cầu cần đạt</th>
                    <th className="p-3 font-semibold w-20 text-center">Nhận biết</th>
                    <th className="p-3 font-semibold w-20 text-center">Kết nối</th>
                    <th className="p-3 font-semibold w-20 text-center">Vận dụng</th>
                    <th className="p-3 font-semibold w-20 text-center">Tổng câu</th>
                    <th className="p-3 font-semibold w-24 text-center">Tổng điểm</th>
                    <th className="p-3 font-semibold min-w-[130px]">Dạng câu hỏi</th>
                    <th className="p-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeMatrix.parsedMatrix.rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                      <td className="p-2">
                        <textarea
                          rows={2}
                          value={row.topic}
                          onChange={(e) => void handleRowChange(row.id, 'topic', e.target.value)}
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <textarea
                          rows={2}
                          value={row.knowledgeContent}
                          onChange={(e) =>
                            void handleRowChange(row.id, 'knowledgeContent', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <textarea
                          rows={2}
                          value={row.learningOutcome}
                          onChange={(e) =>
                            void handleRowChange(row.id, 'learningOutcome', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={row.level1Count}
                          onChange={(e) =>
                            void handleRowChange(
                              row.id,
                              'level1Count',
                              Math.max(0, parseInt(e.target.value || '0', 10))
                            )
                          }
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-center text-xs tabular-nums"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={row.level2Count}
                          onChange={(e) =>
                            void handleRowChange(
                              row.id,
                              'level2Count',
                              Math.max(0, parseInt(e.target.value || '0', 10))
                            )
                          }
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-center text-xs tabular-nums"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={row.level3Count}
                          onChange={(e) =>
                            void handleRowChange(
                              row.id,
                              'level3Count',
                              Math.max(0, parseInt(e.target.value || '0', 10))
                            )
                          }
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-center text-xs tabular-nums"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={row.totalCount}
                          onChange={(e) =>
                            void handleRowChange(
                              row.id,
                              'totalCount',
                              Math.max(0, parseInt(e.target.value || '0', 10))
                            )
                          }
                          className="w-full rounded border border-slate-200 bg-slate-50 p-1.5 text-center text-xs font-semibold tabular-nums"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          step={0.25}
                          value={row.totalPoints}
                          onChange={(e) =>
                            void handleRowChange(
                              row.id,
                              'totalPoints',
                              Math.max(0, parseFloat(e.target.value || '0'))
                            )
                          }
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-center text-xs font-semibold text-blue-800 tabular-nums"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          placeholder="Tự chọn phù hợp"
                          value={row.questionTypes}
                          onChange={(e) =>
                            void handleRowChange(row.id, 'questionTypes', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white p-1.5 text-xs text-slate-800"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => void handleDeleteRow(row.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="Xóa hàng"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
            <div className="text-xs text-slate-600">
              {activeMatrix.confirmed
                ? 'Ma trận này đã được xác nhận. Nếu thầy/cô vừa chỉnh sửa, hãy nhấn xác nhận lại.'
                : 'Chỉ sau khi thầy/cô xác nhận ma trận, chức năng Tạo đề ôn tập mới được kích hoạt.'}
            </div>
            <button
              type="button"
              disabled={validation.computedTotalQuestions === 0}
              onClick={() => void handleConfirmAndProceed()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <span>XÁC NHẬN MA TRẬN VÀ TIẾP TỤC</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
};
