import type { NodeStatus, ReceiptStatus, TicketStatus } from '../types';

export function formatTimeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '--:--:--';
  }
}

export function formatDateTimeFull(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
}

export function formatDurationClock(startIso: string, endIso?: string | null, nowMs?: number): string {
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : (nowMs ?? Date.now());
  const totalSec = Math.max(0, Math.floor((end - start) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function formatRelativeMinutes(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  return `${diffHour} jam lalu`;
}

export function getNodeStatusMeta(status: NodeStatus): {
  label: string;
  textClass: string;
  dotColor: string;
} {
  switch (status) {
    case 'online':
      return {
        label: 'Normal',
        textClass: 'text-emerald-400',
        dotColor: '#22C55E',
      };
    case 'degraded':
      return {
        label: 'Gangguan Latensi',
        textClass: 'text-amber-400',
        dotColor: '#F59E0B',
      };
    case 'down':
      return {
        label: 'Koneksi Terputus',
        textClass: 'text-red-400',
        dotColor: '#EF4444',
      };
    case 'pending_repair':
      return {
        label: 'Pending Perbaikan',
        textClass: 'text-cyan-400',
        dotColor: '#22D3EE',
      };
  }
}

export function getTicketStatusMeta(status: TicketStatus): {
  label: string;
  textClass: string;
} {
  switch (status) {
    case 'auto_reported':
      return {
        label: 'Auto-Lapor CS (Menunggu Teknisi)',
        textClass: 'text-red-400',
      };
    case 'pending_repair':
      return {
        label: 'Pending — Sedang Diperbaiki',
        textClass: 'text-amber-400',
      };
    case 'resolved':
      return {
        label: 'Selesai / Pulih',
        textClass: 'text-emerald-400',
      };
  }
}

export function getReceiptStatusMeta(status: ReceiptStatus): {
  label: string;
  shortLabel: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
} {
  switch (status) {
    case 'issued':
      return {
        label: 'Struk Terbit (Auto-Lapor CS)',
        shortLabel: 'Struk Terbit',
        textClass: 'text-red-400',
        borderClass: 'border-red-500/40',
        bgClass: 'bg-red-950/40',
      };
    case 'pending_repair':
      return {
        label: 'Struk Pending (Dalam Perbaikan)',
        shortLabel: 'Struk Pending',
        textClass: 'text-amber-400',
        borderClass: 'border-amber-500/40',
        bgClass: 'bg-amber-950/40',
      };
    case 'completed':
      return {
        label: 'Struk Selesai (Pulih)',
        shortLabel: 'Struk Selesai',
        textClass: 'text-emerald-400',
        borderClass: 'border-emerald-500/40',
        bgClass: 'bg-emerald-950/40',
      };
  }
}
