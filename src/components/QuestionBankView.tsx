import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  Download,
  Edit3,
  Eye,
  PlusCircle,
  Search,
  Trash2,
} from 'lucide-react';
import {
  COGNITIVE_LEVEL_LABELS,
  QUESTION_TYPE_LABELS,
  type BankQuestionRecord,
  type CognitiveLevel,
  type ExamQuestion,
} from '../types';
import { exportQuestionsToExcel } from '../services/exporters';
import { ConfirmModal } from './ConfirmModal';
import { QuestionEditModal } from './QuestionEditModal';

interface QuestionBankViewProps {
  bankQuestions: BankQuestionRecord[];
  hasActiveExam: boolean;
  onSaveQuestion: (q: BankQuestionRecord) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onReuseIntoExam: (q: BankQuestionRecord) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({
  bankQuestions,
  hasActiveExam,
  onSaveQuestion,
  onDeleteQuestion,
  onReuseIntoExam,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState<'all' | CognitiveLevel>('all');
  const [viewing, setViewing] = useState<BankQuestionRecord | null>(null);
  const [editing, setEditing] = useState<BankQuestionRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BankQuestionRecord | null>(null);

  const topics = useMemo(() => {
    const set = new Set<string>();
    bankQuestions.forEach((q) => {
      if (q.topic?.trim()) set.add(q.topic.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [bankQuestions]);

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (topicFilter !== 'all' && q.topic !== topicFilter) return false;
      if (levelFilter !== 'all' && q.level !== levelFilter) return false;
      if (!kw) return true;
      return (
        q.content.toLowerCase().includes(kw) ||
        q.topic.toLowerCase().includes(kw) ||
        q.correctAnswer.toLowerCase().includes(kw) ||
        (q.sourceDocName || '').toLowerCase().includes(kw)
      );
    });
  }, [bankQuestions, search, topicFilter, levelFilter]);

  const handleExportExcel = () => {
    if (filtered.length === 0) {
      onNotify('error', 'Không có câu hỏi nào trong danh sách lọc để xuất Excel.');
      return;
    }
    exportQuestionsToExcel(filtered, 'Ngan_Hang_Cau_Hoi_Tieng_Viet_5.xlsx');
    onNotify('success', `Đã xuất ${filtered.length} câu hỏi ra tệp Excel.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Ngân hàng câu hỏi</h1>
          <p className="mt-1 text-sm text-slate-600">
            Lưu trữ các câu hỏi đã được giáo viên duyệt để tìm kiếm, tái sử dụng và xuất Excel.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportExcel}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap self-start"
        >
          <Download className="h-4 w-4" />
          <span>Xuất Excel ({filtered.length})</span>
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Tìm theo nội dung, chủ đề, nguồn..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          value={topicFilter}
          onChange={(e) => setTopicFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
        >
          <option value="all">Tất cả chủ đề</option>
          {topics.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value as 'all' | CognitiveLevel)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
        >
          <option value="all">Tất cả mức độ</option>
          {(Object.keys(COGNITIVE_LEVEL_LABELS) as CognitiveLevel[]).map((k) => (
            <option key={k} value={k}>
              {COGNITIVE_LEVEL_LABELS[k]}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <BookMarked className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            {bankQuestions.length === 0
              ? 'Ngân hàng câu hỏi chưa có câu nào.'
              : 'Không tìm thấy câu hỏi phù hợp với bộ lọc.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Hãy duyệt câu hỏi trong phần Tạo đề ôn tập rồi chọn "Lưu câu đã duyệt vào Ngân hàng".
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span className="font-semibold text-slate-900">#{idx + 1}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-blue-800">{q.topic}</span>
                  <span aria-hidden="true">·</span>
                  <span>{COGNITIVE_LEVEL_LABELS[q.level]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{QUESTION_TYPE_LABELS[q.type]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{q.points} điểm</span>
                </div>
                <p className="text-sm font-medium text-slate-900">{q.content}</p>
                <p className="text-xs text-emerald-800">
                  <strong>Đáp án:</strong>{' '}
                  {q.correctAnswers?.length ? q.correctAnswers.join('; ') : q.correctAnswer}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewing(viewing?.id === q.id ? null : q)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Xem</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(q)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Sửa</span>
                </button>
                {hasActiveExam && (
                  <button
                    type="button"
                    onClick={() => void onReuseIntoExam(q)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    <span>Đưa vào đề</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmDelete(q)}
                  className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                  aria-label="Xóa câu hỏi khỏi ngân hàng"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {viewing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-3 text-sm">
            <h3 className="text-base font-bold text-slate-900">Chi tiết câu hỏi</h3>
            <p className="font-medium text-slate-900">{viewing.content}</p>
            {viewing.options?.length ? (
              <ul className="list-disc pl-5 text-slate-700 space-y-1">
                {viewing.options.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            ) : null}
            <p>
              <strong className="text-emerald-800">Đáp án:</strong>{' '}
              {viewing.correctAnswers?.length
                ? viewing.correctAnswers.join('; ')
                : viewing.correctAnswer}
            </p>
            <p>
              <strong>Giải thích:</strong> {viewing.explanation}
            </p>
            {viewing.gradingGuide && (
              <p>
                <strong>Hướng dẫn chấm:</strong> {viewing.gradingGuide}
              </p>
            )}
            <p className="text-xs text-slate-500">
              Yêu cầu cần đạt: {viewing.learningOutcome} · Nguồn: {viewing.sourceDocName}{' '}
              {viewing.sourceLocation ? `(${viewing.sourceLocation})` : ''}
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <QuestionEditModal
          question={editing}
          onClose={() => setEditing(null)}
          onSave={async (updated: ExamQuestion) => {
            await onSaveQuestion({
              ...updated,
              savedAt: editing.savedAt,
              sourceExamTitle: editing.sourceExamTitle,
            });
            setEditing(null);
            onNotify('success', 'Đã cập nhật câu hỏi trong ngân hàng.');
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Xóa khỏi ngân hàng câu hỏi"
        message="Thầy/cô có chắc chắn muốn xóa câu hỏi này khỏi Ngân hàng câu hỏi không?"
        confirmLabel="Xóa"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await onDeleteQuestion(confirmDelete.id);
          setConfirmDelete(null);
          onNotify('success', 'Đã xóa câu hỏi khỏi ngân hàng.');
        }}
      />
    </div>
  );
};
