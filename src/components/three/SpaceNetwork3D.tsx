import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw } from 'lucide-react';
import type { UserNode } from '../../types';
import { getNodeStatusMeta } from '../../utils/formatters';
import {
  buildCoreStationHub,
  buildProceduralSatellite,
  createSpaceRenderer,
  detectSoftwareGl,
  disposeObject3D,
  scheduleSpaceLoop,
  setupRoomEnvironment,
} from './webglHelpers';

interface SpaceNetwork3DProps {
  nodes: UserNode[];
  selectedNodeId: string;
  onSelectNode: (id: string) => void;
}

interface NodeMeshRecord {
  nodeId: string;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  linkLine: THREE.Line;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  status: UserNode['status'];
}

interface HoveredInfo {
  node: UserNode;
  x: number;
  y: number;
}

const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

function statusToHex(status: UserNode['status']): number {
  switch (status) {
    case 'online':
      return 0x22c55e;
    case 'degraded':
      return 0xf59e0b;
    case 'down':
      return 0xef4444;
    case 'pending_repair':
      return 0x22d3ee;
  }
}

export function SpaceNetwork3D({
  nodes,
  selectedNodeId,
  onSelectNode,
}: SpaceNetwork3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [hovered, setHovered] = useState<HoveredInfo | null>(null);
  const [resetCounter, setResetCounter] = useState(0);

  const nodesRef = useRef(nodes);
  const selectedIdRef = useRef(selectedNodeId);
  const onSelectRef = useRef(onSelectNode);
  const recordsRef = useRef<Map<string, NodeMeshRecord>>(new Map());
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    selectedIdRef.current = selectedNodeId;
  }, [selectedNodeId]);

  useEffect(() => {
    onSelectRef.current = onSelectNode;
  }, [onSelectNode]);

  // Trigger camera reset when user clicks Reset button
  useEffect(() => {
    if (resetCounter === 0) return;
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, 7.2, 13.5);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [resetCounter]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? nodes[0],
    [nodes, selectedNodeId]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createSpaceRenderer(container, isSoftwareGl, false);
    if (!renderer) {
      setWebglFailed(true);
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060312);
    scene.fog = new THREE.FogExp2(0x060312, 0.025);

    const disposeEnv = setupRoomEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      120
    );
    camera.position.set(0, 7.2, 13.5);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 6.5;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.82;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.45;
    controlsRef.current = controls;

    // Pause auto-rotate while user interacts
    const onControlStart = () => {
      controls.autoRotate = false;
    };
    controls.addEventListener('start', onControlStart);

    // Three-point space lighting
    scene.add(new THREE.HemisphereLight(0x22d3ee, 0x160929, 0.9));
    const keyLight = new THREE.DirectionalLight(0xec4899, 1.8);
    keyLight.position.set(8, 10, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.5);
    rimLight.position.set(-8, 4, -7);
    scene.add(rimLight);

    // Deep-space star particles inside viewport
    const starCount = isSoftwareGl ? 140 : 300;
    const starGeo = new THREE.SphereGeometry(0.05, 6, 6);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });
    const starField = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const starPalette = [new THREE.Color(0x22d3ee), new THREE.Color(0xd946ef), new THREE.Color(0xe2e8f0)];
    for (let i = 0; i < starCount; i++) {
      _vec3.set((Math.random() - 0.5) * 42, (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 42);
      _scale.setScalar(0.6 + Math.random() * 0.9);
      _mat4.compose(_vec3, _quat, _scale);
      starField.setMatrixAt(i, _mat4);
      starField.setColorAt(i, starPalette[i % starPalette.length]);
    }
    starField.instanceMatrix.needsUpdate = true;
    if (starField.instanceColor) starField.instanceColor.needsUpdate = true;
    scene.add(starField);

    // Orbital reference rings
    const innerOrbit = new THREE.Mesh(
      new THREE.TorusGeometry(4.4, 0.018, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.25 })
    );
    innerOrbit.rotation.x = Math.PI / 2;
    scene.add(innerOrbit);

    const outerOrbit = new THREE.Mesh(
      new THREE.TorusGeometry(7.9, 0.018, 8, 110),
      new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.22 })
    );
    outerOrbit.rotation.x = Math.PI / 2;
    scene.add(outerOrbit);

    // Center Core NOC Gateway Hub
    const coreHub = buildCoreStationHub();
    coreHub.scale.setScalar(0.92);
    scene.add(coreHub);

    // Dynamic topology container
    const networkGroup = new THREE.Group();
    scene.add(networkGroup);

    // Animated Data Packet pulses along fiber routes (InstancedMesh)
    const packetMax = 48;
    const packetGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const packetMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const packetMesh = new THREE.InstancedMesh(packetGeo, packetMat, packetMax);
    packetMesh.frustumCulled = false;
    scene.add(packetMesh);

    const clickableCores: THREE.Object3D[] = [];
    const packetRoutes: Array<{
      from: THREE.Vector3;
      to: THREE.Vector3;
      speed: number;
      offset: number;
      active: boolean;
      color: THREE.Color;
    }> = [];

    const rebuildNetwork = () => {
      // Dispose previous dynamic children safely
      while (networkGroup.children.length > 0) {
        const child = networkGroup.children[0];
        networkGroup.remove(child);
        disposeObject3D(child);
      }
      recordsRef.current.clear();
      clickableCores.length = 0;
      packetRoutes.length = 0;

      const currentNodes = nodesRef.current;
      const cities = Array.from(new Set(currentNodes.map((n) => n.city))).slice(0, 6);
      const cityCount = Math.max(1, cities.length);

      cities.forEach((city, cIdx) => {
        const baseAngle = (cIdx / cityCount) * Math.PI * 2;
        const oltPos = new THREE.Vector3(
          Math.cos(baseAngle) * 4.4,
          Math.sin(cIdx * 1.4) * 0.45,
          Math.sin(baseAngle) * 4.4
        );

        const cityNodes = currentNodes.filter((n) => n.city === city);
        const hasDown = cityNodes.some((n) => n.status === 'down');
        const hasIssue = cityNodes.some((n) => n.status === 'degraded' || n.status === 'pending_repair');
        const trunkColor = hasDown ? 0xef4444 : hasIssue ? 0xf59e0b : 0x22d3ee;

        // Regional OLT Relay Satellite
        const sat = buildProceduralSatellite(trunkColor);
        sat.position.copy(oltPos);
        sat.scale.setScalar(0.75);
        sat.lookAt(0, 0, 0);
        networkGroup.add(sat);

        // Curved Fiber Beam from Core NOC -> Regional OLT
        const midCore = oltPos.clone().multiplyScalar(0.5);
        midCore.y += 1.05;
        const trunkCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), midCore, oltPos);
        const trunkPts = trunkCurve.getPoints(20);
        const trunkLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(trunkPts),
          new THREE.LineBasicMaterial({ color: trunkColor, transparent: true, opacity: 0.72 })
        );
        networkGroup.add(trunkLine);

        packetRoutes.push({
          from: new THREE.Vector3(0, 0, 0),
          to: oltPos.clone(),
          speed: 0.55,
          offset: cIdx * 0.23,
          active: true,
          color: new THREE.Color(trunkColor),
        });

        // Customer / ODP Endpoint Nodes orbiting this OLT
        const countInCity = Math.max(1, cityNodes.length);
        const spreadAngle = (Math.PI * 1.45) / cityCount;

        cityNodes.forEach((node, nIdx) => {
          const offsetRatio = countInCity === 1 ? 0 : (nIdx / (countInCity - 1)) - 0.5;
          const nodeAngle = baseAngle + offsetRatio * spreadAngle;
          const radius = 7.6 + (nIdx % 2) * 1.25;
          const nodePos = new THREE.Vector3(
            Math.cos(nodeAngle) * radius,
            ((nIdx % 3) - 1) * 0.85,
            Math.sin(nodeAngle) * radius
          );

          const colorHex = statusToHex(node.status);
          const isSel = node.id === selectedIdRef.current;

          const nodeGroup = new THREE.Group();
          nodeGroup.position.copy(nodePos);

          const coreSphere = new THREE.Mesh(
            new THREE.SphereGeometry(isSel ? 0.44 : 0.34, 20, 16),
            new THREE.MeshStandardMaterial({
              color: colorHex,
              emissive: colorHex,
              emissiveIntensity: isSel ? 1.55 : 0.95,
              roughness: 0.25,
              metalness: 0.35,
            })
          );
          coreSphere.userData.nodeId = node.id;
          nodeGroup.add(coreSphere);
          clickableCores.push(coreSphere);

          const halo = new THREE.Mesh(
            new THREE.TorusGeometry(isSel ? 0.64 : 0.5, 0.032, 8, 28),
            new THREE.MeshBasicMaterial({
              color: isSel ? 0xffffff : colorHex,
              transparent: true,
              opacity: isSel ? 0.95 : 0.55,
            })
          );
          halo.rotation.x = Math.PI / 2;
          nodeGroup.add(halo);
          networkGroup.add(nodeGroup);

          // Link line OLT -> Customer Node
          const linkLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([oltPos, nodePos]),
            new THREE.LineBasicMaterial({
              color: colorHex,
              transparent: true,
              opacity: node.status === 'down' ? 0.35 : 0.78,
            })
          );
          networkGroup.add(linkLine);

          packetRoutes.push({
            from: oltPos.clone(),
            to: nodePos.clone(),
            speed: node.status === 'degraded' ? 0.28 : 0.65,
            offset: (cIdx * 3 + nIdx) * 0.17,
            active: node.status !== 'down',
            color: new THREE.Color(colorHex),
          });

          recordsRef.current.set(node.id, {
            nodeId: node.id,
            group: nodeGroup,
            coreMesh: coreSphere,
            haloMesh: halo,
            linkLine,
            startPos: oltPos.clone(),
            endPos: nodePos.clone(),
            status: node.status,
          });
        });
      });
    };

    rebuildNetwork();

    // Watch props changes smoothly without recreating WebGL context
    let prevNodeIdsSignature = nodesRef.current.map((n) => n.id).join(',');

    // Pointer hover + click picking (throttled raycast)
    let lastHoverCheck = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 6) return; // Ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickableCores, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.nodeId as string | undefined;
        if (hitId) {
          onSelectRef.current(hitId);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickableCores, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.nodeId as string | undefined;
        const found = hitId ? nodesRef.current.find((n) => n.id === hitId) : undefined;
        if (found) {
          renderer.domElement.style.cursor = 'pointer';
          setHovered({
            node: found,
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
          });
          return;
        }
      }
      renderer.domElement.style.cursor = 'grab';
      setHovered(null);
    };

    const onPointerLeave = () => {
      renderer.domElement.style.cursor = 'grab';
      setHovered(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const handleResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const stopLoop = scheduleSpaceLoop(renderer, isSoftwareGl, (dt, elapsed) => {
      // Check if node set changed (added/removed user)
      const sig = nodesRef.current.map((n) => n.id).join(',');
      if (sig !== prevNodeIdsSignature) {
        prevNodeIdsSignature = sig;
        rebuildNetwork();
      }

      // Sync live status colors + selected highlight
      for (const node of nodesRef.current) {
        const rec = recordsRef.current.get(node.id);
        if (!rec) continue;
        const isSel = node.id === selectedIdRef.current;
        const hex = statusToHex(node.status);
        const coreMat = rec.coreMesh.material as THREE.MeshStandardMaterial;
        coreMat.color.setHex(hex);
        coreMat.emissive.setHex(hex);
        coreMat.emissiveIntensity = isSel ? 1.65 : 0.9;

        const haloMat = rec.haloMesh.material as THREE.MeshBasicMaterial;
        haloMat.color.setHex(isSel ? 0xffffff : hex);
        haloMat.opacity = isSel ? 0.95 : 0.5;
        rec.haloMesh.rotation.z = elapsed * (isSel ? 1.8 : 0.6);

        const targetScale = isSel ? 1.28 : 1.0;
        rec.group.scale.setScalar(targetScale);

        const linkMat = rec.linkLine.material as THREE.LineBasicMaterial;
        linkMat.color.setHex(hex);
        linkMat.opacity = node.status === 'down' ? 0.3 : 0.78;
      }

      // Animate Core Hub & background stars
      coreHub.rotation.y += dt * 0.35;
      starField.rotation.y += dt * 0.02;

      // Animate data packets along fiber beams
      const count = Math.min(packetMax, packetRoutes.length);
      for (let i = 0; i < packetMax; i++) {
        if (i >= count || !packetRoutes[i].active) {
          _vec3.set(0, 0, 0);
          _scale.setScalar(0.0001);
          _mat4.compose(_vec3, _quat, _scale);
          packetMesh.setMatrixAt(i, _mat4);
          continue;
        }
        const route = packetRoutes[i];
        const progress = (elapsed * route.speed + route.offset) % 1;
        _vec3.lerpVectors(route.from, route.to, progress);
        _scale.setScalar(0.85);
        _mat4.compose(_vec3, _quat, _scale);
        packetMesh.setMatrixAt(i, _mat4);
        packetMesh.setColorAt(i, route.color);
      }
      packetMesh.instanceMatrix.needsUpdate = true;
      if (packetMesh.instanceColor) packetMesh.instanceColor.needsUpdate = true;

      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      disposeEnv();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="h-[340px] sm:h-[380px] rounded-xl border border-[#2E2157] bg-[#060312] flex flex-col items-center justify-center p-6 text-center">
        <p className="text-sm font-semibold text-white">Tampilan WebGL 3D Tidak Tersedia</p>
        <p className="mt-1 text-xs text-slate-400">
          Gunakan tombol <span className="text-cyan-400 font-semibold">2D Topologi</span> di kanan atas untuk melihat peta jaringan.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-[340px] sm:h-[380px] w-full rounded-xl border border-[#2E2157] bg-[#060312] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" aria-label="Peta jaringan 3D luar angkasa NetGuard NOC" />

      {/* Crisp solid obsidian HUD overlay (no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1 rounded-lg border border-[#32235C] bg-[#0B0718]/92 px-3 py-2 text-[11px]">
        <div className="font-semibold text-cyan-300 tracking-wide">
          KONSTELASI JARINGAN 3D LUAR ANGKASA
        </div>
        {selectedNode && (
          <div className="text-slate-200 font-mono tabular-nums">
            Fokus: <span className="text-white font-semibold">{selectedNode.name}</span> ·{' '}
            <span className="text-fuchsia-300">{selectedNode.odpCode}</span> ·{' '}
            <span className={getNodeStatusMeta(selectedNode.status).textClass}>
              {selectedNode.currentPingMs === null ? 'LOSS 100%' : `${selectedNode.currentPingMs} ms`}
            </span>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setResetCounter((c) => c + 1)}
        className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-[#32235C] bg-[#0B0718]/92 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-300 transition-colors"
      >
        <RotateCcw className="h-3 w-3 text-cyan-400" />
        <span>Reset Kamera</span>
      </button>

      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-[#2E2157] bg-[#0B0718]/90 px-2.5 py-1 text-[10px] text-slate-300">
        Seret untuk memutar · Gulir untuk zoom · Klik bola node untuk memeriksa tiket & ping
      </div>

      {hovered && (
        <div
          className="pointer-events-none absolute z-20 rounded-lg border border-cyan-400/50 bg-[#0B0718] px-3 py-2 text-[11px] shadow-xl"
          style={{
            left: Math.min(hovered.x + 12, 320),
            top: Math.max(12, hovered.y - 54),
          }}
        >
          <div className="font-semibold text-white">{hovered.node.name}</div>
          <div className="font-mono text-[10px] text-cyan-300 tabular-nums">
            {hovered.node.odpCode} · {hovered.node.city}
          </div>
          <div className={`font-mono text-[10px] font-semibold mt-0.5 ${getNodeStatusMeta(hovered.node.status).textClass}`}>
            {getNodeStatusMeta(hovered.node.status).label} ·{' '}
            {hovered.node.currentPingMs === null ? 'Timeout' : `${hovered.node.currentPingMs} ms`}
          </div>
        </div>
      )}
    </div>
  );
}
