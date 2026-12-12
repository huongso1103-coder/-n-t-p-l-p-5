import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Download,
  HardDrive,
  Upload,
} from 'lucide-react';
import {
  applyBackupRestore,
  exportFullBackupJson,
  exportFullBackupZip,
  inspectBackupFile,
  type BackupPreview,
} from '../services/backupService';
import { getStorageQuotaInfo } from '../services/db';
import { ConfirmModal } from './ConfirmModal';

interface BackupViewProps {
  onReloadAllData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function formatSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BackupView: React.FC<BackupViewProps> = ({ onReloadAllData, onNotify }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [quota, setQuota] = useState<{
    usageBytes: number;
    quotaBytes: number;
    percentUsed: number;
    nearLimit: boolean;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const refreshQuota = async () => {
    const info = await getStorageQuotaInfo();
    setQuota(info);
  };

  useEffect(() => {
    void refreshQuota();
  }, []);

  const handleExportZip = async () => {
    setExporting(true);
    try {
      await exportFullBackupZip();
      onNotify('success', 'Đã xuất tệp sao lưu đầy đủ (.zip) về máy tính.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi tạo tệp sao lưu ZIP.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      await exportFullBackupJson();
      onNotify('success', 'Đã xuất tệp sao lưu dữ liệu (.json) về máy tính.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi tạo tệp sao lưu JSON.');
    } finally {
      setExporting(false);
    }
  };

  const handleInspectRestore = async (file: File) => {
    try {
      const inspected = await inspectBackupFile(file);
      setPreview(inspected);
      onNotify('info', 'Tệp sao lưu hợp lệ. Vui lòng xem trước thông tin và xác nhận khôi phục.');
    } catch (err) {
      setPreview(null);
      onNotify('error', err instanceof Error ? err.message : 'Tệp sao lưu không hợp lệ.');
    }
  };

  const handleApplyRestore = async () => {
    if (!preview) return;
    try {
      await applyBackupRestore(preview);
      await onReloadAllData();
      await refreshQuota();
      setPreview(null);
      setConfirmOverwrite(false);
      onNotify('success', 'Đã khôi phục toàn bộ dữ liệu thành công.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi khôi phục dữ liệu.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Sao lưu và khôi phục dữ liệu</h1>
        <p className="mt-1 text-sm text-slate-600">
          Dữ liệu ma trận, tài liệu, bộ đề và ngân hàng câu hỏi hiện được lưu cục bộ trong trình
          duyệt (IndexedDB) trên thiết bị hiện tại.
        </p>
      </div>

      {/* Storage Quota Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <HardDrive className="h-5 w-5 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">
            Dung lượng lưu trữ trình duyệt trên thiết bị này
          </h2>
        </div>

        {quota && quota.quotaBytes > 0 ? (
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-slate-600 tabular-nums">
              <span>Đã sử dụng: {formatSizeMb(quota.usageBytes)}</span>
              <span>
                Giới hạn ước tính: {formatSizeMb(quota.quotaBytes)} ({quota.percentUsed}%)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full ${quota.nearLimit ? 'bg-amber-600' : 'bg-blue-700'}`}
                style={{ width: `${Math.min(100, Math.max(2, quota.percentUsed))}%` }}
              />
            </div>
            {quota.nearLimit && (
              <div className="flex items-center gap-2 text-xs font-medium text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Dung lượng trình duyệt sắp đầy. Thầy/cô nên tải bản sao lưu về máy và xóa bớt tài
                  liệu PDF lớn không còn dùng.
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Trình duyệt đang lưu trữ bình thường bằng IndexedDB.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Export Backup */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Archive className="h-5 w-5 text-blue-700" />
            <h2 className="text-base font-semibold text-slate-900">Xuất bản sao lưu về máy</h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-600">
            Đóng gói toàn bộ ma trận, dữ liệu tài liệu đã đọc, đề đã tạo, ngân hàng câu hỏi, lịch sử
            và cài đặt thành một tệp dự phòng để tránh mất dữ liệu khi xóa lịch sử trình duyệt hoặc
            đổi máy tính.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportZip()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Tải bản sao lưu đầy đủ (.zip)</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportJson()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Tải dữ liệu (.json)</span>
            </button>
          </div>
        </section>

        {/* Restore Backup */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Upload className="h-5 w-5 text-blue-700" />
            <h2 className="text-base font-semibold text-slate-900">Khôi phục từ bản sao lưu</h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-600">
            Chọn tệp sao lưu <span className="font-semibold">.zip</span> hoặc{' '}
            <span className="font-semibold">.json</span>. Hệ thống sẽ kiểm tra tính hợp lệ và hiển
            thị tóm tắt trước khi ghi đè dữ liệu hiện tại.
          </p>

          <div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-300 bg-blue-50 px-4 py-2.5 text-sm font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              <span>Chọn tệp sao lưu (.zip / .json)</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleInspectRestore(f);
                e.target.value = '';
              }}
            />
          </div>

          {preview && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 space-y-3">
              <div className="text-xs font-semibold text-blue-900">
                Kiểm tra hợp lệ · Bản sao lưu ngày{' '}
                {new Date(preview.exportedAt).toLocaleString('vi-VN')}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 tabular-nums">
                <div>Ma trận: {preview.matrixCount}</div>
                <div>Tài liệu: {preview.documentCount}</div>
                <div>Bộ đề đã tạo: {preview.examCount}</div>
                <div>Ngân hàng câu hỏi: {preview.bankQuestionCount}</div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOverwrite(true)}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Tiến hành khôi phục dữ liệu
              </button>
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={confirmOverwrite}
        title="Xác nhận ghi đè dữ liệu hiện tại"
        message="Khôi phục từ bản sao lưu sẽ thay thế toàn bộ ma trận, tài liệu, bộ đề và ngân hàng câu hỏi đang có trên trình duyệt này. Thầy/cô chắc chắn muốn tiếp tục?"
        confirmLabel="Đồng ý ghi đè và khôi phục"
        danger
        onCancel={() => setConfirmOverwrite(false)}
        onConfirm={() => void handleApplyRestore()}
      />
    </div>
  );
};
