// tools/ar/entry.js — the AR gallery at /ar/ (phones only).
// Bundled into src/assets/js/ar.bundle.js with "npm run build:ar".
//
// How it works: the back camera fills the screen and a see-through 3D scene
// (three.js) is drawn over it. Your project pictures float in a wide ring all
// around you. The phone's motion sensor turns the 3D camera as you turn, so the
// pictures seem to stay put in your room.
//
//   - Turn around to see more (or swipe, if the phone has no motion sensor).
//   - Swipe sideways to spin the ring. Pinch to pull it closer or push it away.
//   - Tap a picture, or hold the dot in the middle on it, to bring it to you.
//     Then "Open project", or × / tap elsewhere to put it back.
//   - Shake the phone (or press Shuffle) for a new random set.
//
// Things you can change:
const ROWS = [-50, -25, 0, 25, 50]; // the rows, as angles above (+) or below (-) eye level, in degrees. The floor and ceiling stay clear.
const COLUMNS = 16; // how many pictures fit around the middle row (rows higher up or lower down get fewer, as the sphere narrows)
const RADIUS = 4; // how far away they float, in metres
const MIN_RADIUS = 1.8; // pinch limits
const MAX_RADIUS = 7;
const FILL = 0.86; // how much of its space each picture fills (1 = touching its neighbours)
const OPACITY = 0.93; // a touch see-through, so they sit in the room
const SHADOW = 0.5; // how dark the soft shadow behind each picture is (0 = none)
const DWELL_MS = 1400; // how long to hold the dot on a picture to pick it
const FRONT_DIST = 1.2; // how far in front of you a picked picture floats
const DRIFT = 0.012; // the ring slowly turns by itself (radians per second)

import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Group,
  Mesh,
  MeshBasicMaterial,
  Shape,
  ShapeGeometry,
  TextureLoader,
  CanvasTexture,
  PlaneGeometry,
  SRGBColorSpace,
  Raycaster,
  Vector2,
  Vector3,
  Quaternion,
  Euler,
  MathUtils,
} from "three";

const root = document.querySelector("[data-ar]");
if (root) start();

function start() {
  const $ = (s) => root.querySelector(s);
  const video = $("[data-ar-video]");
  const canvas = $("[data-ar-canvas]");
  const intro = $("[data-ar-intro]");
  const ui = $("[data-ar-ui]");
  const reticle = $("[data-ar-reticle]");
  const label = $("[data-ar-label]");
  const hint = $("[data-ar-hint]");
  const panel = $("[data-ar-panel]");
  const panelTitle = $("[data-ar-panel-title]");
  const openLink = $("[data-ar-open]");

  // Computers get a "use your phone" note (add ?force to the address to try it anyway).
  const phone = window.matchMedia("(max-width: 700px), (hover: none) and (pointer: coarse) and (max-width: 950px)").matches;
  if (!phone && !/[?&]force/.test(location.search)) {
    intro.hidden = true;
    $("[data-ar-desktop]").hidden = false;
    return;
  }

  let items = [];
  try {
    items = JSON.parse(document.getElementById("ar-data").textContent);
  } catch (e) {}
  // Pictures only (videos use their still picture, if there is one).
  items = items.map((it) => (it.v ? (it.po ? { ...it, s: it.po } : null) : it)).filter(Boolean);

  /* ---- Picking a random set, every project getting a fair share ---- */
  const pickSet = () => {
    const byProject = new Map();
    items.forEach((it) => {
      if (!byProject.has(it.p)) byProject.set(it.p, []);
      byProject.get(it.p).push(it);
    });
    const piles = [...byProject.values()].map((l) => shuffle(l.slice()));
    shuffle(piles);
    const out = [];
    while (out.length < COUNT && piles.some((l) => l.length)) {
      for (const l of piles) if (l.length && out.length < COUNT) out.push(l.pop());
    }
    // Not enough pictures to fill the ring: repeat them.
    while (out.length && out.length < COUNT) out.push(out[out.length % Math.max(1, items.length)]);
    return shuffle(out);
  };

  /* ---- Three.js ---- */
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(64, 1, 0.05, 50);
  const ring = new Group();
  scene.add(ring);

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  // A rectangle with rounded corners, with the picture stretched across it.
  const rounded = (w, h, r) => {
    const s = new Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    const g = new ShapeGeometry(s, 5);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x) / w, (p.getY(i) - y) / h);
    uv.needsUpdate = true;
    return g;
  };

  const loader = new TextureLoader();
  const textures = new Map();
  const texture = (src, done) => {
    if (textures.has(src)) {
      const t = textures.get(src);
      if (t.image) done(t);
      else t.userData.waiting.push(done);
      return;
    }
    const t = loader.load(src, () => {
      t.userData.waiting.forEach((f) => f(t));
      t.userData.waiting = [];
    });
    t.colorSpace = SRGBColorSpace;
    t.userData.waiting = [done];
    textures.set(src, t);
  };

  // A soft blurred shadow, drawn once and reused behind every picture.
  const shadowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    g.filter = "blur(18px)";
    g.fillStyle = "#000";
    g.beginPath();
    if (g.roundRect) g.roundRect(48, 48, 160, 160, 14);
    else g.rect(48, 48, 160, 160);
    g.fill();
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const shadowGeo = new PlaneGeometry(1, 1);

  // Each picture gets a "slot" on the sphere: a row (angle up or down) and a
  // place around it. Rows away from the middle hold fewer pictures.
  const tiles = [];
  ROWS.forEach((deg, row) => {
    const el = MathUtils.degToRad(deg);
    const cols = Math.max(4, Math.round(COLUMNS * Math.cos(el)));
    const step = (Math.PI * 2) / cols;
    const rowGap = ROWS.length > 1 ? MathUtils.degToRad(Math.abs(ROWS[1] - ROWS[0])) : 0.5;
    const offset = Math.random() * step;
    for (let col = 0; col < cols; col++) {
      const shadow = new Mesh(shadowGeo, new MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0, depthWrite: false }));
      shadow.position.z = -0.03;
      shadow.renderOrder = 0;
      const mesh = new Mesh(rounded(1, 1, 0.04), new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      mesh.renderOrder = 1;
      mesh.add(shadow);
      const tile = {
        angle: offset + col * step + (Math.random() - 0.5) * step * 0.12,
        el: el + (Math.random() - 0.5) * rowGap * 0.1,
        depth: 1 + (Math.random() - 0.5) * 0.08,
        // the space it has, as a share of the radius (so pinching keeps the gaps the same)
        maxH: rowGap * FILL * (0.88 + Math.random() * 0.12),
        maxW: step * Math.cos(el) * FILL,
        bob: Math.random() * Math.PI * 2,
        mesh,
        shadow,
        item: null,
        w: 1,
        h: 1,
        appear: 0,
        target: 0,
        state: "ring",
        hover: 1,
      };
      mesh.userData.tile = tile;
      ring.add(mesh);
      tiles.push(tile);
    }
  });
  const COUNT = tiles.length;

  const setItem = (tile, item) => {
    tile.item = item;
    tile.target = 0;
    texture(item.s, (t) => {
      if (tile.item !== item) return;
      const ratio = item.r || 1.5;
      let h = tile.maxH * RADIUS;
      let w = h * ratio;
      if (w > tile.maxW * RADIUS) {
        w = tile.maxW * RADIUS;
        h = w / ratio;
      }
      tile.w = w;
      tile.h = h;
      tile.mesh.geometry.dispose();
      tile.mesh.geometry = rounded(w, h, Math.min(w, h) * 0.06);
      tile.shadow.scale.set(w * 1.35, h * 1.35, 1);
      tile.shadow.position.y = -h * 0.05;
      tile.mesh.material.map = t;
      tile.mesh.material.needsUpdate = true;
      tile.target = 1;
    });
  };

  const fill = () => pickSet().forEach((it, i) => setItem(tiles[i], it));

  /* ---- Where the ring wants each picture ---- */
  let radius = RADIUS;
  let radiusTarget = RADIUS;
  const tmpV = new Vector3();
  const homePos = (tile, t, out) => {
    const r = radius * tile.depth;
    const el = tile.el + Math.sin(t * 0.6 + tile.bob) * 0.006;
    const flat = Math.cos(el) * r;
    return out.set(Math.sin(tile.angle) * flat, Math.sin(el) * r, -Math.cos(tile.angle) * flat);
  };

  /* ---- Motion sensor -> camera ---- */
  let orient = null; // last reading
  let gyro = false;
  const zee = new Vector3(0, 0, 1);
  const euler = new Euler();
  const q0 = new Quaternion();
  const q1 = new Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // look out the back of the phone, not down at the floor
  const onOrient = (e) => {
    if (e.alpha == null && e.beta == null) return;
    orient = e;
    gyro = true;
  };
  const screenAngle = () => MathUtils.degToRad((screen.orientation && screen.orientation.angle) || window.orientation || 0);

  // Without a sensor: drag to look (yaw / pitch).
  let lookYaw = 0;
  let lookPitch = 0;

  const aimCamera = () => {
    if (gyro && orient) {
      euler.set(MathUtils.degToRad(orient.beta || 0), MathUtils.degToRad(orient.alpha || 0), -MathUtils.degToRad(orient.gamma || 0), "YXZ");
      camera.quaternion.setFromEuler(euler);
      camera.quaternion.multiply(q1);
      camera.quaternion.multiply(q0.setFromAxisAngle(zee, -screenAngle()));
    } else {
      euler.set(lookPitch, lookYaw, 0, "YXZ");
      camera.quaternion.setFromEuler(euler);
    }
  };

  /* ---- Picking a picture ---- */
  const ray = new Raycaster();
  const centre = new Vector2(0, 0);
  let picked = null;
  let hovered = null;
  let hoverSince = 0;
  let dwellDone = null; // don't pick the same one again until the dot leaves it

  const hit = (ndc) => {
    ray.setFromCamera(ndc, camera);
    const meshes = tiles.filter((t) => t.state === "ring" && t.appear > 0.5).map((t) => t.mesh);
    const h = ray.intersectObjects(meshes, false)[0];
    return h ? h.object.userData.tile : null;
  };

  const pick = (tile) => {
    if (picked) putBack();
    picked = tile;
    tile.state = "front";
    scene.attach(tile.mesh); // leaves the spinning ring, floats in front of you
    panelTitle.textContent = tile.item.t || "";
    openLink.href = tile.item.u || "#";
    panel.hidden = false;
    reticle.classList.add("is-off");
    label.classList.remove("is-on");
    if (navigator.vibrate) navigator.vibrate(12);
  };
  const putBack = () => {
    if (!picked) return;
    picked.state = "back";
    dwellDone = picked;
    picked = null;
    panel.hidden = true;
    reticle.classList.remove("is-off");
  };
  $("[data-ar-release]").addEventListener("click", putBack);

  /* ---- Touch: tap, swipe to spin, pinch to pull ---- */
  let spinVel = 0;
  const pointers = new Map();
  let down = null;
  let pinch0 = 0;
  let radius0 = RADIUS;
  canvas.addEventListener("pointerdown", (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now() };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      radius0 = radiusTarget;
      down = null;
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && pinch0) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      radiusTarget = MathUtils.clamp(radius0 * (pinch0 / d), MIN_RADIUS, MAX_RADIUS);
      return;
    }
    if (!down) return;
    const dx = e.clientX - down.lx;
    const dy = e.clientY - down.ly;
    down.lx = e.clientX;
    down.ly = e.clientY;
    const perPx = (camera.fov * Math.PI) / 180 / window.innerHeight;
    if (gyro) {
      ring.rotation.y += dx * perPx;
      spinVel = (dx * perPx) / 0.016;
    } else {
      lookYaw += dx * perPx;
      lookPitch = MathUtils.clamp(lookPitch + dy * perPx, -1.2, 1.2);
    }
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch0 = 0;
    if (!down || e.type === "pointercancel") {
      down = null;
      return;
    }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved < 10 && performance.now() - down.t < 450) {
      const ndc = new Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      const tile = hit(ndc);
      if (tile) pick(tile);
      else putBack();
    }
    down = null;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  /* ---- Shake (or the button) to shuffle ---- */
  let shuffling = 0;
  const reshuffle = () => {
    if (shuffling) return;
    putBack();
    shuffling = performance.now();
    tiles.forEach((t) => (t.target = 0));
    if (navigator.vibrate) navigator.vibrate([10, 40, 10]);
    setTimeout(() => {
      fill();
      shuffling = 0;
    }, 450);
  };
  $("[data-ar-shuffle]").addEventListener("click", reshuffle);
  let peaks = [];
  let lastShake = 0;
  window.addEventListener("devicemotion", (e) => {
    const a = e.acceleration;
    if (!a || a.x == null) return;
    const m = Math.hypot(a.x, a.y, a.z);
    const now = performance.now();
    if (m > 13) peaks.push(now);
    peaks = peaks.filter((t) => now - t < 700);
    if (peaks.length >= 3 && now - lastShake > 1500) {
      lastShake = now;
      peaks = [];
      reshuffle();
    }
  });

  /* ---- Start (needs a tap: the phone asks for camera + motion) ---- */
  let stream = null;
  $("[data-ar-start]").addEventListener("click", () => {
    const asks = [];
    // iPhone: motion needs permission, asked straight from the tap.
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function") {
      asks.push(DeviceOrientationEvent.requestPermission().catch(() => "denied"));
    }
    if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === "function") {
      asks.push(DeviceMotionEvent.requestPermission().catch(() => "denied"));
    }
    window.addEventListener("deviceorientation", onOrient);
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
        .then((s) => {
          stream = s;
          video.srcObject = s;
          return video.play();
        })
        .then(() => video.classList.add("is-on"))
        .catch(() => {}); // no camera: the pictures float on black instead
    }
    Promise.all(asks).finally(() => {
      intro.classList.add("is-gone");
      ui.hidden = false;
      fill();
      setTimeout(() => {
        if (!gyro) hint.textContent = "Swipe to look around · Tap a picture";
      }, 1200);
      setTimeout(() => hint.classList.add("is-gone"), 6000);
      last = performance.now();
      requestAnimationFrame(frame);
    });
  });
  window.addEventListener("pagehide", () => {
    if (stream) stream.getTracks().forEach((t) => t.stop());
  });

  /* ---- Every frame ---- */
  let last = 0;
  const front = new Vector3();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    aimCamera();
    camera.updateMatrixWorld();

    // Spin: swipe momentum, then the slow drift.
    if (!down) {
      ring.rotation.y += spinVel * dt;
      spinVel *= Math.pow(0.04, dt);
    }
    ring.rotation.y += DRIFT * dt;
    radius += (radiusTarget - radius) * Math.min(1, dt * 8);
    ring.updateMatrixWorld();

    // The dot in the middle: hover + hold to pick.
    const h = picked ? null : hit(centre);
    if (h !== hovered) {
      hovered = h;
      hoverSince = now;
      if (h !== dwellDone) dwellDone = null;
      label.textContent = h && h.item ? h.item.t || "" : "";
      label.classList.toggle("is-on", !!h);
    }
    const p = hovered && hovered !== dwellDone ? Math.min(1, (now - hoverSince) / DWELL_MS) : 0;
    reticle.style.setProperty("--p", p.toFixed(3));
    if (p >= 1) pick(hovered);

    for (const tile of tiles) {
      const m = tile.mesh;
      tile.appear += (tile.target - tile.appear) * Math.min(1, dt * (tile.target ? 4 : 9));
      m.material.opacity = tile.appear * (tile.state === "front" ? 1 : OPACITY);
      tile.shadow.material.opacity = tile.appear * SHADOW;
      tile.hover += ((tile === hovered && !picked ? 1.06 : 1) - tile.hover) * Math.min(1, dt * 10);

      if (tile.state === "ring") {
        homePos(tile, t, m.position);
        m.lookAt(0, 0, 0); // face you (works because the ring is centred on you)
        m.scale.setScalar((0.6 + 0.4 * tile.appear) * tile.hover);
      } else if (tile.state === "front") {
        // Float in front of the camera, big enough to see properly.
        front.set(0, 0, -FRONT_DIST).applyQuaternion(camera.quaternion).add(camera.position);
        const viewH = 2 * FRONT_DIST * Math.tan(MathUtils.degToRad(camera.fov / 2));
        const s = Math.min((viewH * 0.55) / tile.h, (viewH * camera.aspect * 0.86) / tile.w);
        const k = Math.min(1, dt * 7);
        m.position.lerp(front, k);
        m.quaternion.slerp(camera.quaternion, k);
        m.scale.setScalar(m.scale.x + (s - m.scale.x) * k);
      } else if (tile.state === "back") {
        // Glide back to its place in the ring, then rejoin it.
        homePos(tile, t, tmpV);
        ring.localToWorld(tmpV);
        const k = Math.min(1, dt * 6);
        m.position.lerp(tmpV, k);
        m.scale.setScalar(m.scale.x + (1 - m.scale.x) * k);
        if (m.position.distanceTo(tmpV) < 0.03) {
          ring.attach(m);
          tile.state = "ring";
        } else {
          m.lookAt(0, 0, 0);
        }
      }
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
