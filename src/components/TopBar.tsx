import { Menu, Plus, Radar, Search } from 'lucide-react';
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
}

const TAB_TITLES: Record<ActiveTab, string> = {
  overview: 'Pusat Komando Pemantauan Ping Real-Time & Sistem Teknisi',
  locations: 'Peta & Lokasi Alamat Pengguna',
  users: 'Daftar Pengguna & Uji Koneksi',
  reports: 'Laporan Masalah Otomatis, Sistem Teknisi & Struk',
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
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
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
            <span className="hidden sm:inline text-slate-400 whitespace-nowrap font-medium">
              NOC Wall
            </span>
            <span className="hidden sm:inline text-slate-600" aria-hidden="true">
              /
            </span>
            <h1 className="font-semibold text-slate-100 truncate">{TAB_TITLES[activeTab]}</h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <div className="relative hidden md:block w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari nama, alamat, ODP, IP..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={onDetectMyConnection}
            disabled={probingSelf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Radar className="h-3.5 w-3.5 text-sky-400 shrink-0" />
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
            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Tambah Pengguna</span>
            <span className="sm:hidden">Tambah</span>
          </button>
        </div>
      </div>

      {/* Compact Mobile Search Bar */}
      <div className="md:hidden border-t border-slate-800 px-3 py-2 bg-slate-950">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari nama, alamat, ODP, IP..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>
    </header>
  );
}
