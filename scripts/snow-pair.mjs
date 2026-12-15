// Coordinates are in SnowPair's 512 x 976 guide frame. The seated fox uses
// the half-height cells at the right of the same sheet.
const ease = n => {
  const x = Math.min(1, Math.max(0, n));
  return x * x * (3 - 2 * x);
};

function pivot(ctx, x, y, angle) {
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.translate(-x, -y);
}

function drawEyes(ctx, sheet, x, y) {
  // Move the original amber irises underneath the fixed lash line.
  for (const left of [210, 266]) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(left + 12, 191, 14, 13, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(left - 3, 184, 30, 21);
    ctx.clip();
    ctx.fillStyle = "#f9e8d7";
    ctx.fillRect(left - 1, 184, 26, 20);
    ctx.drawImage(sheet, 502 + left, 888, 24, 22, left + x * 5, 182 + y * 3, 24, 22);
    ctx.restore();
  }
}

function drawGuide(ctx, sheet, time, gaze, wave, touch) {
  const lift = ease(wave / 0.42) * ease((2.1 - wave) / 0.46);
  const happy = ease(touch / 0.14) * ease((1.24 - touch) / 0.36);
  const twitch = touch < 1 ? Math.sin(touch * 19) * Math.exp(-touch * 3.6) : 0;
  ctx.save();
  ctx.translate(380, 398);
  ctx.scale(1 - Math.sin(lift * Math.PI) * 0.22, 1);
  ctx.rotate(2.4 * (1 - lift) + lift * 0.16 * Math.sin((wave - 0.42) * 11));
  ctx.drawImage(sheet, 1024, 0, 512, 488, -380, -398, 512, 488);
  ctx.restore();
  ctx.drawImage(sheet, 0, 0, 512, 976, 0, 0, 512, 976);

  ctx.save();
  ctx.translate(gaze.x * 7, gaze.y * 4 + happy * 6);
  pivot(ctx, 249, 237, gaze.x * 0.045 - happy * 0.13 + lift * 0.05);
  for (const side of [-1, 1]) {
    const start = side < 0 ? 0 : 256;
    ctx.save();
    pivot(ctx, 249 + side * 47, 107, side * (happy * 0.19 + twitch * 0.53));
    ctx.drawImage(sheet, 512 + start, 488, 256, 134, start, 0, 256, 134);
    ctx.restore();
  }
  ctx.drawImage(sheet, 512, 0, 512, 320, 0, 0, 512, 320);
  if (happy > 0.18 || lift > 0.83) {
    ctx.drawImage(sheet, 512, 622, 512, 126, 0, 134, 512, 126);
  } else if (time % 4.7 > 4.56) {
    ctx.drawImage(sheet, 512, 748, 512, 124, 0, 138, 512, 124);
  } else {
    drawEyes(ctx, sheet, gaze.x, gaze.y);
  }
  ctx.restore();
}

function drawFox(ctx, sheet, time, touch) {
  const happy = ease(touch / 0.18) * ease((1.65 - touch) / 0.5);
  const hop = touch < 0.64 ? Math.abs(Math.sin(touch * Math.PI / 0.32)) * (1 - touch / 0.64) : 0;
  ctx.save();
  ctx.translate(389, 576 - 58 * hop);
  ctx.scale(0.8, 0.8);
  ctx.save();
  const wag = 0.065 * Math.sin(time * 2.84) + happy * 0.19 * Math.sin(touch * 15);
  ctx.translate(-1 - Math.abs(wag) * 95, 0);
  pivot(ctx, 297, 349, wag);
  ctx.drawImage(sheet, 1024, 488, 512, 488, 0, 0, 512, 488);
  ctx.restore();
  ctx.drawImage(sheet, 1536, 0, 512, 488, 0, 0, 512, 488);
  ctx.translate(0, 3 + happy * 7);
  pivot(ctx, 190, 229, Math.sin(time * 2) * 0.03 - happy * 0.32);
  ctx.drawImage(sheet, 1536, 488, 512, 488, 0, 0, 512, 488);
  ctx.restore();
}

export async function mountPair(pair) {
  const canvas = pair.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const sheet = new Image();
  sheet.src = new URL("../assets/mascot/snow-pair.webp", import.meta.url);
  await sheet.decode();

  const gaze = { x: 0, y: 0 };
  let pointer, visible = false, paused = true;
  let frame, previous, time = 0, nextGreeting = 9;
  let wave = -10, petGuide = -10, petFox = -10;

  function draw() {
    ctx.clearRect(0, 0, 832, 976);
    drawGuide(ctx, sheet, time, gaze, time - wave, time - petGuide);
    drawFox(ctx, sheet, time, time - petFox);
  }

  function greet() {
    if (paused) return;
    wave = time;
    nextGreeting = time + 24;
  }

  function activity(event) {
    nextGreeting = time + 9;
    if (event.type.startsWith("pointer")) {
      pointer = event.pointerType === "touch" ? null : { x: event.clientX, y: event.clientY };
    }
  }
  for (const type of ["pointermove", "pointerdown", "scroll", "wheel", "keydown"]) {
    window.addEventListener(type, activity, { passive: true });
  }
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; });
  window.addEventListener("blur", () => { pointer = null; });

  for (const button of pair.querySelectorAll("button")) {
    const pet = () => {
      if (paused) return;
      if (button.classList.contains("snow-fox")) petFox = time;
      else petGuide = time;
    };
    button.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") pet();
    });
    button.addEventListener("pointerdown", pet);
    button.addEventListener("click", event => { if (event.detail === 0) pet(); });
  }
  document.querySelectorAll(".mascot-sign, .mobile-guide a, .atlas-note a").forEach(link => {
    link.addEventListener("click", greet);
  });

  // Count visible animation time, not wall time: a newly opened Atlas tab
  // must not consume the entire wave while the homepage is hidden.
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const elapsed = now - previous;
    if (elapsed < 1000 / 30 - 1) return;
    previous = now;
    const dt = Math.min(elapsed / 1000, 0.1);
    time += dt;
    if (time >= nextGreeting) greet();
    let x = 0, y = 0;
    if (pointer && time - wave > 2.1) {
      const box = pair.getBoundingClientRect();
      x = pointer.x - box.left - box.width * 0.49;
      y = pointer.y - box.top - box.height * 0.196;
      const distance = Math.hypot(x, y, box.height * 0.24);
      x /= distance;
      y /= distance;
    }
    const follow = 1 - Math.exp(-dt * 14);
    gaze.x += (x - gaze.x) * follow;
    gaze.y += (y - gaze.y) * follow;
    draw();
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (visible && !paused) {
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  new ResizeObserver(() => {
    const scale = Math.min(1, pair.clientHeight * Math.max(2, devicePixelRatio) / 976);
    if (!scale) return;
    canvas.width = Math.round(832 * scale);
    canvas.height = Math.round(976 * scale);
    ctx.setTransform(canvas.width / 832, 0, 0, canvas.height / 976, 0, 0);
    draw();
  }).observe(pair);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(pair);
  return value => {
    paused = value;
    sync();
  };
}
