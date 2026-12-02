import { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  MapPin,
  MessageSquarePlus,
  Receipt,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { IssueTicket, TicketStatus, UserNode } from '../types';
import {
  formatDurationClock,
  formatTimeShort,
  getReceiptStatusMeta,
  getTicketStatusMeta,
} from '../utils/formatters';

interface PendingReportsViewProps {
  tickets: IssueTicket[];
  nodes: UserNode[];
  nowMs: number;
  searchQuery: string;
  onOpenDispatchModal: (ticket: IssueTicket) => void;
  onOpenReceiptModal: (ticket: IssueTicket) => void;
  onAddRepairNote: (ticketId: string, message: string) => Promise<void>;
  onResolveTicket: (ticketId: string, resolutionNote: string) => Promise<void>;
}

type FilterTab = 'all' | TicketStatus;

function getPriorityTextClass(priority: 'Tinggi' | 'Sedang' | 'Rendah'): string {
  if (priority === 'Tinggi') return 'text-red-400 font-semibold';
  if (priority === 'Sedang') return 'text-amber-400 font-semibold';
  return 'text-emerald-400 font-semibold';
}

export function PendingReportsView({
  tickets,
  nodes,
  nowMs,
  searchQuery,
  onOpenDispatchModal,
  onOpenReceiptModal,
  onAddRepairNote,
  onResolveTicket,
}: PendingReportsViewProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [selectedTicketId, setSelectedTicketId] = useState<string>(tickets[0]?.id ?? '');
  const [noteInput, setNoteInput] = useState('');
  const [resolveInput, setResolveInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filter !== 'all' && t.status !== filter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.receiptNumber.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q) ||
        t.address.toLowerCase().includes(q) ||
        t.city.toLowerCase().includes(q) ||
        t.odpCode.toLowerCase().includes(q) ||
        t.causeLabel.toLowerCase().includes(q)
      );
    });
  }, [tickets, filter, searchQuery]);

  const activeTicket = useMemo(
    () =>
      filteredTickets.find((t) => t.id === selectedTicketId) ??
      filteredTickets[0] ??
      tickets[0],
    [filteredTickets, tickets, selectedTicketId]
  );

  const linkedNode = useMemo(
    () => nodes.find((n) => n.id === activeTicket?.userId),
    [nodes, activeTicket]
  );

  const counts = useMemo(
    () => ({
      all: tickets.length,
      auto_reported: tickets.filter((t) => t.status === 'auto_reported').length,
      pending_repair: tickets.filter((t) => t.status === 'pending_repair').length,
      resolved: tickets.filter((t) => t.status === 'resolved').length,
    }),
    [tickets]
  );

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !noteInput.trim()) return;
    setSubmitting(true);
    try {
      await onAddRepairNote(activeTicket.id, noteInput.trim());
      setNoteInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolve = async () => {
    if (!activeTicket) return;
    setSubmitting(true);
    try {
      await onResolveTicket(activeTicket.id, resolveInput.trim());
      setResolveInput('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-white">
            Sistem Teknisi, Hasil Diagnosis &amp; Status Struk CS
          </h2>
          <p className="text-xs text-slate-400">
            Menampilkan diagnosis 4 tahap, rincian penyebab (Mati Lampu, Hujan, Kabel Putus), daftar kerja teknisi, dan status struk pending perbaikan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#060312] p-1 border border-[#2E2157]">
          {(
            [
              { id: 'all', label: `Semua (${counts.all})` },
              { id: 'auto_reported', label: `Auto-Lapor CS (${counts.auto_reported})` },
              { id: 'pending_repair', label: `Pending Perbaikan (${counts.pending_repair})` },
              { id: 'resolved', label: `Selesai (${counts.resolved})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] text-white font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 overflow-hidden">
          <div className="border-b border-[#241A47] bg-[#060312] px-5 py-3 text-xs font-semibold text-slate-300">
            Daftar Tiket Teknisi &amp; Struk ({filteredTickets.length})
          </div>

          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Tidak ada laporan pada kategori ini.
            </div>
          ) : (
            <div className="divide-y divide-[#241A47]/80 max-h-[780px] overflow-y-auto">
              {filteredTickets.map((ticket) => {
                const isSelected = activeTicket?.id === ticket.id;
                const receiptMeta = getReceiptStatusMeta(ticket.receiptStatus);
                const elapsed = formatDurationClock(ticket.detectedAt, ticket.resolvedAt, nowMs);
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => setSelectedTicketId(ticket.id)}
                    className={`w-full text-left px-5 py-4 transition-colors ${
                      isSelected ? 'bg-cyan-500/10' : 'hover:bg-[#140E2A]/75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium text-cyan-400 tabular-nums">
                        {ticket.receiptNumber} · {ticket.odpCode}
                      </span>
                      <span className={`font-medium ${receiptMeta.textClass}`}>
                        {receiptMeta.shortLabel}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">
                        {ticket.userName}
                      </span>
                      <span className={`text-xs ${getPriorityTextClass(ticket.priority)}`}>
                        Prioritas {ticket.priority}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-amber-300 truncate">
                      {ticket.causeLabel}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400 truncate">
                      {ticket.address}, {ticket.city}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                      <span>
                        {ticket.id} · {formatTimeShort(ticket.detectedAt)}
                      </span>
                      <span className="font-mono">{elapsed}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="xl:col-span-7 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-6">
          {activeTicket ? (
            <div className="space-y-5">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#241A47] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                    <span className="font-semibold text-cyan-400">
                      {activeTicket.receiptNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeTicket.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeTicket.ipAddress}</span>
                  </div>
                  <h3 className="mt-1 text-lg font-semibold text-white">
                    {activeTicket.userName} ({activeTicket.userId})
                  </h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                    <span>
                      {activeTicket.address}, Kec. {activeTicket.district}, {activeTicket.city} (
                      {activeTicket.odpCode})
                    </span>
                  </p>
                </div>

                <div className="text-right space-y-1.5">
                  <div
                    className={`text-xs font-semibold ${
                      getReceiptStatusMeta(activeTicket.receiptStatus).textClass
                    }`}
                  >
                    {getReceiptStatusMeta(activeTicket.receiptStatus).label}
                  </div>
                  <div className="text-xs text-slate-300 font-mono tabular-nums">
                    Durasi: {formatDurationClock(activeTicket.detectedAt, activeTicket.resolvedAt, nowMs)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenReceiptModal(activeTicket)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#32235C] bg-[#140E2A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50"
                  >
                    <Receipt className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Lihat &amp; Cetak Struk</span>
                  </button>
                </div>
              </div>

              {/* 2-Stage Technician Diagnosis & Ticket Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-[#2E2157] bg-[#090616]/90 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white border-b border-[#241A47] pb-2">
                    <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
                    <span>Sistem Melakukan Diagnosis</span>
                  </div>
                  <ul className="space-y-2.5 text-xs">
                    {activeTicket.diagnosisChecks.map((check) => (
                      <li key={check.question} className="space-y-0.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-slate-200">• {check.question}</span>
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              check.isWarning
                                ? check.answer === 'Lambat'
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {check.answer}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 pl-2.5">{check.detail}</p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-[#2E2157] bg-[#090616]/90 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white border-b border-[#241A47] pb-2">
                    <ClipboardList className="h-4 w-4 text-cyan-400 shrink-0" />
                    <span>Tiket Teknisi &amp; Langkah Perbaikan</span>
                  </div>
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">ID Pelanggan:</dt>
                      <dd className="font-mono font-semibold text-slate-100">{activeTicket.userId}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Lokasi:</dt>
                      <dd className="text-right text-slate-200">
                        {activeTicket.district}, {activeTicket.city}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Gangguan:</dt>
                      <dd className="text-right font-semibold text-amber-300">
                        {activeTicket.causeLabel}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Prioritas:</dt>
                      <dd className={getPriorityTextClass(activeTicket.priority)}>
                        {activeTicket.priority}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Waktu Kejadian:</dt>
                      <dd className="font-mono text-slate-200">
                        Otomatis ({formatTimeShort(activeTicket.detectedAt)})
                      </dd>
                    </div>
                  </dl>
                  <div className="border-t border-[#241A47] pt-2.5 text-xs">
                    <p className="text-slate-300 leading-relaxed">{activeTicket.causeDetail}</p>
                    {activeTicket.technicianChecklist.length > 0 && (
                      <ul className="mt-2 space-y-1 text-[11px] text-slate-300">
                        {activeTicket.technicianChecklist.map((step, i) => (
                          <li key={step} className="flex items-start gap-1.5">
                            <span className="font-mono text-cyan-400 shrink-0">{i + 1}.</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>

              {/* Proactive CS Summary */}
              <div className="rounded-lg border border-[#2E2157] bg-[#090616]/90 p-4 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <BellRing className="h-4 w-4 text-cyan-400 shrink-0" />
                    <span>Pelaporan Otomatis ke Customer Service (Proaktif)</span>
                  </div>
                  <span className={`font-medium ${getTicketStatusMeta(activeTicket.status).textClass}`}>
                    {getTicketStatusMeta(activeTicket.status).label}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {activeTicket.summary}. Sistem mengirim laporan ke{' '}
                  <span className="font-medium text-white">{activeTicket.csNotifiedChannel}</span> pada{' '}
                  <span className="font-mono tabular-nums text-cyan-400">
                    {formatTimeShort(activeTicket.reportedToCsAt)}
                  </span>{' '}
                  ({activeTicket.proactiveLeadMinutes} menit lebih cepat sebelum pelanggan melapor ke CS).
                </p>
              </div>

              {linkedNode && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-[#2E2157] bg-[#090616]/90 p-4 text-xs">
                  <div>
                    <span className="text-slate-400">Ping Saat Ini</span>
                    <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                      {linkedNode.currentPingMs === null
                        ? 'Timeout'
                        : `${linkedNode.currentPingMs} ms`}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400">Packet Loss</span>
                    <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                      {linkedNode.packetLossPct}%
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400">Ping Saat Deteksi</span>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-300 tabular-nums">
                      {activeTicket.pingAtDetectionMs === null
                        ? 'Timeout'
                        : `${activeTicket.pingAtDetectionMs} ms`}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400">Status Pelanggan</span>
                    <div className="mt-1 font-medium text-emerald-400">
                      {activeTicket.customerReportedYet ? 'Sudah Melapor' : 'Belum Melapor'}
                    </div>
                  </div>
                </div>
              )}

              {activeTicket.status === 'auto_reported' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-4">
                  <div className="text-xs text-slate-300">
                    <p className="font-semibold text-white">
                      Struk telah terbit — siap ditugaskan ke teknisi lapangan
                    </p>
                    <p className="mt-0.5">
                      Ubah status struk menjadi Pending saat teknisi sedang memperbaiki di lokasi pelanggan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDispatchModal(activeTicket)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    <span>Tetapkan Teknisi &amp; Tandai Pending</span>
                  </button>
                </div>
              )}

              {activeTicket.status === 'pending_repair' && (
                <div className="space-y-4 rounded-lg border border-amber-500/40 bg-amber-950/25 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <div className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                        <Clock className="h-4 w-4" />
                        <span>Status Struk: Pending — Sedang Dalam Perbaikan</span>
                      </div>
                      <div className="text-slate-300 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-medium text-white">
                          <UserCheck className="h-3.5 w-3.5 text-amber-400" />
                          {activeTicket.assignedTechnician}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Estimasi selesai: {activeTicket.estimatedCompletion}</span>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleNoteSubmit} className="flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Tambah progres perbaikan teknisi (mis. mengeringkan kotak ODP / sambung kabel)..."
                      className="flex-1 rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={submitting || !noteInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#32235C] bg-[#140E2A] px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      <span>Catat Progres</span>
                    </button>
                  </form>

                  <div className="border-t border-amber-500/30 pt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={resolveInput}
                      onChange={(e) => setResolveInput(e.target.value)}
                      placeholder="Ringkasan penyelesaian perbaikan (opsional)..."
                      className="flex-1 rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleResolve}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Selesaikan Perbaikan &amp; Pulihkan</span>
                    </button>
                  </div>
                </div>
              )}

              {activeTicket.status === 'resolved' && (
                <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-4 text-xs text-emerald-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    Status Struk Selesai pada{' '}
                    <span className="font-mono tabular-nums">
                      {activeTicket.resolvedAt ? formatTimeShort(activeTicket.resolvedAt) : '-'}
                    </span>
                    . Jaringan pelanggan kembali normal.
                  </span>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-slate-300 mb-3">
                  Riwayat Deteksi Otomatis &amp; Progres Perbaikan
                </h4>
                <div className="divide-y divide-[#241A47]/80 border-t border-[#241A47]">
                  {activeTicket.notes.map((note) => (
                    <div key={note.id} className="py-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200">{note.author}</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatTimeShort(note.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-400 leading-relaxed">{note.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-400">
              Pilih tiket teknisi di sebelah kiri untuk melihat hasil diagnosis & status struk.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
