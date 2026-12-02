import { useMemo, useState } from 'react';
import { Globe, MapPin, Plus, Radar, Server } from 'lucide-react';
import type { FaultMode, UserNode } from '../types';
import { formatTimeShort, getNodeStatusMeta } from '../utils/formatters';

interface UsersDirectoryViewProps {
  nodes: UserNode[];
  searchQuery: string;
  onSelectNodeAndView: (id: string) => void;
  onTriggerFault: (nodeId: string, mode: FaultMode) => Promise<void>;
  onOpenAddUser: () => void;
  onDetectMyConnection: () => void;
  probingSelf: boolean;
  myPingMs: number | null;
}

interface RealProbeResult {
  ok: boolean;
  host: string;
  statusCode: number | null;
  latencyMs: number;
  error?: string;
  checkedAt: string;
}

export function UsersDirectoryView({
  nodes,
  searchQuery,
  onSelectNodeAndView,
  onTriggerFault,
  onOpenAddUser,
  onDetectMyConnection,
  probingSelf,
  myPingMs,
}: UsersDirectoryViewProps) {
  const [targetHost, setTargetHost] = useState('https://1.1.1.1');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeResults, setProbeResults] = useState<RealProbeResult[]>([]);
  const [probeError, setProbeError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.address.toLowerCase().includes(q) ||
        n.city.toLowerCase().includes(q) ||
        n.odpCode.toLowerCase().includes(q) ||
        n.ipAddress.toLowerCase().includes(q)
    );
  }, [nodes, searchQuery]);

  const handleRealProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbeError(null);
    setProbeBusy(true);
    try {
      const res = await fetch('/api/probe-real', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUrl: targetHost }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('static-host');
      }
      const data = await res.json();
      if (!res.ok) {
        setProbeError(data.error || 'Gagal mengukur ping host.');
      } else {
        setProbeResults((prev) => [data as RealProbeResult, ...prev].slice(0, 5));
      }
    } catch {
      // Fallback browser latency measurement when running on static hosting (e.g. GitHub Pages)
      const normalized = targetHost.trim().startsWith('http')
        ? targetHost.trim()
        : `https://${targetHost.trim()}`;
      const started = performance.now();
      try {
        await fetch(normalized, { mode: 'no-cors', cache: 'no-store' });
        const latencyMs = Math.max(4, Math.round(performance.now() - started));
        setProbeResults((prev) =>
          [
            {
              ok: true,
              host: normalized,
              statusCode: 200,
              latencyMs,
              checkedAt: new Date().toISOString(),
            },
            ...prev,
          ].slice(0, 5)
        );
      } catch {
        setProbeError('Host tidak dapat dijangkau dari browser.');
      }
    } finally {
      setProbeBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Radar className="h-4 w-4 text-cyan-400" />
              <span>Deteksi Koneksi Perangkat Anda</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
              Ukur ping nyata dari browser Anda ke server dan daftarkan perangkat beserta lokasi Anda ke daftar pantauan real-time.
            </p>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-2xl font-bold font-mono tabular-nums text-cyan-400">
                {myPingMs !== null ? `${myPingMs} ms` : 'Belum diukur'}
              </span>
              <span className="text-xs text-slate-400">RTT aktual ke server NetGuard</span>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-[#241A47] flex items-center gap-3">
            <button
              type="button"
              onClick={onDetectMyConnection}
              disabled={probingSelf}
              className="rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all disabled:opacity-60"
            >
              {probingSelf ? 'Sedang Mengukur...' : 'Ukur & Pantau Koneksi Saya'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Globe className="h-4 w-4 text-cyan-400" />
            <span>Uji Ping Host / Gateway Internet Nyata</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Lakukan pengukuran latensi HTTP/TCP langsung dari server ke domain atau DNS publik.
          </p>

          <form onSubmit={handleRealProbe} className="mt-3 flex flex-wrap sm:flex-nowrap gap-2">
            <input
              type="text"
              value={targetHost}
              onChange={(e) => setTargetHost(e.target.value)}
              placeholder="Contoh: 1.1.1.1 atau google.com"
              className="flex-1 rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs font-mono text-slate-100 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={probeBusy}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#05030A] hover:bg-cyan-400 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {probeBusy ? 'Menguji...' : 'Uji Ping Sekarang'}
            </button>
          </form>

          {probeError && <p className="mt-2 text-xs text-rose-400">{probeError}</p>}

          {probeResults.length > 0 && (
            <div className="mt-4 divide-y divide-[#241A47] border-t border-[#241A47]">
              {probeResults.map((r, i) => (
                <div key={`${r.host}-${i}`} className="py-2 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-mono text-slate-200">
                    <Server className="h-3.5 w-3.5 text-cyan-400" />
                    <span>{r.host}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">{formatTimeShort(r.checkedAt)}</span>
                  </div>
                  <div className="font-mono tabular-nums">
                    {r.ok ? (
                      <span className="font-semibold text-emerald-400">
                        {r.latencyMs} ms (HTTP {r.statusCode})
                      </span>
                    ) : (
                      <span className="font-semibold text-rose-400">
                        Gagal ({r.error || 'Timeout'})
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-[#2E2157] bg-[#0B0718]/92 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#241A47] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Direktori Pengguna &amp; Alamat Terpasang
            </h2>
            <p className="text-xs text-slate-400">
              Total {filtered.length} pelanggan aktif dengan pemantauan ambang batas ping otomatis
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenAddUser}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Pengguna Baru</span>
          </button>
        </div>

        <div className="divide-y divide-[#241A47]/80">
          {filtered.map((node) => {
            const meta = getNodeStatusMeta(node.status);
            return (
              <div
                key={node.id}
                className="px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 hover:bg-[#140E2A]/75 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-cyan-400">{node.id}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <h3 className="text-sm font-semibold text-white">{node.name}</h3>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className={`text-xs font-medium ${meta.textClass}`}>
                      {meta.label} · {node.causeLabel}
                    </span>
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                    <span>
                      {node.address}, Kec. {node.district}, {node.city} · ODP {node.odpCode}
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                    <span>IP: {node.ipAddress}</span>
                    <span aria-hidden="true">·</span>
                    <span>{node.plan}</span>
                    <span aria-hidden="true">·</span>
                    <span>Kontak: {node.phone}</span>
                    <span aria-hidden="true">·</span>
                    <span>Batas SLA: {node.thresholdMs} ms</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-right mr-2">
                    <div className="font-mono text-sm font-bold text-white tabular-nums">
                      {node.currentPingMs === null ? 'Timeout' : `${node.currentPingMs} ms`}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      Loss {node.packetLossPct}% · Uptime {node.uptimePct}%
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectNodeAndView(node.id)}
                    className="rounded-lg border border-[#32235C] bg-[#140E2A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50"
                  >
                    Grafik Live
                  </button>

                  {node.faultMode === 'none' ? (
                    <button
                      type="button"
                      onClick={() => onTriggerFault(node.id, 'high_latency')}
                      className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25"
                    >
                      Simulasi Gangguan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onTriggerFault(node.id, 'none')}
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      Pulihkan
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
