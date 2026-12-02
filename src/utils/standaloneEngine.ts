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
  WhatsAppMessage,
} from '../types';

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
        { question: 'Apakah router pelanggan hidup?', answer: 'Tidak', detail: 'Router pelanggan mati total.', isWarning: true },
        { question: 'Apakah gateway perusahaan merespons?', answer: 'Ya', detail: 'Gateway pusat aktif normal.', isWarning: false },
        { question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?', answer: 'Ya', detail: `Area ${district} mengalami pemadaman serupa.`, isWarning: true },
        { question: 'Apakah ada alarm pada perangkat distribusi?', answer: 'Ya', detail: `Alarm Dying Gasp di ${odpCode}.`, isWarning: true },
      ],
    };
  }

  if (faultMode === 'rain_attenuation' || faultMode === 'packet_loss') {
    return {
      causeCategory: 'hujan',
      causeLabel: 'Hujan Deras / Air Masuk ODP',
      causeDetail: `Cuaca hujan deras menyebabkan kelembaban pada sambungan kotak ${odpCode}, membuat packet loss naik ke ${lossPct}%.`,
      priority: 'Sedang',
      technicianChecklist: [
        `Buka dan cek kotak ODP ${odpCode} dari rembesan air hujan atau embun.`,
        'Bersihkan dan keringkan konektor patchcord fiber optik.',
        'Ukur ulang redaman optik pakai OPM/OTDR sampai sinyal stabil.',
      ],
      diagnosisChecks: [
        { question: 'Apakah router pelanggan hidup?', answer: 'Ya', detail: 'Router menyala tetapi sering terputus.', isWarning: false },
        { question: 'Apakah gateway perusahaan merespons?', answer: 'Lambat', detail: `Packet loss ${lossPct}% di jalur ${district}.`, isWarning: true },
        { question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?', answer: 'Ya', detail: `Area hujan ${district} ikut melambat.`, isWarning: true },
        { question: 'Apakah ada alarm pada perangkat distribusi?', answer: 'Ya', detail: `Redaman tinggi pada ${odpCode}.`, isWarning: true },
      ],
    };
  }

  if (faultMode === 'fiber_cut' || faultMode === 'outage') {
    return {
      causeCategory: 'kabel_putus',
      causeLabel: 'Kabel Putus (LOS) / Jalur Terputus',
      causeDetail: `Kabel fiber menuju ${address} diduga putus fisik sehingga lampu merah LOS menyala.`,
      priority: 'Tinggi',
      technicianChecklist: [
        `Telusuri jalur kabel dropcore dari tiang ${odpCode} ke rumah pelanggan.`,
        'Lakukan penyambungan ulang (splicing) atau ganti kabel dropcore.',
        'Pastikan lampu LOS padam dan ping kembali normal.',
      ],
      diagnosisChecks: [
        { question: 'Apakah router pelanggan hidup?', answer: 'Tidak', detail: 'Tidak ada respons (Timeout 100%).', isWarning: true },
        { question: 'Apakah gateway perusahaan merespons?', answer: 'Ya', detail: 'Gateway utama normal.', isWarning: false },
        { question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?', answer: 'Tidak', detail: 'Hanya jalur pelanggan ini.', isWarning: false },
        { question: 'Apakah ada alarm pada perangkat distribusi?', answer: 'Ya', detail: `Alarm LOS aktif pada ${odpCode}.`, isWarning: true },
      ],
    };
  }

  if (faultMode === 'high_latency') {
    return {
      causeCategory: 'jalur_padat',
      causeLabel: 'Jalur Utama Padat (Ping Tinggi)',
      causeDetail: `Trafik internet di wilayah ${district} sedang penuh sehingga ping melonjak ke ${pingMs ?? thresholdMs + 80} ms (melewati batas ${thresholdMs} ms).`,
      priority: 'Sedang',
      technicianChecklist: [
        `Periksa beban trafik pada perangkat OLT wilayah ${district}.`,
        'Lakukan penyeimbangan beban atau alihkan rute jalur uplink.',
        'Pantau ping pelanggan sampai turun di bawah batas normal.',
      ],
      diagnosisChecks: [
        { question: 'Apakah router pelanggan hidup?', answer: 'Ya', detail: 'Router hidup normal.', isWarning: false },
        { question: 'Apakah gateway perusahaan merespons?', answer: 'Lambat', detail: `Respons ${pingMs ?? thresholdMs + 80} ms.`, isWarning: true },
        { question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?', answer: 'Ya', detail: `Jalur ${district} ikut melambat.`, isWarning: true },
        { question: 'Apakah ada alarm pada perangkat distribusi?', answer: 'Tidak', detail: 'Kepadatan trafik jalur data.', isWarning: false },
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
      { question: 'Apakah router pelanggan hidup?', answer: 'Ya', detail: `Merespons cepat (${pingMs ?? 15} ms).`, isWarning: false },
      { question: 'Apakah gateway perusahaan merespons?', answer: 'Ya', detail: 'Gateway merespons normal.', isWarning: false },
      { question: 'Apakah banyak pelanggan di jalur yang sama ikut terdampak?', answer: 'Tidak', detail: `Jalur ${district} normal.`, isWarning: false },
      { question: 'Apakah ada alarm pada perangkat distribusi?', answer: 'Tidak', detail: `Tidak ada alarm pada ${odpCode}.`, isWarning: false },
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

export class StandaloneMonitoringEngine {
  private nodes: UserNode[];
  private tickets: IssueTicket[];
  private csLogs: CsNotificationLog[];
  private whatsappMessages: WhatsAppMessage[];
  private autoReportConfig: AutoReportConfig;
  private aggregateHistory: AggregatePingPoint[];
  private ticketSeq = 815;

  constructor() {
    const nowIso = new Date().toISOString();
    const sixMinAgo = new Date(Date.now() - 6 * 60 * 1000).toISOString();
    const twelveMinAgo = new Date(Date.now() - 12 * 60 * 1000).toISOString();
    const fortyMinAgo = new Date(Date.now() - 40 * 60 * 1000).toISOString();

    this.nodes = [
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

    this.autoReportConfig = {
      enabled: true,
      consecutiveChecksRequired: 2,
      packetLossThresholdPct: 15,
      notifyCsDashboard: true,
      notifyCustomerWhatsapp: true,
      autoDispatchOnCritical: false,
    };

    this.aggregateHistory = Array.from({ length: 20 }).map((_, idx) => ({
      timestamp: new Date(Date.now() - (19 - idx) * TICK_INTERVAL_MS).toISOString(),
      avgPingMs: Math.round(24 + Math.sin(idx / 3) * 6 + Math.random() * 5),
      onlineCount: 6,
      issueCount: 2,
    }));

    this.tickets = [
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
        rootCauseHint: 'Indikasi putus kabel dropcore optik atau redaman ODP melebihi batas.',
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
            message: 'Ping timeout 3x berturut-turut ke 103.145.48.92. Laporan otomatis dikirim ke CS.',
            stage: 'system',
          },
          {
            id: 'N-102',
            timestamp: sixMinAgo,
            author: 'CS Sari Wulandari',
            message: 'Tiket ditandai Pending Perbaikan. Teknisi Rizky Pratama menuju lokasi.',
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
        rootCauseHint: 'Cuaca hujan deras menyebabkan redaman sinyal meningkat di ODP wilayah Dukuh Pakis.',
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
            message: 'Latensi melewati ambang batas 95 ms. Dilaporkan otomatis ke CS sebelum komplain masuk.',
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
        summary: 'Packet Loss 22% di ODP-JKP-011 (Pulih setelah pengeringan & ganti konektor)',
        rootCauseHint: 'Konektor patchcord di ODP-JKP-011 lembab dan telah dibersihkan.',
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
            message: 'Deteksi dini packet loss 22%. Notifikasi proaktif dikirim ke CS.',
            stage: 'system',
          },
        ],
      },
    ];

    this.csLogs = [
      {
        id: 'LOG-202',
        ticketId: 'TIKET-2026-0813',
        userId: 'PEL-1004',
        userName: 'Studio Arsitek Ruang',
        address: 'Jl. Raya Darmo Permai Selatan No. 55, Surabaya',
        channel: 'CS_QUEUE',
        message: 'Struk #STRUK-NG-2026-0813 terbit: Hujan Deras / Air Masuk ODP-SBY-204 (184 ms). Dilaporkan otomatis ke CS.',
        createdAt: sixMinAgo,
      },
      {
        id: 'LOG-201',
        ticketId: 'TIKET-2026-0812',
        userId: 'PEL-1002',
        userName: 'Klinik Sehat Sentosa',
        address: 'Jl. Dago Pakar Barat No. 18, Bandung',
        channel: 'TECH_DISPATCH',
        message: 'Status Struk #STRUK-NG-2026-0812 -> Pending Perbaikan. Teknisi Rizky Pratama menuju lokasi.',
        createdAt: sixMinAgo,
      },
    ];

    this.whatsappMessages = [
      {
        id: 'WA-101',
        userId: 'PEL-1002',
        userName: 'Klinik Sehat Sentosa',
        phone: '+62 811-9023-4410',
        direction: 'outbound',
        senderLabel: 'Sistem Proaktif NetGuard',
        body: 'Halo Klinik Sehat Sentosa, sistem NetGuard mendeteksi koneksi internet Anda di Jl. Dago Pakar Barat No. 18 (ODP-BDG-108) terputus (LOS). Tiket STRUK-NG-2026-0812 telah dibuat otomatis.',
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
        body: 'Terima kasih infonya, benar lampu router berkedip merah LOS. Kira-kira teknisi sampai jam berapa ya?',
        timestamp: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
        deliveryStatus: 'delivered',
        provider: 'sandbox',
        ticketId: 'TIKET-2026-0812',
        readByOperator: false,
      },
      {
        id: 'WA-104',
        userId: 'PEL-1004',
        userName: 'Studio Arsitek Ruang',
        phone: '+62 815-7890-3321',
        direction: 'outbound',
        senderLabel: 'Sistem Proaktif NetGuard',
        body: 'Halo Studio Arsitek Ruang, sistem kami mendeteksi lonjakan latensi (184 ms) dan packet loss 24% di area Dukuh Pakis (ODP-SBY-204). Tim NOC telah mencatat struk STRUK-NG-2026-0813.',
        timestamp: sixMinAgo,
        deliveryStatus: 'sandbox',
        provider: 'sandbox',
        providerMessageId: 'WA-SBX-813A',
        ticketId: 'TIKET-2026-0813',
        isAutoAlert: true,
        readByOperator: true,
      },
    ];
  }

  private createAutoTicket(
    node: UserNode,
    issueType: IssueType,
    severity: IssueSeverity,
    summary: string,
    rootCauseHint: string
  ) {
    const existingOpen = this.tickets.find(
      (t) => t.userId === node.id && (t.status === 'auto_reported' || t.status === 'pending_repair')
    );
    if (existingOpen) return;

    this.ticketSeq += 1;
    const now = new Date().toISOString();
    const ticketId = `TIKET-2026-0${this.ticketSeq}`;
    const receiptNumber = `STRUK-NG-2026-0${this.ticketSeq}`;
    const leadMinutes = Math.floor(8 + Math.random() * 14);
    const channelLabel = this.autoReportConfig.notifyCustomerWhatsapp
      ? 'Antrean CS + WhatsApp Pemberitahuan Proaktif Pelanggan'
      : 'Antrean Dashboard Customer Service';

    const diag = buildCauseAndDiagnosis(
      node.faultMode,
      node.address,
      node.district,
      node.odpCode,
      node.currentPingMs,
      node.thresholdMs,
      node.packetLossPct
    );

    const ticket: IssueTicket = {
      id: ticketId,
      receiptNumber,
      receiptStatus: 'issued',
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
      status: 'auto_reported',
      summary,
      rootCauseHint,
      detectedAt: now,
      reportedToCsAt: now,
      proactiveLeadMinutes: leadMinutes,
      csNotifiedChannel: channelLabel,
      customerReportedYet: false,
      assignedTechnician: null,
      repairStartedAt: null,
      estimatedCompletion: null,
      resolvedAt: null,
      pingAtDetectionMs: node.currentPingMs,
      lossAtDetectionPct: node.packetLossPct,
      notes: [
        {
          id: `N-${Date.now()}`,
          timestamp: now,
          author: 'Sistem Deteksi NetGuard',
          message: `${summary}. Struk ${receiptNumber} terbit & dilaporkan otomatis ke CS ${leadMinutes} menit lebih cepat sebelum pelanggan melapor.`,
          stage: 'system',
        },
      ],
    };

    this.tickets.unshift(ticket);
    this.csLogs.unshift({
      id: `LOG-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      ticketId,
      userId: node.id,
      userName: node.name,
      address: `${node.address}, ${node.city}`,
      channel: 'CS_QUEUE',
      message: `Struk ${receiptNumber} terbit: ${diag.causeLabel} di ${node.odpCode}. Dilaporkan ke CS sebelum pelanggan komplain.`,
      createdAt: now,
    });

    if (this.autoReportConfig.notifyCustomerWhatsapp) {
      this.whatsappMessages.push({
        id: `WA-${Date.now()}-${Math.floor(Math.random() * 100)}`,
        userId: node.id,
        userName: node.name,
        phone: node.phone,
        direction: 'outbound',
        senderLabel: 'Sistem Proaktif NetGuard',
        body: `Halo ${node.name}, sistem NetGuard mendeteksi gangguan (${diag.causeLabel}) di ${node.address} (${node.odpCode}). Tiket ${receiptNumber} telah otomatis dibuat.`,
        timestamp: now,
        deliveryStatus: 'sandbox',
        provider: 'sandbox',
        providerMessageId: `WA-SBX-${Date.now().toString().slice(-5)}`,
        ticketId,
        isAutoAlert: true,
        readByOperator: true,
      });
    }
  }

  public tick(): MonitoringSnapshot {
    const now = new Date().toISOString();

    for (const node of this.nodes) {
      let pingMs: number | null = node.currentPingMs;
      let lossPct = 0;
      let jitterMs = 2;

      if (node.faultMode === 'outage' || node.faultMode === 'fiber_cut' || node.faultMode === 'power_outage') {
        pingMs = null;
        lossPct = 100;
        jitterMs = 0;
        node.consecutiveAnomalies += 1;
      } else if (node.faultMode === 'high_latency') {
        pingMs = Math.round(node.thresholdMs + 75 + Math.random() * 110);
        lossPct = Math.round(2 + Math.random() * 6);
        jitterMs = Math.round(25 + Math.random() * 35);
        node.consecutiveAnomalies += 1;
      } else if (node.faultMode === 'rain_attenuation' || node.faultMode === 'packet_loss') {
        pingMs = Math.round(node.baselineMs + 110 + Math.random() * 75);
        lossPct = Math.round(18 + Math.random() * 20);
        jitterMs = Math.round(28 + Math.random() * 30);
        node.consecutiveAnomalies += 1;
      } else if (node.isCurrentUserDevice) {
        pingMs = node.currentPingMs ?? node.baselineMs;
        lossPct = 0;
        jitterMs = Math.max(1, Math.round(Math.random() * 4));
        node.consecutiveAnomalies = pingMs > node.thresholdMs ? node.consecutiveAnomalies + 1 : 0;
      } else {
        const wave = Math.sin(Date.now() / 7000 + node.baselineMs) * 4;
        const noise = (Math.random() - 0.5) * 7;
        pingMs = Math.max(4, Math.round(node.baselineMs + wave + noise));
        lossPct = 0;
        jitterMs = Math.max(1, Math.round(Math.abs(noise) + 1));
        node.consecutiveAnomalies = 0;
      }

      node.currentPingMs = pingMs;
      node.packetLossPct = lossPct;
      node.jitterMs = jitterMs;
      node.lastCheckedAt = now;

      const diag = buildCauseAndDiagnosis(
        node.faultMode,
        node.address,
        node.district,
        node.odpCode,
        pingMs,
        node.thresholdMs,
        lossPct
      );
      node.causeCategory = diag.causeCategory;
      node.causeLabel = diag.causeLabel;
      node.diagnosisChecks = diag.diagnosisChecks;

      node.pingHistory.push({ timestamp: now, pingMs, lossPct });
      if (node.pingHistory.length > HISTORY_LIMIT) {
        node.pingHistory = node.pingHistory.slice(-HISTORY_LIMIT);
      }

      const activeTicket = this.tickets.find(
        (t) => t.userId === node.id && (t.status === 'auto_reported' || t.status === 'pending_repair')
      );

      if (activeTicket?.status === 'pending_repair') {
        node.status = 'pending_repair';
      } else if (pingMs === null || lossPct >= 80) {
        node.status = 'down';
      } else if (
        pingMs > node.thresholdMs ||
        lossPct >= this.autoReportConfig.packetLossThresholdPct
      ) {
        node.status = 'degraded';
      } else {
        node.status = 'online';
      }

      if (
        this.autoReportConfig.enabled &&
        node.consecutiveAnomalies >= this.autoReportConfig.consecutiveChecksRequired &&
        !activeTicket
      ) {
        if (node.status === 'down') {
          this.createAutoTicket(
            node,
            'connection_down',
            'critical',
            `${diag.causeLabel} di ${node.odpCode}`,
            diag.causeDetail
          );
        } else if (node.status === 'degraded') {
          this.createAutoTicket(
            node,
            lossPct >= this.autoReportConfig.packetLossThresholdPct ? 'packet_loss' : 'latency_spike',
            'warning',
            `${diag.causeLabel} (${pingMs} ms, Loss ${lossPct}%) di ${node.odpCode}`,
            diag.causeDetail
          );
        }
      }
    }

    const pingable = this.nodes.filter((n) => n.currentPingMs !== null);
    const avgPing =
      pingable.length > 0
        ? Math.round(pingable.reduce((s, n) => s + (n.currentPingMs ?? 0), 0) / pingable.length)
        : 0;
    const onlineCnt = this.nodes.filter((n) => n.status === 'online').length;

    this.aggregateHistory.push({
      timestamp: now,
      avgPingMs: avgPing,
      onlineCount: onlineCnt,
      issueCount: this.nodes.length - onlineCnt,
    });
    if (this.aggregateHistory.length > HISTORY_LIMIT) {
      this.aggregateHistory = this.aggregateHistory.slice(-HISTORY_LIMIT);
    }

    return this.getSnapshot();
  }

  public getSnapshot(): MonitoringSnapshot {
    const pingable = this.nodes.filter((n) => n.currentPingMs !== null);
    const avgPingMs =
      pingable.length > 0
        ? Math.round(pingable.reduce((s, n) => s + (n.currentPingMs ?? 0), 0) / pingable.length)
        : 0;

    const stats: SystemStats = {
      totalUsers: this.nodes.length,
      onlineUsers: this.nodes.filter((n) => n.status === 'online').length,
      degradedUsers: this.nodes.filter((n) => n.status === 'degraded').length,
      downUsers: this.nodes.filter((n) => n.status === 'down').length,
      pendingRepairUsers: this.nodes.filter((n) => n.status === 'pending_repair').length,
      avgPingMs,
      autoReportedCount: this.tickets.filter((t) => t.status === 'auto_reported').length,
      pendingRepairTicketsCount: this.tickets.filter((t) => t.status === 'pending_repair').length,
      resolvedTodayCount: this.tickets.filter((t) => t.status === 'resolved').length,
      proactiveCatchRatePct: 100,
    };

    return {
      nodes: this.nodes.map((n) => ({ ...n, pingHistory: [...n.pingHistory], diagnosisChecks: [...n.diagnosisChecks] })),
      tickets: this.tickets.map((t) => ({ ...t, notes: [...t.notes], diagnosisChecks: [...t.diagnosisChecks], technicianChecklist: [...t.technicianChecklist] })),
      csLogs: this.csLogs.slice(0, 25),
      whatsappMessages: [...this.whatsappMessages],
      stats,
      autoReportConfig: { ...this.autoReportConfig },
      aggregateHistory: [...this.aggregateHistory],
      serverTime: new Date().toISOString(),
    };
  }

  public addUser(payload: {
    name: string;
    phone: string;
    address: string;
    district: string;
    city: string;
    odpCode: string;
    ipAddress?: string;
    plan: string;
    thresholdMs: number;
    baselineMs?: number;
    lat?: number;
    lng?: number;
    isCurrentUserDevice?: boolean;
  }): UserNode {
    if (payload.isCurrentUserDevice) {
      const existing = this.nodes.find((n) => n.isCurrentUserDevice);
      if (existing) {
        existing.address = payload.address || existing.address;
        existing.currentPingMs = payload.baselineMs ?? existing.currentPingMs;
        return existing;
      }
    }

    const num = 1001 + this.nodes.length;
    const baseline = Number(payload.baselineMs) || 18;
    const node: UserNode = {
      id: `PEL-${num}`,
      name: payload.name,
      phone: payload.phone || '+62 812-0000-0000',
      email: `${payload.name.toLowerCase().replace(/[^a-z0-9]/g, '.')}@pelanggan.id`,
      address: payload.address,
      district: payload.district || 'Pusat',
      city: payload.city || 'Jakarta',
      odpCode: payload.odpCode || `ODP-ID-${num}`,
      coordinates: {
        lat: payload.lat ?? -6.24,
        lng: payload.lng ?? 106.82,
        mapX: 25 + Math.round(Math.random() * 55),
        mapY: 25 + Math.round(Math.random() * 50),
      },
      ipAddress: payload.ipAddress || `103.145.99.${10 + this.nodes.length}`,
      plan: payload.plan || 'Fiber Home 100 Mbps',
      thresholdMs: Number(payload.thresholdMs) || 100,
      baselineMs: baseline,
      status: 'online',
      currentPingMs: baseline,
      jitterMs: 2,
      packetLossPct: 0,
      uptimePct: 100,
      lastCheckedAt: new Date().toISOString(),
      pingHistory: makeInitialHistory(baseline),
      faultMode: 'none',
      ...buildCauseAndDiagnosis('none', payload.address, payload.district || 'Pusat', payload.odpCode || `ODP-ID-${num}`, baseline, Number(payload.thresholdMs) || 100, 0),
      consecutiveAnomalies: 0,
      isCurrentUserDevice: Boolean(payload.isCurrentUserDevice),
    };
    this.nodes.unshift(node);
    return node;
  }

  public updateClientPing(nodeId: string, pingMs: number) {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node) {
      node.currentPingMs = pingMs;
      node.lastCheckedAt = new Date().toISOString();
    }
  }

  public triggerFault(nodeId: string, faultMode: FaultMode) {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    node.faultMode = faultMode;
    if (faultMode === 'none') {
      node.consecutiveAnomalies = 0;
      node.status = 'online';
      node.currentPingMs = node.baselineMs;
      node.packetLossPct = 0;
      const openTicket = this.tickets.find(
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
          message: 'Koneksi kembali normal.',
          stage: 'system',
        });
      }
    } else {
      node.consecutiveAnomalies = this.autoReportConfig.consecutiveChecksRequired;
    }
    this.tick();
  }

  public simulateRandomFault(): UserNode | null {
    const healthy = this.nodes.filter((n) => n.faultMode === 'none');
    if (healthy.length === 0) return null;
    const chosen = healthy[Math.floor(Math.random() * healthy.length)];
    const modes: FaultMode[] = ['power_outage', 'rain_attenuation', 'fiber_cut', 'high_latency'];
    const mode = modes[Math.floor(Math.random() * modes.length)];
    this.triggerFault(chosen.id, mode);
    return chosen;
  }

  public updateAutoConfig(patch: Partial<AutoReportConfig>) {
    this.autoReportConfig = { ...this.autoReportConfig, ...patch };
  }

  public dispatchPending(ticketId: string, technician: string, eta: string, note: string) {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const now = new Date().toISOString();
    ticket.status = 'pending_repair';
    ticket.receiptStatus = 'pending_repair';
    ticket.assignedTechnician = technician || 'Rizky Pratama (Tim Lapangan)';
    ticket.repairStartedAt = now;
    ticket.estimatedCompletion = eta || '45 menit';
    ticket.notes.push({
      id: `N-${Date.now()}`,
      timestamp: now,
      author: 'CS Operasional',
      message: `Struk Pending aktif. ${ticket.assignedTechnician} ditugaskan (ETA ${ticket.estimatedCompletion}).${note ? ` Catatan: ${note}` : ''}`,
      stage: 'cs',
    });
    const node = this.nodes.find((n) => n.id === ticket.userId);
    if (node) node.status = 'pending_repair';
  }

  public addRepairNote(ticketId: string, message: string) {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    ticket.notes.push({
      id: `N-${Date.now()}`,
      timestamp: new Date().toISOString(),
      author: ticket.assignedTechnician || 'Teknisi Lapangan',
      message,
      stage: 'technician',
    });
  }

  public resolveTicket(ticketId: string, resolutionNote: string) {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const now = new Date().toISOString();
    ticket.status = 'resolved';
    ticket.receiptStatus = 'completed';
    ticket.resolvedAt = now;
    ticket.estimatedCompletion = 'Selesai';
    ticket.notes.push({
      id: `N-${Date.now()}`,
      timestamp: now,
      author: ticket.assignedTechnician || 'Tim Teknisi NOC',
      message: resolutionNote || 'Perbaikan selesai dan ping pelanggan kembali normal.',
      stage: 'technician',
    });
    const node = this.nodes.find((n) => n.id === ticket.userId);
    if (node) {
      node.faultMode = 'none';
      node.consecutiveAnomalies = 0;
      node.status = 'online';
      node.currentPingMs = node.baselineMs;
      node.packetLossPct = 0;
    }
  }

  public sendWhatsAppMessage(userId: string, body: string) {
    const node = this.nodes.find((n) => n.id === userId);
    if (!node) return;
    const now = new Date().toISOString();
    this.whatsappMessages.push({
      id: `WA-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      userId: node.id,
      userName: node.name,
      phone: node.phone,
      direction: 'outbound',
      senderLabel: 'CS NetGuard NOC',
      body,
      timestamp: now,
      deliveryStatus: 'sandbox',
      provider: 'sandbox',
      providerMessageId: `WA-SBX-${Date.now().toString().slice(-5)}`,
      readByOperator: true,
    });
  }

  public markWhatsAppRead(userId: string) {
    for (const msg of this.whatsappMessages) {
      if (msg.userId === userId) {
        msg.readByOperator = true;
      }
    }
  }

  public simulateInboundWhatsApp(userId: string, message?: string) {
    const node = this.nodes.find((n) => n.id === userId);
    if (!node) return;
    this.whatsappMessages.push({
      id: `WA-IN-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      userId: node.id,
      userName: node.name,
      phone: node.phone,
      direction: 'inbound',
      senderLabel: node.name,
      body: message?.trim() || `Halo CS, bagaimana status jaringan kami di ${node.odpCode}?`,
      timestamp: new Date().toISOString(),
      deliveryStatus: 'delivered',
      provider: 'sandbox',
      readByOperator: false,
    });
  }
}
