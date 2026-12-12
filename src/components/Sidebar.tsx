import React from 'react';
import {
  Archive,
  BookMarked,
  FileSpreadsheet,
  FolderOpen,
  HelpCircle,
  History,
  Home,
  Menu,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavSection } from '../types';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  onOpenGuide: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Trang chủ', icon: Home },
  { id: 'documents', label: 'Quản lý tài liệu', icon: FolderOpen },
  { id: 'matrix', label: 'Phân tích ma trận', icon: FileSpreadsheet },
  { id: 'generator', label: 'Tạo đề ôn tập', icon: Sparkles },
  { id: 'bank', label: 'Ngân hàng câu hỏi', icon: BookMarked },
  { id: 'history', label: 'Lịch sử tạo đề', icon: History },
  { id: 'backup', label: 'Sao lưu và khôi phục', icon: Archive },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelect,
  onOpenGuide,
  mobileOpen,
  onCloseMobile,
  onOpenMobile,
}) => {
  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <span className="block text-base font-bold tracking-tight text-blue-800 whitespace-nowrap">
            Trợ lý Tiếng Việt 5
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">
            Soạn đề ôn tập theo ma trận
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Đóng thanh điều hướng"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Điều hướng chính">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-blue-50/70 hover:text-blue-800'
              }`}
            >
              <Icon className={`h-4.5 w-4.5 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-2">
        <button
          type="button"
          onClick={() => {
            onOpenGuide();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
        >
          <HelpCircle className="h-4 w-4 text-blue-700 shrink-0" />
          <span>Hướng dẫn sử dụng</span>
        </button>
        <p className="px-1 text-xs leading-snug text-slate-500">
          Dữ liệu lưu cục bộ trên trình duyệt của thiết bị này.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={onOpenMobile}
          className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700"
        >
          <Menu className="h-4.5 w-4.5" />
          <span>Danh mục</span>
        </button>
        <span className="text-sm font-bold text-blue-800">Trợ lý Tiếng Việt 5</span>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <div className="relative z-10 w-68 max-w-[85vw]">{navContent}</div>
        </div>
      )}

      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{navContent}</aside>
    </>
  );
};
