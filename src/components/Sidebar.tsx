import { Activity, MapPin, MessageCircle, Orbit, Users, Wrench, X } from 'lucide-react';

export type ActiveTab = 'overview' | 'locations' | 'users' | 'reports' | 'whatsapp';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  openTicketsCount: number;
  pendingCount: number;
  unreadWaCount: number;
  streamConnected: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  openTicketsCount,
  pendingCount,
  unreadWaCount,
  streamConnected,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof Activity;
    count?: number;
  }> = [
    { id: 'overview', label: 'Pantauan Real-Time', icon: Activity },
    { id: 'locations', label: 'Peta & Lokasi', icon: MapPin },
    { id: 'users', label: 'Pengguna & Alamat', icon: Users },
    {
      id: 'reports',
      label: 'Laporan & Pending',
      icon: Wrench,
      count: openTicketsCount,
    },
    {
      id: 'whatsapp',
      label: 'Chat WA Pelanggan',
      icon: MessageCircle,
      count: unreadWaCount,
    },
  ];

  const content = (
    <div className="flex h-full flex-col justify-between bg-[#080514] border-r border-[#2E2157] w-64">
      <div>
        <div className="flex h-16 items-center justify-between px-6 border-b border-[#2E2157]">
          <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            <Orbit className="h-5 w-5 text-cyan-400 shrink-0" />
            <span>
              NetGuard <span className="text-cyan-400">NOC</span>
            </span>
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-2 -mr-2 text-slate-400 hover:text-slate-100"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="px-3 py-4 space-y-1" aria-label="Navigasi utama">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/15 to-fuchsia-500/15 text-cyan-300 border border-cyan-400/40'
                    : 'text-slate-300 hover:bg-[#130D29] hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-cyan-300' : 'text-rose-400 font-semibold'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mx-4 mt-4 border-t border-[#2E2157] pt-4">
          <p className="text-xs font-medium text-slate-400">Ringkasan Antrean</p>
          <div className="mt-2 space-y-1.5 text-xs text-slate-300 tabular-nums">
            <div className="flex items-center justify-between">
              <span>Auto-Lapor CS</span>
              <span className="font-mono font-medium text-rose-400">
                {Math.max(0, openTicketsCount - pendingCount)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Pending Perbaikan</span>
              <span className="font-mono font-medium text-amber-400">{pendingCount}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-[#2E2157] px-5 py-4">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              streamConnected ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
            aria-hidden="true"
          />
          <span className="font-medium text-slate-200">
            {streamConnected ? 'Stream Telemetry Aktif' : 'Menyambung Ulang...'}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Pemantauan interval 2 detik · Pelaporan otomatis CS
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
