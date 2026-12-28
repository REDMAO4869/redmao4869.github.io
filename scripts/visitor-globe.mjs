const repo = "REDMAO4869/redmao4869.github.io";
const source = `https://raw.githubusercontent.com/${repo}/visitor-stats/visitors.json`;
const backup = `https://api.github.com/repos/${repo}/contents/visitors.json?ref=visitor-stats`;
const atlasUrl = new URL("../assets/visitor-atlas.json", import.meta.url);
const atlasBackup = `https://raw.githubusercontent.com/${repo}/main/assets/visitor-atlas.json`;
const number = new Intl.NumberFormat("en");
const time = new Intl.DateTimeFormat("en", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC"
});
const radius = 0.92;
const rad = Math.PI / 180;

async function getJSON(url, timeout = 12000, headers) {
  const response = await fetch(url, {
    credentials: "omit", referrerPolicy: "no-referrer", headers, signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw new Error("Unavailable: " + response.status);
  return response.json();
}

async function readAtlas(url, delay = 0) {
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));
  const { centers, shapes } = await getJSON(url, 8000);
  if (!Object.keys(shapes).some(code => Array.isArray(centers[code]) && typeof shapes[code] === "string")) {
    throw new Error("Invalid visitor atlas");
  }
  return { centers, shapes };
}

// The globe samples a land mask (alpha = land, red = visited). Paint a
// conventional map instead when this canvas is the non-WebGL fallback.
function paintAtlas(canvas, shapes, rows, flat = false) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (flat) {
    ctx.fillStyle = "#e7f1ff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "#ffffff";
  const land = flat ? "#8aafe9" : "#000";
  const highlight = flat ? "#4254c7" : "#fff";
  const visited = new Set(rows.map(row => row.code));
  for (const [code, path] of Object.entries(shapes)) {
    const shape = new Path2D(path);
    ctx.fillStyle = visited.has(code) ? highlight : land;
    ctx.fill(shape, "evenodd");
    if (flat) ctx.stroke(shape);
  }
  if (!flat) return;
  ctx.strokeStyle = "rgba(66, 101, 172, 0.16)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 1; i < 24; i++) {
    const p = canvas.width * i / 24;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, canvas.height);
    if (i < 12) {
      ctx.moveTo(0, p);
      ctx.lineTo(canvas.width, p);
    }
  }
  ctx.stroke();
}

function makeEarth(THREE, surface) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
  camera.position.z = 3;
  const texture = new THREE.CanvasTexture(surface);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 96, 64),
    new THREE.ShaderMaterial({
      extensions: { derivatives: true },
      uniforms: { atlas: { value: texture } },
      vertexShader: `
        varying vec2 coords;
        varying vec3 n;
        void main() {
          coords = uv;
          n = normalMatrix * normal;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        uniform sampler2D atlas;
        varying vec2 coords;
        varying vec3 n;
        void main() {
          vec3 normal = normalize(n);
          float rim = 1. - max(0., normal.z);
          float light = dot(normal, normalize(vec3(-.45, .65, .83)));
          vec3 ocean = mix(vec3(.99, 1., 1.), vec3(.62, .75, .97),
                           .34 * (1. - light) + .55 * rim * rim);

          // Faint meridians and parallels run underneath the land dots.
          vec2 grid = coords * vec2(18., 9.);
          vec2 lines = abs(fract(grid + .5) - .5) / max(fwidth(grid), vec2(.0001));
          float line = 1. - smoothstep(.0, 1.1, min(lines.x, lines.y));
          ocean -= vec3(.09, .07, .025) * line * (1. - rim);

          // A different number of samples per parallel keeps the spacing
          // even towards the poles. Sample at cell centers so dots turn as
          // part of the sphere instead of sliding over the coast.
          const float rows = 160.;
          float row = floor(coords.y * rows);
          float columns = max(1., floor(2. * rows * sin(3.141593 * (row + .5) / rows) + .5));
          vec2 cells = vec2(columns, rows);
          vec2 stagger = vec2(.5 * mod(row, 2.), 0.);
          vec2 p = coords * cells + stagger;
          vec2 center = (floor(p) + .5 - stagger) / cells;
          vec4 land = texture2D(atlas, center);
          float dist = length(fract(p) - .5);
          float aa = clamp(length(fwidth(coords) * cells) * .34, .02, .36);
          float dots = 1. - smoothstep(.32 - aa, .32 + aa, dist - .065 * land.r);

          float hue = normal.x - .56 * normal.y;
          vec3 ink = mix(vec3(.02, .70, .78), vec3(.10, .36, .88), smoothstep(-1., .13, hue));
          ink = mix(ink, vec3(.47, .27, .81), smoothstep(.04, 1., hue));
          ink *= 1. - land.r * .22;
          vec3 color = mix(ocean, ink, dots * land.a * (1. - .6 * rim * rim));
          gl_FragColor = vec4(mix(color, vec3(.82, .92, 1.), pow(rim, 7.)), 1.);
        }
      `
    })
  );
  scene.add(globe);
  return {
    canvas: renderer.domElement,
    resize(size) {
      const side = Math.round(size * Math.min(window.devicePixelRatio, 2));
      renderer.setSize(side, side, false);
    },
    update() { texture.needsUpdate = true; },
    render(yaw, pitch) {
      globe.rotation.set(pitch, -Math.PI / 2 - yaw, 0);
      renderer.render(scene, camera);
    }
  };
}

async function createAtlas(frame) {
  const surface = document.createElement("canvas");
  surface.width = 2048;
  surface.height = 1024;
  let earth;
  try {
    earth = makeEarth(await import("three"), surface);
  } catch {
    frame.classList.add("flat");
  }
  const canvas = earth?.canvas || surface;
  frame.prepend(canvas);
  const label = frame.querySelector(".visitor-label");
  const paused = () => document.documentElement.classList.contains("ambient-motion-paused");
  let pins = [];
  let current, destination, drag, hovered;
  let yaw = 1.3, pitch = 0.32;
  let width = 0, height = 0;
  let visible = false, frameId = 0, last = 0, restUntil = 0;

  function highlight(pin) {
    if (current === pin) return;
    for (const entry of [current, pin]) {
      if (!entry) continue;
      entry.marker.setAttribute("aria-pressed", String(entry === pin));
      entry.button.setAttribute("aria-pressed", String(entry === pin));
    }
    current = pin;
    label.hidden = !pin;
    if (pin) label.textContent = pin.name + " · " + number.format(pin.count);
  }

  function draw() {
    if (!width || !height) return;
    earth?.render(yaw, pitch);
    let front;
    // Project the same longitude and latitude used by the sphere UVs; reject the far side.
    for (const pin of pins) {
      const d = pin.lon - yaw;
      const z = Math.cos(pin.lat) * Math.cos(d);
      pin.depth = Math.sin(pitch) * Math.sin(pin.lat) + Math.cos(pitch) * z;
      pin.marker.hidden = Boolean(earth && pin.depth < 0.1);
      if (pin.marker.hidden) continue;
      const x = Math.cos(pin.lat) * Math.sin(d);
      const y = Math.cos(pitch) * Math.sin(pin.lat) - Math.sin(pitch) * z;
      pin.x = width * (0.5 + (earth ? x * radius / 2 : pin.lon / (2 * Math.PI)));
      pin.y = height * (0.5 - (earth ? y * radius / 2 : pin.lat / Math.PI));
      pin.marker.style.transform = "translate(" + pin.x + "px," + pin.y + "px)";
      if (!front || pin.depth > front.depth) front = pin;
    }
    if (earth) {
      if (destination && !destination.marker.hidden) highlight(destination);
      else if (!current || current.marker.hidden || (!hovered && !drag && front?.depth > current.depth + 0.12)) highlight(front);
    }
    if (!current) return;
    const w = label.offsetWidth;
    const h = label.offsetHeight;
    const left = Math.min(width - w, Math.max(0, current.x - w / 2));
    // Avoid covering nearby markers when the selected region rotates past them.
    const obstructed = top => pins.some(pin => pin !== current && !pin.marker.hidden &&
      pin.x > left - 9 && pin.x < left + w + 9 && pin.y > top - 9 && pin.y < top + h + 9);
    const below = current.y < h + 21 || (current.y + h + 21 <= height &&
      obstructed(current.y - h - 21) && !obstructed(current.y + 21));
    label.classList.toggle("below", below);
    label.style.setProperty("--tip", (current.x - left) + "px");
    label.style.transform = "translate(" + left + "px," + (current.y + (below ? 21 : -h - 21)) + "px)";
  }

  function animate(now) {
    const dt = Math.min((now - last) / 1000, 0.08);
    if (dt >= 1 / 32) {
      last = now;
      if (destination) {
        const delta = destination.lon - yaw;
        const dx = Math.atan2(Math.sin(delta), Math.cos(delta));
        const dy = destination.lat - pitch;
        const easing = 1 - Math.exp(-dt * 5);
        yaw += dx * easing;
        pitch += dy * easing;
        if (Math.abs(dx) + Math.abs(dy) < 0.005) {
          destination = null;
          restUntil = now + 3500;
        }
        draw();
      } else if (!hovered && !drag && now > restUntil) {
        yaw += dt * 0.115;
        pitch += (0.32 - pitch) * dt * 0.55;
        draw();
      }
    }
    frameId = requestAnimationFrame(animate);
  }

  function motion() {
    cancelAnimationFrame(frameId);
    if (earth && visible && !document.hidden && !paused()) {
      last = performance.now();
      frameId = requestAnimationFrame(animate);
    }
  }

  function focus(pin, instant = false) {
    if (!earth || instant || paused()) {
      destination = null;
      yaw = pin.lon;
      pitch = pin.lat;
      highlight(pin);
      draw();
    } else {
      destination = pin;
    }
  }

  if (earth) {
    canvas.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      destination = hovered = null;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch };
    });
    canvas.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      yaw = drag.yaw - (event.clientX - drag.x) * 3 / width;
      pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + (event.clientY - drag.y) * 3 / height));
      draw();
    });
    canvas.addEventListener("lostpointercapture", () => {
      drag = null;
      restUntil = performance.now() + 2000;
    });
    canvas.addEventListener("webglcontextrestored", draw);
    new MutationObserver(motion).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", motion);
  }

  new ResizeObserver(([{ contentRect }]) => {
    width = contentRect.width;
    height = contentRect.height;
    if (width) earth?.resize(width);
    draw();
  }).observe(frame);

  return {
    setVisible(value) { visible = value; motion(); },
    setRows(rows, { centers, shapes }) {
      const prior = current?.code;
      for (const pin of pins) pin.marker.remove();
      destination = hovered = null;
      highlight(null);
      paintAtlas(surface, shapes, rows, !earth);
      earth?.update();
      pins = [];
      for (const row of rows) {
        if (!centers[row.code]) continue;
        const [lon, lat] = centers[row.code];
        const marker = document.createElement("button");
        marker.type = "button";
        marker.className = "visitor-pin";
        marker.tabIndex = -1;
        marker.setAttribute("aria-label", row.button.getAttribute("aria-label"));
        marker.setAttribute("aria-pressed", "false");
        const pin = { ...row, marker, lon: lon * rad, lat: lat * rad };
        row.button.onclick = () => focus(pin);
        marker.onclick = () => focus(pin);
        marker.onpointerenter = event => {
          if (event.pointerType !== "mouse" || destination) return;
          hovered = pin;
          highlight(pin);
          draw();
        };
        marker.onpointerleave = () => { hovered = null; };
        pins.push(pin);
        frame.append(marker);
      }
      if (!prior && pins.length) focus(pins[0], true);
      else {
        highlight(pins.find(pin => pin.code === prior) || pins[0]);
        draw();
      }
    }
  };
}

export function mount(panel) {
  const frame = panel.querySelector(".visitor-atlas");
  const status = panel.querySelector('[role="status"]');
  const totals = panel.querySelector(".visitor-totals");
  const list = panel.querySelector(".visitor-regions");
  const updated = panel.querySelector("time");
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  let atlas, rows = [], active = false, timer, loading = false, checked = 0;
  let geography, loadingGeography = false;

  function updatePins() {
    if (geography) atlas?.setRows(rows, geography);
  }

  async function loadGeography() {
    if (geography || loadingGeography) return;
    loadingGeography = true;
    try {
      geography = await readAtlas(atlasUrl)
        .catch(() => readAtlas(atlasBackup))
        .catch(() => readAtlas(atlasUrl, 3000));
    } catch (error) {
      console.warn("Visitor atlas unavailable; will retry on refresh or reconnect.", error);
    } finally {
      loadingGeography = false;
    }
    updatePins();
  }

  function show({ updated: stamp, countries }) {
    const date = new Date(stamp);
    if (typeof stamp !== "string" || !Number.isFinite(date.getTime()) || !countries || Array.isArray(countries) || typeof countries !== "object") {
      throw new Error("Invalid visitor snapshot");
    }
    if (updated.dateTime && date < new Date(updated.dateTime)) return;
    const next = Object.entries(countries)
      .filter(([code, count]) => /^[A-Z]{2}$/.test(code) && Number.isSafeInteger(count) && count > 0)
      .sort((a, b) => b[1] - a[1]);
    updated.dateTime = stamp;
    updated.textContent = "Updated " + time.format(date) + " UTC";
    status.hidden = next.length > 0;
    status.textContent = next.length ? "" : "No visitor data yet.";
    if (next.length === rows.length && next.every(([code, n], i) => rows[i].code === code && rows[i].count === n)) return;

    const focused = document.activeElement;
    const total = next.reduce((sum, [, n]) => sum + n, 0);
    totals.hidden = !total;
    const [visitors, regions] = totals.querySelectorAll("dd");
    visitors.textContent = number.format(total);
    regions.textContent = number.format(next.length);
    const items = new DocumentFragment();
    rows = next.map(([code, count]) => {
      const name = names.of(code);
      const li = document.createElement("li");
      const button = rows.find(row => row.code === code)?.button || document.createElement("button");
      const value = document.createElement("strong");
      value.textContent = number.format(count);
      button.type = "button";
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", name + ": " + value.textContent + (count === 1 ? " visitor" : " visitors"));
      button.style.setProperty("--share", count / total * 100 + "%");
      button.replaceChildren(name, value);
      li.append(button);
      items.append(li);
      return { code, count, name, button };
    });
    list.replaceChildren(items);
    if (list.contains(focused)) focused.focus({ preventScroll: true });
    updatePins();
  }

  async function refresh() {
    // Geography can recover even if the visitor counts haven't changed.
    loadGeography();
    if (loading || Date.now() - checked < 30000) return;
    loading = true;
    try {
      const snapshot = await getJSON(source, 5000).catch(() =>
        getJSON(backup, 8000, { Accept: "application/vnd.github.raw+json" })
      );
      show(snapshot);
      checked = Date.now();
    } catch {
      status.hidden = false;
      status.textContent = updated.dateTime ? "Latest update unavailable." : "Visitor data is temporarily unavailable.";
    } finally {
      loading = false;
    }
  }

  // Poll the public snapshot, never the authenticated analytics API.
  function sync() {
    clearInterval(timer);
    const visible = active && !document.hidden;
    atlas?.setVisible(visible);
    if (visible) {
      refresh();
      timer = setInterval(refresh, 5 * 60 * 1000);
    }
  }
  createAtlas(frame).then(result => {
    atlas = result;
    updatePins();
    atlas.setVisible(active && !document.hidden);
  }, error => {
    console.warn("Visitor map rendering unavailable.", error);
    frame.hidden = true;
    panel.querySelector(".visitor-panel").classList.add("list-only");
  });
  refresh();
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("online", sync);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      sync();
    }).observe(panel);
  } else {
    active = true;
    sync();
  }
}
