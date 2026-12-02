import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudRain,
  Gauge,
  MapPin,
  Network,
  PowerOff,
  Radio,
  Receipt,
  RotateCcw,
  SlidersHorizontal,
  Unplug,
  WifiOff,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  AggregatePingPoint,
  AutoReportConfig,
  CsNotificationLog,
  FaultMode,
  IssueTicket,
  SystemStats,
  UserNode,
} from '../types';
import {
  formatDurationClock,
  formatRelativeMinutes,
  formatTimeShort,
  getNodeStatusMeta,
  getReceiptStatusMeta,
  getTicketStatusMeta,
} from '../utils/formatters';
import { NocTopologyGraph } from './NocTopologyGraph';
import {
  AggregateTimeSeriesChart,
  MiniSparkline,
  NocDonutChart,
  NocRegionalBarChart,
  PingWaveform,
} from './PingWaveform';
import { SpaceNetwork3D } from './three/SpaceNetwork3D';

interface OverviewTelemetryProps {
  nodes: UserNode[];
  tickets: IssueTicket[];
  csLogs: CsNotificationLog[];
  stats: SystemStats;
  autoReportConfig: AutoReportConfig;
  aggregateHistory: AggregatePingPoint[];
  serverTime: string;
  nowMs: number;
  selectedNodeId: string;
  onSelectNode: (id: string) => void;
  onTriggerFault: (nodeId: string, mode: FaultMode) => Promise<void>;
  onSimulateRandomFault: () => Promise<void>;
  onUpdateAutoConfig: (patch: Partial<AutoReportConfig>) => Promise<void>;
  onOpenDispatchModal: (ticket: IssueTicket) => void;
  onOpenReceiptModal: (ticket: IssueTicket) => void;
  onOpenReportsTab: () => void;
  searchQuery: string;
}

type StatusFilter = 'all' | 'online' | 'issue' | 'pending_repair';

const FAULT_EXAMPLES: Array<{
  mode: FaultMode;
  title: string;
  shortDesc: string;
  impactDesc: string;
  priority: 'Tinggi' | 'Sedang';
  icon: typeof PowerOff;
  accentClass: string;
  activeClass: string;
}> = [
  {
    mode: 'power_outage',
    title: 'Mati Lampu / Listrik Padam',
    shortDesc: 'Listrik PLN padam atau catu daya ODP terhenti',
    impactDesc:
      'Router ONT pelanggan mati total dan memicu alarm Dying Gasp pada perangkat ODP sekitar.',
    priority: 'Tinggi',
    icon: PowerOff,
    accentClass: 'text-red-400',
    activeClass: 'border-red-500/60 bg-red-950/35 text-red-200',
  },
  {
    mode: 'rain_attenuation',
    title: 'Hujan Deras / Air Masuk ODP',
    shortDesc: 'Kelembaban kotak ODP & redaman sinyal naik',
    impactDesc:
      'Router tetap menyala, tetapi sinyal melemah sehingga packet loss naik dan internet tersendat.',
    priority: 'Sedang',
    icon: CloudRain,
    accentClass: 'text-amber-400',
    activeClass: 'border-amber-500/60 bg-amber-950/35 text-amber-200',
  },
  {
    mode: 'fiber_cut',
    title: 'Kabel Putus (LOS)',
    shortDesc: 'Kabel dropcore putus fisik di tiang atau rumah',
    impactDesc:
      'Lampu merah LOS menyala dan koneksi terputus total (100% timeout) di jalur pelanggan.',
    priority: 'Tinggi',
    icon: Unplug,
    accentClass: 'text-red-400',
    activeClass: 'border-red-500/60 bg-red-950/35 text-red-200',
  },
  {
    mode: 'high_latency',
    title: 'Jalur Utama Padat',
    shortDesc: 'Trafik OLT wilayah penuh / ping melonjak',
    impactDesc:
      'Perangkat aktif normal, tetapi ping melewati batas SLA sehingga koneksi terasa sangat lambat.',
    priority: 'Sedang',
    icon: Gauge,
    accentClass: 'text-amber-400',
    activeClass: 'border-amber-500/60 bg-amber-950/35 text-amber-200',
  },
];

function getPriorityTextClass(priority: 'Tinggi' | 'Sedang' | 'Rendah'): string {
  if (priority === 'Tinggi') return 'text-red-400 font-semibold';
  if (priority === 'Sedang') return 'text-amber-400 font-semibold';
  return 'text-emerald-400 font-semibold';
}

function getCauseDetailForNode(node: UserNode): string {
  switch (node.causeCategory) {
    case 'mati_lampu':
      return `Aliran listrik di sekitar ${node.address} atau catu daya ODP ${node.odpCode} padam sehingga router ONT pelanggan ikut mati total.`;
    case 'hujan':
      return `Hujan deras menyebabkan kelembaban pada sambungan kotak ${node.odpCode}, membuat packet loss naik ke ${node.packetLossPct}%.`;
    case 'kabel_putus':
      return `Kabel fiber menuju ${node.address} putus fisik sehingga lampu indikator LOS menyala dan koneksi timeout 100%.`;
    case 'jalur_padat':
      return `Trafik internet di wilayah ${node.district} padat, membuat ping melonjak ke ${node.currentPingMs ?? node.thresholdMs + 80} ms (batas ${node.thresholdMs} ms).`;
    default:
      return 'Seluruh perangkat menyala normal, gateway merespons cepat, dan tidak ada alarm gangguan.';
  }
}

function getPriorityForNode(node: UserNode): 'Tinggi' | 'Sedang' | 'Rendah' {
  if (node.causeCategory === 'mati_lampu' || node.causeCategory === 'kabel_putus') return 'Tinggi';
  if (node.causeCategory === 'hujan' || node.causeCategory === 'jalur_padat') return 'Sedang';
  return 'Rendah';
}

function getDefaultChecklistForNode(node: UserNode): string[] {
  switch (node.causeCategory) {
    case 'mati_lampu':
      return [
        'Konfirmasi apakah listrik PLN di rumah pelanggan sedang padam.',
        `Periksa baterai cadangan / catu daya kotak ODP ${node.odpCode}.`,
        'Siapkan UPS portabel jika pemadaman terjadi pada perangkat distribusi.',
      ];
    case 'hujan':
      return [
        `Buka dan cek kotak ODP ${node.odpCode} dari rembesan air hujan atau embun.`,
        'Bersihkan dan keringkan konektor patchcord fiber optik.',
        'Ukur ulang redaman optik pakai OPM/OTDR hingga sinyal stabil.',
      ];
    case 'kabel_putus':
      return [
        `Telusuri jalur kabel dropcore dari tiang ${node.odpCode} ke rumah pelanggan.`,
        'Lakukan penyambungan ulang (splicing) atau ganti kabel dropcore.',
        'Pastikan lampu merah LOS padam dan ping kembali normal.',
      ];
    case 'jalur_padat':
      return [
        `Periksa beban trafik pada perangkat OLT wilayah ${node.district}.`,
        'Lakukan penyeimbangan beban atau alihkan rute jalur uplink.',
        'Pantau ping pelanggan sampai turun di bawah batas normal.',
      ];
    default:
      return [
        'Tidak perlu tindakan perbaikan lapangan.',
        'Sistem memantau ping pelanggan secara otomatis setiap 2 detik.',
      ];
  }
}

export function OverviewTelemetry({
  nodes,
  tickets,
  csLogs,
  stats,
  autoReportConfig,
  aggregateHistory,
  serverTime,
  nowMs,
  selectedNodeId,
  onSelectNode,
  onTriggerFault,
  onSimulateRandomFault,
  onUpdateAutoConfig,
  onOpenDispatchModal,
  onOpenReceiptModal,
  onOpenReportsTab,
  searchQuery,
}: OverviewTelemetryProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [topologyMode, setTopologyMode] = useState<'3d' | '2d'>('3d');
  const [busyNodeId, setBusyNodeId] = useState<string | null>(null);
  const [simulatingRandom, setSimulatingRandom] = useState(false);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? nodes[0],
    [nodes, selectedNodeId]
  );

  const selectedTicket = useMemo(
    () =>
      selectedNode
        ? tickets.find(
            (t) =>
              t.userId === selectedNode.id &&
              (t.status === 'auto_reported' || t.status === 'pending_repair')
          ) ?? null
        : null,
    [tickets, selectedNode]
  );

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nodes.filter((node) => {
      if (statusFilter === 'online' && node.status !== 'online') return false;
      if (statusFilter === 'issue' && node.status !== 'degraded' && node.status !== 'down') {
        return false;
      }
      if (statusFilter === 'pending_repair' && node.status !== 'pending_repair') return false;

      if (!q) return true;
      return (
        node.name.toLowerCase().includes(q) ||
        node.id.toLowerCase().includes(q) ||
        node.address.toLowerCase().includes(q) ||
        node.city.toLowerCase().includes(q) ||
        node.odpCode.toLowerCase().includes(q) ||
        node.ipAddress.toLowerCase().includes(q) ||
        node.causeLabel.toLowerCase().includes(q)
      );
    });
  }, [nodes, statusFilter, searchQuery]);

  const openTickets = useMemo(
    () => tickets.filter((t) => t.status === 'auto_reported' || t.status === 'pending_repair'),
    [tickets]
  );

  const regionalStats = useMemo(() => {
    const map = new Map<string, { sum: number; count: number; issues: number }>();
    for (const node of nodes) {
      const entry = map.get(node.city) ?? { sum: 0, count: 0, issues: 0 };
      entry.sum += node.currentPingMs ?? 250;
      entry.count += 1;
      if (node.status !== 'online') entry.issues += 1;
      map.set(node.city, entry);
    }
    return Array.from(map.entries()).map(([city, v]) => ({
      city,
      avgMs: Math.round(v.sum / Math.max(1, v.count)),
      issues: v.issues,
    }));
  }, [nodes]);

  const receiptStats = useMemo(
    () => ({
      issued: tickets.filter((t) => t.receiptStatus === 'issued').length,
      pending: tickets.filter((t) => t.receiptStatus === 'pending_repair').length,
      completed: tickets.filter((t) => t.receiptStatus === 'completed').length,
    }),
    [tickets]
  );

  const handleFault = async (nodeId: string, mode: FaultMode) => {
    setBusyNodeId(nodeId);
    try {
      await onTriggerFault(nodeId, mode);
    } finally {
      setBusyNodeId(null);
    }
  };

  const handleRandomFault = async () => {
    setSimulatingRandom(true);
    try {
      await onSimulateRandomFault();
    } finally {
      setSimulatingRandom(false);
    }
  };

  const renderStatusIcon = (status: UserNode['status']) => {
    switch (status) {
      case 'online':
        return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
      case 'degraded':
        return <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
      case 'down':
        return <WifiOff className="h-3.5 w-3.5 text-red-400 shrink-0" />;
      case 'pending_repair':
        return <Wrench className="h-3.5 w-3.5 text-cyan-400 shrink-0" />;
    }
  };

  const liveClockStr = new Date(nowMs).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const liveDateStr = new Date(nowMs).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const activePriority = selectedTicket?.priority ?? (selectedNode ? getPriorityForNode(selectedNode) : 'Rendah');
  const activeCauseLabel = selectedTicket?.causeLabel ?? selectedNode?.causeLabel ?? 'Normal (Jaringan Sehat)';
  const activeCauseDetail =
    selectedTicket?.causeDetail ?? (selectedNode ? getCauseDetailForNode(selectedNode) : '');
  const activeChecklist =
    selectedTicket?.technicianChecklist && selectedTicket.technicianChecklist.length > 0
      ? selectedTicket.technicianChecklist
      : selectedNode
        ? getDefaultChecklistForNode(selectedNode)
        : [];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. NOC Operational Time Strip + 4 Summary KPIs */}
      <section className="rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-3 sm:p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 sm:gap-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-5">
          <div className="flex items-center justify-between sm:block">
            <div className="text-[11px] font-medium text-slate-400">
              Waktu Pemantauan Real-Time
            </div>
            <div className="sm:mt-0.5 flex items-baseline gap-2">
              <span className="text-base sm:text-xl font-bold font-mono tabular-nums text-cyan-400">
                {liveClockStr}
              </span>
              <span className="hidden sm:inline text-xs text-slate-400">{liveDateStr}</span>
            </div>
          </div>

          <div className="hidden md:block h-8 w-px bg-[#2E2157]" aria-hidden="true" />

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-3 sm:gap-6 text-[11px] sm:text-xs tabular-nums">
            <div>
              <span className="text-slate-400">Pengguna Aktif</span>
              <div className="font-mono font-bold text-white">
                {stats.onlineUsers}/{stats.totalUsers}{' '}
                <span className="text-emerald-400 font-normal">Normal</span>
              </div>
            </div>
            <div>
              <span className="text-slate-400">Rata-Rata Ping</span>
              <div className="font-mono font-bold text-cyan-400">{stats.avgPingMs} ms</div>
            </div>
            <div>
              <span className="text-slate-400">Auto-Lapor CS</span>
              <div className="font-mono font-bold text-rose-400">
                {stats.autoReportedCount} tiket
              </div>
            </div>
            <div>
              <span className="text-slate-400">Struk Pending</span>
              <div className="font-mono font-bold text-amber-400">
                {stats.pendingRepairTicketsCount} perbaikan
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-2 sm:gap-3">
          <span className="hidden xl:inline font-mono text-[11px] text-slate-400 tabular-nums">
            Sinkron: {formatTimeShort(serverTime)}
          </span>
          <button
            type="button"
            disabled={simulatingRandom}
            onClick={handleRandomFault}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-fuchsia-500/45 bg-fuchsia-500/15 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-medium text-fuchsia-200 hover:bg-fuchsia-500/25 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Zap className="h-3.5 w-3.5 text-fuchsia-300 shrink-0" />
            <span>{simulatingRandom ? 'Memicu Deteksi...' : 'Uji Auto-Lapor Gangguan Acak'}</span>
          </button>
        </div>
      </section>

      {/* 2. NOC 3D Outer-Space Network Command Wall */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Main NOC Network Topology Screen (3D Space Orbit / 2D Schematic) */}
        <div className="xl:col-span-8 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-3.5 sm:p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-[#241A47] pb-2.5 sm:pb-3 mb-3 sm:mb-4">
            <div>
              <h2 className="text-xs sm:text-sm font-semibold text-white">
                Peta Jaringan 3D Luar Angkasa &amp; Aktivitas Node Real-Time
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400">
                Klik bola node / ODP pada orbit 3D untuk memeriksa alamat, ping, atau tiket teknisinya
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 rounded-lg border border-[#32235C] bg-[#060312] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTopologyMode('3d')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    topologyMode === '3d'
                      ? 'bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Box className="h-3 w-3" />
                  <span>3D Luar Angkasa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTopologyMode('2d')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    topologyMode === '2d'
                      ? 'bg-cyan-500 text-[#05030A] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Network className="h-3 w-3" />
                  <span>2D Topologi</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-[10px] sm:text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-sm bg-emerald-500" />
                  Normal
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-sm bg-amber-500" />
                  Ping Tinggi
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-sm bg-rose-500" />
                  Putus
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-sm bg-cyan-400" />
                  Pending
                </span>
              </div>
            </div>
          </div>

          {topologyMode === '3d' ? (
            <SpaceNetwork3D
              nodes={nodes}
              selectedNodeId={selectedNode?.id ?? ''}
              onSelectNode={onSelectNode}
            />
          ) : (
            <NocTopologyGraph
              nodes={nodes}
              selectedNodeId={selectedNode?.id ?? ''}
              onSelectNode={onSelectNode}
            />
          )}

          <div className="mt-3 sm:mt-4 border-t border-slate-800 pt-3 sm:pt-4">
            <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-medium text-slate-300">
                Grafik Time-Series Latensi Global (60 Detik)
              </span>
              <span className="font-mono text-[11px] sm:text-xs text-sky-400 tabular-nums">
                {stats.avgPingMs} ms · Proaktif: {stats.proactiveCatchRatePct}%
              </span>
            </div>
            <AggregateTimeSeriesChart points={aggregateHistory} />
          </div>
        </div>

        {/* Right Analytics Column */}
        <div className="xl:col-span-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3 sm:gap-4 justify-between">
          <NocDonutChart
            title="Distribusi Kesehatan Jaringan"
            centerValue={`${Math.round((stats.onlineUsers / Math.max(1, stats.totalUsers)) * 100)}%`}
            centerLabel="Normal"
            segments={[
              { label: 'Normal', value: stats.onlineUsers, color: '#22C55E' },
              { label: 'Gangguan Latensi', value: stats.degradedUsers, color: '#F59E0B' },
              { label: 'Koneksi Terputus', value: stats.downUsers, color: '#EF4444' },
              { label: 'Pending Perbaikan', value: stats.pendingRepairUsers, color: '#22D3EE' },
            ]}
          />

          <NocDonutChart
            title="Status Struk & Laporan Proaktif"
            centerValue={tickets.length}
            centerLabel="Struk"
            segments={[
              { label: 'Struk Terbit (CS)', value: receiptStats.issued, color: '#EF4444' },
              { label: 'Struk Pending', value: receiptStats.pending, color: '#F59E0B' },
              { label: 'Struk Selesai', value: receiptStats.completed, color: '#22C55E' },
            ]}
          />

          <NocRegionalBarChart data={regionalStats} />

          {/* Compact Auto-Report Rules Widget */}
          <div className="rounded-xl border border-[#2E2157] bg-[#090616]/90 p-3 sm:p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between border-b border-[#241A47] pb-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                <span>Pelaporan Otomatis CS</span>
              </span>
              <button
                type="button"
                onClick={() => onUpdateAutoConfig({ enabled: !autoReportConfig.enabled })}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  autoReportConfig.enabled
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {autoReportConfig.enabled ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Konfirmasi Anomali</span>
              <select
                value={autoReportConfig.consecutiveChecksRequired}
                onChange={(e) =>
                  onUpdateAutoConfig({ consecutiveChecksRequired: Number(e.target.value) })
                }
                className="rounded border border-[#32235C] bg-[#140E2A] px-2 py-1 font-mono text-[11px] text-slate-100"
              >
                <option value={1}>1x cek (2 dtk)</option>
                <option value={2}>2x cek (4 dtk)</option>
                <option value={3}>3x cek (6 dtk)</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Batas Packet Loss</span>
              <select
                value={autoReportConfig.packetLossThresholdPct}
                onChange={(e) =>
                  onUpdateAutoConfig({ packetLossThresholdPct: Number(e.target.value) })
                }
                className="rounded border border-[#32235C] bg-[#140E2A] px-2 py-1 font-mono text-[11px] text-slate-100"
              >
                <option value={10}>10% loss</option>
                <option value={15}>15% loss</option>
                <option value={25}>25% loss</option>
              </select>
            </div>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-slate-300">
              <span>Notifikasi WhatsApp Proaktif</span>
              <input
                type="checkbox"
                checked={autoReportConfig.notifyCustomerWhatsapp}
                onChange={(e) =>
                  onUpdateAutoConfig({ notifyCustomerWhatsapp: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded border-[#32235C] bg-[#060312] text-cyan-400"
              />
            </label>
          </div>
        </div>
      </section>

      {/* 3. Tiket Teknisi Lengkap & Penjabaran Contoh Gangguan Nyata */}
      <section className="rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#241A47] pb-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-cyan-400 shrink-0" />
            <div>
              <h2 className="text-xs sm:text-sm font-semibold text-white">
                Sistem Tiket Teknisi &amp; Contoh Gangguan Nyata
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400">
                Detail tiket otomatis, langkah perbaikan teknisi, serta uji satu klik gangguan nyata
              </p>
            </div>
          </div>

          {selectedNode && (
            <select
              aria-label="Pilih pelanggan untuk tiket teknisi"
              value={selectedNode.id}
              onChange={(e) => onSelectNode(e.target.value)}
              className="w-full sm:w-auto rounded-full border border-[#32235C] bg-[#060312] px-3.5 py-1.5 text-xs font-medium text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.id} — {n.name} ({getNodeStatusMeta(n.status).label})
                </option>
              ))}
            </select>
          )}
        </div>

        {selectedNode && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Tiket Teknisi Lengkap */}
            <div className="lg:col-span-6 rounded-xl border border-[#2E2157] bg-[#090616]/90 p-3.5 sm:p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-[#241A47] pb-2">
                  <span className="text-xs font-semibold text-white">
                    Tiket Teknisi Otomatis
                  </span>
                  {selectedTicket ? (
                    <span className="font-mono text-[11px] font-semibold text-cyan-400 tabular-nums">
                      {selectedTicket.receiptNumber}
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-emerald-400">
                      Standby (Normal)
                    </span>
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <dt className="text-[11px] text-slate-400">ID Pelanggan</dt>
                    <dd className="font-mono font-semibold text-slate-100 tabular-nums truncate">
                      {selectedNode.id} · {selectedNode.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-400">Lokasi</dt>
                    <dd className="font-medium text-slate-100 truncate">
                      {selectedNode.district}, {selectedNode.city} ({selectedNode.odpCode})
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[11px] text-slate-400">Alamat</dt>
                    <dd className="text-slate-200">{selectedNode.address}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-400">Gangguan</dt>
                    <dd
                      className={`font-semibold ${
                        selectedNode.status === 'online' ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {activeCauseLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-400">Prioritas</dt>
                    <dd className={getPriorityTextClass(activePriority)}>{activePriority}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[11px] text-slate-400">Waktu Kejadian</dt>
                    <dd className="font-mono text-[11px] text-slate-200 tabular-nums">
                      Otomatis{' '}
                      {selectedTicket
                        ? `(${formatTimeShort(selectedTicket.detectedAt)} · ${selectedTicket.proactiveLeadMinutes} mnt sebelum komplain)`
                        : `(terpantau ${formatTimeShort(selectedNode.lastCheckedAt)})`}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-lg border border-[#2E2157] bg-[#140E2A]/80 p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-slate-200">
                    Daftar Langkah Perbaikan Teknisi:
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">{activeCauseDetail}</p>
                  <ul className="space-y-1 text-[11px] text-slate-300 pt-0.5">
                    {activeChecklist.map((step, idx) => (
                      <li key={step} className="flex items-start gap-1.5">
                        <span className="font-mono text-cyan-400 shrink-0">{idx + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-2 border-t border-[#241A47] flex flex-wrap items-center justify-between gap-2">
                {selectedTicket ? (
                  <>
                    <span
                      className={`text-[11px] font-medium ${getReceiptStatusMeta(selectedTicket.receiptStatus).textClass}`}
                    >
                      {getReceiptStatusMeta(selectedTicket.receiptStatus).shortLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReceiptModal(selectedTicket)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#32235C] bg-[#140E2A] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50"
                      >
                        <Receipt className="h-3.5 w-3.5 text-cyan-400" />
                        <span>Struk</span>
                      </button>
                      {selectedTicket.status === 'auto_reported' ? (
                        <button
                          type="button"
                          onClick={() => onOpenDispatchModal(selectedTicket)}
                          className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          <span>Kirim Teknisi</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenReportsTab}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          <span>Pantau</span>
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] text-emerald-400">
                      Koneksi normal — tidak ada tiket gangguan aktif.
                    </span>
                    <button
                      type="button"
                      onClick={onOpenReportsTab}
                      className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                    >
                      Laporan &amp; Pending →
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 1-Klik Penjabaran Contoh Gangguan Nyata (Compact 2x2 Grid di Seluler) */}
            <div className="lg:col-span-6 flex flex-col justify-between space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-100">
                    Contoh Gangguan Nyata (Uji 1-Klik)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Klik untuk menguji kasus lapangan pada {selectedNode.name}
                  </p>
                </div>
                {selectedNode.faultMode !== 'none' && (
                  <button
                    type="button"
                    disabled={busyNodeId === selectedNode.id}
                    onClick={() => handleFault(selectedNode.id, 'none')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Pulihkan Normal</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 flex-1">
                {FAULT_EXAMPLES.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    selectedNode.faultMode === item.mode ||
                    (item.mode === 'rain_attenuation' && selectedNode.faultMode === 'packet_loss') ||
                    (item.mode === 'fiber_cut' && selectedNode.faultMode === 'outage');

                  return (
                    <button
                      key={item.mode}
                      type="button"
                      disabled={busyNodeId === selectedNode.id}
                      onClick={() => handleFault(selectedNode.id, item.mode)}
                      className={`text-left rounded-xl border p-2.5 sm:p-3.5 transition-all flex flex-col justify-between gap-1.5 ${
                        isActive
                          ? item.activeClass
                          : 'border-[#2E2157] bg-[#090616]/90 hover:bg-[#140E2A]'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-slate-100 leading-tight">
                            <Icon className={`h-3.5 w-3.5 shrink-0 ${item.accentClass}`} />
                            <span>{item.title}</span>
                          </span>
                          <span className={`text-[10px] shrink-0 ${getPriorityTextClass(item.priority)}`}>
                            {item.priority}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] sm:text-[11px] font-medium text-cyan-400 leading-snug">
                          {item.shortDesc}
                        </p>
                        <p className="hidden sm:block mt-1 text-[11px] text-slate-400 leading-relaxed">
                          {item.impactDesc}
                        </p>
                      </div>
                      <div className="pt-1.5 border-t border-[#241A47] text-[10px] sm:text-[11px] font-medium text-slate-300">
                        {isActive ? 'Aktif' : 'Uji gangguan →'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Selected User Waveform & Proactive CS / Struk Queue */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        <div className="xl:col-span-7 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-3.5 sm:p-5 flex flex-col justify-between">
          {selectedNode ? (
            <>
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#241A47] pb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-400 font-mono tabular-nums">
                      <span>{selectedNode.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedNode.ipAddress}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedNode.odpCode}</span>
                    </div>
                    <h2 className="mt-0.5 text-sm sm:text-base font-semibold text-white">
                      {selectedNode.name}
                    </h2>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-300">
                      <MapPin className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">
                        {selectedNode.address}, {selectedNode.district}, {selectedNode.city}
                      </span>
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="flex items-center justify-end gap-1.5 text-xs font-medium">
                      {renderStatusIcon(selectedNode.status)}
                      <span className={getNodeStatusMeta(selectedNode.status).textClass}>
                        {getNodeStatusMeta(selectedNode.status).label}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-white">
                      {selectedNode.currentPingMs === null
                        ? 'Timeout'
                        : `${selectedNode.currentPingMs} ms`}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      Loss {selectedNode.packetLossPct}% · Jitter {selectedNode.jitterMs} ms
                    </div>
                  </div>
                </div>

                <div className="mt-3 sm:mt-4">
                  <PingWaveform
                    samples={selectedNode.pingHistory}
                    thresholdMs={selectedNode.thresholdMs}
                    height={165}
                  />
                </div>
              </div>

              <div className="mt-3 sm:mt-4 border-t border-[#241A47] pt-3 flex flex-wrap items-center justify-between gap-2.5">
                <span className="text-[11px] sm:text-xs text-slate-400">
                  Uji deteksi &amp; penerbitan struk CS otomatis:
                </span>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    disabled={busyNodeId === selectedNode.id}
                    onClick={() => handleFault(selectedNode.id, 'high_latency')}
                    className={`rounded-lg border px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedNode.faultMode === 'high_latency'
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                        : 'border-[#32235C] bg-[#140E2A] text-slate-200 hover:border-cyan-400/50'
                    }`}
                  >
                    Simulasi Ping Tinggi
                  </button>
                  <button
                    type="button"
                    disabled={busyNodeId === selectedNode.id}
                    onClick={() => handleFault(selectedNode.id, 'packet_loss')}
                    className={`rounded-lg border px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedNode.faultMode === 'packet_loss'
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                        : 'border-[#32235C] bg-[#140E2A] text-slate-200 hover:border-cyan-400/50'
                    }`}
                  >
                    Simulasi Packet Loss
                  </button>
                  <button
                    type="button"
                    disabled={busyNodeId === selectedNode.id}
                    onClick={() => handleFault(selectedNode.id, 'outage')}
                    className={`rounded-lg border px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedNode.faultMode === 'outage' || selectedNode.faultMode === 'fiber_cut'
                        ? 'border-rose-500/50 bg-rose-500/20 text-rose-300'
                        : 'border-[#32235C] bg-[#140E2A] text-slate-200 hover:border-rose-400/50'
                    }`}
                  >
                    Simulasi Putus (LOS)
                  </button>
                  {selectedNode.faultMode !== 'none' && (
                    <button
                      type="button"
                      disabled={busyNodeId === selectedNode.id}
                      onClick={() => handleFault(selectedNode.id, 'none')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Pulihkan Normal</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-400">Pilih pengguna untuk melihat grafik ping.</p>
          )}
        </div>

        {/* Right: Proactive CS Queue & Receipt Status */}
        <div className="xl:col-span-5 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-3.5 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[#241A47] pb-3">
              <div>
                <h2 className="text-xs sm:text-sm font-semibold text-white">
                  Antrean Auto-Lapor CS &amp; Status Struk
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-400">
                  Diterbitkan otomatis sebelum pelanggan melapor
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenReportsTab}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap"
              >
                Kelola Semua
              </button>
            </div>

            {openTickets.length === 0 ? (
              <div className="py-6 text-center">
                <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-400" />
                <p className="mt-2 text-xs sm:text-sm font-medium text-white">
                  Semua Jaringan Normal
                </p>
                <p className="mt-1 text-[11px] sm:text-xs text-slate-400">
                  Tidak ada gangguan aktif atau struk pending perbaikan saat ini.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#241A47]">
                {openTickets.slice(0, 3).map((ticket) => {
                  const ticketMeta = getTicketStatusMeta(ticket.status);
                  const receiptMeta = getReceiptStatusMeta(ticket.receiptStatus);
                  const elapsed = formatDurationClock(ticket.detectedAt, ticket.resolvedAt, nowMs);
                  return (
                    <div key={ticket.id} className="py-3 first:pt-3 last:pb-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                        <span className="font-mono font-medium text-cyan-400 tabular-nums">
                          {ticket.receiptNumber} · {ticket.odpCode}
                        </span>
                        <span className={`font-medium ${receiptMeta.textClass}`}>
                          {receiptMeta.shortLabel}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-semibold text-white">
                          {ticket.userName}
                        </p>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {elapsed}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] sm:text-xs text-amber-300 font-medium">
                        {ticket.causeLabel} · Prioritas {ticket.priority}
                      </p>
                      <p className="mt-0.5 text-[11px] sm:text-xs text-slate-300 truncate">
                        {ticket.address}, {ticket.city}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{ticketMeta.label}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                          <Clock className="h-3 w-3 text-slate-500" />
                          {ticket.proactiveLeadMinutes} mnt sebelum komplain
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenReceiptModal(ticket)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#32235C] bg-[#140E2A] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-400/50 whitespace-nowrap"
                          >
                            <Receipt className="h-3 w-3 text-cyan-400" />
                            <span>Struk</span>
                          </button>
                          {ticket.status === 'auto_reported' ? (
                            <button
                              type="button"
                              onClick={() => onOpenDispatchModal(ticket)}
                              className="rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-3 py-1 text-xs font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap"
                            >
                              Proses Pending
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={onOpenReportsTab}
                              className="rounded-md border border-[#32235C] bg-[#140E2A] px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-cyan-400/50 transition-colors whitespace-nowrap"
                            >
                              Pantau
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-3 sm:mt-4 border-t border-[#241A47] pt-3">
            <p className="text-[11px] sm:text-xs font-medium text-slate-400">
              Log Pengiriman Proaktif CS
            </p>
            <div className="mt-2 space-y-1.5 max-h-28 overflow-y-auto pr-1">
              {csLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
                  <span className="font-mono text-[10px] sm:text-[11px] text-slate-500 tabular-nums">
                    [{formatTimeShort(log.createdAt)}]
                  </span>{' '}
                  <span className="font-medium text-emerald-400">{log.userName}:</span>{' '}
                  <span>{log.message}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Full-Width Telemetry Matrix Table */}
      <section className="rounded-xl border border-[#2E2157] bg-[#0B0718]/92 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#241A47] px-3.5 py-3 sm:px-6 sm:py-4">
          <div>
            <h2 className="text-xs sm:text-sm font-semibold text-white">
              Matriks Aktivitas Jaringan &amp; Alamat Pengguna
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-400">
              Klik baris pengguna untuk memfokuskan topologi 3D, tiket teknisi &amp; grafik ping real-time
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#060312] p-1 border border-[#2E2157]">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'online', label: 'Normal' },
                { id: 'issue', label: 'Bermasalah' },
                { id: 'pending_repair', label: 'Pending Perbaikan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-medium transition-all whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] text-white font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#241A47] bg-[#060312] text-[10px] sm:text-[11px] font-semibold text-slate-400">
                <th className="py-2.5 pl-3.5 sm:pl-6 pr-2.5">Pengguna</th>
                <th className="py-2.5 px-2.5">Alamat &amp; Lokasi ODP</th>
                <th className="hidden md:table-cell py-2.5 px-3">IP &amp; Paket</th>
                <th className="hidden sm:table-cell py-2.5 px-3">Grafik Ping</th>
                <th className="py-2.5 px-2.5 text-right">Ping</th>
                <th className="hidden lg:table-cell py-2.5 px-3 text-right">Loss / Jitter</th>
                <th className="py-2.5 px-2.5">Status &amp; Penyebab</th>
                <th className="py-2.5 pl-2.5 pr-3.5 sm:pr-6 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#241A47]/80 text-xs sm:text-sm">
              {filteredNodes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                    Tidak ada pengguna yang cocok dengan filter atau pencarian saat ini.
                  </td>
                </tr>
              ) : (
                filteredNodes.map((node) => {
                  const isSelected = selectedNode?.id === node.id;
                  const statusMeta = getNodeStatusMeta(node.status);
                  return (
                    <tr
                      key={node.id}
                      onClick={() => onSelectNode(node.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-cyan-500/10' : 'hover:bg-[#140E2A]/75'
                      }`}
                    >
                      <td className="py-2.5 sm:py-3 pl-3.5 sm:pl-6 pr-2.5 align-middle">
                        <div className="font-medium text-white flex items-center gap-1.5">
                          <span className="truncate max-w-[120px] sm:max-w-none">{node.name}</span>
                          {node.isCurrentUserDevice && (
                            <Radio className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[10px] sm:text-xs text-slate-400 font-mono tabular-nums">
                          {node.id} · {formatRelativeMinutes(node.lastCheckedAt)}
                        </div>
                      </td>
                      <td className="py-2.5 sm:py-3 px-2.5 align-middle max-w-[160px] sm:max-w-xs">
                        <div className="text-[11px] sm:text-xs font-medium text-slate-200 truncate">
                          {node.address}
                        </div>
                        <div className="text-[10px] sm:text-xs text-slate-400 truncate">
                          {node.district}, {node.city} ·{' '}
                          <span className="font-mono text-cyan-400">{node.odpCode}</span>
                        </div>
                      </td>
                      <td className="hidden md:table-cell py-3 px-3 align-middle">
                        <div className="font-mono text-xs text-emerald-400 tabular-nums">
                          {node.ipAddress}
                        </div>
                        <div className="text-xs text-slate-400">{node.plan}</div>
                      </td>
                      <td className="hidden sm:table-cell py-3 px-3 align-middle">
                        <MiniSparkline samples={node.pingHistory} />
                      </td>
                      <td className="py-2.5 sm:py-3 px-2.5 align-middle text-right font-mono text-[11px] sm:text-xs font-semibold tabular-nums">
                        <span
                          className={
                            node.currentPingMs === null
                              ? 'text-rose-400'
                              : node.currentPingMs > node.thresholdMs
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }
                        >
                          {node.currentPingMs === null ? 'Timeout' : `${node.currentPingMs} ms`}
                        </span>
                      </td>
                      <td className="hidden lg:table-cell py-3 px-3 align-middle text-right font-mono text-xs text-slate-300 tabular-nums">
                        {node.packetLossPct}% · {node.jitterMs} ms
                      </td>
                      <td className="py-2.5 sm:py-3 px-2.5 align-middle">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-medium whitespace-nowrap ${statusMeta.textClass}`}
                        >
                          {renderStatusIcon(node.status)}
                          <span>{statusMeta.label}</span>
                        </span>
                        <div className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5 truncate max-w-[130px] sm:max-w-[200px]">
                          {node.causeLabel}
                        </div>
                      </td>
                      <td
                        className="py-2.5 sm:py-3 pl-2.5 pr-3.5 sm:pr-6 align-middle text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {node.faultMode === 'none' ? (
                          <button
                            type="button"
                            disabled={busyNodeId === node.id}
                            onClick={() => handleFault(node.id, 'outage')}
                            className="rounded-md border border-[#32235C] bg-[#140E2A] px-2 py-1 sm:px-2.5 text-[11px] sm:text-xs font-medium text-slate-200 hover:border-fuchsia-400/50 whitespace-nowrap"
                          >
                            Uji Gangguan
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyNodeId === node.id}
                            onClick={() => handleFault(node.id, 'none')}
                            className="rounded-md bg-emerald-500 px-2 py-1 sm:px-2.5 text-[11px] sm:text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                          >
                            Pulihkan
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
