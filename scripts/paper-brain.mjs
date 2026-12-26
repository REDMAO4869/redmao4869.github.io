import * as THREE from "three";
import { cortexGeometry, lobes } from "./cortical-surface.mjs";
import { drawSignals } from "./paper-signals.mjs";

const vertexShader = `
  attribute vec4 label;
  uniform float clock, density, radius, opacity, scatter, parcels, latent, activity, noise;
  uniform vec2 center;
  uniform mat3 view;
  uniform vec3 inks[6];
  uniform sampler2D regionMap;
  varying vec4 tint;
  varying float edge;

  bool acrossBorder(vec2 uv, float id) {
    float other = texture2D(regionMap, uv).r;
    return other > .01 && abs(id - other) > .05;
  }

  void main() {
    vec3 p = view * position;
    vec3 n = view * normal;
    float seed = fract(dot(position, vec3(23.71,93.06,13.87)));
    float spin = label.z * .91 + seed * 6.28 + clock * .7;
    float nearSide = smoothstep(-.12, .68, p.z);
    float ridge = smoothstep(1.,10.,label.x);
    float light = .5 + .5 * dot(n, normalize(vec3(-.44,-.84,.45)));
    float key = .24 * light + .38 * nearSide + .38 * ridge;
    float phase = p.x + p.y * .41 + .18 * sin(4. * p.y) - 1.4 * sin(.89 * clock);
    float sweep = exp(-phase * phase * 32.);
    int region = int(label.y);
    vec3 blue = vec3(.05,.27,.81);
    vec3 color = mix(vec3(.0,.66,.60), blue, smoothstep(-.93,.53,p.x - .21 * p.y));
    color = mix(color, vec3(.46,.19,.73),smoothstep(.12,1.,p.x + .65 * p.y));
    float wave = .5 + .5 * sin(dot(position, vec3(4.,5.,3.)) + clock * 2.5
                 + 2.25 * sin(4.6 * position.z - clock + position.x * 3.));
    float hot = smoothstep(.65,1.,wave) * activity;
    color = mix(color, mix(vec3(.91,.14,.42), vec3(1.,.56,.16), wave * wave), hot);
    float arrival = cos(6.283185 * (clock * .41 + .31 * label.y - .05));
    color = mix(color, inks[region], parcels);
    float energy = max(hot, mix(.74 * sweep, .75 * smoothstep(.74,1.,arrival), parcels));
    float visible = mix(.095 + .905 * smoothstep(-.15,.46,p.z),
                         smoothstep(-.075,.26,p.z),parcels);
    float alpha = (.22 + .49 * key + .21 * seed + .16 * parcels + .49 * energy) * visible;
    float size = 1.91 + .82 * seed + .56 * nearSide + .75 * parcels + 1.45 * energy;

    // A noisy sample keeps a coherent core while particles peel away at the surface.
    float loose = scatter * smoothstep(.37,1.,seed);
    vec2 drift = vec2(cos(spin),sin(spin)) * (.21 + .16 * sin(15. * seed + clock));
    vec2 offset = loose * drift + .02 * scatter * vec2(sin(spin * 4.),cos(spin * 5.));
    offset.y *= 1. - .67 * smoothstep(.4,.8,abs(p.y));
    p.xy += offset;
    p.xy += .0055 * vec2(sin(83. * seed),cos(127. * seed));
    color = mix(color, vec3(.40,.49,.71), loose);
    alpha *= 1. - .47 * loose;

    // Four smooth ribbons stand for compressed temporal features, not voxels.
    float lane = mod(label.w, 4.) - 1.5;
    float slide = 4.3 * p.x + .7 * lane + clock * 1.8;
    p.y = mix(p.y,.237 * lane + .11 * sin(slide) + .14 * p.z + .055 * p.y,latent);
    p.x *= 1. - .13 * latent;
    color = mix(color,inks[int(lane + 1.5)],.74 * latent);
    alpha *= 1. - .3 * latent;
    p.xy *= 1. + .018 * energy;
    // Sampling starts from an unstructured cloud. Do not leave the brain
    // silhouette visible in the initial noise or inherit its surface shading.
    float theta = 6.28318 * fract(seed * 43.9 + label.z * .91) + .38 * clock;
    float dist = min(.96,.36 * sqrt(-2. * log(max(.0001,fract(seed * 89.42)))));
    vec2 cloud = dist * vec2(cos(theta), .79 * sin(theta));
    cloud += .055 * vec2(sin(spin * 5.),cos(spin * 7.));
    p.xy = mix(p.xy,cloud,noise);
    color = mix(color,mix(vec3(.11,.57,.74),vec3(.40,.29,.72),seed),noise);
    alpha = mix(alpha,.17 + .52 * seed,noise);
    size = mix(size,1.63 + seed * 1.3,noise);
    tint = vec4(color * (.69 + .37 * key), min(1.,alpha) * opacity);
    gl_PointSize = max(1., density * size * (.13 + .87 * radius / 151.));
    edge = 1. / gl_PointSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p.xy * radius + center,p.z,1.);
    float id = (label.y + 1.) / 8.;
    #ifdef REGION_MASK
      tint = vec4(id,0.,0.,1.);
      gl_PointSize = 10.;
    #else
      if (parcels > .55) {
        vec2 uv = gl_Position.xy * .5 + .5;
        vec2 e = vec2(3.3) / vec2(480.,270.);
        if (acrossBorder(uv,id) || acrossBorder(uv + vec2(e.x,0.),id)
            || acrossBorder(uv - vec2(e.x,0.),id) || acrossBorder(uv + vec2(0.,e.y),id)
            || acrossBorder(uv - vec2(0.,e.y),id)) {
          tint.a *= 1. - smoothstep(.55,.97,parcels);
        }
      }
    #endif
  }
`;

const fragmentShader = `
  varying vec4 tint;
  varying float edge;
  void main() {
    #ifdef REGION_MASK
    if (length(gl_PointCoord - .5) > .5) discard;
    gl_FragColor = tint;
    #else
    float coverage = 1. - smoothstep(.5 - edge * .78, .5 + edge * .24, length(gl_PointCoord - .5));
    gl_FragColor = vec4(tint.rgb, tint.a * coverage);
    #endif
  }
`;

// Three projections share one geometry, including the two snapshots in the rollout.
function makeCloud(geometry, scene, regionMap) {
  const uniforms = { regionMap: { value: regionMap.texture } };
  for (const name of ["clock","density","radius","opacity","scatter","parcels","latent","activity","noise"]) {
    uniforms[name] = { value: 0 };
  }
  const view = new THREE.Matrix3();
  const rotation = new THREE.Matrix4();
  const angles = new THREE.Euler();
  uniforms.view = { value: view };
  uniforms.center = { value: new THREE.Vector2() };
  uniforms.inks = { value: lobes.map(l => new THREE.Color(l.ink).convertLinearToSRGB()) };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false
  });
  const mesh = new THREE.Points(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    material,
    hide() { mesh.visible = false; },
    pose(time, density, x, y, r, yaw, pitch, { opacity = 1, scatter = 0, parcels = 0, latent = 0, activity = 0, noise = 0 } = {}) {
      mesh.visible = opacity > .001;
      if (!mesh.visible) return;
      angles.set(pitch, -Math.PI / 2 + yaw, .09, "ZXY");
      view.setFromMatrix4(rotation.makeRotationFromEuler(angles));
      for (const i of [1,4,7]) view.elements[i] *= -1;
      uniforms.center.value.set(x,y);
      uniforms.radius.value = r;
      uniforms.clock.value = time;
      uniforms.density.value = density;
      uniforms.opacity.value = opacity;
      uniforms.scatter.value = scatter;
      uniforms.parcels.value = parcels;
      uniforms.latent.value = latent;
      uniforms.activity.value = activity;
      uniforms.noise.value = noise;
      return site => {
        const point = site.clone().applyMatrix3(view);
        return [x + point.x * r, y + point.y * r];
      };
    }
  };
}

export async function makeBrain(frame, paper, previewWidth) {
  const sword = new Image();
  if (!paper || paper === "brainsaber") {
    sword.src = new URL("../assets/brainsaber-sword.png",import.meta.url);
    await sword.decode();
  }
  const geometry = await cortexGeometry();
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: "low-power" });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0,480,0,270,1,800);
  camera.position.z = 400;
  const regionMap = new THREE.WebGLRenderTarget(480,270,{
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter
  });
  const main = makeCloud(geometry,scene,regionMap);
  const first = makeCloud(geometry,scene,regionMap);
  const second = makeCloud(geometry,scene,regionMap);
  const mask = new THREE.ShaderMaterial({
    uniforms: main.material.uniforms, defines: { REGION_MASK: 1 }, vertexShader, fragmentShader
  });
  const ctx = document.createElement("canvas").getContext("2d");
  frame.append(renderer.domElement, ctx.canvas);
  let density = 0;

  function resize(width) {
    const scale = Math.min(3.5, Math.max(1, width / 480 * 2));
    if (density === scale) return;
    density = scale;
    const w = Math.round(480 * scale), h = Math.round(270 * scale);
    renderer.setSize(w,h,false);
    ctx.canvas.width = w;
    ctx.canvas.height = h;
    ctx.setTransform(w / 480,0,0,h / 270,0,0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  function draw(id, position, time, yawOffset = 0, pitchOffset = 0) {
    const width = previewWidth ?? frame.clientWidth;
    resize(width);
    const index = Math.min(3, Math.floor(position));
    const part = position - index;
    const blend = THREE.MathUtils.smoothstep(part,.78,1);
    const weights = [0,0,0,0];
    weights[index] = 1 - blend;
    weights[(index + 1) % 4] = blend;
    const [a,b,c,d] = weights;
    const smooth = (from, to) => THREE.MathUtils.smoothstep(position,from,to);
    const turn = position * Math.PI / 2;
    const yaw = .26 * Math.sin(3 * turn - .24) + yawOffset;
    const pitch = .10 * Math.cos(2 * turn) - .075 + pitchOffset;
    let project, level = 0;
    first.hide();
    second.hide();
    if (id === "brain-dit") {
      // The same noise coordinate drives the ROI traces, cortex and feature readouts.
      level = a * (1 - smooth(.04,.74)) + b * (1 - smooth(1.02,1.76)) + c * (1 - smooth(2.02,2.77));
      const x = 295 * a + 140 * b + 112 * c + 81 * d;
      const y = 120 * a + 114 * b + 130 * c + 132 * d;
      const r = (142 * a + 110 * b + 99 * c + 70 * d) * (1 - .13 * level);
      project = main.pose(time,density,x,y,r,yaw,pitch,{ scatter: .86 * level, parcels: .38 * a });
    } else if (id === "brainworld") {
      const train = smooth(1.08,1.34);
      const recover = smooth(1.33,1.72);
      const denoise = smooth(2.07,2.52);
      const decode = smooth(2.46,2.75);
      const next = smooth(3.06,3.37);
      const further = smooth(3.42,3.76);
      const x = 298 * a + 240 * (b + c) + 399 * d;
      const r = 141 * a + 68 * b + 133 * c + 67 * d;
      const noise = a * (1 - smooth(.05,.62)) + b * train + c * (1 - denoise) + d * (1 - further);
      project = main.pose(time,density,x,120,r,yaw,pitch,{
        noise, latent: b + c * (1 - decode), activity: a + c * decode + d * further,
        opacity: 1 - .68 * d * (1 - next)
      });
      // Training uses a recorded target. During rollout only the first window
      // is observed; the second and third are sampled one after the other.
      first.pose(time - 1.6,density,70,120 - 48 * a,60 - 8 * a,yaw,pitch,{
        opacity: 1 - c, activity: b + d
      });
      second.pose(time - .8,density,405 - 166 * d,120,65,yaw,pitch,{
        opacity: Math.max(0,b + d - .24) / .76,
        latent: b, noise: b * (1 - recover) + d * (1 - next), activity: d * next
      });
    } else {
      const x = 108 * a + 298 * (b + d) + 75 * c;
      const r = 95 * a + 150 * (b + d) + 65 * c;
      project = main.pose(time,density,x,133,r,yaw,pitch,{ parcels: .18 + .82 * d });
    }
    // Mask only the atlas shot. Separating the nearest parcels keeps the far
    // hemisphere from showing through boundaries as the brain turns.
    if (id === "brainsaber" && d > .45) {
      scene.overrideMaterial = mask;
      renderer.setRenderTarget(regionMap);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      scene.overrideMaterial = null;
    }
    renderer.render(scene,camera);
    ctx.clearRect(0,0,480,270);
    drawSignals(ctx, { id, weights, project, time, position, level, sword, small: width < 440 });
  }

  return {
    draw,
    dispose() {
      for (const cloud of [main,first,second]) cloud.material.dispose();
      mask.dispose();
      regionMap.dispose();
      geometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      ctx.canvas.remove();
    }
  };
}
