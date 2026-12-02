import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoft = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSoft;
  } catch {
    return true;
  }
}

export function createSpaceRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean,
  alpha = false
): THREE.WebGLRenderer | null {
  try {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);
    return renderer;
  } catch {
    return null;
  }
}

export function setupRoomEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene
): () => void {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment();
  const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
  scene.environment = envRT.texture;
  roomEnv.dispose();
  pmremGenerator.dispose();
  return () => {
    scene.environment = null;
    envRT.dispose();
  };
}

export function createGlowSpriteTexture(
  innerRgba = 'rgba(34, 211, 238, 1)',
  midRgba = 'rgba(217, 70, 239, 0.45)',
  outerRgba = 'rgba(5, 3, 10, 0)'
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.35, midRgba);
    grad.addColorStop(1, outerRgba);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCyberPlanetTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#140928');
    bg.addColorStop(0.5, '#2b093d');
    bg.addColorStop(1, '#091a36');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Latitude / longitude cyber grid
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Glowing internet cluster patches (deterministic seeded distribution)
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 420; i++) {
      const x = rand() * width;
      const y = 26 + rand() * (height - 52);
      const r = 1.2 + rand() * 3.8;
      ctx.fillStyle =
        rand() > 0.45 ? 'rgba(34, 211, 238, 0.72)' : 'rgba(236, 72, 153, 0.78)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface ProceduralRocket {
  group: THREE.Group;
  innerPlume: THREE.Mesh;
  outerPlume: THREE.Mesh;
  thrusterLight: THREE.PointLight;
}

/**
 * Multi-part procedural 3D rocket oriented with nose pointing along -Z (forward into deep space)
 */
export function buildProceduralRocket(): ProceduralRocket {
  const root = new THREE.Group();
  root.name = 'NetGuardRocket';

  // Inner assembly oriented along +Y by default, rotated -PI/2 around X so nose points -Z
  const airframe = new THREE.Group();
  airframe.rotation.x = -Math.PI / 2;
  root.add(airframe);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.28,
    metalness: 0.72,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x16102b,
    roughness: 0.35,
    metalness: 0.85,
  });

  const magentaAlloyMat = new THREE.MeshStandardMaterial({
    color: 0xd946ef,
    emissive: 0x6b21a8,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.75,
  });

  const cyanEmissiveMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.7,
    roughness: 0.15,
    metalness: 0.2,
  });

  // 1. Nose Cone (Lathe profile for sleek spacecraft curvature)
  const nosePts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = Math.pow(1 - t, 0.72) * 0.42;
    const y = t * 1.15;
    nosePts.push(new THREE.Vector2(Math.max(0.004, r), y));
  }
  const noseGeo = new THREE.LatheGeometry(nosePts, 28);
  const noseCone = new THREE.Mesh(noseGeo, magentaAlloyMat);
  noseCone.position.y = 0.85;
  noseCone.name = 'NoseCone';
  airframe.add(noseCone);

  // 2. Nose sensor tip
  const tipGeo = new THREE.SphereGeometry(0.055, 16, 12);
  const tipMesh = new THREE.Mesh(tipGeo, cyanEmissiveMat);
  tipMesh.position.y = 1.98;
  airframe.add(tipMesh);

  // 3. Upper fairing cylinder
  const upperGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.75, 28);
  const upperMesh = new THREE.Mesh(upperGeo, hullMat);
  upperMesh.position.y = 0.48;
  airframe.add(upperMesh);

  // 4. Glowing cyan sensor collar
  const collarGeo = new THREE.TorusGeometry(0.45, 0.032, 12, 32);
  const collarMesh = new THREE.Mesh(collarGeo, cyanEmissiveMat);
  collarMesh.rotation.x = Math.PI / 2;
  collarMesh.position.y = 0.84;
  airframe.add(collarMesh);

  // 5. Main fuselage body
  const bodyGeo = new THREE.CylinderGeometry(0.46, 0.42, 1.35, 28);
  const bodyMesh = new THREE.Mesh(bodyGeo, darkTrimMat);
  bodyMesh.position.y = -0.55;
  airframe.add(bodyMesh);

  // 6. Cockpit viewport dome
  const visorGeo = new THREE.SphereGeometry(0.18, 20, 16);
  const visorMesh = new THREE.Mesh(visorGeo, cyanEmissiveMat);
  visorMesh.scale.set(0.85, 1.25, 0.55);
  visorMesh.position.set(0, 0.36, 0.36);
  airframe.add(visorMesh);

  // 7. 4 Swept Delta Fins (ExtrudeGeometry)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.48, -0.42);
  finShape.lineTo(0.48, -0.82);
  finShape.lineTo(0, -0.62);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  });
  finGeo.translate(0.39, -0.52, -0.0225);

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, i % 2 === 0 ? magentaAlloyMat : hullMat);
    fin.rotation.y = (i * Math.PI) / 2;
    airframe.add(fin);
  }

  // 8. Aft Engine Bell
  const bellGeo = new THREE.CylinderGeometry(0.24, 0.36, 0.38, 24, 1, true);
  const bellMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.3,
    metalness: 0.9,
    side: THREE.DoubleSide,
  });
  const bellMesh = new THREE.Mesh(bellGeo, bellMat);
  bellMesh.position.y = -1.38;
  airframe.add(bellMesh);

  // 9. Inner cyan plasma core
  const innerPlumeGeo = new THREE.ConeGeometry(0.18, 0.95, 20);
  innerPlumeGeo.translate(0, -0.475, 0);
  const innerPlumeMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerPlume = new THREE.Mesh(innerPlumeGeo, innerPlumeMat);
  innerPlume.rotation.x = Math.PI;
  innerPlume.position.y = -1.52;
  airframe.add(innerPlume);

  // 10. Outer magenta thruster plume
  const outerPlumeGeo = new THREE.ConeGeometry(0.32, 1.55, 20);
  outerPlumeGeo.translate(0, -0.775, 0);
  const outerPlumeMat = new THREE.MeshBasicMaterial({
    color: 0xec4899,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerPlume = new THREE.Mesh(outerPlumeGeo, outerPlumeMat);
  outerPlume.rotation.x = Math.PI;
  outerPlume.position.y = -1.52;
  airframe.add(outerPlume);

  const thrusterLight = new THREE.PointLight(0xec4899, 2.2, 8, 2);
  thrusterLight.position.y = -1.75;
  airframe.add(thrusterLight);

  return { group: root, innerPlume, outerPlume, thrusterLight };
}

/**
 * Multi-part procedural 3D NOC Satellite (bus + dish + dual solar wing arrays + cyan beacon)
 */
export function buildProceduralSatellite(accentHex = 0x22d3ee): THREE.Group {
  const sat = new THREE.Group();
  sat.name = 'NocRelaySatellite';

  const busMat = new THREE.MeshStandardMaterial({
    color: 0x1e163b,
    roughness: 0.35,
    metalness: 0.85,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.25,
    metalness: 0.9,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: accentHex,
    emissiveIntensity: 0.32,
    roughness: 0.2,
    metalness: 0.65,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });

  // 1. Central octagonal bus
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.44, 8), busMat);
  sat.add(bus);

  // 2. Thermal gold cap
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.29, 0.1, 8), goldFoilMat);
  cap.position.y = 0.24;
  sat.add(cap);

  // 3. Parabolic antenna dish
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
    busMat
  );
  dish.rotation.x = Math.PI;
  dish.position.y = -0.34;
  sat.add(dish);

  // 4. Dish feed horn beacon
  const horn = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), beaconMat);
  horn.position.y = -0.38;
  sat.add(horn);

  // 5-6. Dual solar wings + struts
  const strutGeo = new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8);
  const strut = new THREE.Mesh(strutGeo, busMat);
  strut.rotation.z = Math.PI / 2;
  sat.add(strut);

  const panelGeo = new THREE.BoxGeometry(0.85, 0.025, 0.36);
  const leftWing = new THREE.Mesh(panelGeo, solarMat);
  leftWing.position.set(-0.74, 0, 0);
  leftWing.rotation.x = 0.35;
  sat.add(leftWing);

  const rightWing = new THREE.Mesh(panelGeo, solarMat);
  rightWing.position.set(0.74, 0, 0);
  rightWing.rotation.x = 0.35;
  sat.add(rightWing);

  // 7. Top telemetry ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 8, 24), beaconMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.32;
  sat.add(ring);

  return sat;
}

/**
 * Multi-part Core NOC Gateway Station hub for 3D Outer-Space Network
 */
export function buildCoreStationHub(): THREE.Group {
  const hub = new THREE.Group();
  hub.name = 'CoreNocGatewayHub';

  const coreMetal = new THREE.MeshStandardMaterial({
    color: 0x1a1335,
    roughness: 0.3,
    metalness: 0.88,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });
  const magentaMat = new THREE.MeshStandardMaterial({
    color: 0xd946ef,
    emissive: 0xd946ef,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });

  // 1. Central icosahedron core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), coreMetal);
  hub.add(core);

  // 2. Inner glowing crystal core
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), cyanMat);
  hub.add(crystal);

  // 3. Equatorial habitat/gateway torus
  const torus = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 14, 48), coreMetal);
  torus.rotation.x = Math.PI / 2;
  hub.add(torus);

  // 4. Outer cyan energy ring
  const cyanRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.025, 10, 48), cyanMat);
  cyanRing.rotation.x = Math.PI / 2;
  hub.add(cyanRing);

  // 5. Tilted magenta orbital ring
  const magentaRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.022, 10, 48), magentaMat);
  magentaRing.rotation.set(0.55, 0.3, 0);
  hub.add(magentaRing);

  // 6. North/South spires
  const spireGeo = new THREE.ConeGeometry(0.14, 0.85, 8);
  const topSpire = new THREE.Mesh(spireGeo, coreMetal);
  topSpire.position.y = 1.05;
  hub.add(topSpire);

  const botSpire = new THREE.Mesh(spireGeo, coreMetal);
  botSpire.rotation.x = Math.PI;
  botSpire.position.y = -1.05;
  hub.add(botSpire);

  return hub;
}

/**
 * Software-GL-safe animation loop scheduler:
 * - Hardware GPU: standard requestAnimationFrame
 * - Software WebGL: gl.fenceSync + poll via afterDraw -> setTimeout 80ms so browser stays responsive
 */
export function scheduleSpaceLoop(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  onFrame: (dt: number, elapsed: number) => boolean | void
): () => void {
  let stopped = false;
  let rafId = 0;
  let timerId = 0;
  const clock = new THREE.Clock();

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      timerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      timerId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (stopped) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
        gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 80);
      } else if (status === gl.WAIT_FAILED) {
        gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 100);
      } else {
        timerId = window.setTimeout(poll, 16);
      }
    };
    timerId = window.setTimeout(poll, 16);
  };

  const tick = () => {
    if (stopped) return;
    const dt = Math.min(clock.getDelta(), 0.1);
    const elapsed = clock.getElapsedTime();
    const shouldContinue = onFrame(dt, elapsed);
    if (shouldContinue === false || stopped) return;

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  if (isSoftwareGl) {
    timerId = window.setTimeout(tick, 16);
  } else {
    rafId = window.requestAnimationFrame(tick);
  }

  return () => {
    stopped = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (timerId) window.clearTimeout(timerId);
  };
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        disposeMaterialTextures(m);
        m.dispose();
      });
    } else if (mat) {
      disposeMaterialTextures(mat);
      mat.dispose();
    }
  });
}

function disposeMaterialTextures(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  std.map?.dispose();
  std.emissiveMap?.dispose();
  std.alphaMap?.dispose();
  std.roughnessMap?.dispose();
  std.metalnessMap?.dispose();
}
