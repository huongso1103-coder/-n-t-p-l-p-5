import React, { useState } from 'react';
import { CheckCircle2, RefreshCw, Save, WifiOff } from 'lucide-react';
import type { AppSettings } from '../types';
import type { AiStatusResponse, AiTestResponse } from '../services/aiClient';

interface SettingsViewProps {
  settings: AppSettings;
  aiStatus: AiStatusResponse | null;
  aiTestResult: AiTestResponse | null;
  testingAi: boolean;
  onTestAi: () => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  aiStatus,
  aiTestResult,
  testingAi,
  onTestAi,
  onSaveSettings,
  onNotify,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(form);
      onNotify('success', 'Đã lưu cấu hình ứng dụng.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không lưu được cài đặt.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cài đặt hệ thống & Mẫu xuất đề</h1>
        <p className="mt-1 text-sm text-slate-600">
          Thiết lập thông tin trường học, định dạng file Word/PDF khi xuất và kiểm tra kết nối
          Google Gemini.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">Thông tin chung & Định dạng</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600">Tên trường</label>
              <input
                type="text"
                value={form.schoolName}
                onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Tên giáo viên</label>
              <input
                type="text"
                placeholder="Ví dụ: Nguyễn Thị Lan"
                value={form.teacherName}
                onChange={(e) => setForm({ ...form, teacherName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Khối lớp mặc định</label>
              <input
                type="text"
                value={form.defaultGrade}
                onChange={(e) => setForm({ ...form, defaultGrade: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Font chữ xuất Word / PDF
              </label>
              <select
                value={form.fontFamily}
                onChange={(e) =>
                  setForm({
                    ...form,
                    fontFamily: e.target.value as AppSettings['fontFamily'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="Times New Roman">Times New Roman</option>
                <option value="Arial">Arial</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Cỡ chữ (pt)</label>
              <select
                value={form.fontSize}
                onChange={(e) =>
                  setForm({
                    ...form,
                    fontSize: Number(e.target.value) as AppSettings['fontSize'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
              >
                <option value={12}>12 pt</option>
                <option value={13}>13 pt</option>
                <option value={14}>14 pt</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Lề trang A4</label>
              <select
                value={form.pageMarginMm}
                onChange={(e) =>
                  setForm({
                    ...form,
                    pageMarginMm: Number(e.target.value) as AppSettings['pageMarginMm'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
              >
                <option value={15}>Hẹp (15 mm)</option>
                <option value={20}>Chuẩn (20 mm)</option>
                <option value={25}>Rộng (25 mm)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Thời gian làm bài mặc định (phút)
              </label>
              <input
                type="number"
                min={10}
                max={120}
                value={form.durationMinutes}
                onChange={(e) =>
                  setForm({
                    ...form,
                    durationMinutes: Math.max(10, parseInt(e.target.value || '40', 10)),
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Tùy chọn định dạng xuất
              </label>
              <select
                value={form.exportFormatPreference}
                onChange={(e) =>
                  setForm({
                    ...form,
                    exportFormatPreference: e.target.value as AppSettings['exportFormatPreference'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="both">Cả Word (.docx) và PDF</option>
                <option value="docx">Ưu tiên Word (.docx)</option>
                <option value="pdf">Ưu tiên PDF</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Mô hình Gemini</label>
              <select
                value={form.geminiModel}
                onChange={(e) =>
                  setForm({
                    ...form,
                    geminiModel: e.target.value as AppSettings['geminiModel'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Khuyên dùng – Nhanh & Chuẩn)</option>
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Tiết kiệm)</option>
              </select>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Đang lưu...' : 'Lưu cài đặt'}</span>
            </button>
          </div>
        </div>

        {/* AI Connection Check */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Kết nối Google Gemini</h2>
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            {aiStatus?.configured ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            ) : (
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            )}
            <div className="text-xs leading-relaxed text-slate-700">
              <p className="font-semibold text-slate-900">
                {aiStatus?.configured
                  ? 'Khóa kết nối đã được cấu hình trên máy chủ'
                  : 'Chưa phát hiện GEMINI_API_KEY trên máy chủ'}
              </p>
              <p className="mt-1 text-slate-600">
                Để bảo mật, khóa API không hiển thị và không lưu trên trình duyệt. Khóa được quản
                lý tập trung trong phần Secrets của môi trường chạy ứng dụng.
              </p>
            </div>
          </div>

          {aiTestResult && (
            <div
              className={`rounded-lg border p-3.5 text-xs ${
                aiTestResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {aiTestResult.ok
                ? `Kết nối thành công tới ${aiTestResult.model} (${aiTestResult.latencyMs} ms): ${aiTestResult.message}`
                : aiTestResult.error}
            </div>
          )}

          <button
            type="button"
            disabled={testingAi}
            onClick={onTestAi}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${testingAi ? 'animate-spin' : ''}`} />
            <span>{testingAi ? 'Đang kiểm tra kết nối...' : 'Kiểm tra kết nối Gemini'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
