import { useState } from 'react';
import type { PingSample } from '../types';
import { formatTimeShort } from '../utils/formatters';

interface PingWaveformProps {
  samples: PingSample[];
  thresholdMs: number;
  height?: number;
}

export function PingWaveform({ samples, thresholdMs, height = 180 }: PingWaveformProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 640;
  const padTop = 18;
  const padBottom = 26;
  const padLeft = 42;
  const padRight = 14;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const numericValues = samples
    .map((s) => s.pingMs)
    .filter((v): v is number => v !== null);
  const maxObserved = Math.max(thresholdMs * 1.25, ...numericValues, 60);
  const yMax = Math.ceil(maxObserved / 20) * 20;

  const getX = (idx: number) => {
    if (samples.length <= 1) return padLeft + plotW;
    return padLeft + (idx / (samples.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    const clamped = Math.min(yMax, Math.max(0, val));
    return padTop + plotH - (clamped / yMax) * plotH;
  };

  const thresholdY = getY(thresholdMs);

  const segments: string[] = [];
  let currentSegment: string[] = [];

  samples.forEach((s, idx) => {
    const x = getX(idx);
    if (s.pingMs !== null) {
      const y = getY(s.pingMs);
      currentSegment.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    } else if (currentSegment.length > 0) {
      segments.push(currentSegment.join(' '));
      currentSegment = [];
    }
  });
  if (currentSegment.length > 0) {
    segments.push(currentSegment.join(' '));
  }

  const yTicks = [0, Math.round(yMax / 2), yMax];
  const hoveredSample = hoveredIdx !== null ? samples[hoveredIdx] : null;

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Grafik latensi ping real-time"
      >
        {yTicks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#241A47"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {tick}ms
              </text>
            </g>
          );
        })}

        <line
          x1={padLeft}
          y1={thresholdY}
          x2={width - padRight}
          y2={thresholdY}
          stroke="#F59E0B"
          strokeWidth="1"
          strokeDasharray="4 4"
        />
        <text
          x={width - padRight}
          y={thresholdY - 5}
          textAnchor="end"
          className="fill-amber-400 font-mono text-[10px]"
        >
          Batas {thresholdMs} ms
        </text>

        {segments.map((points, i) => (
          <polyline
            key={i}
            fill="none"
            stroke="#22D3EE"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points}
          />
        ))}

        {samples.map((s, idx) => {
          const x = getX(idx);
          const isHovered = hoveredIdx === idx;
          if (s.pingMs === null) {
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={padTop}
                  x2={x}
                  y2={padTop + plotH}
                  stroke="#EF4444"
                  strokeWidth={isHovered ? 3 : 2}
                  strokeOpacity={0.75}
                />
                <circle cx={x} cy={padTop + plotH} r={3} fill="#EF4444" />
              </g>
            );
          }
          const y = getY(s.pingMs);
          const overThreshold = s.pingMs > thresholdMs;
          return (
            <circle
              key={idx}
              cx={x}
              cy={y}
              r={isHovered ? 4.5 : overThreshold ? 3 : 2}
              fill={overThreshold ? '#F59E0B' : '#22D3EE'}
              stroke="#0B0718"
              strokeWidth={isHovered ? 1.5 : 0}
            />
          );
        })}

        {samples.map((_, idx) => {
          const x = getX(idx);
          const sliceW = samples.length > 1 ? plotW / (samples.length - 1) : plotW;
          return (
            <rect
              key={`hit-${idx}`}
              x={x - sliceW / 2}
              y={padTop}
              width={sliceW}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          );
        })}

        {samples.length > 0 && (
          <>
            <text
              x={padLeft}
              y={height - 6}
              textAnchor="start"
              className="fill-slate-400 font-mono text-[10px]"
            >
              {formatTimeShort(samples[0].timestamp)}
            </text>
            <text
              x={width - padRight}
              y={height - 6}
              textAnchor="end"
              className="fill-slate-400 font-mono text-[10px]"
            >
              {formatTimeShort(samples[samples.length - 1].timestamp)}
            </text>
          </>
        )}
      </svg>

      {hoveredSample && hoveredIdx !== null && (
        <div className="mt-2 flex items-center justify-between border-t border-[#241A47] pt-2 text-xs text-slate-300 font-mono tabular-nums">
          <span>Waktu: {formatTimeShort(hoveredSample.timestamp)}</span>
          <span>
            Ping:{' '}
            <strong className={hoveredSample.pingMs === null ? 'text-rose-400' : 'text-cyan-400'}>
              {hoveredSample.pingMs === null ? 'Timeout (Putus)' : `${hoveredSample.pingMs} ms`}
            </strong>{' '}
            · Loss: {hoveredSample.lossPct}%
          </span>
        </div>
      )}
    </div>
  );
}

export function MiniSparkline({ samples }: { samples: PingSample[] }) {
  const recent = samples.slice(-14);
  const w = 78;
  const h = 22;
  const vals = recent.map((s) => s.pingMs).filter((v): v is number => v !== null);
  const maxVal = Math.max(100, ...vals);

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden="true">
      {recent.map((s, idx) => {
        const barW = 3.5;
        const x = idx * 5.5;
        if (s.pingMs === null) {
          return <rect key={idx} x={x} y={2} width={barW} height={h - 4} rx={1} fill="#EF4444" opacity={0.9} />;
        }
        const barH = Math.max(3, Math.round((s.pingMs / maxVal) * (h - 4)));
        const y = h - 2 - barH;
        const color = s.pingMs > 100 ? '#F59E0B' : '#22C55E';
        return <rect key={idx} x={x} y={y} width={barW} height={barH} rx={1} fill={color} opacity={0.9} />;
      })}
    </svg>
  );
}

interface AggregatePoint {
  timestamp: string;
  avgPingMs: number;
  onlineCount: number;
  issueCount: number;
}

export function AggregateTimeSeriesChart({ points }: { points: AggregatePoint[] }) {
  const width = 640;
  const height = 140;
  const padTop = 14;
  const padBottom = 22;
  const padLeft = 38;
  const padRight = 12;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxPing = Math.max(80, ...points.map((p) => p.avgPingMs));
  const yMax = Math.ceil(maxPing / 20) * 20;

  const getX = (idx: number) =>
    points.length <= 1 ? padLeft + plotW : padLeft + (idx / (points.length - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (Math.min(yMax, val) / yMax) * plotH;

  const linePoints = points.map((p, idx) => `${getX(idx).toFixed(1)},${getY(p.avgPingMs).toFixed(1)}`).join(' ');
  const areaPoints =
    points.length > 0
      ? `${padLeft},${padTop + plotH} ${linePoints} ${getX(points.length - 1).toFixed(1)},${padTop + plotH}`
      : '';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto rounded-lg border border-slate-800 bg-slate-900 p-1.5"
      role="img"
      aria-label="Grafik rata-rata ping global berdasarkan waktu"
    >
      {[0, Math.round(yMax / 2), yMax].map((tick) => {
        const y = getY(tick);
        return (
          <g key={tick}>
            <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#1E293B" strokeWidth="1" />
            <text x={padLeft - 6} y={y + 3} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
              {tick}ms
            </text>
          </g>
        );
      })}
      {areaPoints && <polygon points={areaPoints} fill="#0EA5E9" fillOpacity={0.22} />}
      {linePoints && (
        <polyline
          fill="none"
          stroke="#38BDF8"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={linePoints}
        />
      )}
      {points.map((p, idx) => (
        <circle
          key={idx}
          cx={getX(idx)}
          cy={getY(p.avgPingMs)}
          r={p.issueCount > 0 ? 2.5 : 1.8}
          fill={p.avgPingMs > 60 ? '#F59E0B' : '#38BDF8'}
        />
      ))}
      {points.length > 0 && (
        <>
          <text x={padLeft} y={height - 5} textAnchor="start" className="fill-slate-400 font-mono text-[10px]">
            {formatTimeShort(points[0].timestamp)}
          </text>
          <text x={width - padRight} y={height - 5} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
            {formatTimeShort(points[points.length - 1].timestamp)}
          </text>
        </>
      )}
    </svg>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function NocDonutChart({
  title,
  centerValue,
  centerLabel,
  segments,
}: {
  title: string;
  centerValue: string | number;
  centerLabel: string;
  segments: DonutSegment[];
}) {
  const total = segments.reduce((acc, s) => acc + s.value, 0) || 1;
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="rounded-xl border border-[#2E2157] bg-[#090616]/90 p-3.5">
      <div className="text-[11px] font-medium text-slate-300 mb-2.5">{title}</div>
      <div className="flex items-center gap-3.5">
        <div className="relative h-20 w-20 shrink-0">
          <svg viewBox="0 0 84 84" className="h-20 w-20 -rotate-90">
            <circle
              cx="42"
              cy="42"
              r={radius}
              fill="transparent"
              stroke="#241A47"
              strokeWidth="10"
            />
            {segments.map((seg) => {
              if (seg.value === 0) return null;
              const segLen = (seg.value / total) * circumference;
              const dashArray = `${segLen} ${circumference - segLen}`;
              const dashOffset = -cumulative;
              cumulative += segLen;
              return (
                <circle
                  key={seg.label}
                  cx="42"
                  cy="42"
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth="10"
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-sm font-bold text-slate-100 tabular-nums">
              {centerValue}
            </span>
            <span className="text-[9px] text-slate-400">{centerLabel}</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-1 text-[11px]">
          {segments.map((seg) => (
            <div key={seg.label} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-slate-300 truncate">
                <span
                  className="h-2 w-2 rounded-sm shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate">{seg.label}</span>
              </span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                {seg.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function NocRegionalBarChart({
  data,
}: {
  data: Array<{ city: string; avgMs: number; issues: number }>;
}) {
  const maxMs = Math.max(60, ...data.map((d) => d.avgMs));

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900 p-3.5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] font-medium text-slate-300">
          Rata-Rata Latensi per Wilayah
        </span>
        <span className="font-mono text-[10px] text-sky-400">ms</span>
      </div>
      <div className="space-y-2.5">
        {data.map((item) => {
          const pct = Math.min(100, Math.max(8, Math.round((item.avgMs / maxMs) * 100)));
          const barColor =
            item.issues > 0 && item.avgMs > 70
              ? 'bg-red-500'
              : item.issues > 0
                ? 'bg-amber-500'
                : 'bg-sky-500';
          return (
            <div key={item.city} className="space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 truncate">{item.city}</span>
                <span className="font-mono font-semibold text-slate-100 tabular-nums">
                  {item.avgMs} ms
                </span>
              </div>
              <div className="h-2 w-full rounded-sm bg-slate-800 overflow-hidden">
                <div
                  className={`h-full ${barColor} transition-all duration-300`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
