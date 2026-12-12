import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  COGNITIVE_LEVEL_LABELS,
  QUESTION_TYPE_LABELS,
  type CognitiveLevel,
  type ExamQuestion,
  type QuestionType,
} from '../types';

interface QuestionEditModalProps {
  question: ExamQuestion;
  onSave: (updated: ExamQuestion) => void;
  onClose: () => void;
}

export const QuestionEditModal: React.FC<QuestionEditModalProps> = ({
  question,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<ExamQuestion>({
    ...question,
    options: question.options ? [...question.options] : [],
    correctAnswers: question.correctAnswers ? [...question.correctAnswers] : [],
    matchingPairs: question.matchingPairs
      ? question.matchingPairs.map((p) => ({ ...p }))
      : [],
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...form,
      points: Number(form.points) || 0,
      teacherEdited: true,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-bold text-slate-900">
            Chỉnh sửa Câu {question.order}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-4 text-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">Dạng câu hỏi</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as QuestionType })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((k) => (
                  <option key={k} value={k}>
                    {QUESTION_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Mức độ</label>
              <select
                value={form.level}
                onChange={(e) => setForm({ ...form, level: e.target.value as CognitiveLevel })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {(Object.keys(COGNITIVE_LEVEL_LABELS) as CognitiveLevel[]).map((k) => (
                  <option key={k} value={k}>
                    {COGNITIVE_LEVEL_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Điểm số</label>
              <input
                type="number"
                step={0.25}
                min={0}
                value={form.points}
                onChange={(e) =>
                  setForm({ ...form, points: parseFloat(e.target.value || '0') })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">Chủ đề</label>
              <input
                type="text"
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Yêu cầu cần đạt</label>
              <input
                type="text"
                value={form.learningOutcome}
                onChange={(e) => setForm({ ...form, learningOutcome: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Nội dung câu hỏi</label>
            <textarea
              rows={3}
              required
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm leading-relaxed"
            />
          </div>

          {(form.type === 'single_choice' || form.type === 'multiple_choice') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Các phương án (mỗi dòng một phương án)
              </label>
              <textarea
                rows={4}
                value={(form.options ?? []).join('\n')}
                onChange={(e) =>
                  setForm({
                    ...form,
                    options: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                  })
                }
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed"
              />
            </div>
          )}

          {form.type === 'matching' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Các cặp nối (Mỗi dòng theo dạng: Vế trái | Vế phải)
              </label>
              <textarea
                rows={4}
                value={(form.matchingPairs ?? []).map((p) => `${p.left} | ${p.right}`).join('\n')}
                onChange={(e) =>
                  setForm({
                    ...form,
                    matchingPairs: e.target.value
                      .split('\n')
                      .filter((l) => l.includes('|'))
                      .map((l) => {
                        const [left, ...rest] = l.split('|');
                        return { left: left.trim(), right: rest.join('|').trim() };
                      }),
                  })
                }
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600">Đáp án đúng</label>
            <input
              type="text"
              required
              value={form.correctAnswer}
              onChange={(e) => setForm({ ...form, correctAnswer: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-emerald-800"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Giải thích chi tiết</label>
            <textarea
              rows={2}
              value={form.explanation}
              onChange={(e) => setForm({ ...form, explanation: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">
              Hướng dẫn chấm / Tiêu chí chấp nhận tương đương
            </label>
            <textarea
              rows={2}
              value={form.gradingGuide ?? ''}
              onChange={(e) => setForm({ ...form, gradingGuide: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">Tài liệu nguồn</label>
              <input
                type="text"
                value={form.sourceDocName}
                onChange={(e) => setForm({ ...form, sourceDocName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Trang / Vị trí</label>
              <input
                type="text"
                value={form.sourceLocation}
                onChange={(e) => setForm({ ...form, sourceLocation: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800"
          >
            Lưu thay đổi
          </button>
        </div>
      </form>
    </div>
  );
};
