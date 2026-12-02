import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, MapPin, Phone, WifiOff, Wrench } from 'lucide-react';
import type { FaultMode, IssueTicket, UserNode } from '../types';
import { getNodeStatusMeta, getTicketStatusMeta } from '../utils/formatters';
import { PingWaveform } from './PingWaveform';

interface LocationMapViewProps {
  nodes: UserNode[];
  tickets: IssueTicket[];
  selectedNodeId: string;
  onSelectNode: (id: string) => void;
  onTriggerFault: (nodeId: string, mode: FaultMode) => Promise<void>;
  onOpenDispatchModal: (ticket: IssueTicket) => void;
}

const REGION_ZONES = [
  { name: 'Jakarta Pusat & Selatan', x: 18, y: 20, w: 28, h: 46 },
  { name: 'Bandung & Priangan', x: 43, y: 58, w: 20, h: 30 },
  { name: 'Yogyakarta', x: 57, y: 56, w: 18, h: 26 },
  { name: 'Surabaya & Jawa Timur', x: 70, y: 26, w: 24, h: 40 },
];

export function LocationMapView({
  nodes,
  tickets,
  selectedNodeId,
  onSelectNode,
  onTriggerFault,
  onOpenDispatchModal,
}: LocationMapViewProps) {
  const [cityFilter, setCityFilter] = useState<string>('all');

  const cities = useMemo(() => {
    const unique = Array.from(new Set(nodes.map((n) => n.city)));
    return ['all', ...unique];
  }, [nodes]);

  const filteredNodes = useMemo(
    () => (cityFilter === 'all' ? nodes : nodes.filter((n) => n.city === cityFilter)),
    [nodes, cityFilter]
  );

  const selectedNode = useMemo(
    () => filteredNodes.find((n) => n.id === selectedNodeId) ?? filteredNodes[0] ?? nodes[0],
    [filteredNodes, nodes, selectedNodeId]
  );

  const activeTicketForSelected = useMemo(
    () =>
      tickets.find(
        (t) =>
          t.userId === selectedNode?.id &&
          (t.status === 'auto_reported' || t.status === 'pending_repair')
      ),
    [tickets, selectedNode]
  );

  const renderStatusIcon = (status: UserNode['status']) => {
    switch (status) {
      case 'online':
        return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
      case 'degraded':
        return <AlertTriangle className="h-4 w-4 text-amber-400" />;
      case 'down':
        return <WifiOff className="h-4 w-4 text-red-400" />;
      case 'pending_repair':
        return <Wrench className="h-4 w-4 text-cyan-400" />;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-white">
            Sebaran Lokasi &amp; Alamat Titik Jaringan
          </h2>
          <p className="text-xs text-slate-400">
            Pilih pin lokasi pada peta untuk memeriksa alamat lengkap, ODP, dan status ping secara langsung
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#060312] p-1 border border-[#2E2157]">
          {cities.map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => setCityFilter(city)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                cityFilter === city
                  ? 'bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] text-white font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {city === 'all' ? 'Semua Wilayah' : city}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#241A47]">
            <span className="text-sm font-semibold text-white">
              Peta Topologi Lokasi Pelanggan
            </span>
            <div className="flex items-center gap-4 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Normal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                Ping Tinggi
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Putus
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
                Pending Perbaikan
              </span>
            </div>
          </div>

          <div className="relative mt-4 w-full overflow-hidden rounded-lg border border-[#2E2157] bg-[#060312]">
            <svg viewBox="0 0 100 72" className="w-full h-auto block" role="img" aria-label="Peta sebaran lokasi pelanggan">
              {Array.from({ length: 10 }).map((_, idx) => (
                <line
                  key={`vx-${idx}`}
                  x1={(idx + 1) * 10}
                  y1={0}
                  x2={(idx + 1) * 10}
                  y2={72}
                  stroke="#241A47"
                  strokeWidth="0.2"
                />
              ))}
              {Array.from({ length: 7 }).map((_, idx) => (
                <line
                  key={`hz-${idx}`}
                  x1={0}
                  y1={(idx + 1) * 10}
                  x2={100}
                  y2={(idx + 1) * 10}
                  stroke="#241A47"
                  strokeWidth="0.2"
                />
              ))}

              <polyline
                fill="none"
                stroke="#22D3EE"
                strokeOpacity="0.45"
                strokeWidth="0.6"
                strokeDasharray="1.2 1.2"
                points="29,26 36,42 51,55 65,52 80,35"
              />

              {REGION_ZONES.map((zone) => (
                <g key={zone.name}>
                  <rect
                    x={zone.x}
                    y={zone.y * 0.72}
                    width={zone.w}
                    height={zone.h * 0.72}
                    rx={2}
                    fill="#0B0718"
                    fillOpacity={0.85}
                    stroke="#32235C"
                    strokeWidth="0.3"
                  />
                  <text
                    x={zone.x + 1.5}
                    y={zone.y * 0.72 + 3.2}
                    className="fill-slate-400 font-sans text-[2.2px] font-medium"
                  >
                    {zone.name}
                  </text>
                </g>
              ))}

              {filteredNodes.map((node) => {
                const cx = node.coordinates.mapX;
                const cy = node.coordinates.mapY * 0.72;
                const isSelected = selectedNode?.id === node.id;
                const color = getNodeStatusMeta(node.status).dotColor;

                return (
                  <g
                    key={node.id}
                    onClick={() => onSelectNode(node.id)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={3.8}
                        fill={color}
                        fillOpacity={0.22}
                        stroke={color}
                        strokeWidth={0.45}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 2.1 : 1.7}
                      fill={color}
                      stroke="#020617"
                      strokeWidth={0.5}
                    />
                    <text
                      x={cx}
                      y={cy + 4.4}
                      textAnchor="middle"
                      className={`font-sans text-[2.2px] ${
                        isSelected ? 'fill-white font-bold' : 'fill-slate-300 font-medium'
                      }`}
                    >
                      {node.odpCode}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {filteredNodes.slice(0, 4).map((node) => (
              <button
                key={node.id}
                type="button"
                onClick={() => onSelectNode(node.id)}
                className={`text-left rounded-lg border p-2.5 transition-colors ${
                  selectedNode?.id === node.id
                    ? 'border-cyan-400 bg-cyan-500/15'
                    : 'border-[#2E2157] bg-[#090616]/90 hover:bg-[#140E2A]'
                }`}
              >
                <div className="font-mono text-[11px] text-cyan-400">{node.odpCode}</div>
                <div className="mt-0.5 font-medium text-white truncate">{node.name}</div>
                <div className="mt-0.5 text-[11px] text-slate-400 truncate">{node.city}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 rounded-xl border border-[#2E2157] bg-[#0B0718]/92 p-6 flex flex-col justify-between">
          {selectedNode ? (
            <>
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-[#241A47] pb-4">
                  <div>
                    <div className="text-xs font-mono text-slate-400 tabular-nums">
                      {selectedNode.id} · {selectedNode.odpCode}
                    </div>
                    <h3 className="mt-1 text-lg font-semibold text-white">
                      {selectedNode.name}
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      getNodeStatusMeta(selectedNode.status).textClass
                    }`}
                  >
                    {renderStatusIcon(selectedNode.status)}
                    <span>{getNodeStatusMeta(selectedNode.status).label}</span>
                  </span>
                </div>

                <dl className="mt-4 space-y-2.5 text-xs border-b border-[#241A47] pb-4">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-slate-400">Alamat Lengkap</dt>
                      <dd className="font-medium text-slate-100 mt-0.5">
                        {selectedNode.address}, Kec. {selectedNode.district}, {selectedNode.city}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Phone className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-slate-400">Kontak Pelanggan &amp; Koordinat GPS</dt>
                      <dd className="font-mono text-slate-200 mt-0.5 tabular-nums">
                        {selectedNode.phone} · {selectedNode.coordinates.lat},{' '}
                        {selectedNode.coordinates.lng}
                      </dd>
                    </div>
                  </div>
                </dl>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-slate-300">Latensi Real-Time</span>
                    <span className="font-mono font-semibold text-cyan-400 tabular-nums">
                      {selectedNode.currentPingMs === null
                        ? 'Timeout (100% Loss)'
                        : `${selectedNode.currentPingMs} ms · Loss ${selectedNode.packetLossPct}%`}
                    </span>
                  </div>
                  <PingWaveform
                    samples={selectedNode.pingHistory}
                    thresholdMs={selectedNode.thresholdMs}
                    height={145}
                  />
                </div>

                {activeTicketForSelected && (
                  <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3.5 text-xs">
                    <div className="flex items-center justify-between font-medium text-slate-100">
                      <span className="font-mono text-amber-300">
                        {activeTicketForSelected.receiptNumber}
                      </span>
                      <span className={getTicketStatusMeta(activeTicketForSelected.status).textClass}>
                        {getTicketStatusMeta(activeTicketForSelected.status).label}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-amber-200">
                      {activeTicketForSelected.causeLabel} (Prioritas {activeTicketForSelected.priority})
                    </p>
                    <p className="mt-0.5 text-slate-300">{activeTicketForSelected.causeDetail}</p>
                    {activeTicketForSelected.status === 'auto_reported' && (
                      <button
                        type="button"
                        onClick={() => onOpenDispatchModal(activeTicketForSelected)}
                        className="mt-2.5 rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-3.5 py-1.5 text-xs font-semibold text-white hover:brightness-110"
                      >
                        Tetapkan Teknisi &amp; Tandai Pending
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 border-t border-[#241A47] pt-4 flex flex-wrap gap-2">
                {selectedNode.faultMode === 'none' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onTriggerFault(selectedNode.id, 'high_latency')}
                      className="rounded-lg border border-[#32235C] bg-[#140E2A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50"
                    >
                      Uji Ping Tinggi
                    </button>
                    <button
                      type="button"
                      onClick={() => onTriggerFault(selectedNode.id, 'outage')}
                      className="rounded-lg border border-rose-500/40 bg-rose-950/30 text-rose-300 px-3 py-1.5 text-xs font-medium hover:bg-rose-950/50"
                    >
                      Uji Koneksi Putus
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onTriggerFault(selectedNode.id, 'none')}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Pulihkan Koneksi Lokasi Ini
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-400">Pilih titik lokasi di peta.</p>
          )}
        </div>
      </div>
    </div>
  );
}
