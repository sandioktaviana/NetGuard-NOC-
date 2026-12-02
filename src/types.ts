export type NodeStatus = 'online' | 'degraded' | 'down' | 'pending_repair';

export type FaultMode =
  | 'none'
  | 'power_outage'
  | 'rain_attenuation'
  | 'fiber_cut'
  | 'high_latency'
  | 'packet_loss'
  | 'outage';

export type CauseCategory = 'normal' | 'mati_lampu' | 'hujan' | 'kabel_putus' | 'jalur_padat';

export interface DiagnosisCheck {
  question: string;
  answer: 'Ya' | 'Tidak' | 'Lambat';
  detail: string;
  isWarning: boolean;
}

export type TicketStatus = 'auto_reported' | 'pending_repair' | 'resolved';

export type ReceiptStatus = 'issued' | 'pending_repair' | 'completed';

export type IssueType = 'latency_spike' | 'packet_loss' | 'connection_down';

export type IssueSeverity = 'warning' | 'critical';

export interface PingSample {
  timestamp: string;
  pingMs: number | null;
  lossPct: number;
}

export interface AggregatePingPoint {
  timestamp: string;
  avgPingMs: number;
  onlineCount: number;
  issueCount: number;
}

export interface AutoReportConfig {
  enabled: boolean;
  consecutiveChecksRequired: number;
  packetLossThresholdPct: number;
  notifyCsDashboard: boolean;
  notifyCustomerWhatsapp: boolean;
  autoDispatchOnCritical: boolean;
}

export interface NodeCoordinates {
  lat: number;
  lng: number;
  mapX: number;
  mapY: number;
}

export interface UserNode {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  district: string;
  city: string;
  odpCode: string;
  coordinates: NodeCoordinates;
  ipAddress: string;
  plan: string;
  thresholdMs: number;
  baselineMs: number;
  status: NodeStatus;
  currentPingMs: number | null;
  jitterMs: number;
  packetLossPct: number;
  uptimePct: number;
  lastCheckedAt: string;
  pingHistory: PingSample[];
  faultMode: FaultMode;
  causeCategory: CauseCategory;
  causeLabel: string;
  diagnosisChecks: DiagnosisCheck[];
  consecutiveAnomalies: number;
  isCurrentUserDevice?: boolean;
}

export interface TicketNote {
  id: string;
  timestamp: string;
  author: string;
  message: string;
  stage: 'system' | 'cs' | 'technician';
}

export interface IssueTicket {
  id: string;
  receiptNumber: string;
  receiptStatus: ReceiptStatus;
  receiptIssuedAt: string;
  userId: string;
  userName: string;
  userPhone: string;
  address: string;
  district: string;
  city: string;
  odpCode: string;
  ipAddress: string;
  issueType: IssueType;
  severity: IssueSeverity;
  priority: 'Tinggi' | 'Sedang' | 'Rendah';
  causeCategory: CauseCategory;
  causeLabel: string;
  causeDetail: string;
  technicianChecklist: string[];
  diagnosisChecks: DiagnosisCheck[];
  status: TicketStatus;
  summary: string;
  rootCauseHint: string;
  detectedAt: string;
  reportedToCsAt: string;
  proactiveLeadMinutes: number;
  csNotifiedChannel: string;
  customerReportedYet: boolean;
  assignedTechnician: string | null;
  repairStartedAt: string | null;
  estimatedCompletion: string | null;
  resolvedAt: string | null;
  pingAtDetectionMs: number | null;
  lossAtDetectionPct: number;
  notes: TicketNote[];
}

export interface CsNotificationLog {
  id: string;
  ticketId: string;
  userId: string;
  userName: string;
  address: string;
  channel: 'CS_QUEUE' | 'WA_CUSTOMER_ALERT' | 'TECH_DISPATCH' | 'RESOLVED_NOTICE';
  message: string;
  createdAt: string;
}

export interface SystemStats {
  totalUsers: number;
  onlineUsers: number;
  degradedUsers: number;
  downUsers: number;
  pendingRepairUsers: number;
  avgPingMs: number;
  autoReportedCount: number;
  pendingRepairTicketsCount: number;
  resolvedTodayCount: number;
  proactiveCatchRatePct: number;
}

export type WhatsAppDirection = 'outbound' | 'inbound';

export type WhatsAppDeliveryStatus = 'sent' | 'delivered' | 'sandbox' | 'failed';

export type WhatsAppProvider = 'meta_cloud' | 'fonnte' | 'sandbox';

export interface WhatsAppMessage {
  id: string;
  userId: string;
  userName: string;
  phone: string;
  direction: WhatsAppDirection;
  senderLabel: string;
  body: string;
  timestamp: string;
  deliveryStatus: WhatsAppDeliveryStatus;
  provider: WhatsAppProvider;
  providerMessageId?: string;
  errorDetail?: string;
  ticketId?: string;
  isAutoAlert?: boolean;
  readByOperator: boolean;
}

export interface WhatsAppGatewayInfo {
  provider: WhatsAppProvider;
  configured: boolean;
  webhookPath: string;
}

export interface MonitoringSnapshot {
  nodes: UserNode[];
  tickets: IssueTicket[];
  csLogs: CsNotificationLog[];
  whatsappMessages: WhatsAppMessage[];
  stats: SystemStats;
  autoReportConfig: AutoReportConfig;
  aggregateHistory: AggregatePingPoint[];
  serverTime: string;
}
