import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  createSpaceRenderer,
  detectSoftwareGl,
  disposeObject3D,
  scheduleSpaceLoop,
} from './webglHelpers';

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

/**
 * Ambient 3D outer-space starfield & internet constellation backdrop rendered behind the NOC Dashboard.
 */
export function SpaceBackdrop3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createSpaceRenderer(container, isSoftwareGl, false);
    if (!renderer) {
      setFallback(true);
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05030a);
    scene.fog = new THREE.FogExp2(0x05030a, 0.024);

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      150
    );
    camera.position.set(0, 0, 18);

    // Instanced deep space stars
    const starCount = isSoftwareGl ? 150 : 340;
    const starGeo = new THREE.SphereGeometry(0.055, 6, 6);
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
    });
    const stars = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const starPalette = [
      new THREE.Color(0x22d3ee),
      new THREE.Color(0xd946ef),
      new THREE.Color(0xc4b5fd),
      new THREE.Color(0xe2e8f0),
    ];

    for (let i = 0; i < starCount; i++) {
      _vec3.set(
        (Math.random() - 0.5) * 48,
        (Math.random() - 0.5) * 32,
        -40 + Math.random() * 44
      );
      _scale.setScalar(0.6 + Math.random() * 1.1);
      _mat4.compose(_vec3, _quat, _scale);
      stars.setMatrixAt(i, _mat4);
      stars.setColorAt(i, starPalette[i % starPalette.length]);
    }
    stars.instanceMatrix.needsUpdate = true;
    if (stars.instanceColor) stars.instanceColor.needsUpdate = true;
    scene.add(stars);

    // Rotating 3D Internet Backbone Mesh Constellation
    const constellationGroup = new THREE.Group();
    scene.add(constellationGroup);

    const nodePts: THREE.Vector3[] = [];
    const anchorCount = isSoftwareGl ? 24 : 38;
    for (let i = 0; i < anchorCount; i++) {
      const theta = (i / anchorCount) * Math.PI * 2;
      const phi = Math.acos(1 - 2 * ((i + 0.5) / anchorCount));
      const r = 10 + (i % 4) * 2.5;
      nodePts.push(
        new THREE.Vector3(
          r * Math.sin(phi) * Math.cos(theta * 2.1),
          r * Math.cos(phi) * 0.7,
          r * Math.sin(phi) * Math.sin(theta * 2.1) - 6
        )
      );
    }

    const linePositions: number[] = [];
    const lineColors: number[] = [];
    const cyan = new THREE.Color(0x22d3ee);
    const magenta = new THREE.Color(0xd946ef);

    for (let i = 0; i < nodePts.length; i++) {
      for (let j = i + 1; j < nodePts.length; j++) {
        if (nodePts[i].distanceTo(nodePts[j]) < 10.5) {
          linePositions.push(
            nodePts[i].x,
            nodePts[i].y,
            nodePts[i].z,
            nodePts[j].x,
            nodePts[j].y,
            nodePts[j].z
          );
          const col = (i + j) % 2 === 0 ? cyan : magenta;
          lineColors.push(col.r, col.g, col.b, col.r, col.g, col.b);
        }
      }
    }

    const meshGeo = new THREE.BufferGeometry();
    meshGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    meshGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
    const meshMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    constellationGroup.add(new THREE.LineSegments(meshGeo, meshMat));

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
      setFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let renderedOnce = false;

    const stopLoop = scheduleSpaceLoop(renderer, isSoftwareGl, (dt) => {
      if (reducedMotion && renderedOnce) return false;
      renderedOnce = true;

      stars.rotation.y += dt * 0.015;
      constellationGroup.rotation.y -= dt * 0.035;
      constellationGroup.rotation.x = Math.sin(performance.now() * 0.00015) * 0.08;
      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 bg-[radial-gradient(ellipse_at_top_right,rgba(34,211,238,0.08),transparent_45%),radial-gradient(ellipse_at_bottom_left,rgba(217,70,239,0.08),transparent_45%),#05030A]"
      />
    );
  }

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0"
    />
  );
}
