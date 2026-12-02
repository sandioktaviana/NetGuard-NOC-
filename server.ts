import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  AggregatePingPoint,
  AutoReportConfig,
  CauseCategory,
  CsNotificationLog,
  DiagnosisCheck,
  FaultMode,
  IssueSeverity,
  IssueTicket,
  IssueType,
  MonitoringSnapshot,
  PingSample,
  SystemStats,
  UserNode,
  WhatsAppDeliveryStatus,
  WhatsAppGatewayInfo,
  WhatsAppMessage,
  WhatsAppProvider,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TICK_INTERVAL_MS = 2000;
const HISTORY_LIMIT = 30;

function buildCauseAndDiagnosis(
  faultMode: FaultMode,
  address: string,
  district: string,
  odpCode: string,
  pingMs: number | null,
  thresholdMs: number,
  lossPct: number
): {
  causeCategory: CauseCategory;
  causeLabel: string;
  causeDetail: string;
  priority: 'Tinggi' | 'Sedang' | 'Rendah';
  technicianChecklist: string[];
  diagnosisChecks: DiagnosisCheck[];
} {
  if (faultMode === 'power_outage') {
    return {
      causeCategory: 'mati_lampu',
      causeLabel: 'Mati Lampu / Listrik Padam',
      causeDetail: `Aliran listrik di sekitar ${address} atau catu daya ODP ${odpCode} padam sehingga router ONT pelanggan ikut mati total.`,
      priority: 'Tinggi',
      technicianChecklist: [
        'Konfirmasi ke pelanggan apakah listrik PLN di rumah sedang padam.',
        `Periksa baterai cadangan / catu daya kotak ODP ${odpCode}.`,
        'Siapkan UPS portabel jika pemadaman terjadi pada perangkat distribusi.',
      ],
      diagnosisChecks: [
        {
          question: 'Apakah router pelanggan hidup?',
          answer: 'Tidak',
          detail: 'Router pelanggan mati total (tidak membalas ping).',
          isWarning: true,
        },
        {
          question: 'Apakah gateway perusahaan merespons?',
          answer: 'Ya',
          detail: 'Gateway pusat aktif dan merespons normal.',
          isWarning: false,
        },
        {
          question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?',
          answer: 'Ya',
          detail: `Beberapa titik di sekitar ${district} mengalami pemadaman serupa.`,
          isWarning: true,
        },
        {
          question: 'Apakah ada alarm pada perangkat distribusi?',
          answer: 'Ya',
          detail: `Alarm Dying Gasp (indikasi listrik padam) tercatat di ${odpCode}.`,
          isWarning: true,
        },
      ],
    };
  }

  if (faultMode === 'rain_attenuation' || faultMode === 'packet_loss') {
    return {
      causeCategory: 'hujan',
      causeLabel: 'Hujan Deras / Air Masuk ODP',
      causeDetail: `Cuaca hujan deras menyebabkan kelembaban tinggi pada sambungan kotak ${odpCode} atau kabel tertimpa dahan, membuat packet loss naik ke ${lossPct}%.`,
      priority: 'Sedang',
      technicianChecklist: [
        `Buka dan cek kotak ODP ${odpCode} dari rembesan air hujan atau embun.`,
        'Bersihkan dan keringkan konektor patchcord fiber optik.',
        'Ukur ulang redaman optik pakai OPM/OTDR sampai sinyal stabil.',
      ],
      diagnosisChecks: [
        {
          question: 'Apakah router pelanggan hidup?',
          answer: 'Ya',
          detail: 'Router menyala, namun koneksi sering terputus sesaat.',
          isWarning: false,
        },
        {
          question: 'Apakah gateway perusahaan merespons?',
          answer: 'Lambat',
          detail: `Terjadi kehilangan data (packet loss ${lossPct}%) di jalur ${district}.`,
          isWarning: true,
        },
        {
          question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?',
          answer: 'Ya',
          detail: `Pelanggan lain di area hujan ${district} ikut mengalami pelambatan.`,
          isWarning: true,
        },
        {
          question: 'Apakah ada alarm pada perangkat distribusi?',
          answer: 'Ya',
          detail: `Peringatan redaman tinggi (High Attenuation) pada ${odpCode}.`,
          isWarning: true,
        },
      ],
    };
  }

  if (faultMode === 'fiber_cut' || faultMode === 'outage') {
    return {
      causeCategory: 'kabel_putus',
      causeLabel: 'Kabel Putus (LOS) / Jalur Terputus',
      causeDetail: `Kabel fiber menuju ${address} diduga putus fisik (tersangkut kendaraan, dahan pohon, atau hewan) sehingga lampu merah LOS menyala.`,
      priority: 'Tinggi',
      technicianChecklist: [
        `Telusuri jalur kabel dropcore dari tiang ${odpCode} ke rumah pelanggan.`,
        'Lakukan penyambungan ulang (splicing) atau ganti kabel dropcore.',
        'Pastikan lampu LOS padam dan ping kembali normal.',
      ],
      diagnosisChecks: [
        {
          question: 'Apakah router pelanggan hidup?',
          answer: 'Tidak',
          detail: 'Tidak ada respons dari router pelanggan (Timeout 100%).',
          isWarning: true,
        },
        {
          question: 'Apakah gateway perusahaan merespons?',
          answer: 'Ya',
          detail: 'Gateway utama perusahaan dalam kondisi normal.',
          isWarning: false,
        },
        {
          question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?',
          answer: 'Tidak',
          detail: 'Hanya jalur kabel milik pelanggan ini yang terputus.',
          isWarning: false,
        },
        {
          question: 'Apakah ada alarm pada perangkat distribusi?',
          answer: 'Ya',
          detail: `Alarm LOS (Loss of Signal) aktif pada port pelanggan di ${odpCode}.`,
          isWarning: true,
        },
      ],
    };
  }

  if (faultMode === 'high_latency') {
    return {
      causeCategory: 'jalur_padat',
      causeLabel: 'Jalur Utama Padat (Ping Tinggi)',
      causeDetail: `Trafik internet di wilayah ${district} sedang penuh sehingga waktu respon (ping) melonjak ke ${pingMs ?? thresholdMs + 80} ms (melewati batas ${thresholdMs} ms).`,
      priority: 'Sedang',
      technicianChecklist: [
        `Periksa beban trafik pada perangkat OLT wilayah ${district}.`,
        'Lakukan penyeimbangan beban atau alihkan rute jalur uplink.',
        'Pantau kembali ping pelanggan sampai turun di bawah batas normal.',
      ],
      diagnosisChecks: [
        {
          question: 'Apakah router pelanggan hidup?',
          answer: 'Ya',
          detail: 'Router pelanggan hidup dan aktif mengirim paket.',
          isWarning: false,
        },
        {
          question: 'Apakah gateway perusahaan merespons?',
          answer: 'Lambat',
          detail: `Respons lambat (${pingMs ?? thresholdMs + 80} ms, batas ${thresholdMs} ms).`,
          isWarning: true,
        },
        {
          question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?',
          answer: 'Ya',
          detail: `Beberapa pelanggan di jalur ${district} ikut merasakan lambat.`,
          isWarning: true,
        },
        {
          question: 'Apakah ada alarm pada perangkat distribusi?',
          answer: 'Tidak',
          detail: 'Perangkat tidak mati, hanya terjadi kepadatan jalur data.',
          isWarning: false,
        },
      ],
    };
  }

  return {
    causeCategory: 'normal',
    causeLabel: 'Normal (Jaringan Sehat)',
    causeDetail: 'Seluruh perangkat menyala dan sinyal ping berada di bawah batas aman.',
    priority: 'Rendah',
    technicianChecklist: [],
    diagnosisChecks: [
      {
        question: 'Apakah router pelanggan hidup?',
        answer: 'Ya',
        detail: `Router merespons cepat (${pingMs ?? 15} ms).`,
        isWarning: false,
      },
      {
        question: 'Apakah gateway perusahaan merespons?',
        answer: 'Ya',
        detail: 'Gateway merespons normal (0% packet loss).',
        isWarning: false,
      },
      {
        question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?',
        answer: 'Tidak',
        detail: `Pelanggan di jalur ${district} terhubung normal.`,
        isWarning: false,
      },
      {
        question: 'Apakah ada alarm pada perangkat distribusi?',
        answer: 'Tidak',
        detail: `Tidak ada alarm gangguan pada ${odpCode}.`,
        isWarning: false,
      },
    ],
  };
}

function makeInitialHistory(baseline: number, count = 24, fault: FaultMode = 'none'): PingSample[] {
  const now = Date.now();
  const samples: PingSample[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const ts = new Date(now - i * TICK_INTERVAL_MS).toISOString();
    if ((fault === 'outage' || fault === 'fiber_cut' || fault === 'power_outage') && i < 6) {
      samples.push({ timestamp: ts, pingMs: null, lossPct: 100 });
    } else if ((fault === 'high_latency' || fault === 'rain_attenuation' || fault === 'packet_loss') && i < 8) {
      samples.push({
        timestamp: ts,
        pingMs: Math.round(baseline + 145 + Math.random() * 65),
        lossPct: Math.round(8 + Math.random() * 12),
      });
    } else {
      const jitter = (Math.random() - 0.5) * 8;
      samples.push({
        timestamp: ts,
        pingMs: Math.max(4, Math.round(baseline + jitter)),
        lossPct: 0,
      });
    }
  }
  return samples;
}

const nowIso = new Date().toISOString();
const sixMinAgo = new Date(Date.now() - 6 * 60 * 1000).toISOString();
const twelveMinAgo = new Date(Date.now() - 12 * 60 * 1000).toISOString();
const fortyMinAgo = new Date(Date.now() - 40 * 60 * 1000).toISOString();

const nodes: UserNode[] = [
  {
    id: 'PEL-1001',
    name: 'Budi Santoso',
    phone: '+62 812-8840-1120',
    email: 'budi.santoso@contoh.id',
    address: 'Jl. Kemang Raya No. 42, RT 04/RW 02, Bangka',
    district: 'Mampang Prapatan',
    city: 'Jakarta Selatan',
    odpCode: 'ODP-JKS-042',
    coordinates: { lat: -6.2615, lng: 106.8136, mapX: 34, mapY: 56 },
    ipAddress: '103.145.22.14',
    plan: 'Fiber Home 150 Mbps',
    thresholdMs: 100,
    baselineMs: 14,
    status: 'online',
    currentPingMs: 15,
    jitterMs: 2,
    packetLossPct: 0,
    uptimePct: 99.94,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(14),
    faultMode: 'none',
    ...buildCauseAndDiagnosis('none', 'Jl. Kemang Raya No. 42, RT 04/RW 02, Bangka', 'Mampang Prapatan', 'ODP-JKS-042', 15, 100, 0),
    consecutiveAnomalies: 0,
  },
  {
    id: 'PEL-1002',
    name: 'Klinik Sehat Sentosa',
    phone: '+62 811-9023-4410',
    email: 'it@kliniksentosa.co.id',
    address: 'Jl. Dago Pakar Barat No. 18, Ciburial',
    district: 'Cimenyan',
    city: 'Bandung',
    odpCode: 'ODP-BDG-108',
    coordinates: { lat: -6.8654, lng: 107.6248, mapX: 52, mapY: 66 },
    ipAddress: '103.145.48.92',
    plan: 'Biz Dedicated 300 Mbps',
    thresholdMs: 85,
    baselineMs: 18,
    status: 'pending_repair',
    currentPingMs: null,
    jitterMs: 0,
    packetLossPct: 100,
    uptimePct: 98.4,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(18, 24, 'fiber_cut'),
    faultMode: 'fiber_cut',
    ...buildCauseAndDiagnosis('fiber_cut', 'Jl. Dago Pakar Barat No. 18, Ciburial', 'Cimenyan', 'ODP-BDG-108', null, 85, 100),
    consecutiveAnomalies: 6,
  },
  {
    id: 'PEL-1003',
    name: 'Rina Kusumawati',
    phone: '+62 813-2201-7789',
    email: 'rina.kusuma@contoh.id',
    address: 'Jl. Menteng Dalam No. 9, Tebet',
    district: 'Tebet',
    city: 'Jakarta Selatan',
    odpCode: 'ODP-JKS-019',
    coordinates: { lat: -6.2297, lng: 106.8473, mapX: 40, mapY: 41 },
    ipAddress: '103.145.24.77',
    plan: 'Fiber Home 100 Mbps',
    thresholdMs: 100,
    baselineMs: 16,
    status: 'online',
    currentPingMs: 17,
    jitterMs: 3,
    packetLossPct: 0,
    uptimePct: 99.88,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(16),
    faultMode: 'none',
    ...buildCauseAndDiagnosis('none', 'Jl. Menteng Dalam No. 9, Tebet', 'Tebet', 'ODP-JKS-019', 17, 100, 0),
    consecutiveAnomalies: 0,
  },
  {
    id: 'PEL-1004',
    name: 'Studio Arsitek Ruang',
    phone: '+62 815-7890-3321',
    email: 'ops@studioruang.id',
    address: 'Jl. Raya Darmo Permai Selatan No. 55',
    district: 'Dukuh Pakis',
    city: 'Surabaya',
    odpCode: 'ODP-SBY-204',
    coordinates: { lat: -7.2856, lng: 112.7014, mapX: 78, mapY: 54 },
    ipAddress: '103.145.88.31',
    plan: 'Biz Pro 250 Mbps',
    thresholdMs: 95,
    baselineMs: 22,
    status: 'degraded',
    currentPingMs: 184,
    jitterMs: 42,
    packetLossPct: 24,
    uptimePct: 99.12,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(22, 24, 'rain_attenuation'),
    faultMode: 'rain_attenuation',
    ...buildCauseAndDiagnosis('rain_attenuation', 'Jl. Raya Darmo Permai Selatan No. 55', 'Dukuh Pakis', 'ODP-SBY-204', 184, 95, 24),
    consecutiveAnomalies: 4,
  },
  {
    id: 'PEL-1005',
    name: 'Hendra Wijaya',
    phone: '+62 818-4521-9004',
    email: 'hendra.wijaya@contoh.id',
    address: 'Jl. Kaliurang KM 6.5, Gang Timor No. 11',
    district: 'Depok',
    city: 'Yogyakarta',
    odpCode: 'ODP-YOG-033',
    coordinates: { lat: -7.7429, lng: 110.3845, mapX: 65, mapY: 72 },
    ipAddress: '103.145.71.105',
    plan: 'Fiber Home 100 Mbps',
    thresholdMs: 100,
    baselineMs: 20,
    status: 'online',
    currentPingMs: 21,
    jitterMs: 2,
    packetLossPct: 0,
    uptimePct: 99.91,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(20),
    faultMode: 'none',
    ...buildCauseAndDiagnosis('none', 'Jl. Kaliurang KM 6.5, Gang Timor No. 11', 'Depok', 'ODP-YOG-033', 21, 100, 0),
    consecutiveAnomalies: 0,
  },
  {
    id: 'PEL-1006',
    name: 'Apotek Nusantara 24J',
    phone: '+62 812-3310-6542',
    email: 'admin@apoteknusantara.id',
    address: 'Jl. Sudirman Kav. 28, Karet Setiabudi',
    district: 'Setiabudi',
    city: 'Jakarta Pusat',
    odpCode: 'ODP-JKP-011',
    coordinates: { lat: -6.2146, lng: 106.8213, mapX: 29, mapY: 31 },
    ipAddress: '103.145.12.66',
    plan: 'Biz Dedicated 200 Mbps',
    thresholdMs: 90,
    baselineMs: 12,
    status: 'online',
    currentPingMs: 12,
    jitterMs: 1,
    packetLossPct: 0,
    uptimePct: 99.98,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(12),
    faultMode: 'none',
    ...buildCauseAndDiagnosis('none', 'Jl. Sudirman Kav. 28, Karet Setiabudi', 'Setiabudi', 'ODP-JKP-011', 12, 90, 0),
    consecutiveAnomalies: 0,
  },
  {
    id: 'PEL-1007',
    name: 'Dimas Prasetyo',
    phone: '+62 817-6620-1890',
    email: 'dimas.p@contoh.id',
    address: 'Jl. Buah Batu No. 144, Turangga',
    district: 'Lengkong',
    city: 'Bandung',
    odpCode: 'ODP-BDG-061',
    coordinates: { lat: -6.9421, lng: 107.6285, mapX: 49, mapY: 79 },
    ipAddress: '103.145.49.19',
    plan: 'Fiber Home 75 Mbps',
    thresholdMs: 110,
    baselineMs: 19,
    status: 'online',
    currentPingMs: 20,
    jitterMs: 3,
    packetLossPct: 0,
    uptimePct: 99.79,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(19),
    faultMode: 'none',
    ...buildCauseAndDiagnosis('none', 'Jl. Buah Batu No. 144, Turangga', 'Lengkong', 'ODP-BDG-061', 20, 110, 0),
    consecutiveAnomalies: 0,
  },
  {
    id: 'PEL-1008',
    name: 'Kopi Tepi Kota Roastery',
    phone: '+62 819-0041-8832',
    email: 'halo@kopitepikota.id',
    address: 'Jl. Tunjungan No. 72, Genteng',
    district: 'Genteng',
    city: 'Surabaya',
    odpCode: 'ODP-SBY-112',
    coordinates: { lat: -7.2581, lng: 112.7377, mapX: 83, mapY: 38 },
    ipAddress: '103.145.89.52',
    plan: 'Biz Pro 150 Mbps',
    thresholdMs: 100,
    baselineMs: 24,
    status: 'online',
    currentPingMs: 23,
    jitterMs: 2,
    packetLossPct: 0,
    uptimePct: 99.85,
    lastCheckedAt: nowIso,
    pingHistory: makeInitialHistory(24),
    faultMode: 'none',
    ...buildCauseAndDiagnosis('none', 'Jl. Tunjungan No. 72, Genteng', 'Genteng', 'ODP-SBY-112', 23, 100, 0),
    consecutiveAnomalies: 0,
  },
];

let ticketSeq = 815;

const autoReportConfig: AutoReportConfig = {
  enabled: true,
  consecutiveChecksRequired: 2,
  packetLossThresholdPct: 15,
  notifyCsDashboard: true,
  notifyCustomerWhatsapp: true,
  autoDispatchOnCritical: false,
};

const aggregateHistory: AggregatePingPoint[] = Array.from({ length: 20 }).map((_, idx) => {
  const ts = new Date(Date.now() - (19 - idx) * TICK_INTERVAL_MS).toISOString();
  return {
    timestamp: ts,
    avgPingMs: Math.round(24 + Math.sin(idx / 3) * 6 + Math.random() * 5),
    onlineCount: 6,
    issueCount: 2,
  };
});

const tickets: IssueTicket[] = [
  {
    id: 'TIKET-2026-0812',
    receiptNumber: 'STRUK-NG-2026-0812',
    receiptStatus: 'pending_repair',
    receiptIssuedAt: twelveMinAgo,
    userId: 'PEL-1002',
    userName: 'Klinik Sehat Sentosa',
    userPhone: '+62 811-9023-4410',
    address: 'Jl. Dago Pakar Barat No. 18, Ciburial',
    district: 'Cimenyan',
    city: 'Bandung',
    odpCode: 'ODP-BDG-108',
    ipAddress: '103.145.48.92',
    issueType: 'connection_down',
    severity: 'critical',
    ...buildCauseAndDiagnosis('fiber_cut', 'Jl. Dago Pakar Barat No. 18, Ciburial', 'Cimenyan', 'ODP-BDG-108', null, 85, 100),
    status: 'pending_repair',
    summary: 'Koneksi Terputus Total (Kabel Putus / LOS) pada ODP-BDG-108',
    rootCauseHint: 'Indikasi putus kabel dropcore optik atau redaman ODP melebihi batas (-32 dBm).',
    detectedAt: twelveMinAgo,
    reportedToCsAt: twelveMinAgo,
    proactiveLeadMinutes: 16,
    csNotifiedChannel: 'Antrean CS + WhatsApp Pemberitahuan Proaktif Pelanggan',
    customerReportedYet: false,
    assignedTechnician: 'Rizky Pratama (Tim Lapangan Bandung)',
    repairStartedAt: sixMinAgo,
    estimatedCompletion: '35 menit lagi',
    resolvedAt: null,
    pingAtDetectionMs: null,
    lossAtDetectionPct: 100,
    notes: [
      {
        id: 'N-101',
        timestamp: twelveMinAgo,
        author: 'Sistem Deteksi NetGuard',
        message: 'Ping timeout 3x berturut-turut ke 103.145.48.92. Laporan otomatis dikirim ke CS sebelum pelanggan melapor.',
        stage: 'system',
      },
      {
        id: 'N-102',
        timestamp: sixMinAgo,
        author: 'CS Sari Wulandari',
        message: 'Tiket ditandai Pending Perbaikan. Teknisi Rizky Pratama ditugaskan menuju Jl. Dago Pakar Barat No. 18 & ODP-BDG-108.',
        stage: 'cs',
      },
    ],
  },
  {
    id: 'TIKET-2026-0813',
    receiptNumber: 'STRUK-NG-2026-0813',
    receiptStatus: 'issued',
    receiptIssuedAt: sixMinAgo,
    userId: 'PEL-1004',
    userName: 'Studio Arsitek Ruang',
    userPhone: '+62 815-7890-3321',
    address: 'Jl. Raya Darmo Permai Selatan No. 55',
    district: 'Dukuh Pakis',
    city: 'Surabaya',
    odpCode: 'ODP-SBY-204',
    ipAddress: '103.145.88.31',
    issueType: 'latency_spike',
    severity: 'warning',
    ...buildCauseAndDiagnosis('rain_attenuation', 'Jl. Raya Darmo Permai Selatan No. 55', 'Dukuh Pakis', 'ODP-SBY-204', 184, 95, 24),
    status: 'auto_reported',
    summary: 'Hujan Deras / Air Masuk ODP-SBY-204 (Ping 184 ms, Packet Loss 24%)',
    rootCauseHint: 'Cuaca hujan deras menyebabkan redaman sinyal meningkat di kotak ODP wilayah Dukuh Pakis.',
    detectedAt: sixMinAgo,
    reportedToCsAt: sixMinAgo,
    proactiveLeadMinutes: 11,
    csNotifiedChannel: 'Antrean CS + WhatsApp Pemberitahuan Proaktif Pelanggan',
    customerReportedYet: false,
    assignedTechnician: null,
    repairStartedAt: null,
    estimatedCompletion: null,
    resolvedAt: null,
    pingAtDetectionMs: 184,
    lossAtDetectionPct: 14,
    notes: [
      {
        id: 'N-103',
        timestamp: sixMinAgo,
        author: 'Sistem Deteksi NetGuard',
        message: 'Latensi melewati ambang batas 95 ms selama 4 siklus berturut-turut. Dilaporkan otomatis ke CS sebelum pelanggan menghubungi kami.',
        stage: 'system',
      },
    ],
  },
  {
    id: 'TIKET-2026-0811',
    receiptNumber: 'STRUK-NG-2026-0811',
    receiptStatus: 'completed',
    receiptIssuedAt: fortyMinAgo,
    userId: 'PEL-1006',
    userName: 'Apotek Nusantara 24J',
    userPhone: '+62 812-3310-6542',
    address: 'Jl. Sudirman Kav. 28, Karet Setiabudi',
    district: 'Setiabudi',
    city: 'Jakarta Pusat',
    odpCode: 'ODP-JKP-011',
    ipAddress: '103.145.12.66',
    issueType: 'packet_loss',
    severity: 'warning',
    ...buildCauseAndDiagnosis('rain_attenuation', 'Jl. Sudirman Kav. 28, Karet Setiabudi', 'Setiabudi', 'ODP-JKP-011', 138, 90, 22),
    status: 'resolved',
    summary: 'Packet Loss 22% terdeteksi di gateway ODP-JKP-011 (Pulih setelah pengeringan & ganti konektor)',
    rootCauseHint: 'Konektor patchcord di ODP-JKP-011 lembab dan telah dibersihkan/diganti.',
    detectedAt: fortyMinAgo,
    reportedToCsAt: fortyMinAgo,
    proactiveLeadMinutes: 18,
    csNotifiedChannel: 'Antrean CS + WhatsApp Pemberitahuan Proaktif Pelanggan',
    customerReportedYet: false,
    assignedTechnician: 'Andi Wijaya (Tim Lapangan Jakarta)',
    repairStartedAt: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
    estimatedCompletion: 'Selesai',
    resolvedAt: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
    pingAtDetectionMs: 138,
    lossAtDetectionPct: 22,
    notes: [
      {
        id: 'N-098',
        timestamp: fortyMinAgo,
        author: 'Sistem Deteksi NetGuard',
        message: 'Deteksi dini packet loss 22%. Notifikasi proaktif dikirim ke CS sebelum komplain masuk.',
        stage: 'system',
      },
      {
        id: 'N-099',
        timestamp: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
        author: 'Andi Wijaya',
        message: 'Patchcord ODP-JKP-011 diganti. Ping kembali stabil di 12 ms (0% loss).',
        stage: 'technician',
      },
    ],
  },
];

const csLogs: CsNotificationLog[] = [
  {
    id: 'LOG-501',
    ticketId: 'TIKET-2026-0813',
    userId: 'PEL-1004',
    userName: 'Studio Arsitek Ruang',
    address: 'Jl. Raya Darmo Permai Selatan No. 55, Surabaya',
    channel: 'CS_QUEUE',
    message: 'Laporan otomatis terkirim ke CS: Ping 184 ms (batas 95 ms) terdeteksi sebelum pelanggan melapor.',
    createdAt: sixMinAgo,
  },
  {
    id: 'LOG-502',
    ticketId: 'TIKET-2026-0812',
    userId: 'PEL-1002',
    userName: 'Klinik Sehat Sentosa',
    address: 'Jl. Dago Pakar Barat No. 18, Bandung',
    channel: 'TECH_DISPATCH',
    message: 'Status Pending Perbaikan aktif: Teknisi Rizky Pratama sedang memperbaiki jalur ODP-BDG-108.',
    createdAt: sixMinAgo,
  },
  {
    id: 'LOG-503',
    ticketId: 'TIKET-2026-0812',
    userId: 'PEL-1002',
    userName: 'Klinik Sehat Sentosa',
    address: 'Jl. Dago Pakar Barat No. 18, Bandung',
    channel: 'WA_CUSTOMER_ALERT',
    message: 'Pesan proaktif dikirim ke pelanggan: "Kami mendeteksi gangguan jaringan di alamat Anda dan tim kami sudah menanganinya."',
    createdAt: twelveMinAgo,
  },
];

const whatsappMessages: WhatsAppMessage[] = [
  {
    id: 'WA-101',
    userId: 'PEL-1002',
    userName: 'Klinik Sehat Sentosa',
    phone: '+62 811-9023-4410',
    direction: 'outbound',
    senderLabel: 'Sistem Proaktif NetGuard',
    body: 'Halo Klinik Sehat Sentosa, sistem NetGuard mendeteksi koneksi internet Anda di Jl. Dago Pakar Barat No. 18 (ODP-BDG-108) terputus (LOS). Tiket STRUK-NG-2026-0812 telah dibuat otomatis tanpa Anda perlu melapor.',
    timestamp: twelveMinAgo,
    deliveryStatus: 'sandbox',
    provider: 'sandbox',
    providerMessageId: 'WA-SBX-812A',
    ticketId: 'TIKET-2026-0812',
    isAutoAlert: true,
    readByOperator: true,
  },
  {
    id: 'WA-102',
    userId: 'PEL-1002',
    userName: 'Klinik Sehat Sentosa',
    phone: '+62 811-9023-4410',
    direction: 'inbound',
    senderLabel: 'Klinik Sehat Sentosa',
    body: 'Terima kasih infonya, benar di resepsionis lampu router berkedip merah LOS. Kira-kira teknisi sampai jam berapa ya?',
    timestamp: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    deliveryStatus: 'delivered',
    provider: 'sandbox',
    ticketId: 'TIKET-2026-0812',
    readByOperator: false,
  },
  {
    id: 'WA-103',
    userId: 'PEL-1002',
    userName: 'Klinik Sehat Sentosa',
    phone: '+62 811-9023-4410',
    direction: 'outbound',
    senderLabel: 'CS Sari Wulandari',
    body: 'Baik Bapak/Ibu, teknisi Rizky Pratama (Tim Lapangan Bandung) sudah dalam perjalanan menuju ODP-BDG-108 dan lokasi klinik. Estimasi selesai 35 menit lagi.',
    timestamp: sixMinAgo,
    deliveryStatus: 'sandbox',
    provider: 'sandbox',
    providerMessageId: 'WA-SBX-812B',
    ticketId: 'TIKET-2026-0812',
    readByOperator: true,
  },
  {
    id: 'WA-104',
    userId: 'PEL-1004',
    userName: 'Studio Arsitek Ruang',
    phone: '+62 815-7890-3321',
    direction: 'outbound',
    senderLabel: 'Sistem Proaktif NetGuard',
    body: 'Halo Studio Arsitek Ruang, sistem kami mendeteksi lonjakan latensi (184 ms) dan packet loss 24% di area Dukuh Pakis (ODP-SBY-204) akibat hujan deras. Tim NOC telah mencatat struk STRUK-NG-2026-0813 dan sedang memantau jalur Anda.',
    timestamp: sixMinAgo,
    deliveryStatus: 'sandbox',
    provider: 'sandbox',
    providerMessageId: 'WA-SBX-813A',
    ticketId: 'TIKET-2026-0813',
    isAutoAlert: true,
    readByOperator: true,
  },
  {
    id: 'WA-105',
    userId: 'PEL-1006',
    userName: 'Apotek Nusantara 24J',
    phone: '+62 812-3310-6542',
    direction: 'outbound',
    senderLabel: 'CS & Tim Lapangan',
    body: 'Halo Apotek Nusantara 24J, perbaikan patchcord pada ODP-JKP-011 (Struk STRUK-NG-2026-0811) telah selesai. Koneksi Anda kembali normal di 12 ms (0% packet loss).',
    timestamp: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
    deliveryStatus: 'sandbox',
    provider: 'sandbox',
    providerMessageId: 'WA-SBX-811A',
    ticketId: 'TIKET-2026-0811',
    isAutoAlert: true,
    readByOperator: true,
  },
];

function normalizeWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function getWhatsAppGatewayInfo(): WhatsAppGatewayInfo {
  if (process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    return {
      provider: 'meta_cloud',
      configured: true,
      webhookPath: '/api/whatsapp/webhook',
    };
  }
  if (process.env.FONNTE_API_TOKEN) {
    return {
      provider: 'fonnte',
      configured: true,
      webhookPath: '/api/whatsapp/webhook',
    };
  }
  return {
    provider: 'sandbox',
    configured: false,
    webhookPath: '/api/whatsapp/webhook',
  };
}

async function dispatchWhatsAppOutbound(params: {
  userId: string;
  userName: string;
  phone: string;
  body: string;
  senderLabel?: string;
  ticketId?: string;
  isAutoAlert?: boolean;
}): Promise<WhatsAppMessage> {
  const gateway = getWhatsAppGatewayInfo();
  const normalizedPhone = normalizeWaPhone(params.phone);
  const now = new Date().toISOString();
  let deliveryStatus: WhatsAppDeliveryStatus = 'sandbox';
  let provider: WhatsAppProvider = gateway.provider;
  let providerMessageId: string | undefined;
  let errorDetail: string | undefined;

  if (!normalizedPhone || normalizedPhone.length < 9) {
    deliveryStatus = 'failed';
    errorDetail = 'Nomor WhatsApp pelanggan tidak valid.';
  } else if (gateway.provider === 'meta_cloud') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(
        process.env.WHATSAPP_PHONE_NUMBER_ID || ''
      )}/messages`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'text',
          text: {
            preview_url: false,
            body: params.body,
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      if (!response.ok) {
        deliveryStatus = 'failed';
        errorDetail = data.error?.message || `Meta Cloud API HTTP ${response.status}`;
      } else {
        deliveryStatus = 'sent';
        providerMessageId = data.messages?.[0]?.id;
      }
    } catch (err) {
      clearTimeout(timer);
      deliveryStatus = 'failed';
      errorDetail = err instanceof Error ? err.message : 'Gagal menghubungi Meta WhatsApp API';
    }
  } else if (gateway.provider === 'fonnte') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: process.env.FONNTE_API_TOKEN || '',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          target: normalizedPhone,
          message: params.body,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data = (await response.json().catch(() => ({}))) as {
        status?: boolean;
        id?: string | string[];
        reason?: string;
      };
      if (!response.ok || data.status === false) {
        deliveryStatus = 'failed';
        errorDetail = data.reason || `Fonnte API HTTP ${response.status}`;
      } else {
        deliveryStatus = 'sent';
        providerMessageId = Array.isArray(data.id) ? data.id[0] : data.id;
      }
    } catch (err) {
      clearTimeout(timer);
      deliveryStatus = 'failed';
      errorDetail = err instanceof Error ? err.message : 'Gagal menghubungi Fonnte Gateway API';
    }
  } else {
    deliveryStatus = 'sandbox';
    provider = 'sandbox';
    providerMessageId = `WA-SBX-${Date.now().toString().slice(-6)}`;
  }

  const record: WhatsAppMessage = {
    id: `WA-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
    userId: params.userId,
    userName: params.userName,
    phone: params.phone,
    direction: 'outbound',
    senderLabel: params.senderLabel || 'CS NetGuard NOC',
    body: params.body,
    timestamp: now,
    deliveryStatus,
    provider,
    providerMessageId,
    errorDetail,
    ticketId: params.ticketId,
    isAutoAlert: params.isAutoAlert,
    readByOperator: true,
  };

  whatsappMessages.push(record);
  if (whatsappMessages.length > 200) {
    whatsappMessages.splice(0, whatsappMessages.length - 200);
  }

  broadcastSnapshot();
  return record;
}

const sseClients = new Set<express.Response>();

function computeStats(): SystemStats {
  const totalUsers = nodes.length;
  const onlineUsers = nodes.filter((n) => n.status === 'online').length;
  const degradedUsers = nodes.filter((n) => n.status === 'degraded').length;
  const downUsers = nodes.filter((n) => n.status === 'down').length;
  const pendingRepairUsers = nodes.filter((n) => n.status === 'pending_repair').length;

  const validPings = nodes.map((n) => n.currentPingMs).filter((p): p is number => p !== null);
  const avgPingMs =
    validPings.length > 0
      ? Math.round(validPings.reduce((acc, v) => acc + v, 0) / validPings.length)
      : 0;

  const autoReportedCount = tickets.filter((t) => t.status === 'auto_reported').length;
  const pendingRepairTicketsCount = tickets.filter((t) => t.status === 'pending_repair').length;
  const resolvedTodayCount = tickets.filter((t) => t.status === 'resolved').length;
  const proactiveCount = tickets.filter((t) => !t.customerReportedYet).length;
  const proactiveCatchRatePct =
    tickets.length > 0 ? Math.round((proactiveCount / tickets.length) * 100) : 100;

  return {
    totalUsers,
    onlineUsers,
    degradedUsers,
    downUsers,
    pendingRepairUsers,
    avgPingMs,
    autoReportedCount,
    pendingRepairTicketsCount,
    resolvedTodayCount,
    proactiveCatchRatePct,
  };
}

function getSnapshot(): MonitoringSnapshot {
  return {
    nodes,
    tickets,
    csLogs: csLogs.slice(0, 30),
    whatsappMessages: whatsappMessages.slice(-120),
    stats: computeStats(),
    autoReportConfig,
    aggregateHistory,
    serverTime: new Date().toISOString(),
  };
}

function broadcastSnapshot() {
  const payload = `data: ${JSON.stringify(getSnapshot())}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function addCsLog(log: Omit<CsNotificationLog, 'id' | 'createdAt'>) {
  csLogs.unshift({
    id: `LOG-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`,
    createdAt: new Date().toISOString(),
    ...log,
  });
  if (csLogs.length > 50) {
    csLogs.length = 50;
  }
}

function createAutoTicket(
  node: UserNode,
  issueType: IssueType,
  severity: IssueSeverity,
  summary: string,
  rootCauseHint: string
) {
  if (!autoReportConfig.enabled) return;

  ticketSeq += 1;
  const now = new Date().toISOString();
  const ticketId = `TIKET-2026-0${ticketSeq}`;
  const receiptNumber = `STRUK-NG-2026-0${ticketSeq}`;
  const leadMinutes = Math.floor(9 + Math.random() * 14);
  const autoDispatch = autoReportConfig.autoDispatchOnCritical && severity === 'critical';

  const channels: string[] = [];
  if (autoReportConfig.notifyCsDashboard) channels.push('Antrean CS');
  if (autoReportConfig.notifyCustomerWhatsapp) channels.push('WhatsApp Pemberitahuan Proaktif Pelanggan');

  const diag = buildCauseAndDiagnosis(
    node.faultMode,
    node.address,
    node.district,
    node.odpCode,
    node.currentPingMs,
    node.thresholdMs,
    node.packetLossPct
  );

  const newTicket: IssueTicket = {
    id: ticketId,
    receiptNumber,
    receiptStatus: autoDispatch ? 'pending_repair' : 'issued',
    receiptIssuedAt: now,
    userId: node.id,
    userName: node.name,
    userPhone: node.phone,
    address: node.address,
    district: node.district,
    city: node.city,
    odpCode: node.odpCode,
    ipAddress: node.ipAddress,
    issueType,
    severity,
    priority: diag.priority,
    causeCategory: diag.causeCategory,
    causeLabel: diag.causeLabel,
    causeDetail: diag.causeDetail,
    technicianChecklist: diag.technicianChecklist,
    diagnosisChecks: diag.diagnosisChecks,
    status: autoDispatch ? 'pending_repair' : 'auto_reported',
    summary,
    rootCauseHint,
    detectedAt: now,
    reportedToCsAt: now,
    proactiveLeadMinutes: leadMinutes,
    csNotifiedChannel: channels.length > 0 ? channels.join(' + ') : 'Log Internal NOC',
    customerReportedYet: false,
    assignedTechnician: autoDispatch ? `Teknisi Siaga (${node.city})` : null,
    repairStartedAt: autoDispatch ? now : null,
    estimatedCompletion: autoDispatch ? '45 menit' : null,
    resolvedAt: null,
    pingAtDetectionMs: node.currentPingMs,
    lossAtDetectionPct: node.packetLossPct,
    notes: [
      {
        id: `N-${Date.now()}`,
        timestamp: now,
        author: 'Sistem Deteksi NetGuard',
        message: `${summary}. Struk ${receiptNumber} diterbitkan dan laporan otomatis dikirim ke CS ${leadMinutes} menit lebih cepat sebelum pelanggan melapor.`,
        stage: 'system',
      },
      ...(autoDispatch
        ? [
            {
              id: `N-${Date.now() + 1}`,
              timestamp: now,
              author: 'Auto-Dispatch NOC',
              message: `Gangguan kritis langsung masuk status Struk Pending Perbaikan. Teknisi Siaga (${node.city}) ditugaskan.`,
              stage: 'cs' as const,
            },
          ]
        : []),
    ],
  };

  if (autoDispatch) {
    node.status = 'pending_repair';
  }

  tickets.unshift(newTicket);

  addCsLog({
    ticketId,
    userId: node.id,
    userName: node.name,
    address: `${node.address}, ${node.city}`,
    channel: 'CS_QUEUE',
    message: `Laporan proaktif otomatis ke CS: ${node.name} (${node.odpCode}) mengalami ${
      issueType === 'connection_down' ? 'koneksi terputus' : issueType === 'packet_loss' ? 'packet loss tinggi' : 'lonjakan ping'
    } sebelum pelanggan melapor.`,
  });

  addCsLog({
    ticketId,
    userId: node.id,
    userName: node.name,
    address: `${node.address}, ${node.city}`,
    channel: 'WA_CUSTOMER_ALERT',
    message: `Notifikasi proaktif dikirim ke ${node.phone}: "Sistem kami mendeteksi gangguan jaringan di ${node.address}. Tim CS telah membuat tiket ${ticketId} tanpa Anda perlu melapor."`,
  });

  if (autoReportConfig.notifyCustomerWhatsapp) {
    void dispatchWhatsAppOutbound({
      userId: node.id,
      userName: node.name,
      phone: node.phone,
      senderLabel: 'Sistem Proaktif NetGuard',
      ticketId,
      isAutoAlert: true,
      body: `Halo ${node.name}, sistem NetGuard mendeteksi gangguan (${diag.causeLabel}) di ${node.address} (${node.odpCode}). Tiket ${receiptNumber} telah otomatis dibuat untuk penanganan CS & teknisi sebelum Anda perlu melapor.`,
    });
  }
}

function runMonitoringTick() {
  const now = new Date().toISOString();

  for (const node of nodes) {
    // Check if user currently has an open ticket
    const openTicket = tickets.find(
      (t) => t.userId === node.id && (t.status === 'auto_reported' || t.status === 'pending_repair')
    );

    // If this is the browser's live device and no artificial fault is set,
    // keep its latest client-measured ping unless faultMode overrides it.
    let nextPing: number | null = node.currentPingMs;
    let nextLoss = 0;
    let nextJitter = node.jitterMs;

    if (node.faultMode === 'outage' || node.faultMode === 'power_outage' || node.faultMode === 'fiber_cut') {
      nextPing = null;
      nextLoss = 100;
      nextJitter = 0;
    } else if (node.faultMode === 'high_latency') {
      nextPing = Math.round(node.thresholdMs + 75 + Math.random() * 95);
      nextLoss = Math.round(6 + Math.random() * 14);
      nextJitter = Math.round(28 + Math.random() * 30);
    } else if (node.faultMode === 'packet_loss' || node.faultMode === 'rain_attenuation') {
      nextPing = Math.round(node.baselineMs + 65 + Math.random() * 45);
      nextLoss = Math.round(22 + Math.random() * 24);
      nextJitter = Math.round(18 + Math.random() * 22);
    } else if (!node.isCurrentUserDevice) {
      const wave = Math.sin(Date.now() / 7000 + node.baselineMs) * 3;
      const noise = (Math.random() - 0.5) * 6;
      nextPing = Math.max(4, Math.round(node.baselineMs + wave + noise));
      nextLoss = 0;
      nextJitter = Math.max(1, Math.round(1 + Math.random() * 3));
    }

    node.currentPingMs = nextPing;
    node.packetLossPct = nextLoss;
    node.jitterMs = nextJitter;
    node.lastCheckedAt = now;

    const updatedDiag = buildCauseAndDiagnosis(
      node.faultMode,
      node.address,
      node.district,
      node.odpCode,
      nextPing,
      node.thresholdMs,
      nextLoss
    );
    node.causeCategory = updatedDiag.causeCategory;
    node.causeLabel = updatedDiag.causeLabel;
    node.diagnosisChecks = updatedDiag.diagnosisChecks;

    node.pingHistory.push({
      timestamp: now,
      pingMs: nextPing,
      lossPct: nextLoss,
    });
    if (node.pingHistory.length > HISTORY_LIMIT) {
      node.pingHistory.shift();
    }

    const isDown = nextPing === null || nextLoss >= 50;
    const isDegraded =
      !isDown &&
      ((nextPing !== null && nextPing > node.thresholdMs) ||
        nextLoss >= autoReportConfig.packetLossThresholdPct);

    if (openTicket && openTicket.status === 'pending_repair') {
      node.status = 'pending_repair';
      node.consecutiveAnomalies += 1;
    } else if (isDown) {
      node.status = 'down';
      node.consecutiveAnomalies += 1;
      if (node.consecutiveAnomalies >= autoReportConfig.consecutiveChecksRequired && !openTicket) {
        createAutoTicket(
          node,
          'connection_down',
          'critical',
          `Koneksi Terputus Total (Timeout 100%) pada ${node.odpCode}`,
          `Terdeteksi kehilangan paket 100% di IP ${node.ipAddress} (${node.address}). Kemungkinan kabel optik terputus atau ONT mati.`
        );
      }
    } else if (isDegraded) {
      node.status = 'degraded';
      node.consecutiveAnomalies += 1;
      if (node.consecutiveAnomalies >= autoReportConfig.consecutiveChecksRequired && !openTicket) {
        const isLoss = nextLoss >= autoReportConfig.packetLossThresholdPct;
        createAutoTicket(
          node,
          isLoss ? 'packet_loss' : 'latency_spike',
          'warning',
          isLoss
            ? `Packet Loss Tinggi (${nextLoss}%) pada ${node.odpCode}`
            : `Lonjakan Ping Tinggi (${nextPing} ms > batas ${node.thresholdMs} ms) pada ${node.odpCode}`,
          isLoss
            ? `Kualitas sinyal jalur ${node.district} menurun dengan loss ${nextLoss}%. Perlu pengecekan redaman ODP.`
            : `Latensi meningkat ke ${nextPing} ms dengan jitter ${nextJitter} ms di area ${node.district}.`
        );
      }
    } else {
      node.status = 'online';
      node.consecutiveAnomalies = 0;
      // If an auto_reported ticket hasn't entered pending_repair yet and connection self-recovered
      if (openTicket && openTicket.status === 'auto_reported' && node.faultMode === 'none') {
        openTicket.status = 'resolved';
        openTicket.receiptStatus = 'completed';
        openTicket.resolvedAt = now;
        openTicket.estimatedCompletion = 'Pulih Otomatis';
        openTicket.notes.push({
          id: `N-${Date.now()}`,
          timestamp: now,
          author: 'Sistem Deteksi NetGuard',
          message: `Koneksi kembali normal (${nextPing} ms, 0% loss). Struk ${openTicket.receiptNumber} selesai.`,
          stage: 'system',
        });
        addCsLog({
          ticketId: openTicket.id,
          userId: node.id,
          userName: node.name,
          address: `${node.address}, ${node.city}`,
          channel: 'RESOLVED_NOTICE',
          message: `Koneksi ${node.name} pulih otomatis di ${nextPing} ms. Struk ${openTicket.receiptNumber} selesai.`,
        });
      }
    }
  }

  const currentStats = computeStats();
  aggregateHistory.push({
    timestamp: now,
    avgPingMs: currentStats.avgPingMs,
    onlineCount: currentStats.onlineUsers,
    issueCount: currentStats.degradedUsers + currentStats.downUsers + currentStats.pendingRepairUsers,
  });
  if (aggregateHistory.length > HISTORY_LIMIT) {
    aggregateHistory.shift();
  }

  broadcastSnapshot();
}

setInterval(runMonitoringTick, TICK_INTERVAL_MS);

function isSafePublicUrl(rawUrl: string): URL | null {
  try {
    const formatted = rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
      ? rawUrl
      : `https://${rawUrl}`;
    const parsed = new URL(formatted);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.get('/api/ping', (_req, res) => {
    res.json({ ok: true, serverTime: new Date().toISOString() });
  });

  app.get('/api/state', (_req, res) => {
    res.json(getSnapshot());
  });

  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`data: ${JSON.stringify(getSnapshot())}\n\n`);

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.post('/api/nodes', (req, res) => {
    const body = req.body as Partial<UserNode> & {
      mapX?: number;
      mapY?: number;
      lat?: number;
      lng?: number;
    };

    if (!body.name || !body.address || !body.city) {
      res.status(400).json({ error: 'Nama, alamat lengkap, dan kota wajib diisi.' });
      return;
    }

    const existingCurrent = body.isCurrentUserDevice
      ? nodes.find((n) => n.isCurrentUserDevice)
      : undefined;

    if (existingCurrent) {
      existingCurrent.name = String(body.name).trim();
      existingCurrent.address = String(body.address).trim();
      existingCurrent.district = String(body.district || 'Pusat').trim();
      existingCurrent.city = String(body.city).trim();
      existingCurrent.phone = String(body.phone || '+62 812-0000-0000').trim();
      if (typeof body.lat === 'number' && typeof body.lng === 'number') {
        existingCurrent.coordinates.lat = body.lat;
        existingCurrent.coordinates.lng = body.lng;
      }
      broadcastSnapshot();
      res.json({ node: existingCurrent });
      return;
    }

    const idNum = 1001 + nodes.length;
    const newId = `PEL-${idNum}`;
    const baseline = Number(body.baselineMs) > 0 ? Number(body.baselineMs) : 18;
    const threshold = Number(body.thresholdMs) >= 20 ? Number(body.thresholdMs) : 100;

    const cityOffsets: Record<string, { x: number; y: number; lat: number; lng: number }> = {
      'Jakarta Selatan': { x: 35, y: 50, lat: -6.2615, lng: 106.8106 },
      'Jakarta Pusat': { x: 28, y: 34, lat: -6.1865, lng: 106.8341 },
      Bandung: { x: 52, y: 72, lat: -6.9175, lng: 107.6191 },
      Surabaya: { x: 80, y: 46, lat: -7.2575, lng: 112.7521 },
      Yogyakarta: { x: 64, y: 66, lat: -7.7956, lng: 110.3695 },
    };
    const fallbackCoord = cityOffsets[body.city] ?? { x: 48, y: 48, lat: -6.5, lng: 107.2 };
    const jitterPos = () => (Math.random() - 0.5) * 10;

    const newNode: UserNode = {
      id: newId,
      name: String(body.name).trim(),
      phone: String(body.phone || '+62 812-5540-9000').trim(),
      email: String(body.email || `${newId.toLowerCase()}@pelanggan.id`).trim(),
      address: String(body.address).trim(),
      district: String(body.district || 'Area Utama').trim(),
      city: String(body.city).trim(),
      odpCode: String(body.odpCode || `ODP-${body.city.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`).trim(),
      coordinates: {
        lat: typeof body.lat === 'number' ? body.lat : Number((fallbackCoord.lat + (Math.random() - 0.5) * 0.03).toFixed(4)),
        lng: typeof body.lng === 'number' ? body.lng : Number((fallbackCoord.lng + (Math.random() - 0.5) * 0.03).toFixed(4)),
        mapX: Math.min(92, Math.max(8, Math.round(body.mapX ?? fallbackCoord.x + jitterPos()))),
        mapY: Math.min(88, Math.max(12, Math.round(body.mapY ?? fallbackCoord.y + jitterPos()))),
      },
      ipAddress: String(body.ipAddress || `103.145.${Math.floor(10 + Math.random() * 200)}.${Math.floor(10 + Math.random() * 230)}`).trim(),
      plan: String(body.plan || 'Fiber Home 100 Mbps').trim(),
      thresholdMs: threshold,
      baselineMs: baseline,
      status: 'online',
      currentPingMs: baseline,
      jitterMs: 2,
      packetLossPct: 0,
      uptimePct: 100,
      lastCheckedAt: new Date().toISOString(),
      pingHistory: makeInitialHistory(baseline, 16),
      faultMode: 'none',
      ...buildCauseAndDiagnosis(
        'none',
        String(body.address).trim(),
        String(body.district || 'Area Utama').trim(),
        String(body.odpCode || `ODP-${body.city.slice(0, 3).toUpperCase()}`),
        baseline,
        threshold,
        0
      ),
      consecutiveAnomalies: 0,
      isCurrentUserDevice: Boolean(body.isCurrentUserDevice),
    };

    nodes.unshift(newNode);
    broadcastSnapshot();
    res.status(201).json({ node: newNode });
  });

  app.post('/api/nodes/:id/client-ping', (req, res) => {
    const node = nodes.find((n) => n.id === req.params.id);
    if (!node) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const { pingMs } = req.body as { pingMs?: number | null };
    if (node.faultMode === 'none') {
      const measured = typeof pingMs === 'number' && pingMs >= 0 ? Math.round(pingMs) : node.currentPingMs;
      const prev = node.currentPingMs ?? measured ?? 15;
      node.currentPingMs = measured;
      node.jitterMs = measured !== null ? Math.abs(measured - prev) : 0;
      node.packetLossPct = measured === null ? 100 : 0;
      node.lastCheckedAt = new Date().toISOString();
    }
    res.json({ ok: true, node });
  });

  app.post('/api/nodes/:id/fault', (req, res) => {
    const node = nodes.find((n) => n.id === req.params.id);
    if (!node) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const { faultMode } = req.body as { faultMode?: FaultMode };
    const validModes: FaultMode[] = [
      'none',
      'power_outage',
      'rain_attenuation',
      'fiber_cut',
      'high_latency',
      'packet_loss',
      'outage',
    ];
    if (!faultMode || !validModes.includes(faultMode)) {
      res.status(400).json({ error: 'Mode gangguan tidak valid.' });
      return;
    }

    node.faultMode = faultMode;

    if (faultMode === 'none') {
      node.consecutiveAnomalies = 0;
      node.currentPingMs = node.baselineMs;
      node.packetLossPct = 0;
      node.jitterMs = 2;
      const diag = buildCauseAndDiagnosis('none', node.address, node.district, node.odpCode, node.baselineMs, node.thresholdMs, 0);
      node.causeCategory = diag.causeCategory;
      node.causeLabel = diag.causeLabel;
      node.diagnosisChecks = diag.diagnosisChecks;
      const openTicket = tickets.find(
        (t) => t.userId === node.id && (t.status === 'auto_reported' || t.status === 'pending_repair')
      );
      if (openTicket) {
        const now = new Date().toISOString();
        openTicket.status = 'resolved';
        openTicket.receiptStatus = 'completed';
        openTicket.resolvedAt = now;
        openTicket.estimatedCompletion = 'Selesai';
        openTicket.notes.push({
          id: `N-${Date.now()}`,
          timestamp: now,
          author: 'Sistem Deteksi NetGuard',
          message: `Koneksi pulih kembali ke ${node.baselineMs} ms (0% packet loss). Struk ${openTicket.receiptNumber} selesai.`,
          stage: 'system',
        });
        addCsLog({
          ticketId: openTicket.id,
          userId: node.id,
          userName: node.name,
          address: `${node.address}, ${node.city}`,
          channel: 'RESOLVED_NOTICE',
          message: `Jaringan ${node.name} kembali normal (${node.baselineMs} ms). Struk ${openTicket.receiptNumber} selesai.`,
        });
      }
      node.status = 'online';
    } else {
      node.consecutiveAnomalies = autoReportConfig.consecutiveChecksRequired;
      const isTotalOutage = faultMode === 'outage' || faultMode === 'power_outage' || faultMode === 'fiber_cut';
      const isRainOrLoss = faultMode === 'packet_loss' || faultMode === 'rain_attenuation';

      if (isTotalOutage) {
        node.currentPingMs = null;
        node.packetLossPct = 100;
        node.jitterMs = 0;
        node.status = 'down';
      } else if (isRainOrLoss) {
        node.currentPingMs = Math.round(node.baselineMs + 72);
        node.packetLossPct = 32;
        node.jitterMs = 26;
        node.status = 'degraded';
      } else {
        node.currentPingMs = Math.round(node.thresholdMs + 115);
        node.packetLossPct = 12;
        node.jitterMs = 38;
        node.status = 'degraded';
      }

      const diag = buildCauseAndDiagnosis(
        faultMode,
        node.address,
        node.district,
        node.odpCode,
        node.currentPingMs,
        node.thresholdMs,
        node.packetLossPct
      );
      node.causeCategory = diag.causeCategory;
      node.causeLabel = diag.causeLabel;
      node.diagnosisChecks = diag.diagnosisChecks;

      const existingOpen = tickets.find(
        (t) => t.userId === node.id && (t.status === 'auto_reported' || t.status === 'pending_repair')
      );

      if (!existingOpen) {
        const issueType: IssueType = isTotalOutage
          ? 'connection_down'
          : isRainOrLoss
            ? 'packet_loss'
            : 'latency_spike';
        const severity: IssueSeverity = isTotalOutage ? 'critical' : 'warning';
        const summary = `${diag.causeLabel} — ${
          node.currentPingMs === null ? 'Koneksi Terputus 100%' : `Ping ${node.currentPingMs} ms, Loss ${node.packetLossPct}%`
        } (${node.odpCode})`;

        createAutoTicket(node, issueType, severity, summary, diag.causeDetail);
      } else if (existingOpen.status === 'pending_repair') {
        node.status = 'pending_repair';
      }
    }

    broadcastSnapshot();
    res.json({ ok: true, node });
  });

  app.post('/api/probe-real', async (req, res) => {
    const { targetUrl } = req.body as { targetUrl?: string };
    const parsed = isSafePublicUrl(String(targetUrl || 'https://1.1.1.1'));
    if (!parsed) {
      res.status(400).json({ error: 'Masukkan domain atau URL publik yang valid (contoh: google.com atau 1.1.1.1).' });
      return;
    }

    const started = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(parsed.toString(), {
        method: 'HEAD',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const latencyMs = Math.round(performance.now() - started);
      res.json({
        ok: true,
        host: parsed.hostname,
        statusCode: response.status,
        latencyMs,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      clearTimeout(timeout);
      const latencyMs = Math.round(performance.now() - started);
      res.json({
        ok: false,
        host: parsed.hostname,
        statusCode: null,
        latencyMs,
        error: err instanceof Error ? err.message : 'Timeout',
        checkedAt: new Date().toISOString(),
      });
    }
  });

  app.post('/api/tickets/:id/pending', (req, res) => {
    const ticket = tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Tiket tidak ditemukan.' });
      return;
    }

    const { technician, eta, note } = req.body as {
      technician?: string;
      eta?: string;
      note?: string;
    };

    const techName = String(technician || 'Rizky Pratama (Teknisi Lapangan)').trim();
    const etaText = String(eta || '45 menit').trim();
    const now = new Date().toISOString();

    ticket.status = 'pending_repair';
    ticket.receiptStatus = 'pending_repair';
    ticket.assignedTechnician = techName;
    ticket.repairStartedAt = now;
    ticket.estimatedCompletion = etaText;
    ticket.notes.push({
      id: `N-${Date.now()}`,
      timestamp: now,
      author: 'CS / Dispatch NOC',
      message:
        note && note.trim().length > 0
          ? `Struk ${ticket.receiptNumber} berstatus Pending (Sedang Diperbaiki) oleh ${techName}. Estimasi: ${etaText}. Catatan: ${note.trim()}`
          : `Struk ${ticket.receiptNumber} berstatus Pending (Sedang Diperbaiki). Teknisi ${techName} sedang menuju ${ticket.address} (ETA: ${etaText}).`,
      stage: 'cs',
    });

    const node = nodes.find((n) => n.id === ticket.userId);
    if (node) {
      node.status = 'pending_repair';
    }

    addCsLog({
      ticketId: ticket.id,
      userId: ticket.userId,
      userName: ticket.userName,
      address: `${ticket.address}, ${ticket.city}`,
      channel: 'TECH_DISPATCH',
      message: `Pending Perbaikan: ${techName} ditugaskan ke ${ticket.address} (Estimasi selesai: ${etaText}).`,
    });

    if (autoReportConfig.notifyCustomerWhatsapp) {
      void dispatchWhatsAppOutbound({
        userId: ticket.userId,
        userName: ticket.userName,
        phone: ticket.userPhone,
        senderLabel: 'CS / Dispatch NOC',
        ticketId: ticket.id,
        isAutoAlert: true,
        body: `Halo ${ticket.userName}, teknisi ${techName} sedang menuju lokasi Anda (${ticket.address}, ${ticket.odpCode}) untuk menangani struk ${ticket.receiptNumber}. Estimasi selesai: ${etaText}.`,
      });
    }

    broadcastSnapshot();
    res.json({ ticket });
  });

  app.post('/api/tickets/:id/notes', (req, res) => {
    const ticket = tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Tiket tidak ditemukan.' });
      return;
    }

    const { author, message } = req.body as { author?: string; message?: string };
    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Catatan perbaikan tidak boleh kosong.' });
      return;
    }

    ticket.notes.push({
      id: `N-${Date.now()}`,
      timestamp: new Date().toISOString(),
      author: String(author || ticket.assignedTechnician || 'Teknisi Lapangan').trim(),
      message: message.trim(),
      stage: 'technician',
    });

    broadcastSnapshot();
    res.json({ ticket });
  });

  app.post('/api/tickets/:id/resolve', (req, res) => {
    const ticket = tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Tiket tidak ditemukan.' });
      return;
    }

    const { resolutionNote } = req.body as { resolutionNote?: string };
    const now = new Date().toISOString();

    ticket.status = 'resolved';
    ticket.receiptStatus = 'completed';
    ticket.resolvedAt = now;
    ticket.estimatedCompletion = 'Selesai';

    const node = nodes.find((n) => n.id === ticket.userId);
    if (node) {
      node.faultMode = 'none';
      node.consecutiveAnomalies = 0;
      node.currentPingMs = node.baselineMs;
      node.packetLossPct = 0;
      node.jitterMs = 2;
      node.status = 'online';
      const diag = buildCauseAndDiagnosis('none', node.address, node.district, node.odpCode, node.baselineMs, node.thresholdMs, 0);
      node.causeCategory = diag.causeCategory;
      node.causeLabel = diag.causeLabel;
      node.diagnosisChecks = diag.diagnosisChecks;
    }

    ticket.notes.push({
      id: `N-${Date.now()}`,
      timestamp: now,
      author: ticket.assignedTechnician || 'CS & Tim Lapangan',
      message:
        resolutionNote && resolutionNote.trim()
          ? `Perbaikan selesai: ${resolutionNote.trim()}. Struk ${ticket.receiptNumber} ditutup.`
          : `Perbaikan selesai dan jaringan pelanggan kembali normal (${node ? node.baselineMs : 15} ms). Struk ${ticket.receiptNumber} selesai.`,
      stage: 'technician',
    });

    addCsLog({
      ticketId: ticket.id,
      userId: ticket.userId,
      userName: ticket.userName,
      address: `${ticket.address}, ${ticket.city}`,
      channel: 'RESOLVED_NOTICE',
      message: `Perbaikan selesai untuk ${ticket.userName}. Struk ${ticket.receiptNumber} selesai & notifikasi pemulihan dikirim.`,
    });

    if (autoReportConfig.notifyCustomerWhatsapp) {
      void dispatchWhatsAppOutbound({
        userId: ticket.userId,
        userName: ticket.userName,
        phone: ticket.userPhone,
        senderLabel: ticket.assignedTechnician || 'CS & Tim Lapangan',
        ticketId: ticket.id,
        isAutoAlert: true,
        body: `Halo ${ticket.userName}, perbaikan jaringan untuk struk ${ticket.receiptNumber} (${ticket.odpCode}) telah selesai. Koneksi Anda kembali normal (${node ? node.baselineMs : 15} ms). Terima kasih atas kesabaran Anda.`,
      });
    }

    broadcastSnapshot();
    res.json({ ticket });
  });

  app.post('/api/auto-report-config', (req, res) => {
    const body = req.body as Partial<AutoReportConfig>;
    if (typeof body.enabled === 'boolean') {
      autoReportConfig.enabled = body.enabled;
    }
    if (
      typeof body.consecutiveChecksRequired === 'number' &&
      body.consecutiveChecksRequired >= 1 &&
      body.consecutiveChecksRequired <= 5
    ) {
      autoReportConfig.consecutiveChecksRequired = Math.round(body.consecutiveChecksRequired);
    }
    if (
      typeof body.packetLossThresholdPct === 'number' &&
      body.packetLossThresholdPct >= 5 &&
      body.packetLossThresholdPct <= 50
    ) {
      autoReportConfig.packetLossThresholdPct = Math.round(body.packetLossThresholdPct);
    }
    if (typeof body.notifyCsDashboard === 'boolean') {
      autoReportConfig.notifyCsDashboard = body.notifyCsDashboard;
    }
    if (typeof body.notifyCustomerWhatsapp === 'boolean') {
      autoReportConfig.notifyCustomerWhatsapp = body.notifyCustomerWhatsapp;
    }
    if (typeof body.autoDispatchOnCritical === 'boolean') {
      autoReportConfig.autoDispatchOnCritical = body.autoDispatchOnCritical;
    }
    broadcastSnapshot();
    res.json({ autoReportConfig });
  });

  app.post('/api/simulate-random-fault', (_req, res) => {
    const candidates = nodes.filter((n) => n.faultMode === 'none' && n.status === 'online');
    if (candidates.length === 0) {
      res.status(409).json({ error: 'Semua pengguna saat ini sedang mengalami gangguan atau dalam perbaikan.' });
      return;
    }
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    const modes: FaultMode[] = ['power_outage', 'rain_attenuation', 'fiber_cut', 'high_latency'];
    const mode = modes[Math.floor(Math.random() * modes.length)];

    target.faultMode = mode;
    target.consecutiveAnomalies = autoReportConfig.consecutiveChecksRequired;
    const isTotalOutage = mode === 'power_outage' || mode === 'fiber_cut';
    if (isTotalOutage) {
      target.currentPingMs = null;
      target.packetLossPct = 100;
      target.jitterMs = 0;
      target.status = 'down';
    } else if (mode === 'rain_attenuation') {
      target.currentPingMs = Math.round(target.baselineMs + 74);
      target.packetLossPct = 28;
      target.jitterMs = 25;
      target.status = 'degraded';
    } else {
      target.currentPingMs = Math.round(target.thresholdMs + 110);
      target.packetLossPct = 11;
      target.jitterMs = 35;
      target.status = 'degraded';
    }

    const diag = buildCauseAndDiagnosis(
      mode,
      target.address,
      target.district,
      target.odpCode,
      target.currentPingMs,
      target.thresholdMs,
      target.packetLossPct
    );
    target.causeCategory = diag.causeCategory;
    target.causeLabel = diag.causeLabel;
    target.diagnosisChecks = diag.diagnosisChecks;

    const issueType: IssueType = isTotalOutage
      ? 'connection_down'
      : mode === 'rain_attenuation'
        ? 'packet_loss'
        : 'latency_spike';
    const severity: IssueSeverity = isTotalOutage ? 'critical' : 'warning';
    const summary = `${diag.causeLabel} — ${
      target.currentPingMs === null ? 'Koneksi Terputus 100%' : `Ping ${target.currentPingMs} ms, Loss ${target.packetLossPct}%`
    } (${target.odpCode})`;

    createAutoTicket(target, issueType, severity, summary, diag.causeDetail);
    broadcastSnapshot();
    res.json({ ok: true, node: target });
  });

  app.post('/api/assistant/chat', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum tersedia di server. Silakan atur API key di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      messages?: Array<{ role?: string; content?: string }>;
      context?: {
        loggedIn?: boolean;
        activeTab?: string;
        selectedNodeId?: string;
      };
    };

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Pesan percakapan tidak boleh kosong.' });
      return;
    }

    const sanitizedMessages = body.messages
      .slice(-12)
      .filter(
        (m): m is { role: 'user' | 'assistant'; content: string } =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      )
      .map((m) => ({
        role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
        parts: [{ text: m.content.trim().slice(0, 2000) }],
      }));

    if (
      sanitizedMessages.length === 0 ||
      sanitizedMessages[sanitizedMessages.length - 1].role !== 'user'
    ) {
      res.status(400).json({ error: 'Format pesan terakhir harus berasal dari pengguna.' });
      return;
    }

    const liveStats = computeStats();
    const activeIssues = nodes
      .filter((n) => n.status !== 'online')
      .map(
        (n) =>
          `- ${n.name} (${n.id}) | ${n.city}, ${n.district} | ODP: ${n.odpCode} | Status: ${n.status} | Ping: ${
            n.currentPingMs === null ? 'TIMEOUT (Putus)' : `${n.currentPingMs} ms`
          } | Loss: ${n.packetLossPct}% | Penyebab: ${n.causeLabel}`
      );
    const openTicketsSummary = tickets
      .filter((t) => t.status !== 'resolved')
      .map(
        (t) =>
          `- ${t.receiptNumber} (${t.id}) | Pelanggan: ${t.userName} | Status: ${t.status} | Prioritas: ${t.priority} | Teknisi: ${
            t.assignedTechnician ?? 'Belum ditugaskan'
          } | Ringkasan: ${t.summary}`
      );
    const selectedNode = body.context?.selectedNodeId
      ? nodes.find((n) => n.id === body.context?.selectedNodeId)
      : undefined;

    const telemetryBrief = [
      `Status Login Operator: ${body.context?.loggedIn ? `Sudah login (tab aktif: ${body.context?.activeTab ?? 'overview'})` : 'Masih di layar login portal 3D (kredensial demo bawaan: ID NOC-OP-01, Sandi nocguard2026)'}`,
      `Ringkasan Jaringan Saat Ini: Total ${liveStats.totalUsers} pelanggan, Normal ${liveStats.onlineUsers}, Gangguan Latensi/Loss ${liveStats.degradedUsers}, Putus ${liveStats.downUsers}, Pending Perbaikan ${liveStats.pendingRepairUsers}, Rata-rata Ping ${liveStats.avgPingMs} ms, Deteksi Proaktif CS ${liveStats.proactiveCatchRatePct}%.`,
      `Konfigurasi Auto-Lapor CS: ${autoReportConfig.enabled ? 'Aktif' : 'Nonaktif'} (Konfirmasi ${autoReportConfig.consecutiveChecksRequired}x cek berturut-turut, batas packet loss ${autoReportConfig.packetLossThresholdPct}%).`,
      selectedNode
        ? `Node Sedang Dipilih Operator: ${selectedNode.name} (${selectedNode.id}) di ${selectedNode.address}, ${selectedNode.city}, ODP ${selectedNode.odpCode}, Status ${selectedNode.status}, Ping ${selectedNode.currentPingMs ?? 'Timeout'} ms, Loss ${selectedNode.packetLossPct}%, Diagnosis: ${selectedNode.causeLabel}.`
        : 'Tidak ada node spesifik yang sedang dipilih.',
      activeIssues.length > 0
        ? `Pelanggan Bermasalah Saat Ini:\n${activeIssues.join('\n')}`
        : 'Semua pelanggan saat ini dalam kondisi normal.',
      openTicketsSummary.length > 0
        ? `Tiket & Struk Aktif:\n${openTicketsSummary.join('\n')}`
        : 'Tidak ada tiket/struk aktif.',
    ].join('\n\n');

    const systemInstruction = `Kamu adalah Asisten AI NetGuard NOC, asisten operasional jaringan internet (ISP/Fiber Optic) berbahasa Indonesia yang ramah, ringkas, dan akurat.

Tugas utamamu:
1. Membantu operator NOC menganalisis gangguan pelanggan (kabel putus/LOS, mati lampu/Dying Gasp, redaman hujan di ODP, jalur padat/ping tinggi), menjelaskan data telemetri real-time di bawah, serta memberi langkah perbaikan praktis untuk CS dan teknisi lapangan.
2. Menjelaskan cara memakai fitur NetGuard NOC: Portal Login 3D & roket, Topologi 3D Luar Angkasa vs 2D, Cek Koneksi Perangkat Operator, Simulasi Gangguan, Deteksi & Auto-Lapor Proaktif ke CS sebelum pelanggan komplain, Struk & Pending Perbaikan, serta Tambah Pelanggan.
3. Jawab dengan bahasa Indonesia yang jelas, ringkas (maksimal 3-5 poin singkat atau 1-2 paragraf pendek agar nyaman dibaca di widget pojok kanan bawah), dan selalu mengacu pada data telemetri langsung di bawah jika ditanya kondisi jaringan saat ini.

Data Telemetri Real-Time NetGuard NOC:
${telemetryBrief}`;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizedMessages,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
          break;
        } catch (err) {
          lastErr = err;
          const errMsg = (err instanceof Error ? err.message : String(err)).toLowerCase();
          const isTransient =
            errMsg.includes('503') ||
            errMsg.includes('unavailable') ||
            errMsg.includes('high demand') ||
            errMsg.includes('deadline');
          if (!isTransient || attempt === 2) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        }
      }

      const replyText = response?.text?.trim();
      if (!replyText) {
        if (lastErr) throw lastErr;
        res.status(502).json({
          error: 'Asisten tidak mengembalikan jawaban. Silakan coba kirim ulang pertanyaan Anda.',
        });
        return;
      }

      res.json({ reply: replyText });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi layanan AI.';
      const lower = message.toLowerCase();
      if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
        res.status(403).json({
          error: 'API key Gemini tidak valid atau ditolak. Silakan periksa Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('429') || lower.includes('resource_exhausted')) {
        res.status(429).json({
          error: 'Batas kuota permintaan AI tercapai sementara. Silakan coba beberapa saat lagi.',
        });
        return;
      }
      if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
        res.status(503).json({
          error: 'Server AI sedang padat sementara. Silakan tunggu beberapa detik lalu klik Coba Lagi.',
        });
        return;
      }
      res.status(500).json({ error: `Gagal memproses permintaan asisten: ${message}` });
    }
  });

  // WhatsApp Customer Chat API Routes
  app.get('/api/whatsapp/status', (_req, res) => {
    res.json(getWhatsAppGatewayInfo());
  });

  app.get('/api/whatsapp/messages', (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const filtered = userId
      ? whatsappMessages.filter((m) => m.userId === userId)
      : whatsappMessages;
    res.json({
      gateway: getWhatsAppGatewayInfo(),
      messages: filtered,
    });
  });

  app.post('/api/whatsapp/send', async (req, res) => {
    const body = req.body as {
      userId?: string;
      phone?: string;
      userName?: string;
      message?: string;
      senderLabel?: string;
      ticketId?: string;
    };

    const text = typeof body.message === 'string' ? body.message.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Isi pesan WhatsApp tidak boleh kosong.' });
      return;
    }
    if (text.length > 1500) {
      res.status(400).json({ error: 'Pesan WhatsApp maksimal 1500 karakter.' });
      return;
    }

    const targetNode = body.userId ? nodes.find((n) => n.id === body.userId) : undefined;
    const phone = targetNode?.phone || (typeof body.phone === 'string' ? body.phone.trim() : '');
    const userName =
      targetNode?.name || (typeof body.userName === 'string' ? body.userName.trim() : 'Pelanggan');
    const userId = targetNode?.id || (typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim() : 'EXTERNAL');

    if (!phone) {
      res.status(400).json({ error: 'Pelanggan atau nomor WhatsApp tujuan wajib dipilih.' });
      return;
    }

    const openTicket = tickets.find(
      (t) => t.userId === userId && (t.status === 'auto_reported' || t.status === 'pending_repair')
    );

    const record = await dispatchWhatsAppOutbound({
      userId,
      userName,
      phone,
      body: text,
      senderLabel: typeof body.senderLabel === 'string' && body.senderLabel.trim() ? body.senderLabel.trim() : 'CS NetGuard NOC',
      ticketId: body.ticketId || openTicket?.id,
    });

    addCsLog({
      ticketId: record.ticketId || 'WA-CHAT',
      userId: record.userId,
      userName: record.userName,
      address: targetNode ? `${targetNode.address}, ${targetNode.city}` : phone,
      channel: 'WA_CUSTOMER_ALERT',
      message: `CS mengirim chat WA ke ${record.userName} (${record.phone}): "${text.slice(0, 120)}${text.length > 120 ? '...' : ''}"`,
    });
    broadcastSnapshot();

    if (record.deliveryStatus === 'failed') {
      res.status(502).json({
        error: record.errorDetail || 'Pengiriman pesan via WhatsApp API gagal.',
        messageRecord: record,
      });
      return;
    }

    res.status(201).json({ messageRecord: record });
  });

  app.post('/api/whatsapp/read', (req, res) => {
    const { userId } = req.body as { userId?: string };
    if (!userId || typeof userId !== 'string') {
      res.status(400).json({ error: 'userId wajib diisi.' });
      return;
    }
    let changed = false;
    for (const msg of whatsappMessages) {
      if (msg.userId === userId && !msg.readByOperator) {
        msg.readByOperator = true;
        changed = true;
      }
    }
    if (changed) {
      broadcastSnapshot();
    }
    res.json({ ok: true });
  });

  app.post('/api/whatsapp/simulate-inbound', (req, res) => {
    const body = req.body as { userId?: string; message?: string };
    const node = nodes.find((n) => n.id === body.userId);
    if (!node) {
      res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
      return;
    }

    const text =
      typeof body.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 1000)
        : `Halo CS, kondisi koneksi kami (${node.odpCode}) bagaimana perkembangannya ya?`;

    const openTicket = tickets.find(
      (t) => t.userId === node.id && (t.status === 'auto_reported' || t.status === 'pending_repair')
    );

    const inbound: WhatsAppMessage = {
      id: `WA-IN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
      userId: node.id,
      userName: node.name,
      phone: node.phone,
      direction: 'inbound',
      senderLabel: node.name,
      body: text,
      timestamp: new Date().toISOString(),
      deliveryStatus: 'delivered',
      provider: getWhatsAppGatewayInfo().provider,
      ticketId: openTicket?.id,
      readByOperator: false,
    };

    whatsappMessages.push(inbound);
    if (whatsappMessages.length > 200) {
      whatsappMessages.splice(0, whatsappMessages.length - 200);
    }

    addCsLog({
      ticketId: openTicket?.id || 'WA-INBOUND',
      userId: node.id,
      userName: node.name,
      address: `${node.address}, ${node.city}`,
      channel: 'WA_CUSTOMER_ALERT',
      message: `Balasan WA masuk dari ${node.name}: "${text.slice(0, 120)}${text.length > 120 ? '...' : ''}"`,
    });

    broadcastSnapshot();
    res.status(201).json({ messageRecord: inbound });
  });

  // Meta WhatsApp Cloud API Webhook Verification
  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

    if (mode !== 'subscribe' || typeof token !== 'string' || typeof challenge !== 'string') {
      res.sendStatus(400);
      return;
    }
    if (!expectedToken) {
      res.status(503).send('WHATSAPP_WEBHOOK_VERIFY_TOKEN not configured');
      return;
    }

    const tokenBuf = Buffer.from(token);
    const expectedBuf = Buffer.from(expectedToken);
    if (tokenBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(tokenBuf, expectedBuf)) {
      res.sendStatus(403);
      return;
    }

    res.status(200).send(challenge);
  });

  // Incoming WhatsApp Webhook (supports Meta Cloud API & Fonnte/Generic payloads)
  app.post('/api/whatsapp/webhook', (req, res) => {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (appSecret) {
      const signature = req.headers['x-hub-signature-256'];
      const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
      if (typeof signature !== 'string' || !rawBody) {
        res.sendStatus(401);
        return;
      }
      const expectedSig = `sha256=${crypto
        .createHmac('sha256', appSecret)
        .update(rawBody)
        .digest('hex')}`;
      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expectedSig);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        res.sendStatus(403);
        return;
      }
    }

    const payload = req.body as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            messages?: Array<{
              id?: string;
              from?: string;
              text?: { body?: string };
            }>;
          };
        }>;
      }>;
      sender?: string;
      message?: string;
    };

    const incomingItems: Array<{ from: string; text: string; providerId?: string }> = [];

    const metaMessages = payload.entry?.[0]?.changes?.[0]?.value?.messages;
    if (Array.isArray(metaMessages)) {
      for (const m of metaMessages) {
        if (m.from && m.text?.body) {
          incomingItems.push({ from: m.from, text: m.text.body, providerId: m.id });
        }
      }
    } else if (typeof payload.sender === 'string' && typeof payload.message === 'string') {
      incomingItems.push({ from: payload.sender, text: payload.message });
    }

    for (const item of incomingItems) {
      const normFrom = normalizeWaPhone(item.from);
      const matchedNode = nodes.find((n) => normalizeWaPhone(n.phone) === normFrom);
      const userId = matchedNode?.id || `WA-${normFrom}`;
      const userName = matchedNode?.name || `Pelanggan (+${normFrom})`;
      const phone = matchedNode?.phone || `+${normFrom}`;
      const openTicket = tickets.find(
        (t) => t.userId === userId && (t.status === 'auto_reported' || t.status === 'pending_repair')
      );

      whatsappMessages.push({
        id: `WA-WH-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
        userId,
        userName,
        phone,
        direction: 'inbound',
        senderLabel: userName,
        body: item.text.trim().slice(0, 1500),
        timestamp: new Date().toISOString(),
        deliveryStatus: 'delivered',
        provider: getWhatsAppGatewayInfo().provider,
        providerMessageId: item.providerId,
        ticketId: openTicket?.id,
        readByOperator: false,
      });

      if (matchedNode) {
        addCsLog({
          ticketId: openTicket?.id || 'WA-WEBHOOK',
          userId: matchedNode.id,
          userName: matchedNode.name,
          address: `${matchedNode.address}, ${matchedNode.city}`,
          channel: 'WA_CUSTOMER_ALERT',
          message: `Pesan WhatsApp masuk dari ${matchedNode.name}: "${item.text.trim().slice(0, 120)}"`,
        });
      }
    }

    if (whatsappMessages.length > 200) {
      whatsappMessages.splice(0, whatsappMessages.length - 200);
    }

    if (incomingItems.length > 0) {
      broadcastSnapshot();
    }

    res.status(200).json({ ok: true, received: incomingItems.length });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NetGuard NOC server berjalan di http://localhost:${PORT}`);
  });
}

startServer();
