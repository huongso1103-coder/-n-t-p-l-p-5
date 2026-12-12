import React from 'react';
import { BookOpen, X } from 'lucide-react';

interface UserGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_STEPS = [
  {
    step: '01. Tải ma trận và tài liệu nguồn',
    detail:
      'Vào mục Quản lý tài liệu để tải lên tệp ma trận đề kiểm tra định dạng Word (.docx) cùng sách giáo khoa Tiếng Việt lớp 5, văn bản đọc hiểu hoặc tài liệu ôn tập (.docx hoặc .pdf).',
  },
  {
    step: '02. Phân tích và xác nhận ma trận',
    detail:
      'Vào mục Phân tích ma trận để AI đọc cấu trúc bảng (kể cả ô gộp), phân tách 3 mức độ Nhận biết – Kết nối – Vận dụng. Thầy/cô kiểm tra lại các ô, chỉnh sửa nếu cần rồi nhấn "Xác nhận ma trận và tiếp tục".',
  },
  {
    step: '03. Tạo đề ôn tập bằng AI',
    detail:
      'Chuyển sang Tạo đề ôn tập, chọn ma trận đã xác nhận và các tài liệu liên quan rồi nhấn "Tạo đề ôn tập bằng AI". AI sẽ đối chiếu đúng văn bản đọc hiểu trong tài liệu đã tải lên, tuyệt đối không tự bịa bài đọc mới.',
  },
  {
    step: '04. Kiểm tra chất lượng, chỉnh sửa và duyệt',
    detail:
      'Xem báo cáo kiểm tra 7 tiêu chí, chỉnh sửa trực tiếp nội dung/đáp án/điểm số hoặc yêu cầu AI tạo lại từng câu. Đánh dấu duyệt toàn bộ câu hỏi trước khi xuất bản chính thức.',
  },
  {
    step: '05. Xuất riêng 2 tệp Word / PDF và sao lưu',
    detail:
      'Xuất riêng File 1: Đề dành cho học sinh (không kèm đáp án) và File 2: Đáp án & hướng dẫn chấm dành cho giáo viên. Định kỳ vào mục Sao lưu và khôi phục để tải tệp dự phòng (.zip) về máy tính.',
  },
];

export const UserGuideModal: React.FC<UserGuideModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <BookOpen className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Hướng dẫn sử dụng dành cho giáo viên
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng hướng dẫn"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {GUIDE_STEPS.map((item) => (
            <div key={item.step} className="border-b border-slate-100 pb-4 last:border-b-0 last:pb-0">
              <h3 className="text-sm font-semibold text-blue-800">{item.step}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.detail}</p>
            </div>
          ))}

          <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-4 text-sm text-slate-700">
            <strong className="font-semibold text-blue-900">Lưu ý về bảo mật và lưu trữ:</strong>{' '}
            Tất cả dữ liệu tài liệu, ma trận và bộ đề được lưu trực tiếp trong trình duyệt (IndexedDB)
            trên máy tính hiện tại. Khi thầy/cô yêu cầu AI phân tích hoặc tạo câu hỏi, nội dung liên
            quan sẽ được gửi qua máy chủ bảo mật tới Google Gemini để xử lý.
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};
