import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCheck,
  Copy,
  MessageCircle,
  Phone,
  Search,
  Send,
  UserCheck,
  Webhook,
} from 'lucide-react';
import type {
  IssueTicket,
  UserNode,
  WhatsAppGatewayInfo,
  WhatsAppMessage,
} from '../types';
import { formatTimeShort, getNodeStatusMeta } from '../utils/formatters';

interface WhatsAppChatViewProps {
  nodes: UserNode[];
  tickets: IssueTicket[];
  whatsappMessages: WhatsAppMessage[];
  gatewayInfo: WhatsAppGatewayInfo | null;
  selectedNodeId: string;
  searchQuery: string;
  onSelectNode: (id: string) => void;
  onSendWhatsApp: (payload: { userId: string; message: string }) => Promise<void>;
  onMarkWhatsAppRead: (userId: string) => Promise<void>;
  onSimulateInboundWhatsApp: (userId: string, message?: string) => Promise<void>;
  onOpenOverviewNode: (id: string) => void;
}

export function WhatsAppChatView({
  nodes,
  tickets,
  whatsappMessages,
  gatewayInfo,
  selectedNodeId,
  searchQuery,
  onSelectNode,
  onSendWhatsApp,
  onMarkWhatsAppRead,
  onSimulateInboundWhatsApp,
  onOpenOverviewNode,
}: WhatsAppChatViewProps) {
  const [localFilter, setLocalFilter] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const threadMetaMap = useMemo(() => {
    const map = new Map<
      string,
      { lastMessage?: WhatsAppMessage; unreadCount: number; totalCount: number }
    >();
    for (const msg of whatsappMessages) {
      const existing = map.get(msg.userId) ?? { unreadCount: 0, totalCount: 0 };
      existing.totalCount += 1;
      existing.lastMessage = msg;
      if (msg.direction === 'inbound' && !msg.readByOperator) {
        existing.unreadCount += 1;
      }
      map.set(msg.userId, existing);
    }
    return map;
  }, [whatsappMessages]);

  const sortedNodes = useMemo(() => {
    const q = (localFilter || searchQuery).trim().toLowerCase();
    return [...nodes]
      .filter((n) => {
        if (!q) return true;
        return (
          n.name.toLowerCase().includes(q) ||
          n.phone.toLowerCase().includes(q) ||
          n.city.toLowerCase().includes(q) ||
          n.odpCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const metaA = threadMetaMap.get(a.id);
        const metaB = threadMetaMap.get(b.id);
        const unreadDiff = (metaB?.unreadCount ?? 0) - (metaA?.unreadCount ?? 0);
        if (unreadDiff !== 0) return unreadDiff;
        const tsA = metaA?.lastMessage?.timestamp ?? '';
        const tsB = metaB?.lastMessage?.timestamp ?? '';
        if (tsA !== tsB) return tsB.localeCompare(tsA);
        return a.name.localeCompare(b.name);
      });
  }, [nodes, localFilter, searchQuery, threadMetaMap]);

  const activeNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? sortedNodes[0] ?? nodes[0],
    [nodes, sortedNodes, selectedNodeId]
  );

  const activeMessages = useMemo(
    () =>
      activeNode
        ? whatsappMessages.filter((m) => m.userId === activeNode.id)
        : [],
    [whatsappMessages, activeNode]
  );

  const activeOpenTicket = useMemo(
    () =>
      activeNode
        ? tickets.find(
            (t) =>
              t.userId === activeNode.id &&
              (t.status === 'auto_reported' || t.status === 'pending_repair')
          )
        : undefined,
    [tickets, activeNode]
  );

  useEffect(() => {
    if (!activeNode) return;
    const meta = threadMetaMap.get(activeNode.id);
    if (meta && meta.unreadCount > 0) {
      void onMarkWhatsAppRead(activeNode.id);
    }
  }, [activeNode, threadMetaMap, onMarkWhatsAppRead]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeMessages.length, activeNode?.id]);

  const templates = useMemo(() => {
    if (!activeNode) return [];
    const ticketLabel = activeOpenTicket?.receiptNumber ?? 'tiket pemantauan';
    return [
      {
        label: 'Info Gangguan Proaktif',
        text: `Halo ${activeNode.name}, tim NetGuard NOC mendeteksi anomali koneksi di ${activeNode.address} (${activeNode.odpCode}). Laporan ${ticketLabel} sudah kami proses tanpa Anda perlu melapor.`,
      },
      {
        label: 'Teknisi OTW',
        text: `Halo ${activeNode.name}, teknisi lapangan kami sedang menuju ${activeNode.address} untuk pengecekan jalur ${activeNode.odpCode}. Mohon pastikan perangkat ONT tetap terhubung listrik.`,
      },
      {
        label: 'Cek Restart Router',
        text: `Halo ${activeNode.name}, boleh bantu cek apakah lampu indikator merah (LOS) berkedip pada router Anda atau coba matikan router selama 30 detik lalu nyalakan kembali?`,
      },
      {
        label: 'Konfirmasi Pulih',
        text: `Halo ${activeNode.name}, koneksi internet Anda di ${activeNode.odpCode} saat ini terpantau kembali normal (${activeNode.currentPingMs ?? activeNode.baselineMs} ms). Apakah layanan sudah lancar kembali?`,
      },
    ];
  }, [activeNode, activeOpenTicket]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNode || !draft.trim() || sending) return;
    setError(null);
    setSending(true);
    try {
      await onSendWhatsApp({ userId: activeNode.id, message: draft.trim() });
      setDraft('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengirim pesan WhatsApp ke pelanggan.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSimulateReply = async () => {
    if (!activeNode || simulating) return;
    setError(null);
    setSimulating(true);
    try {
      const sampleReplies = [
        `Siap terima kasih CS, di lokasi kami (${activeNode.address}) koneksi sedang dicek juga.`,
        `Baik Pak/Bu CS, lampu router saat ini masih berkedip. Kami tunggu kedatangan teknisi ya.`,
        `Sudah kami restart routernya, sekarang internet sudah mulai normal lagi. Terima kasih respon cepatnya!`,
      ];
      const msg = sampleReplies[activeMessages.length % sampleReplies.length];
      await onSimulateInboundWhatsApp(activeNode.id, msg);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mensimulasikan balasan pelanggan.'
      );
    } finally {
      setSimulating(false);
    }
  };

  const webhookFullUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${gatewayInfo?.webhookPath ?? '/api/whatsapp/webhook'}`
      : '/api/whatsapp/webhook';

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookFullUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const providerLabel =
    gatewayInfo?.provider === 'meta_cloud'
      ? 'Meta WhatsApp Cloud API Aktif'
      : gatewayInfo?.provider === 'fonnte'
        ? 'Fonnte WhatsApp Gateway Aktif'
        : 'Sandbox API Lokal (Siap Webhook & Gateway)';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Gateway API Status Strip */}
      <div className="rounded-xl border border-[#2E2157] bg-[#0B0718]/92 px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
            <MessageCircle className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white">
                Sistem API Chat WhatsApp Pelanggan
              </h2>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  gatewayInfo?.configured
                    ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                }`}
              >
                {providerLabel}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Terintegrasi dengan peringatan proaktif CS otomatis, Meta WhatsApp Cloud API, dan gateway Fonnte melalui secret server.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-[#32235C] bg-[#060312] px-2.5 py-1.5 text-[11px] font-mono text-slate-300">
            <Webhook className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            <span className="truncate max-w-[210px] sm:max-w-[280px]">{webhookFullUrl}</span>
            <button
              type="button"
              onClick={handleCopyWebhook}
              title="Salin URL Webhook WhatsApp"
              className="ml-1 text-slate-400 hover:text-cyan-300"
            >
              {copiedWebhook ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Pane Customer WhatsApp Inbox */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Left Thread List */}
        <div className="xl:col-span-4 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 overflow-hidden flex flex-col max-h-[680px]">
          <div className="border-b border-[#241A47] bg-[#060312] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
              <span>Daftar Chat Pelanggan ({sortedNodes.length})</span>
              <span className="font-mono text-[10px] text-emerald-400">2-Arah WA API</span>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={localFilter}
                onChange={(e) => setLocalFilter(e.target.value)}
                placeholder="Cari nama, no WA, kota, ODP..."
                className="w-full rounded-lg border border-[#32235C] bg-[#120C27] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#241A47]/80">
            {sortedNodes.map((node) => {
              const isSelected = activeNode?.id === node.id;
              const meta = threadMetaMap.get(node.id);
              const statusMeta = getNodeStatusMeta(node.status);
              const dotClass =
                node.status === 'online'
                  ? 'bg-emerald-400'
                  : node.status === 'degraded'
                    ? 'bg-amber-400'
                    : node.status === 'pending_repair'
                      ? 'bg-cyan-400'
                      : 'bg-rose-500';

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onSelectNode(node.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors ${
                    isSelected ? 'bg-emerald-500/10' : 'hover:bg-[#140E2A]/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} />
                      <span className="text-xs font-semibold text-white truncate">
                        {node.name}
                      </span>
                    </span>
                    {meta && meta.unreadCount > 0 ? (
                      <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 tabular-nums">
                        {meta.unreadCount}
                      </span>
                    ) : meta?.lastMessage ? (
                      <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                        {formatTimeShort(meta.lastMessage.timestamp)}
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                    <span className="truncate">{node.phone}</span>
                    <span className={`shrink-0 ${statusMeta.textClass}`}>
                      {node.currentPingMs === null ? 'Putus' : `${node.currentPingMs} ms`}
                    </span>
                  </div>

                  <p className="mt-1 text-[11px] text-slate-300 truncate">
                    {meta?.lastMessage
                      ? `${meta.lastMessage.direction === 'outbound' ? 'Anda: ' : ''}${meta.lastMessage.body}`
                      : `${node.odpCode} · ${node.city} (Belum ada percakapan)`}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Active Chat Panel */}
        <div className="xl:col-span-8 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 flex flex-col h-[680px] overflow-hidden">
          {activeNode ? (
            <>
              {/* Active Customer Header */}
              <div className="border-b border-[#241A47] bg-[#080514] px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-white truncate">
                      {activeNode.name}
                    </h3>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400">
                      <Phone className="h-3 w-3" />
                      <span>{activeNode.phone}</span>
                    </span>
                    {activeOpenTicket && (
                      <span className="rounded bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                        {activeOpenTicket.receiptNumber}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                    {activeNode.address}, {activeNode.city} · {activeNode.odpCode} · Status:{' '}
                    <span className={getNodeStatusMeta(activeNode.status).textClass}>
                      {getNodeStatusMeta(activeNode.status).label}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={handleSimulateReply}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#32235C] bg-[#140E2A] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-emerald-400/50 hover:text-emerald-300 transition-colors disabled:opacity-50"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{simulating ? 'Menerima...' : 'Simulasi Balasan WA'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenOverviewNode(activeNode.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    <span>Pantau Node</span>
                  </button>
                </div>
              </div>

              {/* Chat Timeline */}
              <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto bg-[#060311] px-4 py-4 sm:px-5 space-y-3"
              >
                {activeMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-4">
                    <MessageCircle className="h-8 w-8 text-emerald-400/60 mb-2" />
                    <p className="text-xs font-medium text-slate-300">
                      Belum ada riwayat chat WhatsApp dengan {activeNode.name}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400 max-w-sm">
                      Gunakan template cepat di bawah atau ketik pesan CS untuk menghubungi nomor {activeNode.phone} melalui WhatsApp API.
                    </p>
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isOutbound = msg.direction === 'outbound';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[84%] sm:max-w-[74%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                            isOutbound
                              ? 'rounded-br-sm border border-emerald-500/35 bg-[#092922] text-slate-100'
                              : 'rounded-bl-sm border border-[#2E2157] bg-[#140E2A] text-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1 text-[10px]">
                            <span
                              className={`font-semibold ${
                                isOutbound ? 'text-emerald-300' : 'text-cyan-300'
                              }`}
                            >
                              {msg.senderLabel}
                            </span>
                            {msg.isAutoAlert && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                                Auto-Notif
                              </span>
                            )}
                          </div>

                          <p className="whitespace-pre-wrap">{msg.body}</p>

                          {msg.errorDetail && (
                            <div className="mt-1.5 flex items-center gap-1 text-[10px] text-rose-300">
                              <AlertCircle className="h-3 w-3 shrink-0" />
                              <span>{msg.errorDetail}</span>
                            </div>
                          )}

                          <div className="mt-1.5 flex items-center justify-end gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                            <span>{formatTimeShort(msg.timestamp)}</span>
                            {isOutbound && (
                              <span className="inline-flex items-center gap-1">
                                {msg.deliveryStatus === 'failed' ? (
                                  <span className="text-rose-400">Gagal</span>
                                ) : msg.deliveryStatus === 'sent' ? (
                                  <span className="inline-flex items-center gap-0.5 text-emerald-400">
                                    <CheckCheck className="h-3 w-3" />
                                    API
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 text-cyan-300">
                                    <CheckCheck className="h-3 w-3" />
                                    Sandbox
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quick CS Templates */}
              <div className="border-t border-[#201642] bg-[#0B0718] px-4 py-2 flex flex-wrap gap-1.5">
                {templates.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setDraft(tpl.text)}
                    className="rounded-lg border border-[#32235C] bg-[#140E2A] px-2.5 py-1 text-[10px] font-medium text-emerald-300 hover:border-emerald-400/60 hover:text-white transition-colors"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>

              {/* Error Banner */}
              {error && (
                <div className="border-t border-rose-500/30 bg-rose-950/50 px-4 py-2 text-[11px] text-rose-200 flex items-center gap-2">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleSend}
                className="border-t border-[#241A47] bg-[#080514] p-3 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Kirim WhatsApp ke ${activeNode.name} (${activeNode.phone})...`}
                  disabled={sending}
                  maxLength={1500}
                  className="flex-1 rounded-xl border border-[#32235C] bg-[#120C27] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sending ? 'Mengirim...' : 'Kirim WA'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              Pilih pelanggan untuk membuka percakapan WhatsApp.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
