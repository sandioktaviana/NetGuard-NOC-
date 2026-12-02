import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { LocationMapView } from './components/LocationMapView';
import { LoginLanding } from './components/LoginLanding';
import { AddUserModal, DispatchRepairModal } from './components/Modals';
import { NocAssistantWidget } from './components/NocAssistantWidget';
import { OverviewTelemetry } from './components/OverviewTelemetry';
import { PendingReportsView } from './components/PendingReportsView';
import { ReceiptModal } from './components/ReceiptModal';
import { Sidebar, type ActiveTab } from './components/Sidebar';
import { SpaceBackdrop3D } from './components/three/SpaceBackdrop3D';
import { TopBar } from './components/TopBar';
import { UsersDirectoryView } from './components/UsersDirectoryView';
import { WhatsAppChatView } from './components/WhatsAppChatView';
import type {
  AutoReportConfig,
  FaultMode,
  IssueTicket,
  MonitoringSnapshot,
  WhatsAppGatewayInfo,
} from './types';
import { StandaloneMonitoringEngine } from './utils/standaloneEngine';

interface ToastBanner {
  id: string;
  title: string;
  detail: string;
  tone: 'info' | 'alert';
}

const SESSION_KEY = 'netguard_operator_session';

export default function App() {
  const [operatorSession, setOperatorSession] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SESSION_KEY);
    } catch {
      return null;
    }
  });
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [standaloneMode, setStandaloneMode] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('PEL-1001');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [addUserOpen, setAddUserOpen] = useState(false);
  const [dispatchTicket, setDispatchTicket] = useState<IssueTicket | null>(null);
  const [receiptTicketId, setReceiptTicketId] = useState<string | null>(null);

  const [probingSelf, setProbingSelf] = useState(false);
  const [myPingMs, setMyPingMs] = useState<number | null>(null);
  const [selfNodeId, setSelfNodeId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [waGatewayInfo, setWaGatewayInfo] = useState<WhatsAppGatewayInfo | null>(null);

  const [toast, setToast] = useState<ToastBanner | null>(null);
  const seenTicketIdsRef = useRef<Set<string>>(new Set());
  const initialLoadRef = useRef(true);
  const standaloneEngineRef = useRef<StandaloneMonitoringEngine | null>(null);

  const showToast = useCallback((title: string, detail: string, tone: 'info' | 'alert' = 'info') => {
    const id = String(Date.now());
    setToast({ id, title, detail, tone });
  }, []);

  const applySnapshot = useCallback(
    (data: MonitoringSnapshot) => {
      if (initialLoadRef.current) {
        data.tickets.forEach((t) => seenTicketIdsRef.current.add(t.id));
        initialLoadRef.current = false;
      } else {
        for (const t of data.tickets) {
          if (!seenTicketIdsRef.current.has(t.id)) {
            seenTicketIdsRef.current.add(t.id);
            if (t.status === 'auto_reported' || t.status === 'pending_repair') {
              showToast(
                `Auto-Lapor CS (${t.receiptNumber}): ${t.userName}`,
                `${t.summary} — Dilaporkan otomatis ke CS sebelum pelanggan melapor (${t.address}).`,
                'alert'
              );
            }
          }
        }
      }

      const selfNode = data.nodes.find((n) => n.isCurrentUserDevice);
      if (selfNode) {
        setSelfNodeId(selfNode.id);
      }

      setSnapshot(data);
    },
    [showToast]
  );

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Connect to real-time SSE telemetry stream or fallback to browser-side engine on static hosting (e.g. GitHub Pages)
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let standaloneTimer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;

    const activateStandaloneMode = () => {
      if (cancelled || standaloneEngineRef.current) return;
      const engine = new StandaloneMonitoringEngine();
      standaloneEngineRef.current = engine;
      setStandaloneMode(true);
      setStreamConnected(true);
      applySnapshot(engine.getSnapshot());
      standaloneTimer = setInterval(() => {
        if (!cancelled && standaloneEngineRef.current) {
          applySnapshot(standaloneEngineRef.current.tick());
        }
      }, 2000);
    };

    let recoveryTimer: ReturnType<typeof setInterval> | null = null;

    const connectServerStream = () => {
      if (cancelled) return;
      eventSource?.close();
      eventSource = new EventSource('/api/stream');
      eventSource.onopen = () => setStreamConnected(true);
      eventSource.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data) as MonitoringSnapshot;
          applySnapshot(data);
        } catch {
          // ignore malformed payload
        }
      };
      eventSource.onerror = () => {
        setStreamConnected(false);
      };
    };

    const connectToExpressBackend = async (): Promise<boolean> => {
      const res = await fetch('/api/state', { cache: 'no-store' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as MonitoringSnapshot;
      if (cancelled) return false;

      if (standaloneTimer) {
        clearInterval(standaloneTimer);
        standaloneTimer = null;
      }
      standaloneEngineRef.current = null;
      setStandaloneMode(false);
      setStreamConnected(true);
      applySnapshot(data);
      connectServerStream();
      fetch('/api/whatsapp/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((gw: WhatsAppGatewayInfo | null) => {
          if (!cancelled && gw) setWaGatewayInfo(gw);
        })
        .catch(() => {});
      return true;
    };

    const initConnection = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (cancelled) return;
        try {
          await connectToExpressBackend();
          return;
        } catch {
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 900));
          }
        }
      }

      if (cancelled) return;
      activateStandaloneMode();
      setWaGatewayInfo({
        provider: 'sandbox',
        configured: false,
        webhookPath: '/api/whatsapp/webhook',
      });

      // Periodically check if backend comes back online after a restart
      recoveryTimer = setInterval(async () => {
        if (cancelled) return;
        try {
          const pingRes = await fetch('/api/ping', { cache: 'no-store' });
          const ct = pingRes.headers.get('content-type') || '';
          if (pingRes.ok && ct.includes('application/json')) {
            if (recoveryTimer) {
              clearInterval(recoveryTimer);
              recoveryTimer = null;
            }
            await connectToExpressBackend().catch(() => {});
          }
        } catch {
          // still offline
        }
      }, 6000);
    };

    void initConnection();

    return () => {
      cancelled = true;
      eventSource?.close();
      if (standaloneTimer) clearInterval(standaloneTimer);
      if (recoveryTimer) clearInterval(recoveryTimer);
    };
  }, [applySnapshot]);

  // Periodically send real client-to-server ping if user registered their device
  useEffect(() => {
    if (!selfNodeId) return;
    const interval = setInterval(async () => {
      const start = performance.now();
      try {
        if (standaloneMode && standaloneEngineRef.current) {
          await fetch('https://1.1.1.1/cdn-cgi/trace', { mode: 'no-cors' }).catch(() => {});
          const rtt = Math.max(8, Math.round(performance.now() - start));
          setMyPingMs(rtt);
          standaloneEngineRef.current.updateClientPing(selfNodeId, rtt);
          return;
        }
        await fetch('/api/ping');
        const rtt = Math.max(1, Math.round(performance.now() - start));
        setMyPingMs(rtt);
        await fetch(`/api/nodes/${selfNodeId}/client-ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pingMs: rtt }),
        });
      } catch {
        // ignore transient ping error
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [selfNodeId, standaloneMode]);

  const handleDetectMyConnection = async () => {
    setProbingSelf(true);
    try {
      const started = performance.now();
      if (standaloneMode) {
        await fetch('https://1.1.1.1/cdn-cgi/trace', { mode: 'no-cors' }).catch(() => {});
      } else {
        await fetch('/api/ping');
      }
      const rtt = Math.max(1, Math.round(performance.now() - started));
      setMyPingMs(rtt);

      let lat: number | undefined;
      let lng: number | undefined;
      if (navigator.geolocation) {
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              lat = Number(pos.coords.latitude.toFixed(4));
              lng = Number(pos.coords.longitude.toFixed(4));
              resolve();
            },
            () => resolve(),
            { timeout: 2500 }
          );
        });
      }

      const payload = {
        name: 'Perangkat Operator (Koneksi Anda)',
        phone: '+62 811-0000-0001',
        address: lat && lng ? `Lokasi Browser Terdeteksi (${lat}, ${lng})` : 'Lokasi Koneksi Operator Saat Ini',
        district: 'Koneksi Langsung',
        city: 'Jakarta Selatan',
        odpCode: 'ODP-LOKAL-01',
        plan: 'Koneksi Aktif Browser',
        baselineMs: rtt,
        thresholdMs: Math.max(80, rtt + 60),
        lat,
        lng,
        isCurrentUserDevice: true,
      };

      if (standaloneMode && standaloneEngineRef.current) {
        const node = standaloneEngineRef.current.addUser(payload);
        applySnapshot(standaloneEngineRef.current.getSnapshot());
        setSelfNodeId(node.id);
        setSelectedNodeId(node.id);
        showToast(
          'Koneksi Perangkat Terdeteksi',
          `Latensi aktual Anda ${rtt} ms. Perangkat kini dipantau secara real-time.`
        );
        return;
      }

      const res = await fetch('/api/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.node?.id) {
        setSelfNodeId(data.node.id);
        setSelectedNodeId(data.node.id);
        showToast(
          'Koneksi Perangkat Terdeteksi',
          `Latensi aktual Anda ${rtt} ms. Perangkat kini dipantau secara real-time di daftar pengguna.`
        );
      }
    } finally {
      setProbingSelf(false);
    }
  };

  const handleAddUser = async (payload: {
    name: string;
    phone: string;
    address: string;
    district: string;
    city: string;
    odpCode: string;
    ipAddress: string;
    plan: string;
    thresholdMs: number;
    lat?: number;
    lng?: number;
  }) => {
    if (standaloneMode && standaloneEngineRef.current) {
      const node = standaloneEngineRef.current.addUser(payload);
      applySnapshot(standaloneEngineRef.current.getSnapshot());
      setSelectedNodeId(node.id);
      showToast(
        'Pengguna Ditambahkan',
        `${node.name} (${node.address}) mulai dipantau oleh sistem.`
      );
      return;
    }

    const res = await fetch('/api/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menambah pengguna.');
    }
    if (data.node?.id) {
      setSelectedNodeId(data.node.id);
      showToast(
        'Pengguna Ditambahkan',
        `${data.node.name} (${data.node.address}) mulai dipantau oleh sistem.`
      );
    }
  };

  const handleTriggerFault = async (nodeId: string, faultMode: FaultMode) => {
    if (standaloneMode && standaloneEngineRef.current) {
      standaloneEngineRef.current.triggerFault(nodeId, faultMode);
      applySnapshot(standaloneEngineRef.current.getSnapshot());
      return;
    }
    await fetch(`/api/nodes/${nodeId}/fault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faultMode }),
    });
  };

  const handleSimulateRandomFault = async () => {
    if (standaloneMode && standaloneEngineRef.current) {
      const chosen = standaloneEngineRef.current.simulateRandomFault();
      if (!chosen) {
        showToast('Simulasi Tidak Tersedia', 'Semua node sedang bermasalah.', 'alert');
        return;
      }
      applySnapshot(standaloneEngineRef.current.getSnapshot());
      setSelectedNodeId(chosen.id);
      return;
    }

    const res = await fetch('/api/simulate-random-fault', { method: 'POST' });
    if (!res.ok) {
      const data = await res.json();
      showToast('Simulasi Tidak Tersedia', data.error || 'Semua node sedang bermasalah.', 'alert');
      return;
    }
    const data = await res.json();
    if (data.node?.id) {
      setSelectedNodeId(data.node.id);
    }
  };

  const handleUpdateAutoConfig = async (patch: Partial<AutoReportConfig>) => {
    if (standaloneMode && standaloneEngineRef.current) {
      standaloneEngineRef.current.updateAutoConfig(patch);
      applySnapshot(standaloneEngineRef.current.getSnapshot());
      return;
    }
    await fetch('/api/auto-report-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  };

  const handleDispatchPending = async (
    ticketId: string,
    technician: string,
    eta: string,
    note: string
  ) => {
    if (standaloneMode && standaloneEngineRef.current) {
      standaloneEngineRef.current.dispatchPending(ticketId, technician, eta, note);
      applySnapshot(standaloneEngineRef.current.getSnapshot());
      showToast(
        'Status Struk Pending Diaktifkan',
        `Tiket ${ticketId} sedang ditangani oleh ${technician} (Estimasi: ${eta}).`
      );
      return;
    }

    await fetch(`/api/tickets/${ticketId}/pending`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ technician, eta, note }),
    });
    showToast(
      'Status Struk Pending Diaktifkan',
      `Tiket ${ticketId} sedang ditangani oleh ${technician} (Estimasi: ${eta}).`
    );
  };

  const handleAddRepairNote = async (ticketId: string, message: string) => {
    if (standaloneMode && standaloneEngineRef.current) {
      standaloneEngineRef.current.addRepairNote(ticketId, message);
      applySnapshot(standaloneEngineRef.current.getSnapshot());
      return;
    }
    await fetch(`/api/tickets/${ticketId}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
  };

  const handleResolveTicket = async (ticketId: string, resolutionNote: string) => {
    if (standaloneMode && standaloneEngineRef.current) {
      standaloneEngineRef.current.resolveTicket(ticketId, resolutionNote);
      applySnapshot(standaloneEngineRef.current.getSnapshot());
      showToast(
        'Struk & Perbaikan Selesai',
        `Tiket ${ticketId} ditutup dan koneksi pelanggan kembali normal.`
      );
      return;
    }

    await fetch(`/api/tickets/${ticketId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolutionNote }),
    });
    showToast(
      'Struk & Perbaikan Selesai',
      `Tiket ${ticketId} ditutup dan koneksi pelanggan kembali normal.`
    );
  };

  const handleSendWhatsApp = useCallback(
    async (payload: { userId: string; message: string }) => {
      if (standaloneMode && standaloneEngineRef.current) {
        standaloneEngineRef.current.sendWhatsAppMessage(payload.userId, payload.message);
        applySnapshot(standaloneEngineRef.current.getSnapshot());
        return;
      }
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengirim pesan WhatsApp.');
      }
    },
    [standaloneMode, applySnapshot]
  );

  const handleMarkWhatsAppRead = useCallback(
    async (userId: string) => {
      if (standaloneMode && standaloneEngineRef.current) {
        standaloneEngineRef.current.markWhatsAppRead(userId);
        applySnapshot(standaloneEngineRef.current.getSnapshot());
        return;
      }
      await fetch('/api/whatsapp/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      }).catch(() => {});
    },
    [standaloneMode, applySnapshot]
  );

  const handleSimulateInboundWhatsApp = useCallback(
    async (userId: string, message?: string) => {
      if (standaloneMode && standaloneEngineRef.current) {
        standaloneEngineRef.current.simulateInboundWhatsApp(userId, message);
        applySnapshot(standaloneEngineRef.current.getSnapshot());
        return;
      }
      const res = await fetch('/api/whatsapp/simulate-inbound', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, message }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mensimulasikan balasan WhatsApp.');
      }
    },
    [standaloneMode, applySnapshot]
  );

  const openTicketsCount = useMemo(
    () =>
      snapshot
        ? snapshot.tickets.filter(
            (t) => t.status === 'auto_reported' || t.status === 'pending_repair'
          ).length
        : 0,
    [snapshot]
  );

  const pendingCount = useMemo(
    () =>
      snapshot
        ? snapshot.tickets.filter((t) => t.status === 'pending_repair').length
        : 0,
    [snapshot]
  );

  const unreadWaCount = useMemo(
    () =>
      snapshot
        ? snapshot.whatsappMessages.filter(
            (m) => m.direction === 'inbound' && !m.readByOperator
          ).length
        : 0,
    [snapshot]
  );

  const activeReceiptTicket = useMemo(
    () =>
      receiptTicketId && snapshot
        ? snapshot.tickets.find((t) => t.id === receiptTicketId) ?? null
        : null,
    [receiptTicketId, snapshot]
  );

  const handleLoginSuccess = useCallback((operatorId: string) => {
    try {
      localStorage.setItem(SESSION_KEY, operatorId);
    } catch {
      // ignore storage failure
    }
    setOperatorSession(operatorId);
  }, []);

  const handleLogout = useCallback(() => {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore storage failure
    }
    setOperatorSession(null);
  }, []);

  if (!operatorSession) {
    return (
      <>
        <LoginLanding onLoginSuccess={handleLoginSuccess} />
        <NocAssistantWidget
          loggedIn={false}
          activeTab={activeTab}
          selectedNodeId={selectedNodeId}
          standaloneMode={standaloneMode}
        />
      </>
    );
  }

  return (
    <div className="relative min-h-screen flex bg-[#05030A] text-slate-100">
      <SpaceBackdrop3D />

      <div className="relative z-10 flex w-full min-h-screen">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          openTicketsCount={openTicketsCount}
          pendingCount={pendingCount}
          unreadWaCount={unreadWaCount}
          streamConnected={streamConnected}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <TopBar
            activeTab={activeTab}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onOpenMenu={() => setMobileMenuOpen(true)}
            onOpenAddUser={() => setAddUserOpen(true)}
            onDetectMyConnection={handleDetectMyConnection}
            probingSelf={probingSelf}
            myPingMs={myPingMs}
            operatorId={operatorSession}
            onLogout={handleLogout}
          />

          {/* Proactive Alert Notification Banner */}
          {toast && (
            <div className="mx-4 sm:mx-6 mt-4 rounded-xl border border-[#32235C] bg-[#0B0718]/95 px-4 py-3 shadow-lg flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                {toast.tone === 'alert' ? (
                  <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
                )}
                <div className="text-xs">
                  <p className="font-semibold text-white">{toast.title}</p>
                  <p className="mt-0.5 text-slate-300">{toast.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 text-slate-400 hover:text-white"
                aria-label="Tutup notifikasi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <main className="flex-1 p-3 sm:p-6 pb-20 lg:pb-6 max-w-[1440px] w-full mx-auto">
            {!snapshot ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-28 rounded-xl border border-[#2E2157] bg-[#0B0718]/90"
                    />
                  ))}
                </div>
                <div className="h-80 rounded-xl border border-[#2E2157] bg-[#0B0718]/90" />
              </div>
            ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewTelemetry
                  nodes={snapshot.nodes}
                  tickets={snapshot.tickets}
                  csLogs={snapshot.csLogs}
                  stats={snapshot.stats}
                  autoReportConfig={snapshot.autoReportConfig}
                  aggregateHistory={snapshot.aggregateHistory}
                  serverTime={snapshot.serverTime}
                  nowMs={nowMs}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  onTriggerFault={handleTriggerFault}
                  onSimulateRandomFault={handleSimulateRandomFault}
                  onUpdateAutoConfig={handleUpdateAutoConfig}
                  onOpenDispatchModal={(ticket) => setDispatchTicket(ticket)}
                  onOpenReceiptModal={(ticket) => setReceiptTicketId(ticket.id)}
                  onOpenReportsTab={() => setActiveTab('reports')}
                  searchQuery={searchQuery}
                />
              )}

              {activeTab === 'locations' && (
                <LocationMapView
                  nodes={snapshot.nodes}
                  tickets={snapshot.tickets}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  onTriggerFault={handleTriggerFault}
                  onOpenDispatchModal={(ticket) => setDispatchTicket(ticket)}
                />
              )}

              {activeTab === 'users' && (
                <UsersDirectoryView
                  nodes={snapshot.nodes}
                  searchQuery={searchQuery}
                  onSelectNodeAndView={(id) => {
                    setSelectedNodeId(id);
                    setActiveTab('overview');
                  }}
                  onTriggerFault={handleTriggerFault}
                  onOpenAddUser={() => setAddUserOpen(true)}
                  onDetectMyConnection={handleDetectMyConnection}
                  probingSelf={probingSelf}
                  myPingMs={myPingMs}
                />
              )}

              {activeTab === 'reports' && (
                <PendingReportsView
                  tickets={snapshot.tickets}
                  nodes={snapshot.nodes}
                  nowMs={nowMs}
                  searchQuery={searchQuery}
                  onOpenDispatchModal={(ticket) => setDispatchTicket(ticket)}
                  onOpenReceiptModal={(ticket) => setReceiptTicketId(ticket.id)}
                  onAddRepairNote={handleAddRepairNote}
                  onResolveTicket={handleResolveTicket}
                />
              )}

              {activeTab === 'whatsapp' && (
                <WhatsAppChatView
                  nodes={snapshot.nodes}
                  tickets={snapshot.tickets}
                  whatsappMessages={snapshot.whatsappMessages}
                  gatewayInfo={waGatewayInfo}
                  selectedNodeId={selectedNodeId}
                  searchQuery={searchQuery}
                  onSelectNode={setSelectedNodeId}
                  onSendWhatsApp={handleSendWhatsApp}
                  onMarkWhatsAppRead={handleMarkWhatsAppRead}
                  onSimulateInboundWhatsApp={handleSimulateInboundWhatsApp}
                  onOpenOverviewNode={(id) => {
                    setSelectedNodeId(id);
                    setActiveTab('overview');
                  }}
                />
              )}
            </>
          )}
        </main>
        </div>
      </div>

      <AddUserModal
        open={addUserOpen}
        onClose={() => setAddUserOpen(false)}
        onSubmit={handleAddUser}
      />

      <DispatchRepairModal
        ticket={dispatchTicket}
        onClose={() => setDispatchTicket(null)}
        onConfirm={handleDispatchPending}
      />

      <ReceiptModal
        ticket={activeReceiptTicket}
        nowMs={nowMs}
        onClose={() => setReceiptTicketId(null)}
      />

      {/* Quick Bottom Navigation for Mobile / Cellular Screens */}
      <nav
        aria-label="Navigasi cepat seluler"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 border-t border-[#2E2157] bg-[#080514]/95 print:hidden"
      >
        {(
          [
            { id: 'overview', label: 'Pantauan', icon: Activity },
            { id: 'locations', label: 'Lokasi', icon: MapPin },
            { id: 'users', label: 'Pengguna', icon: Users },
            { id: 'reports', label: 'Pending', icon: Wrench, count: openTicketsCount },
            { id: 'whatsapp', label: 'Chat WA', icon: MessageCircle, count: unreadWaCount },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center justify-center py-2 px-1 text-[10px] font-medium transition-colors ${
                isActive ? 'text-cyan-300 bg-cyan-500/15' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4" />
                {'count' in item && typeof item.count === 'number' && item.count > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 font-mono text-[9px] font-bold text-rose-400 tabular-nums">
                    {item.count}
                  </span>
                )}
              </div>
              <span className="mt-0.5 truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <NocAssistantWidget
        loggedIn={true}
        activeTab={activeTab}
        selectedNodeId={selectedNodeId}
        standaloneMode={standaloneMode}
      />
    </div>
  );
}
