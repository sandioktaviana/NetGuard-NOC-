import { Download, Printer, Receipt, X } from 'lucide-react';
import type { IssueTicket } from '../types';
import {
  formatDateTimeFull,
  formatDurationClock,
  getReceiptStatusMeta,
  getTicketStatusMeta,
} from '../utils/formatters';

interface ReceiptModalProps {
  ticket: IssueTicket | null;
  nowMs: number;
  onClose: () => void;
}

export function ReceiptModal({ ticket, nowMs, onClose }: ReceiptModalProps) {
  if (!ticket) return null;

  const receiptMeta = getReceiptStatusMeta(ticket.receiptStatus);
  const ticketMeta = getTicketStatusMeta(ticket.status);
  const durationText = formatDurationClock(ticket.detectedAt, ticket.resolvedAt, nowMs);

  const handleDownloadTxt = () => {
    const lines = [
      '====================================================',
      '           NETGUARD NOC - STRUK LAPORAN             ',
      '     PEMANTAUAN PING & PENANGANAN PROAKTIF CS       ',
      '====================================================',
      `Nomor Struk     : ${ticket.receiptNumber}`,
      `Nomor Tiket     : ${ticket.id}`,
      `Status Struk    : ${receiptMeta.label}`,
      `Status Tiket    : ${ticketMeta.label}`,
      `Terbit Otomatis : ${formatDateTimeFull(ticket.receiptIssuedAt)}`,
      `Durasi Berjalan : ${durationText}`,
      '----------------------------------------------------',
      'DATA PELANGGAN & LOKASI',
      `Nama Pelanggan  : ${ticket.userName} (${ticket.userId})`,
      `Kontak          : ${ticket.userPhone}`,
      `Alamat          : ${ticket.address}`,
      `Wilayah / Kota  : Kec. ${ticket.district}, ${ticket.city}`,
      `Kode ODP / IP   : ${ticket.odpCode} / ${ticket.ipAddress}`,
      '----------------------------------------------------',
      'DETEKSI OTOMATIS SISTEM (SEBELUM PELANGGAN MELAPOR)',
      `Penyebab        : ${ticket.causeLabel}`,
      `Prioritas       : ${ticket.priority}`,
      `Ringkasan       : ${ticket.summary}`,
      `Ping Terdeteksi : ${ticket.pingAtDetectionMs === null ? 'Timeout' : `${ticket.pingAtDetectionMs} ms`}`,
      `Packet Loss     : ${ticket.lossAtDetectionPct}%`,
      `Lead Time CS    : ${ticket.proactiveLeadMinutes} menit lebih cepat`,
      `Kanal Lapor     : ${ticket.csNotifiedChannel}`,
      '----------------------------------------------------',
      'DIAGNOSIS OTOMATIS SISTEM',
      ...ticket.diagnosisChecks.map((d) => `- ${d.question} => ${d.answer} (${d.detail})`),
      '----------------------------------------------------',
      'STATUS PERBAIKAN & TEKNISI',
      `Teknisi         : ${ticket.assignedTechnician || 'Menunggu penugasan CS'}`,
      `Mulai Perbaikan : ${ticket.repairStartedAt ? formatDateTimeFull(ticket.repairStartedAt) : '-'}`,
      `Estimasi Selesai: ${ticket.estimatedCompletion || '-'}`,
      `Waktu Selesai   : ${ticket.resolvedAt ? formatDateTimeFull(ticket.resolvedAt) : 'Masih berjalan'}`,
      '----------------------------------------------------',
      'RIWAYAT CATATAN:',
      ...ticket.notes.map(
        (n) => `[${formatDateTimeFull(n.timestamp)}] ${n.author}: ${n.message}`
      ),
      '====================================================',
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${ticket.receiptNumber}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:bg-white print:p-0">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-modal-title"
        className="w-full max-w-lg rounded-2xl border border-[#2E2157] bg-[#0B0718] text-slate-100 shadow-2xl overflow-hidden print:border-0 print:bg-white print:text-slate-900 print:shadow-none"
      >
        <div className="flex items-center justify-between border-b border-[#241A47] px-6 py-4 print:hidden">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-cyan-400" />
            <h2 id="receipt-modal-title" className="text-base font-semibold text-white">
              Struk Laporan &amp; Tiket Teknisi
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white"
            aria-label="Tutup struk"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto print:max-h-none">
          <div className="border-b border-dashed border-[#32235C] pb-4 text-center print:border-slate-300">
            <div className="text-sm font-bold tracking-tight text-white print:text-slate-900">
              NETGUARD NOC — BUKTI STRUK PENANGANAN
            </div>
            <div className="mt-1 font-mono text-xs font-semibold text-cyan-400 tabular-nums print:text-slate-700">
              {ticket.receiptNumber}
            </div>
            <div className="mt-2 inline-block rounded-md border border-[#32235C] bg-[#060312] px-3 py-1 font-semibold tabular-nums print:border-slate-300 print:bg-slate-50">
              <span className={receiptMeta.textClass}>{receiptMeta.label}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-y-2 gap-x-4 border-b border-dashed border-slate-800 pb-4 font-mono tabular-nums print:border-slate-300">
            <div className="text-slate-400 print:text-slate-500">Nomor Tiket</div>
            <div className="text-right font-semibold text-slate-100 print:text-slate-900">
              {ticket.id}
            </div>

            <div className="text-slate-400 print:text-slate-500">Waktu Kejadian</div>
            <div className="text-right text-slate-200 print:text-slate-800">
              Otomatis ({formatDateTimeFull(ticket.receiptIssuedAt)})
            </div>

            <div className="text-slate-400 print:text-slate-500">Prioritas</div>
            <div className="text-right font-sans font-semibold text-amber-300 print:text-slate-900">
              {ticket.priority}
            </div>

            <div className="text-slate-400 print:text-slate-500">Durasi Penanganan</div>
            <div className="text-right font-semibold text-slate-100 print:text-slate-900">
              {durationText}
            </div>

            <div className="text-slate-400 print:text-slate-500">Deteksi Proaktif</div>
            <div className="text-right text-emerald-400 font-semibold print:text-emerald-700">
              {ticket.proactiveLeadMinutes} mnt sebelum komplain
            </div>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-slate-800 pb-4 print:border-slate-300">
            <div className="font-semibold text-slate-100 print:text-slate-900">
              Identitas & Alamat Pelanggan
            </div>
            <div className="text-slate-200 font-medium print:text-slate-800">
              {ticket.userName} ({ticket.userId}) · {ticket.userPhone}
            </div>
            <div className="text-slate-300 print:text-slate-600">
              {ticket.address}, Kec. {ticket.district}, {ticket.city}
            </div>
            <div className="font-mono text-slate-400 tabular-nums print:text-slate-600">
              ODP: {ticket.odpCode} · IP: {ticket.ipAddress}
            </div>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-slate-800 pb-4 print:border-slate-300">
            <div className="font-semibold text-slate-100 print:text-slate-900">
              Penyebab Gangguan & Teknisi
            </div>
            <div className="font-semibold text-amber-300 print:text-slate-900">
              {ticket.causeLabel}
            </div>
            <div className="text-slate-300 print:text-slate-700">{ticket.causeDetail}</div>
            <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums">
              <span className="text-slate-400 print:text-slate-500">Ping Saat Deteksi:</span>
              <span className="text-right text-slate-100 print:text-slate-900">
                {ticket.pingAtDetectionMs === null
                  ? 'Timeout'
                  : `${ticket.pingAtDetectionMs} ms`}{' '}
                (Loss {ticket.lossAtDetectionPct}%)
              </span>
              <span className="text-slate-400 print:text-slate-500">Teknisi:</span>
              <span className="text-right text-slate-100 font-sans print:text-slate-900">
                {ticket.assignedTechnician || 'Menunggu Penugasan'}
              </span>
              <span className="text-slate-400 print:text-slate-500">Estimasi Selesai:</span>
              <span className="text-right text-slate-100 font-sans print:text-slate-900">
                {ticket.estimatedCompletion || '-'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-100 print:text-slate-900">Log Terakhir</div>
            {ticket.notes.slice(-2).map((n) => (
              <div
                key={n.id}
                className="text-[11px] text-slate-300 leading-relaxed print:text-slate-600"
              >
                <span className="font-mono text-slate-500">
                  [{formatDateTimeFull(n.timestamp)}]
                </span>{' '}
                <strong className="text-slate-100 print:text-slate-800">{n.author}:</strong>{' '}
                {n.message}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[#241A47] bg-[#060312] px-6 py-4 print:hidden">
          <button
            type="button"
            onClick={handleDownloadTxt}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#32235C] bg-[#140E2A] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Struk (.txt)</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-4 py-2 text-xs font-semibold text-white hover:brightness-110"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak Struk</span>
          </button>
        </div>
      </div>
    </div>
  );
}
