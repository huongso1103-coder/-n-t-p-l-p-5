import React, { useState } from 'react';
import { Download, FolderOpen, History, Trash2 } from 'lucide-react';
import type { AppSettings, ExamRecord, MatrixFileRecord } from '../types';
import {
  exportStudentDocx,
  exportTeacherDocx,
  validateExamForExport,
} from '../services/exporters';
import { ConfirmModal } from './ConfirmModal';

interface HistoryViewProps {
  exams: ExamRecord[];
  matrices: MatrixFileRecord[];
  settings: AppSettings;
  onOpenExam: (examId: string) => void;
  onDeleteExam: (examId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  exams,
  matrices,
  settings,
  onOpenExam,
  onDeleteExam,
  onNotify,
}) => {
  const [confirmDelete, setConfirmDelete] = useState<ExamRecord | null>(null);

  const handleQuickDownload = async (exam: ExamRecord, mode: 'student' | 'teacher') => {
    const linked = matrices.find((m) => m.id === exam.matrixId);
    const check = validateExamForExport(exam, linked);
    if (!check.valid) {
      onNotify(
        'error',
        check.errors[0] || 'Vui lòng mở đề và duyệt đủ câu hỏi trước khi tải xuống.'
      );
      return;
    }
    try {
      if (mode === 'student') {
        await exportStudentDocx(exam, settings);
      } else {
        await exportTeacherDocx(exam, settings);
      }
      onNotify('success', 'Đã tải xuống tệp Word.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi tải xuống tệp.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Lịch sử tạo đề</h1>
        <p className="mt-1 text-sm text-slate-600">
          Quản lý toàn bộ các bộ đề đã tạo: mở lại để chỉnh sửa, tải lại đề học sinh / đáp án giáo
          viên hoặc xóa bỏ.
        </p>
      </div>

      {exams.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <History className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">Chưa có lịch sử tạo đề nào.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="p-3.5 font-semibold">Tên đề</th>
                <th className="p-3.5 font-semibold">Ngày tạo</th>
                <th className="p-3.5 font-semibold">Ma trận & Tài liệu nguồn</th>
                <th className="p-3.5 font-semibold text-center">Số câu / Điểm</th>
                <th className="p-3.5 font-semibold">Trạng thái duyệt</th>
                <th className="p-3.5 font-semibold text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exams.map((exam) => (
                <tr key={exam.id} className="hover:bg-slate-50/70">
                  <td className="p-3.5 font-semibold text-slate-900">{exam.title}</td>
                  <td className="p-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                    {new Date(exam.createdAt).toLocaleDateString('vi-VN', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="p-3.5 text-slate-600 max-w-xs">
                    <div className="truncate font-medium text-slate-800">{exam.matrixName}</div>
                    <div className="truncate text-slate-500">
                      {exam.documentNames.join(', ') || 'Không có tài liệu'}
                    </div>
                  </td>
                  <td className="p-3.5 text-center tabular-nums text-slate-800 whitespace-nowrap">
                    {exam.totalQuestions} câu · {exam.totalPoints} đ
                  </td>
                  <td className="p-3.5 whitespace-nowrap">
                    <span
                      className={
                        exam.isFullyApproved
                          ? 'font-semibold text-emerald-700'
                          : 'font-medium text-amber-700'
                      }
                    >
                      {exam.isFullyApproved
                        ? 'Đã duyệt hoàn chỉnh'
                        : `${exam.approvedCount}/${exam.totalQuestions} câu`}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenExam(exam.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        <span>Mở lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleQuickDownload(exam, 'student')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Đề HS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleQuickDownload(exam, 'teacher')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Đáp án GV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(exam)}
                        className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                        aria-label={`Xóa ${exam.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Xác nhận xóa bộ đề"
        message={`Thầy/cô có chắc chắn muốn xóa bộ đề "${confirmDelete?.title}" khỏi lịch sử không?`}
        confirmLabel="Xóa đề"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await onDeleteExam(confirmDelete.id);
          setConfirmDelete(null);
          onNotify('success', 'Đã xóa bộ đề khỏi lịch sử.');
        }}
      />
    </div>
  );
};
