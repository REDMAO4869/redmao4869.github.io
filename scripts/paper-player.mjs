import { stories } from "./paper-stories.mjs";

const params = new URLSearchParams(location.search);
const query = params.get("paper");
const id = Object.hasOwn(stories, query) ? query : "brain-dit";
const story = stories[id];
const $ = selector => document.querySelector(selector);
const frame = $("#scene");
const slider = $("input[type=range]");
const play = $("#play");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const seconds = 7;
const count = story.steps.length;
const cover = "assets/publications/" + id + ".png";
const gif = "assets/animations/" + story.gif;

document.documentElement.style.setProperty("--accent",story.accent);
document.title = story.name + " | Junfeng Xia";
$('nav a[href="?paper=' + id + '"]').setAttribute("aria-current","page");
$(".back").href = "./#" + id;
$("h1").textContent = story.name;
$("#venue").textContent = story.venue;
$("#question").textContent = story.question;
$("#note").textContent = story.note;
$("h2").textContent = story.result;
$("#evidence").textContent = story.evidence;
$("#figure img").src = cover;
$("#figure img").alt = story.name + " method diagram";
$("#figure").href = $("#framework").href = cover;
$("#original").href = gif;
for (const key of ["paper","code"]) {
  if (!story[key]) continue;
  $("#" + key).href = story[key];
  $("#" + key).hidden = false;
}

const steps = story.steps.map(([title, , text],i) => {
  const item = document.createElement("li");
  const button = document.createElement("button");
  const number = document.createElement("span");
  const body = document.createElement("p");
  number.textContent = "0" + (i + 1);
  body.textContent = text;
  body.id = "description-" + i;
  button.setAttribute("aria-controls",body.id);
  button.append(number,title);
  button.addEventListener("click", () => go(i));
  item.append(button,body);
  $("#steps").append(item);
  return { button, body };
});

let art;
const start = Number(params.get("step")) - 1;
let position = Number.isInteger(start) && start >= 0 && start < count ? start : 0;
if (reduced.matches) position += .68;
let active = -1;
let playing = !reduced.matches;
let visible = true;
let raf = 0, previous = 0;
let yaw = 0, pitch = 0;
let targetYaw = 0, targetPitch = 0;

function draw() {
  // Keep the last scene on screen at the end of a manual seek.
  const pose = playing ? position : Math.min(position,count - .22);
  const index = Math.floor(pose + .11) % count;
  if (index !== active) {
    active = index;
    steps.forEach(({button,body},i) => {
      body.hidden = i !== active;
      button.setAttribute("aria-expanded",i === active);
    });
    $("#scene-title").textContent = story.steps[active][1];
    $("#step").textContent = "0" + (active + 1) + " / 0" + count;
    frame.setAttribute("aria-label",story.steps[active][0] + ". " + story.steps[active][2]);
    slider.setAttribute("aria-valuetext",story.steps[active][0]);
  }
  slider.value = Math.round(position * 1000);
  slider.style.setProperty("--progress", (100 * position / count) + "%");
  art?.draw(id,pose,pose * seconds,yaw,pitch);
}

function tick(now) {
  const dt = previous ? Math.min(.1,(now - previous) / 1000) : 0;
  previous = now;
  position = (position + dt / seconds) % count;
  const follow = 1 - Math.exp(-5 * dt);
  yaw += (targetYaw - yaw) * follow;
  pitch += (targetPitch - pitch) * follow;
  draw();
  raf = requestAnimationFrame(tick);
}

function update() {
  cancelAnimationFrame(raf);
  previous = 0;
  play.classList.toggle("playing",playing);
  play.title = playing ? "Pause" : "Play";
  play.setAttribute("aria-label",play.title);
  if (art && visible && playing && !document.hidden) raf = requestAnimationFrame(tick);
}

function go(step) {
  position = (step + count) % count + (playing ? 0 : .46);
  draw();
}

play.addEventListener("click", () => {
  playing = !playing;
  update();
});
$("#prev").addEventListener("click", () => go(active - 1));
$("#next").addEventListener("click", () => go(active + 1));
slider.addEventListener("input", () => {
  playing = false;
  update();
  position = slider.valueAsNumber / 1000;
  draw();
});
document.addEventListener("visibilitychange", update);
reduced.addEventListener("change", () => {
  playing = !reduced.matches;
  update();
});
document.addEventListener("keydown", event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.target.matches("input,button,a")) return;
  if (event.key === "ArrowLeft") go(active - 1);
  if (event.key === "ArrowRight") go(active + 1);
  if (event.code === "Space" && !play.hidden) {
    event.preventDefault();
    play.click();
  }
});

frame.addEventListener("pointermove", event => {
  if (reduced.matches || event.pointerType !== "mouse") return;
  const rect = frame.getBoundingClientRect();
  targetYaw = ((event.clientX - rect.left) / rect.width - .5) * .8;
  targetPitch = ((event.clientY - rect.top) / rect.height - .5) * .55;
});
frame.addEventListener("pointerleave", () => { targetYaw = targetPitch = 0; });
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  update();
}).observe(frame);
new ResizeObserver(draw).observe(frame);

function fallback() {
  playing = false;
  update();
  art?.dispose();
  art = null;
  const image = new Image();
  image.alt = story.name + " method diagram";
  image.src = cover;
  frame.replaceChildren(image);
  play.hidden = true;
  slider.hidden = true;
  $(".controls").append($("#original"));
}

draw();
try {
  const { makeBrain } = await import("./paper-brain.mjs");
  art = await makeBrain(frame, id);
  frame.querySelector("canvas").addEventListener("webglcontextlost",fallback,{once:true});
  draw();
  update();
} catch (error) {
  console.warn("Showing the original method diagram.",error);
  fallback();
}
