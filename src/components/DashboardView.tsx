import React from 'react';
import {
  Archive,
  BookMarked,
  CheckCircle2,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  RefreshCw,
  Sparkles,
  Upload,
  WifiOff,
} from 'lucide-react';
import type {
  AppSettings,
  BankQuestionRecord,
  ExamRecord,
  KnowledgeDocumentRecord,
  MatrixFileRecord,
  NavSection,
} from '../types';
import type { AiStatusResponse, AiTestResponse } from '../services/aiClient';

interface DashboardViewProps {
  matrices: MatrixFileRecord[];
  documents: KnowledgeDocumentRecord[];
  exams: ExamRecord[];
  bankQuestions: BankQuestionRecord[];
  settings: AppSettings;
  aiStatus: AiStatusResponse | null;
  aiTestResult: AiTestResponse | null;
  testingAi: boolean;
  onTestAi: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenExam: (examId: string) => void;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  matrices,
  documents,
  exams,
  bankQuestions,
  settings,
  aiStatus,
  aiTestResult,
  testingAi,
  onTestAi,
  onNavigate,
  onOpenExam,
}) => {
  const isConnected = aiStatus?.configured && (aiTestResult ? aiTestResult.ok : true);

  return (
    <div className="space-y-8">
      {/* Hero Action Header */}
      <div className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Trợ lý AI Tạo Đề Ôn Tập Tiếng Việt Lớp 5
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Tải ma trận đề kiểm tra Word và tài liệu sách giáo khoa để AI phân tích chuẩn 3 mức độ
            Nhận biết – Kết nối – Vận dụng, soạn đề đồng bộ cùng đáp án và hướng dẫn chấm chi tiết.
          </p>
        </div>
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('generator')}
            className="inline-flex items-center gap-2.5 rounded-lg bg-blue-700 px-6 py-3.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            <Sparkles className="h-5 w-5" />
            <span>TẠO ĐỀ MỚI</span>
          </button>
        </div>
      </div>

      {/* 4 Summary Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Tổng số ma trận</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">{matrices.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {matrices.filter((m) => m.confirmed).length} ma trận đã xác nhận
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Tổng số tài liệu</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">{documents.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {documents.filter((d) => d.status === 'ready').length} tài liệu sẵn sàng
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Bộ đề đã tạo</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">{exams.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {exams.filter((e) => e.isFullyApproved).length} bộ đề đã duyệt hoàn chỉnh
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Câu hỏi đã lưu</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
            {bankQuestions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Trong ngân hàng câu hỏi</p>
        </div>
      </div>

      {/* Quick Actions & AI Connection Status */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">Thao tác nhanh</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate('generator')}
              className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-3 text-left text-sm font-semibold text-blue-800 hover:bg-blue-100/70"
            >
              <FilePlus2 className="h-5 w-5 shrink-0 text-blue-700" />
              <span>Tạo đề mới theo ma trận</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-blue-700" />
              <span>Tải ma trận Word (.docx)</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <Upload className="h-5 w-5 shrink-0 text-blue-700" />
              <span>Tải sách giáo khoa & tài liệu</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bank')}
              className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <BookMarked className="h-5 w-5 shrink-0 text-blue-700" />
              <span>Mở ngân hàng câu hỏi</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('backup')}
              className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 sm:col-span-2"
            >
              <Archive className="h-5 w-5 shrink-0 text-blue-700" />
              <span>Sao lưu dữ liệu về máy tính</span>
            </button>
          </div>
        </div>

        {/* AI Connection Status */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Trạng thái kết nối AI</h2>
            <div className="mt-4 flex items-start gap-3">
              {isConnected ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              )}
              <div className="text-sm">
                <p className="font-semibold text-slate-900">
                  {!aiStatus
                    ? 'Đang kiểm tra cấu hình...'
                    : !aiStatus.configured
                    ? 'Chưa có khóa kết nối Gemini'
                    : aiTestResult && !aiTestResult.ok
                    ? 'Kết nối Gemini gặp sự cố'
                    : 'Sẵn sàng kết nối Google Gemini'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {aiTestResult?.ok
                    ? `${aiTestResult.message} (${aiTestResult.latencyMs} ms)`
                    : aiTestResult?.error
                    ? aiTestResult.error
                    : `Mô hình đang chọn: ${settings.geminiModel}. Khóa API được quản lý an toàn ở máy chủ.`}
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={testingAi}
            onClick={onTestAi}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${testingAi ? 'animate-spin' : ''}`} />
            <span>{testingAi ? 'Đang kiểm tra...' : 'Kiểm tra kết nối Gemini'}</span>
          </button>
        </div>
      </div>

      {/* Recent Exams */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <h2 className="text-base font-semibold text-slate-900">Các đề gần đây</h2>
          {exams.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-sm font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Xem toàn bộ lịch sử
            </button>
          )}
        </div>

        {exams.length === 0 ? (
          <div className="py-10 text-center">
            <FolderOpen className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Chưa có bộ đề ôn tập nào được tạo.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Hãy bắt đầu bằng cách tải ma trận Word và tài liệu Tiếng Việt lớp 5.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              Tải tài liệu ngay
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {exams.slice(0, 5).map((exam) => (
              <div
                key={exam.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenExam(exam.id)}
                    className="text-left text-sm font-semibold text-slate-900 hover:text-blue-700 truncate block max-w-full"
                  >
                    {exam.title}
                  </button>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                    <span>{formatDate(exam.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{exam.totalQuestions} câu</span>
                    <span aria-hidden="true">·</span>
                    <span>{exam.totalPoints} điểm</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        exam.isFullyApproved ? 'font-medium text-emerald-700' : 'text-amber-700'
                      }
                    >
                      {exam.isFullyApproved
                        ? 'Đã duyệt toàn bộ'
                        : `Đã duyệt ${exam.approvedCount}/${exam.totalQuestions} câu`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenExam(exam.id)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Mở đề
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
