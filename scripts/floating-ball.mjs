export function mountBall(ball) {
  const header = document.querySelector(".topbar");
  const toggle = document.querySelector("#background-motion-toggle");
  const { x: startX, y: startY, width: size } = ball.getBoundingClientRect();
  let x = startX, y = startY;
  let right, top, bottom, gutter, cruise;
  let angle = Math.PI + (Math.random() - .5) * 1.6;
  let speed, turn = 0, nextTurn = 0;
  let drag, frame, lastTime;
  let paused = true, hovering = false;

  function place() {
    x = Math.max(2, Math.min(right, x));
    y = Math.max(top, Math.min(bottom, y));
    ball.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    ball.classList.toggle("over-content", Math.min(x, right - x) > gutter);
  }

  function resize() {
    const width = document.documentElement.clientWidth;
    const control = toggle.getBoundingClientRect();
    right = width - size - 2;
    top = header.getBoundingClientRect().bottom + 4;
    bottom = (control.top > top ? control.top : window.innerHeight) - size - 4;
    gutter = Math.max(12, (width - 1112 - size) / 2);
    cruise = Math.min(65, Math.max(34, width * .046));
    speed = cruise;
    place();
  }

  function drift(time) {
    const dt = Math.max(0, Math.min((time - lastTime) / 1000, .05));
    lastTime = time;
    // Steer gradually so each course is different without sudden jumps.
    nextTurn -= dt;
    if (nextTurn <= 0) {
      turn = (Math.random() - .5) * .8;
      nextTurn = 1.5 + Math.random() * 3;
    }
    angle += turn * dt;
    speed = cruise + (speed - cruise) * Math.exp(-3 * dt);
    x += Math.cos(angle) * speed * dt;
    y += Math.sin(angle) * speed * dt;
    if (x < 2 || x > right) angle = Math.PI - angle;
    if (y < top || y > bottom) angle = -angle;
    place();
    frame = requestAnimationFrame(drift);
  }

  function updateMotion() {
    cancelAnimationFrame(frame);
    if (paused || drag || hovering) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(drift);
  }

  ball.addEventListener("pointerenter", event => {
    hovering = event.pointerType === "mouse";
    updateMotion();
  });
  ball.addEventListener("pointerleave", () => {
    hovering = false;
    updateMotion();
  });
  ball.addEventListener("pointerdown", event => {
    if (drag || event.button !== 0) return;
    ball.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, dx: event.clientX - x, dy: event.clientY - y, time: event.timeStamp };
    speed = 0;
    updateMotion();
  });
  ball.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.dx - x;
    const dy = event.clientY - drag.dy - y;
    if (!dx && !dy) return;
    angle = Math.atan2(dy, dx);
    speed = Math.min(850, Math.hypot(dx, dy) * 1000 / Math.max(8, event.timeStamp - drag.time));
    drag.time = event.timeStamp;
    x += dx;
    y += dy;
    place();
  });

  function release(event) {
    if (drag?.id !== event.pointerId) return;
    // A slow placement or a cancelled touch should not launch the ball.
    if (event.type !== "pointerup" || event.timeStamp - drag.time > 100 || paused) speed = 0;
    drag = null;
    hovering = false;
    updateMotion();
  }
  ball.addEventListener("pointerup", release);
  ball.addEventListener("pointercancel", release);
  ball.addEventListener("lostpointercapture", release);

  resize();
  window.addEventListener("resize", resize, { passive: true });
  new ResizeObserver(resize).observe(header);
  return value => {
    paused = value;
    updateMotion();
  };
}
