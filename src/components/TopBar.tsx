import { LogOut, Menu, Plus, Radar, Search } from 'lucide-react';
import type { ActiveTab } from './Sidebar';

interface TopBarProps {
  activeTab: ActiveTab;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onOpenMenu: () => void;
  onOpenAddUser: () => void;
  onDetectMyConnection: () => void;
  probingSelf: boolean;
  myPingMs: number | null;
  operatorId: string;
  onLogout: () => void;
}

const TAB_TITLES: Record<ActiveTab, string> = {
  overview: 'Pusat Komando Pemantauan Ping 3D & Sistem Teknisi',
  locations: 'Peta & Lokasi Alamat Pengguna',
  users: 'Daftar Pengguna & Uji Koneksi',
  reports: 'Laporan Masalah Otomatis, Sistem Teknisi & Struk',
  whatsapp: 'API Chat WhatsApp Pelanggan (2-Arah & Auto-Notif)',
};

export function TopBar({
  activeTab,
  searchQuery,
  onSearchChange,
  onOpenMenu,
  onOpenAddUser,
  onDetectMyConnection,
  probingSelf,
  myPingMs,
  operatorId,
  onLogout,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#2E2157] bg-[#080514]/95">
      <div className="flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            className="lg:hidden p-1.5 -ml-1 text-slate-300 hover:text-white"
            aria-label="Buka menu navigasi"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
            <span className="hidden sm:inline text-cyan-400 whitespace-nowrap font-medium">
              NOC 3D Wall
            </span>
            <span className="hidden sm:inline text-[#4D3B82]" aria-hidden="true">
              /
            </span>
            <h1 className="font-semibold text-white truncate">{TAB_TITLES[activeTab]}</h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div className="relative hidden md:block w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-400/80" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari nama, alamat, ODP, IP..."
              className="w-full rounded-lg border border-[#32235C] bg-[#05030A] py-1.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={onDetectMyConnection}
            disabled={probingSelf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#32235C] bg-[#100A24] px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Radar className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            <span className="hidden sm:inline">
              {probingSelf
                ? 'Mengukur...'
                : myPingMs !== null
                  ? `Koneksi Saya (${myPingMs} ms)`
                  : 'Deteksi Koneksi Saya'}
            </span>
            <span className="sm:hidden">
              {probingSelf ? 'Cek...' : myPingMs !== null ? `${myPingMs} ms` : 'Ping Saya'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAddUser}
            className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Tambah Pengguna</span>
            <span className="sm:hidden">Tambah</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            title={`Keluar (${operatorId})`}
            className="inline-flex items-center gap-1 rounded-lg border border-[#32235C] bg-[#100A24] px-2.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium text-slate-300 hover:border-fuchsia-400/60 hover:text-fuchsia-200 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5 text-fuchsia-400 shrink-0" />
            <span className="hidden xl:inline">{operatorId}</span>
          </button>
        </div>
      </div>

      {/* Compact Mobile Search Bar */}
      <div className="md:hidden border-t border-[#2E2157] px-3 py-2 bg-[#05030A]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-cyan-400/80" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari nama, alamat, ODP, IP..."
            className="w-full rounded-lg border border-[#32235C] bg-[#0B0718] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>
      </div>
    </header>
  );
}
