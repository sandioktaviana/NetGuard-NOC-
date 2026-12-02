import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  buildProceduralRocket,
  buildProceduralSatellite,
  createCyberPlanetTexture,
  createGlowSpriteTexture,
  createSpaceRenderer,
  detectSoftwareGl,
  disposeObject3D,
  scheduleSpaceLoop,
  setupRoomEnvironment,
} from './webglHelpers';

interface LoginSpaceSceneProps {
  isLaunching: boolean;
  onLaunchComplete: () => void;
}

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

export function LoginSpaceScene({ isLaunching, onLaunchComplete }: LoginSpaceSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const isLaunchingRef = useRef(isLaunching);
  const launchCompleteRef = useRef(onLaunchComplete);
  const launchStartedAtRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    isLaunchingRef.current = isLaunching;
    if (!isLaunching) {
      launchStartedAtRef.current = null;
      completedRef.current = false;
    }
  }, [isLaunching]);

  useEffect(() => {
    launchCompleteRef.current = onLaunchComplete;
  }, [onLaunchComplete]);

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
    scene.background = new THREE.Color(0x05030a);
    scene.fog = new THREE.FogExp2(0x05030a, 0.018);

    const disposeEnv = setupRoomEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      220
    );
    camera.position.set(0, 0.4, 10.5);

    // Three-point cosmic lighting (cyan hemisphere + magenta key + cool rim)
    const hemiLight = new THREE.HemisphereLight(0x22d3ee, 0x160929, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xec4899, 2.1);
    keyLight.position.set(6, 5, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.85);
    rimLight.position.set(-7, -3, -5);
    scene.add(rimLight);

    // 1. Instanced Starfield + Warp Streaks
    const starCount = isSoftwareGl ? 240 : 620;
    const starGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
    });
    const starInstanced = new THREE.InstancedMesh(starGeo, starMat, starCount);
    starInstanced.frustumCulled = false;

    const starPositions: Array<{ x: number; y: number; z: number; speed: number }> = [];
    const palette = [new THREE.Color(0x22d3ee), new THREE.Color(0xe879f9), new THREE.Color(0xf8fafc)];
    for (let i = 0; i < starCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 2.2 + Math.random() * 24;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius * 0.72;
      const z = -95 + Math.random() * 105;
      starPositions.push({ x, y, z, speed: 0.4 + Math.random() * 1.1 });
      _vec3.set(x, y, z);
      _scale.set(1, 1, 1);
      _mat4.compose(_vec3, _quat, _scale);
      starInstanced.setMatrixAt(i, _mat4);
      starInstanced.setColorAt(i, palette[i % palette.length]);
    }
    starInstanced.instanceMatrix.needsUpdate = true;
    if (starInstanced.instanceColor) starInstanced.instanceColor.needsUpdate = true;
    scene.add(starInstanced);

    // 2. Sweeping Dotted Cyber Wave Mesh (matches reference horizon waves)
    const waveCols = isSoftwareGl ? 36 : 56;
    const waveRows = isSoftwareGl ? 16 : 24;
    const waveCount = waveCols * waveRows;
    const waveGeo = new THREE.BufferGeometry();
    const wavePos = new Float32Array(waveCount * 3);
    const waveColors = new Float32Array(waveCount * 3);
    const cyanColor = new THREE.Color(0x22d3ee);
    const magentaColor = new THREE.Color(0xec4899);

    for (let r = 0; r < waveRows; r++) {
      for (let c = 0; c < waveCols; c++) {
        const idx = r * waveCols + c;
        const u = c / (waveCols - 1);
        const v = r / (waveRows - 1);
        wavePos[idx * 3] = (u - 0.5) * 22;
        wavePos[idx * 3 + 1] = -2.2 + v * 2.4;
        wavePos[idx * 3 + 2] = -6 + v * 7.5;
        const mixed = cyanColor.clone().lerp(magentaColor, v * 0.85 + u * 0.15);
        waveColors[idx * 3] = mixed.r;
        waveColors[idx * 3 + 1] = mixed.g;
        waveColors[idx * 3 + 2] = mixed.b;
      }
    }
    waveGeo.setAttribute('position', new THREE.BufferAttribute(wavePos, 3));
    waveGeo.setAttribute('color', new THREE.BufferAttribute(waveColors, 3));
    const waveMat = new THREE.PointsMaterial({
      size: 0.08,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wavePoints = new THREE.Points(waveGeo, waveMat);
    scene.add(wavePoints);

    // 3. Cyber Planet Globe Cluster on the right side
    const globeCluster = new THREE.Group();
    const isNarrow = container.clientWidth < 900;
    globeCluster.position.set(isNarrow ? 0 : 2.75, isNarrow ? 1.5 : 0.05, -0.4);
    globeCluster.scale.setScalar(isNarrow ? 0.72 : 1);
    scene.add(globeCluster);

    const planetTex = createCyberPlanetTexture();
    const planetMat = new THREE.MeshStandardMaterial({
      map: planetTex,
      emissive: 0x9333ea,
      emissiveMap: planetTex,
      emissiveIntensity: 0.75,
      roughness: 0.35,
      metalness: 0.25,
    });
    const planetSphere = new THREE.Mesh(new THREE.SphereGeometry(2.15, 42, 32), planetMat);
    globeCluster.add(planetSphere);

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });
    const wireSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(2.24, 3), wireMat);
    globeCluster.add(wireSphere);

    const glowTex = createGlowSpriteTexture('rgba(236, 72, 153, 0.75)', 'rgba(34, 211, 238, 0.25)', 'rgba(5, 3, 10, 0)');
    const haloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    haloSprite.scale.set(7.4, 7.4, 1);
    haloSprite.position.z = -0.3;
    globeCluster.add(haloSprite);

    // Equatorial & inclined orbital rings around globe
    const ringCyan = new THREE.Mesh(
      new THREE.TorusGeometry(3.05, 0.025, 10, 72),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 })
    );
    ringCyan.rotation.set(1.18, 0.25, 0.15);
    globeCluster.add(ringCyan);

    const ringMagenta = new THREE.Mesh(
      new THREE.TorusGeometry(3.48, 0.022, 10, 72),
      new THREE.MeshBasicMaterial({ color: 0xec4899, transparent: true, opacity: 0.58 })
    );
    ringMagenta.rotation.set(0.85, -0.45, 0.3);
    globeCluster.add(ringMagenta);

    // Orbiting procedural satellite around globe
    const satellitePivot = new THREE.Group();
    globeCluster.add(satellitePivot);
    const satellite = buildProceduralSatellite(0x22d3ee);
    satellite.scale.setScalar(0.75);
    satellite.position.set(2.95, 0.55, 0.7);
    satellite.rotation.set(0.25, -0.4, 0.35);
    satellitePivot.add(satellite);

    // Floating orbital telemetry medallions
    const medallions: THREE.Group[] = [];
    const medOffsets = [
      { pos: new THREE.Vector3(-2.6, -1.35, 1.45), color: 0xd946ef },
      { pos: new THREE.Vector3(2.35, -1.75, 1.3), color: 0x22d3ee },
      { pos: new THREE.Vector3(2.9, 2.05, -0.4), color: 0xec4899 },
    ];
    medOffsets.forEach((cfg) => {
      const mGroup = new THREE.Group();
      mGroup.position.copy(cfg.pos);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.09, 24),
        new THREE.MeshStandardMaterial({
          color: 0x160e2c,
          emissive: cfg.color,
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.8,
        })
      );
      disc.rotation.x = Math.PI / 2;
      mGroup.add(disc);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.025, 10, 24),
        new THREE.MeshBasicMaterial({ color: cfg.color })
      );
      mGroup.add(rim);
      globeCluster.add(mGroup);
      medallions.push(mGroup);
    });

    // 4. Multi-part Procedural 3D Rocket
    const rocket = buildProceduralRocket();
    rocket.group.scale.setScalar(0.58);
    // Idle pose: diagonal launch posture near center-bottom-right
    rocket.group.position.set(0.15, -1.45, 3.6);
    rocket.group.rotation.set(0.55, -0.42, -0.22);
    scene.add(rocket.group);

    // 5. Hyperspace Warp Tunnel Rings (hidden until launch!)
    const warpTunnel = new THREE.Group();
    warpTunnel.visible = false;
    scene.add(warpTunnel);
    const warpRings: THREE.Mesh[] = [];
    const ringCount = 18;
    for (let i = 0; i < ringCount; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(3.8 + (i % 3) * 0.45, 0.035, 8, 48),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x22d3ee : 0xec4899,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.position.z = -i * 4.5 - 4;
      warpTunnel.add(ring);
      warpRings.push(ring);
    }

    // Mouse parallax target
    let mouseX = 0;
    let mouseY = 0;
    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      mouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      mouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    // ResizeObserver for crisp layout transitions
    const handleResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      const narrow = w < 900;
      globeCluster.position.set(narrow ? 0 : 2.75, narrow ? 1.5 : 0.05, -0.4);
      globeCluster.scale.setScalar(narrow ? 0.72 : 1);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const stopLoop = scheduleSpaceLoop(renderer, isSoftwareGl, (dt, elapsed) => {
      const launching = isLaunchingRef.current;

      if (launching && launchStartedAtRef.current === null) {
        launchStartedAtRef.current = elapsed;
        warpTunnel.visible = true;
      }

      // Animate horizon dotted cyber waves
      const posAttr = waveGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let r = 0; r < waveRows; r++) {
        for (let c = 0; c < waveCols; c++) {
          const idx = r * waveCols + c;
          const x = posAttr.getX(idx);
          const z = posAttr.getZ(idx);
          const y =
            -2.1 +
            Math.sin(x * 0.42 + elapsed * 1.4) * 0.42 +
            Math.cos(z * 0.55 - elapsed * 1.1) * 0.35;
          posAttr.setY(idx, y);
        }
      }
      posAttr.needsUpdate = true;

      // Rotate cyber globe & satellite
      planetSphere.rotation.y += dt * 0.16;
      wireSphere.rotation.y -= dt * 0.1;
      satellitePivot.rotation.y = elapsed * 0.45;
      satellitePivot.rotation.z = Math.sin(elapsed * 0.5) * 0.16;
      medallions.forEach((m, i) => {
        m.rotation.y = elapsed * (0.7 + i * 0.25);
        m.position.y = medOffsets[i].pos.y + Math.sin(elapsed * 1.6 + i * 2.1) * 0.14;
      });

      if (!launching) {
        // Gentle parallax + idle rocket hover
        const damp = 1 - Math.exp(-3.5 * dt);
        camera.position.x += (mouseX * 0.45 - camera.position.x) * damp;
        camera.position.y += (0.4 - mouseY * 0.28 - camera.position.y) * damp;
        camera.lookAt(0.4, 0, 0);

        rocket.group.position.x += (0.15 + mouseX * 0.12 - rocket.group.position.x) * damp;
        rocket.group.position.y = -1.42 + Math.sin(elapsed * 2.1) * 0.08;
        rocket.group.position.z = 3.6;
        rocket.group.rotation.set(
          0.55 + Math.sin(elapsed * 1.3) * 0.04,
          -0.42 + mouseX * 0.08,
          -0.22 + elapsed * 0.08
        );

        const idleFlame = 0.72 + Math.sin(elapsed * 18) * 0.1;
        rocket.innerPlume.scale.set(0.85, idleFlame, 0.85);
        rocket.outerPlume.scale.set(0.85, idleFlame * 1.05, 0.85);
        rocket.thrusterLight.intensity = 1.6 + Math.sin(elapsed * 16) * 0.3;

        // Drift starfield slowly
        for (let i = 0; i < starCount; i++) {
          const sp = starPositions[i];
          sp.z += dt * sp.speed * 1.4;
          if (sp.z > 10) sp.z = -95;
          _vec3.set(sp.x, sp.y, sp.z);
          _scale.set(1, 1, 1);
          _mat4.compose(_vec3, _quat, _scale);
          starInstanced.setMatrixAt(i, _mat4);
        }
        starInstanced.instanceMatrix.needsUpdate = true;
      } else {
        // ROCKET LAUNCH WARP INWARD INTO DEEP SPACE (-Z) -> DASHBOARD
        const duration = reducedMotion ? 0.35 : 1.9;
        const t = Math.min(1, (elapsed - (launchStartedAtRef.current ?? elapsed)) / duration);
        // Smooth cubic ease-in acceleration
        const accel = t * t * (1.2 + 0.8 * t);
        const damp = 1 - Math.exp(-7 * dt);

        // Align rocket straight into deep space (-Z) & accelerate inward
        const targetRocketX = 0;
        const targetRocketY = -0.18 + Math.sin(t * Math.PI) * 0.18;
        const targetRocketZ = 3.6 - accel * 58;

        rocket.group.position.x += (targetRocketX - rocket.group.position.x) * damp;
        rocket.group.position.y += (targetRocketY - rocket.group.position.y) * damp;
        rocket.group.position.z = targetRocketZ;
        rocket.group.rotation.x += (0.04 - rocket.group.rotation.x) * damp;
        rocket.group.rotation.y += (0 - rocket.group.rotation.y) * damp;
        rocket.group.rotation.z += dt * (2.6 + accel * 4.5);

        // Full plasma thruster flare
        const boost = 1.7 + t * 2.4 + Math.sin(elapsed * 42) * 0.25;
        rocket.innerPlume.scale.set(1.25, boost * 1.25, 1.25);
        rocket.outerPlume.scale.set(1.45, boost * 1.55, 1.45);
        rocket.thrusterLight.intensity = 4.5 + t * 5.0;

        // Camera chases behind rocket into hyperspace & widens FOV
        camera.position.x += (0 - camera.position.x) * damp;
        camera.position.y += (0.12 - camera.position.y) * damp;
        camera.position.z = Math.min(10.5, targetRocketZ + 6.4 - t * 1.8);
        camera.fov = 46 + accel * 30;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, targetRocketZ - 12);

        // Globe sweeps outward/past camera as rocket dives into space
        globeCluster.position.z -= dt * 16;
        globeCluster.position.x += dt * 4.2;

        // Hyperspace star-streaks rushing toward camera
        const streakLen = 1 + accel * 38;
        for (let i = 0; i < starCount; i++) {
          const sp = starPositions[i];
          sp.z += dt * (18 + accel * 95) * sp.speed;
          if (sp.z > camera.position.z + 4) {
            sp.z = camera.position.z - 90 - Math.random() * 20;
          }
          _vec3.set(sp.x, sp.y, sp.z);
          _scale.set(1, 1, streakLen);
          _mat4.compose(_vec3, _quat, _scale);
          starInstanced.setMatrixAt(i, _mat4);
        }
        starInstanced.instanceMatrix.needsUpdate = true;

        // Hyperspace tunnel rings rush past
        warpRings.forEach((ring, idx) => {
          ring.position.z += dt * (26 + accel * 75);
          ring.rotation.z += dt * (idx % 2 === 0 ? 1.2 : -1.2);
          if (ring.position.z > camera.position.z + 2) {
            ring.position.z = camera.position.z - ringCount * 4.5;
          }
        });

        if (t >= 1 && !completedRef.current) {
          completedRef.current = true;
          launchCompleteRef.current();
          return false;
        }
      }

      renderer.render(scene, camera);
    });

    return () => {
      stopLoop();
      window.removeEventListener('pointermove', handlePointerMove);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      disposeEnv();
      glowTex.dispose();
      planetTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_40%,rgba(236,72,153,0.22),rgba(34,211,238,0.08)_45%,#05030A_80%)]"
      />
    );
  }

  return <div ref={mountRef} className="absolute inset-0 w-full h-full" aria-hidden="true" />;
}
