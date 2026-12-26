import { lobes } from "./cortical-surface.mjs";

const teal = "#008b80", blue = "#2062c8", purple = "#7547bc", pink = "#c04790";
const tau = 2 * Math.PI;
const clamp = x => Math.min(1, Math.max(0, x));

function dot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, tau);
  ctx.fillStyle = color;
  ctx.fill();
}

function label(ctx, small, x, y, text, color = "#435a73", align = "center") {
  ctx.fillStyle = color;
  ctx.font = "600 " + (small ? 14 : 11) + "px Segoe UI, sans-serif";
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text,x,y);
}

function node(ctx, [x,y], t, color) {
  const a = ctx.globalAlpha;
  ctx.globalAlpha = .16 * a;
  dot(ctx,x,y,5 + 8 * t,color);
  ctx.globalAlpha = a;
  dot(ctx,x,y,5,"#fff");
  dot(ctx,x,y,3.3,color);
}

// Moving packets and their static guide follow the same cubic Bezier.
function link(ctx, [x,y], [u,v], color, phase, bend = 0) {
  const a = ctx.globalAlpha, dx = (u - x) * .44;
  ctx.beginPath();
  ctx.moveTo(x,y);
  ctx.bezierCurveTo(x + dx,y + bend,u - dx,v + bend,u,v);
  ctx.lineWidth = 1;
  ctx.strokeStyle = color;
  ctx.globalAlpha = a * .27;
  ctx.stroke();
  for (let k = 0; k < 9; k++) {
    const t = phase % 1 - .021 * k;
    if (t < 0) break;
    const s = 1 - t;
    const h = t * t * (3 - 2 * t);
    ctx.globalAlpha = a * (1 - k / 9);
    dot(ctx,x + (u - x) * h + 3 * dx * t * s * (s - t),
      y + (v - y) * h + 3 * t * s * bend, 2.3 - .13 * k, color);
  }
  ctx.globalAlpha = a;
}

function cluster(ctx, x, y, time, color, radius = 17) {
  const a = ctx.globalAlpha;
  const sin = Math.sin(time), cos = Math.cos(time);
  for (let j = 1; j <= 106; j++) {
    const u = Math.cos(j * 31) * Math.sin(j * 491);
    const v = Math.sin(j * 89) * Math.cos(j * 2) * .78 + .36 * Math.sin(u * 3 + time);
    const z = Math.cos(j * 73) * Math.sin(j * 37) * .8;
    const light = .56 + .34 * (v * sin + z * cos);
    ctx.globalAlpha = a * light;
    dot(ctx,x + radius * u, y + radius * (v * cos - z * sin), .96 + light, color);
  }
  ctx.globalAlpha = a;
}

function signal(ctx, x, y, w, i, time, level, ink) {
  for (let j = 0; j <= 52; j++) {
    const t = j / 52;
    const p = 10 * t - 2.6 * time + 4 * i;
    const wave = 10 * Math.sin(p) + 6 * Math.sin(2.15 * p + i) + 2 * Math.sin(4.3 * p);
    const noise = 14 * Math.sin(16 * j + time * 4) + 7 * Math.cos(7 * j - time * 5);
    dot(ctx,x + w * t,y + ((1 - .7 * level) * wave + level * noise) * Math.sin(Math.PI * t),1.52,ink);
  }
}

function traces(ctx, {project, time, level, small}) {
  ["Rest","Task","Sleep"].forEach((text,i) => {
    const {site,ink} = lobes[i];
    const y = 37 + i * 69;
    const target = project(site);
    link(ctx,[116,y],target,ink,time * .48 + .32 * i);
    signal(ctx,12,y,104,i,time,level,ink);
    node(ctx,target,(time * .48 + i * .32) % 1,ink);
    label(ctx,small,63,y + 26,text,ink);
  });
  label(ctx,small,84,247,"Noisy input",purple);
  label(ctx,small,397,247,"Clean signal",teal);
  for (let i = 0; i <= 48; i++) dot(ctx,137 + i * 4.3,247,1.32,i < 48 * (1 - level) ? blue : "#c7d4e5");
  node(ctx,[137 + 206.4 * (1 - level),247],.15,blue);
}

function layers(ctx, {project, time, level, small}) {
  ["Early layer","Middle layer","Late layer"].forEach((name,i) => {
    const y = 37 + i * 81;
    const color = [teal,blue,purple][i];
    const source = project(lobes[i + 1].site);
    link(ctx,source,[325,y],color,time * .58 + i * .27);
    node(ctx,source,(time * .58 + i * .27) % 1,color);
    for (let j = 0; j < 25; j++) {
      for (let k = -3; k <= 3; k++) {
        const amplitude = Math.sin((.61 - i * .17) * j - time * 2 + k * .34 + i);
        const noise = level * 8 * Math.cos(74 * j + 13 * k + time * 2);
        dot(ctx,333 + j * 4.85 + k * 1.7,y + 3.2 * k - 6 * amplitude + noise,1.53,color);
      }
    }
    label(ctx,small,390,y+33,name,color);
  });
  signal(ctx,62,218,164,2,time,level,teal);
  label(ctx,small,144,248,"Denoising with metadata",teal);
}

function featureGrid(ctx, {project,time,level,small}, pooled) {
  const active = Math.round((1 - level) * 2);
  const alpha = ctx.globalAlpha;
  const colors = [teal,blue,purple];
  const gridX = col => pooled ? 187 + col * 46 : 312 + col * 64;
  const gridY = row => pooled ? 88 + row * 45 : 78 + row * 63;
  if (pooled) {
    label(ctx,small,233,48,"Features");
    link(ctx,[143,133],[171,133],blue,time * .6);
    // Two illustrative pooling patterns emphasize different parts of the bank.
    for (let i = 0; i < 2; i++) {
      const y = i === 0 ? 76 : 183;
      for (let k = 0; k < 3; k++) {
        const row = i === 0 ? 2 - (k % 2) : (k % 2);
        link(ctx,[gridX(k),gridY(row)],[407,y],colors[k],time * .53 + .3 * k,i === 0 ? -18 : 18);
      }
      const ink = i === 0 ? teal : purple;
      cluster(ctx,408,y,time * .85 + i,ink,26);
      label(ctx,small,408,y + 39,i === 0 ? "Age" : "ADNI",ink);
    }
  } else {
    label(ctx,small,254,27,"Noise");
    ["Early","Mid","Late"].forEach((name,k) => label(ctx,small,gridX(k),27,name,colors[k]));
    const y = gridY(active);
    link(ctx,project(lobes[1 + active].site),[231,y],blue,time * .7);
    label(ctx,small,375,250,"DiT layers");
  }
  for (let row = 0; row < 3; row++) {
    ctx.globalAlpha = alpha * (pooled || active === row ? 1 : .4);
    if (!pooled) label(ctx,small,254,gridY(row),["High","Mid","Low"][row],active === row ? blue : "#47586b");
    for (let col = 0; col < 3; col++) {
      const unit = pooled ? 3.45 : 4.99;
      for (let j = -4; j <= 4; j++) {
        for (let k = -3; k <= 3; k++) {
          const v = time * 1.7 + 2.8 * col + (j + row) * .86 + k * (row + 1) * .41;
          dot(ctx,gridX(col) + j * unit,gridY(row) + k * unit,unit * (.32 + .15 * Math.sin(v)),colors[col]);
        }
      }
    }
  }
}

function context(ctx, {time, project, small, position}) {
  const phase = position % 1;
  label(ctx,small,298,249,phase < .21 ? "Random noise" : phase < .53 ? "Sampling" : "Generated fMRI",blue);
  label(ctx,small,68,126,"sMRI",teal);
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 12; j++) {
      const v = Math.cos((i-j) * 1.2) * Math.sin(i+j + .8 * time);
      dot(ctx,35 + 6 * i,154 + 6 * j,i === j ? 2.8 : 1.24 + Math.abs(v) * 1.4,
        i === j ? blue : v > 0 ? "#5196d6" : "#e58066");
    }
  }
  label(ctx,small,68,242,"Past FC",blue);
  for (let i = 0; i < 4; i++) {
    link(ctx,[i < 2 ? 107 : 106, i < 2 ? 74 : 186],project(lobes[i].site),
      i < 2 ? teal : blue, time * .55 + .26 * i);
  }
}

function latentTraining(ctx, {time,small,position}) {
  const stage = position - 1;
  const xs = [70,240,405];
  const names = ["Real window","Noisy latent","Estimate"];
  const colors = [teal,purple,blue];
  xs.forEach((x,i) => label(ctx,small,x,202,names[i],colors[i]));
  link(ctx,[124,120],[179,120],purple,time*.53);
  link(ctx,[301,120],[346,120],blue,time*.53+.5);
  label(ctx,small,151,98,"Noise",purple);
  label(ctx,small,324,98,"DiT",blue);
  // Give the recorded target and the prediction one shared comparison bracket.
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * (.32 + .68 * clamp((stage - .38) * 3));
  ctx.strokeStyle = "#758aae";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(70,64);
  ctx.lineTo(70,39);
  ctx.lineTo(405,39);
  ctx.lineTo(405,64);
  ctx.stroke();
  label(ctx,small,238,21,"Match the clean latent",blue);
  ctx.globalAlpha = a;
  label(ctx,small,240,243,"Training with sMRI and past FC");
}

function generate(ctx, {small,position}) {
  const progress = clamp((position - 2) / .77);
  const captions = ["Noise","Denoise","Decode"];
  const current = progress < .22 ? 0 : progress < .72 ? 1 : 2;
  for (let j = 0; j <= 70; j++) {
    dot(ctx,65 + 5 * j,232,1.45,j > 70 * progress ? "#c2d4e3" : blue);
  }
  captions.forEach((name,i) => label(ctx,small,65 + 175 * i,253,name,i === current ? blue : "#57687d"));
  node(ctx,[65 + progress * 350,232],.24,blue);
}

function rollout(ctx, {time,small,position}) {
  const progress = clamp((position - 3) / .78);
  label(ctx,small,240,26,"Fixed anatomy",blue);
  ["Observed","+40 frames","+80 frames"].forEach((name,i) => {
    const x = [70,239,399][i];
    label(ctx,small,x,201,name,i === 0 ? teal : blue);
    if (i === 2) return;
    const a = ctx.globalAlpha;
    ctx.globalAlpha *= .3 + .7 * clamp((progress - i * .48) * 6);
    link(ctx,[x + 60,120],[x + 99,120],blue,time * .8);
    link(ctx,[x,216],[x + 162,216],teal,time * .54,30);
    label(ctx,small,x + 81,254,"Update FC",teal);
    ctx.globalAlpha = a;
  });
}

function probes(ctx, {time, small, project,position}) {
  const target = project(lobes[2].site);
  const condition = Math.min(2, Math.floor(clamp(position - 1) * 3.7));
  const alpha = ctx.globalAlpha;
  const sources = [[50,45],[50,126],[50,207]];
  for (const [i,[x,y]] of sources.entries()) {
    const color = [teal,purple,blue][i];
    const selected = i === condition;
    ctx.globalAlpha = alpha * (selected ? 1 : .35);
    cluster(ctx,x,y,time * .67 + i,color,20);
    label(ctx,small,x,y+32,["A","B","A + B"][i],color);
    if (!selected) continue;
    for (const k of i === 2 ? [0,1] : [i]) {
      const end = project(lobes[k * 3].site);
      const phase = (time * .6 + .36 * k) % 1;
      link(ctx,[x,y],end,color,phase);
      link(ctx,end,target,k === 0 ? teal : purple,phase,k ? 15 : -25);
      node(ctx,end,phase,k === 0 ? teal : purple);
    }
  }
  ctx.globalAlpha = alpha;
  node(ctx,target,time % 1,pink);
}

// A joint probe is only needed to identify synergy when neither single source
// is sufficient. A dash in the third column means the test is not required.
const roles = [
  { name: "Redundancy", color: "#2463ca", rule: "A or B", tests: [true,true,null] },
  { name: "Unique A", color: "#c66412", rule: "A only", tests: [true,false,null] },
  { name: "Unique B", color: "#008869", rule: "B only", tests: [false,true,null] },
  { name: "Synergy", color: "#d03770", rule: "Only A + B", tests: [false,false,true] }
];

function blade(ctx, image, x, y, height, phase) {
  const swing = Math.exp(-5 * phase) * Math.sin(7 * phase);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(Math.PI - .29 - .34 * swing);
  ctx.shadowColor = "rgba(63,45,108,.38)";
  ctx.shadowBlur = 2.4 * ctx.canvas.width / 480;
  const width = height * image.naturalWidth / image.naturalHeight;
  ctx.drawImage(image,-width / 2,-height * .53,width,height);
  ctx.restore();
  // A brief flash at the intersection separates the incoming and outgoing flows.
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(.3);
  const size = 5 + 9 * Math.exp(-6 * phase);
  ctx.scale(size,size);
  ctx.beginPath();
  ctx.moveTo(1,0);
  for (let i = 0; i < 4; i++) {
    ctx.quadraticCurveTo(.09,.09,0,1);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#e4b347";
  ctx.lineWidth = 1 / size;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function result(ctx, x, y, success, color) {
  if (success === null) {
    ctx.fillStyle = "#93a1af";
    ctx.fillRect(x-5,y-1,10,2);
    return;
  }
  dot(ctx,x,y,10,success ? color : "#eff2f6");
  ctx.beginPath();
  if (success) {
    ctx.moveTo(x-4,y);
    ctx.lineTo(x-1,y+3);
    ctx.lineTo(x+5,y-4);
  } else {
    ctx.moveTo(x-3,y-3);
    ctx.lineTo(x+3,y+3);
    ctx.moveTo(x-3,y+3);
    ctx.lineTo(x+3,y-3);
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = success ? "white" : "#6a7a8e";
  ctx.stroke();
}

function split(ctx, {project,time,small,position,sword}, table) {
  const x = table ? 161 : 231;
  const y = 132 + Math.sin(2 * time) * 4;
  const part = Math.min(3.999,Math.max(0,position - (table ? 2 : 0)) * 4.8);
  const active = Math.floor(part);
  const a = ctx.globalAlpha;
  // Braided input from the same cortex, split at the moving sword.
  lobes.slice(0,5).forEach(({site},i) => {
    const from = project(site);
    link(ctx,from,[x,y],purple,time * .64 + .21 * i,(i - 2) * 14);
  });
  if (table) {
    ["A","B","A + B"].forEach((name,i) => label(ctx,true,334+i*54,21,name));
  }
  roles.forEach(({name,color,rule,tests},i) => {
    const row = table ? 60 + i * 48 : 38 + i * 64;
    const end = table ? 212 : 322;
    const strength = i === active ? 1 : .72;
    ctx.globalAlpha = a * strength;
    for (let k = -1; k <= 1; k++) {
      link(ctx,[x,y],[end,row],color,time * .58 + i * .19 + .28 * k + 1,5 * k);
    }
    if (table) {
      node(ctx,[end,row],i === active ? .77 : .05,color);
      label(ctx,true,226,row,name,color,"left");
      tests.forEach((test,j) => result(ctx,334 + j * 54,row,test,color));
    } else {
      cluster(ctx,end,row,time * .88 + 1.7 * i,color,i === active ? 20 : 16);
      label(ctx,true,353,row-9,name,color,"left");
      label(ctx,small,353,row+10,rule,"#394960","left");
    }
  });
  ctx.globalAlpha = a;
  if (table) {
    label(ctx,small,343,246,"Dash = not required","#596579");
  }
  blade(ctx,sword,x,y,table ? 161 : 206,part % 1);
}

function atlas(ctx, {time,project}) {
  for (const [i,{site,ink,feature}] of lobes.entries()) {
    const x = feature[0] * 1.26;
    const y = feature[1] * 1.28 - 13;
    const end = project(site);
    link(ctx,[x,y],end,ink,time * .41 + .31 * i,9 * Math.sin(i + time * .42));
    cluster(ctx,x,y,time * .78 + 2.37 * i,ink,19);
  }
}

const chapters = {
  "brain-dit": [traces,layers,featureGrid,(ctx, frame) => featureGrid(ctx,frame,true)],
  brainworld: [context,latentTraining,generate,rollout],
  brainsaber: [split,probes,(ctx, frame) => split(ctx,frame,true),atlas]
};

export function drawSignals(ctx, frame) {
  frame.weights.forEach((weight,index) => {
    if (weight <= .48) return;
    ctx.save();
    ctx.globalAlpha = clamp((weight - .48) / .48);
    chapters[frame.id][index](ctx, frame);
    ctx.restore();
  });
}
