// Reuse a single WebGL scene, even when all three previews are on screen.
export function mountPreviews(paused) {
  const stage = document.createElement("div");
  const previews = new Map();
  let art;
  let loading = false;
  let fallback = false;
  let frame = 0;
  let last = 0;

  function showMedia(item, element) {
    element.className = "preview-player";
    element.setAttribute("aria-hidden", "true");
    item.button.append(element);
  }

  function playVideo(item) {
    if (!item.video) {
      const video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.src = item.button.dataset.preview;
      showMedia(item, video);
      item.video = video;
    }
    const { video, button } = item;
    video.play().then(() => {
      if (item.active && !video.paused) button.setAttribute("aria-pressed", "true");
    }).catch(() => {
      if (video.paused) button.setAttribute("aria-pressed", "false");
    });
  }

  function useVideos() {
    fallback = true;
    cancelAnimationFrame(frame);
    art?.dispose();
    for (const item of previews.values()) {
      item.ctx?.canvas.remove();
      item.button.setAttribute("aria-pressed", "false");
      if (item.active) playVideo(item);
    }
  }

  async function prepare() {
    loading = true;
    try {
      const { makeBrain } = await import("./paper-brain.mjs");
      art = await makeBrain(stage, undefined, 384);
      stage.firstElementChild.addEventListener("webglcontextlost", useVideos, { once: true });
      sync();
    } catch (error) {
      console.warn("Using the original paper videos.", error);
      useVideos();
    }
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now - last < 40) return;
    const dt = last ? Math.min(now - last, 100) : 0;
    last = now;
    for (const item of previews.values()) {
      if (!item.active) continue;
      item.position = (item.position + dt / 4000) % 4;
      art.draw(item.id, item.position, item.position * 7);
      if (!item.ctx) {
        const canvas = document.createElement("canvas");
        canvas.width = stage.firstElementChild.width;
        canvas.height = stage.firstElementChild.height;
        item.ctx = canvas.getContext("2d", { alpha: false });
        showMedia(item, canvas);
      }
      const { ctx, button } = item;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      for (const layer of stage.children) ctx.drawImage(layer, 0, 0);
      if (button.getAttribute("aria-pressed") !== "true") button.setAttribute("aria-pressed", "true");
    }
  }

  function sync() {
    let running = false;
    for (const item of previews.values()) {
      const active = item.visible && item.enabled && !document.hidden;
      if (active) running = true;
      if (active === item.active) continue;
      item.active = active;
      if (!active) {
        item.video?.pause();
        item.button.setAttribute("aria-pressed", "false");
      } else if (fallback) {
        playVideo(item);
      }
    }
    if (fallback) return;
    if (!running) {
      cancelAnimationFrame(frame);
      frame = last = 0;
    } else if (!loading) {
      prepare();
    } else if (art && !frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
    for (const entry of entries) previews.get(entry.target).visible = entry.intersectionRatio >= .15;
    sync();
  }, { threshold: .15 }) : null;

  for (const button of document.querySelectorAll(".publication-preview")) {
    const id = button.closest("article").id;
    const item = { id, button, visible: !observer, enabled: !paused, position: 0 };
    previews.set(button, item);
    button.addEventListener("click", () => {
      item.enabled = !item.enabled;
      sync();
    });
    button.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        item.enabled = false;
        sync();
      }
    });
    observer?.observe(button);
  }
  sync();
  return value => {
    if (paused !== value) {
      paused = value;
      for (const item of previews.values()) item.enabled = !paused;
    }
    sync();
  };
}
