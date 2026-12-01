import type { UserNode } from '../types';

interface NocTopologyGraphProps {
  nodes: UserNode[];
  selectedNodeId: string;
  onSelectNode: (id: string) => void;
}

export function NocTopologyGraph({
  nodes,
  selectedNodeId,
  onSelectNode,
}: NocTopologyGraphProps) {
  const cities = Array.from(new Set(nodes.map((n) => n.city))).slice(0, 4);

  const getNodeColors = (status: UserNode['status']) => {
    switch (status) {
      case 'online':
        return {
          fill: '#16A34A',
          stroke: '#4ADE80',
          line: '#22C55E',
          text: '#FFFFFF',
        };
      case 'degraded':
        return {
          fill: '#B45309',
          stroke: '#FBBF24',
          line: '#F59E0B',
          text: '#FFFFFF',
        };
      case 'down':
        return {
          fill: '#B91C1C',
          stroke: '#F87171',
          line: '#EF4444',
          text: '#FFFFFF',
        };
      case 'pending_repair':
        return {
          fill: '#1D4ED8',
          stroke: '#60A5FA',
          line: '#38BDF8',
          text: '#FFFFFF',
        };
    }
  };

  // Layout nodes into 4 regional columns connected to Core NOC -> Regional OLT -> User Endpoint
  const viewW = 760;
  const viewH = 310;
  const coreX = viewW / 2;
  const coreY = 30;
  const oltY = 104;

  const colCount = Math.max(1, cities.length);
  const colWidth = viewW / colCount;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="w-full min-w-[620px] h-auto select-none"
        role="img"
        aria-label="Topologi jaringan real-time NOC"
      >
        {/* Subtle technical grid */}
        <defs>
          <pattern id="nocGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="#13223D"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <rect width={viewW} height={viewH} fill="url(#nocGrid)" rx="6" />

        {/* Regional OLTs and Connected User Nodes */}
        {cities.map((city, cIdx) => {
          const oltX = colWidth * cIdx + colWidth / 2;
          const cityNodes = nodes.filter((n) => n.city === city).slice(0, 3);
          const hasOutage = cityNodes.some((n) => n.status === 'down');
          const hasIssue = cityNodes.some(
            (n) => n.status === 'degraded' || n.status === 'pending_repair'
          );
          const trunkColor = hasOutage ? '#EF4444' : hasIssue ? '#F59E0B' : '#38BDF8';

          return (
            <g key={city}>
              {/* Core -> Regional OLT link */}
              <line
                x1={coreX}
                y1={coreY + 14}
                x2={oltX}
                y2={oltY - 14}
                stroke={trunkColor}
                strokeWidth="1.6"
                strokeOpacity="0.75"
              />

              {/* User Nodes in this city */}
              {cityNodes.map((node, nIdx) => {
                const spacing = cityNodes.length > 1 ? 46 : 0;
                const nodeY = 176 + nIdx * spacing;
                const offsetX = nIdx % 2 === 0 ? -24 : 24;
                const nodeX = Math.max(66, Math.min(viewW - 66, oltX + (cityNodes.length > 1 ? offsetX : 0)));
                const colors = getNodeColors(node.status);
                const isSelected = node.id === selectedNodeId;

                return (
                  <g
                    key={node.id}
                    onClick={() => onSelectNode(node.id)}
                    className="cursor-pointer"
                  >
                    <line
                      x1={oltX}
                      y1={oltY + 14}
                      x2={nodeX}
                      y2={nodeY - 14}
                      stroke={colors.line}
                      strokeWidth={isSelected ? '2.2' : '1.3'}
                      strokeDasharray={node.status === 'down' ? '4 3' : undefined}
                      strokeOpacity="0.85"
                    />

                    {/* Node Box */}
                    <rect
                      x={nodeX - 58}
                      y={nodeY - 15}
                      width="116"
                      height="32"
                      rx="4"
                      fill={colors.fill}
                      stroke={isSelected ? '#FFFFFF' : colors.stroke}
                      strokeWidth={isSelected ? '2' : '1'}
                    />
                    <text
                      x={nodeX}
                      y={nodeY - 2}
                      textAnchor="middle"
                      className="fill-white font-sans text-[9.5px] font-semibold"
                    >
                      {node.name.length > 17 ? `${node.name.slice(0, 16)}…` : node.name}
                    </text>
                    <text
                      x={nodeX}
                      y={nodeY + 10}
                      textAnchor="middle"
                      className="fill-white/90 font-mono text-[8.5px]"
                    >
                      {node.odpCode} ·{' '}
                      {node.currentPingMs === null ? 'LOSS 100%' : `${node.currentPingMs}ms`}
                    </text>
                  </g>
                );
              })}

              {/* Regional OLT Hub Box */}
              <rect
                x={oltX - 56}
                y={oltY - 14}
                width="112"
                height="28"
                rx="4"
                fill="#0F2544"
                stroke={trunkColor}
                strokeWidth="1.4"
              />
              <text
                x={oltX}
                y={oltY - 1}
                textAnchor="middle"
                className="fill-sky-100 font-sans text-[9px] font-semibold"
              >
                OLT {city}
              </text>
              <text
                x={oltX}
                y={oltY + 9}
                textAnchor="middle"
                className="fill-sky-300 font-mono text-[8px]"
              >
                {cityNodes.length} titik aktif
              </text>
            </g>
          );
        })}

        {/* Core NOC Gateway */}
        <rect
          x={coreX - 88}
          y={coreY - 16}
          width="176"
          height="32"
          rx="5"
          fill="#0B3B5E"
          stroke="#38BDF8"
          strokeWidth="1.6"
        />
        <text
          x={coreX}
          y={coreY - 2}
          textAnchor="middle"
          className="fill-white font-sans text-[10px] font-bold"
        >
          CORE NOC GATEWAY
        </text>
        <text
          x={coreX}
          y={coreY + 10}
          textAnchor="middle"
          className="fill-sky-200 font-mono text-[8.5px]"
        >
          Pemantauan Real-Time & Auto-CS
        </text>
      </svg>
    </div>
  );
}
