import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { indoorGlsl, shared, type Twin } from "./twin";

type Key = [number, ...string[]];
// Sun altitude, then zenith, horizon, sunlight and ground colours.
const palette: Key[] = [
  [-16, "#070b18", "#1a2640", "#8fa8ea", "#6f7a92"],
  [-9, "#0f1a3c", "#333c66", "#8fa8ea", "#7a84a0"],
  [-4, "#243669", "#b0708c", "#9a98d8", "#918fa6"],
  [0, "#4362a0", "#f4a676", "#ff8d50", "#bdb2b2"],
  [2.5, "#5072ae", "#f6b684", "#ff9a57", "#cbbcb2"],
  [6, "#5f86bd", "#f7d1a6", "#ffb573", "#cdc6bf"],
  [16, "#76a4d8", "#e9ecec", "#ffe0b8", "#d2d3d3"],
  [40, "#6d9fd9", "#e6eef6", "#fff1dd", "#d7dade"],
  [90, "#6397d6", "#e2ecf6", "#fff6ea", "#d9dce0"],
];
const numbers: number[][] = [
  // altitude, sun strength, sky strength, exposure
  [-16, 1.5, 1.7, 1.35],
  [-9, 1.1, 1.6, 1.3],
  [-4, 0.25, 1.35, 1.2],
  [0, 1.2, 1.15, 1.1],
  [2.5, 3.1, 1.0, 1.06],
  [6, 3.4, 0.98, 1.02],
  [16, 3.5, 0.95, 0.98],
  [40, 3.8, 0.98, 0.95],
  [90, 3.8, 1.0, 0.95],
];

function sampleLight(altitude: number) {
  const at = THREE.MathUtils.clamp(altitude, -16, 90);
  let i = 0;
  while (i < palette.length - 2 && at > palette[i + 1][0]) i++;
  const f = THREE.MathUtils.smoothstep(at, palette[i][0], palette[i + 1][0]);
  const color = (k: number) =>
    new THREE.Color(palette[i][k]).lerp(new THREE.Color(palette[i + 1][k]), f);
  const value = (k: number) => THREE.MathUtils.lerp(numbers[i][k], numbers[i + 1][k], f);
  return {
    zenith: color(1),
    horizon: color(2),
    sun: color(3),
    ground: color(4),
    strength: value(1),
    ambient: value(2),
    exposure: value(3),
  };
}

const skyGlsl = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uDay;
vec3 skyColor(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - h, 3.2));
  float toward = max(dot(normalize(vec3(d.x, d.y * 0.6, d.z)), normalize(vec3(uSunDir.x, max(uSunDir.y, 0.0) * 0.6, uSunDir.z))), 0.0);
  float low = 1.0 - smoothstep(0.05, 0.6, abs(uSunDir.y));
  c += uSunColor * (0.32 * low * pow(toward, 5.0) + 0.10 * pow(toward, 40.0)) * uDay * (1.0 - h * 0.6);
  return c;
}
`;
const quadVertex = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const target = (options: THREE.RenderTargetOptions = {}) =>
  new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    ...options,
  });

/** Everything the camera sees around and on top of the building. */
export class Stage {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly heights = target({ depthBuffer: true, magFilter: THREE.LinearFilter });
  readonly bounds = new THREE.Box3();
  altitude = 40;
  /** 0 in daylight, 1 when lamps are on. */
  night = 0;
  /** Keeps rooms readable while walking through them. */
  indoorLight = 0;
  /** True while a cut opens the building, so daylight reaches the rooms. */
  open = false;
  shadowsDirty = true;
  private skyDirty = true;
  private heightScene = new THREE.Scene();
  private skyScene = new THREE.Scene();
  private environment?: THREE.WebGLRenderTarget;
  private pmrem: THREE.PMREMGenerator;
  private light = sampleLight(40);
  private skyUniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uDay: { value: 1 },
    uStars: { value: 0 },
    uDisc: { value: 1 },
  };
  private ground: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  private groundUniforms = { uReach: { value: 40 }, uCenter: { value: new THREE.Vector3() } };
  private main = target({ samples: 4, depthBuffer: true });
  private ao = [target(), target()];
  private glow = Array.from({ length: 5 }, () => target());
  private quad = new FullScreenQuad();
  private aoMaterial: THREE.ShaderMaterial;
  private blurMaterial: THREE.ShaderMaterial;
  private downMaterial: THREE.ShaderMaterial;
  private upMaterial: THREE.ShaderMaterial;
  private finish: THREE.ShaderMaterial;
  private size = new THREE.Vector2();

  readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    shared.uCover.value = this.heights.texture;

    const skyMaterial = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = projectionMatrix[2][3] == 0.0 ? vec4(position.xy * 2.0, 0.5, 1.0) : p.xyww;
          if (projectionMatrix[2][3] == 0.0) vDir = vec3(0.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        ${skyGlsl}
        uniform float uStars;
        uniform float uDisc;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main() {
          if (dot(vDir, vDir) < 1e-6) { gl_FragColor = vec4(mix(uHorizon, uZenith, 0.12), 1.0); return; }
          vec3 d = normalize(vDir);
          vec3 c = skyColor(d);
          float disc = dot(d, uSunDir);
          c += uSunColor * uDisc * uDay * smoothstep(0.99985, 0.99996, disc) * 9.0;
          if (uStars > 0.0 && d.y > 0.0) {
            vec3 g = d * 190.0; vec3 i = floor(g);
            float s = hash(i);
            float dotted = smoothstep(0.32, 0.0, length(fract(g) - 0.5));
            c += vec3(0.75, 0.85, 1.0) * step(0.9965, s) * dotted * uStars * smoothstep(0.0, 0.35, d.y) * (0.4 + fract(s * 9000.0));
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMaterial);
    dome.frustumCulled = false;
    dome.renderOrder = -1000;
    dome.raycast = () => {};
    // Orthographic views have no horizon; a flat quad-like fill stands in.
    this.skyScene.add(dome.clone());
    // A pale floor in the reflections stops glass and undersides going black.
    this.skyScene.add(
      new THREE.Mesh(
        new THREE.CircleGeometry(30, 24).rotateX(-Math.PI / 2).translate(0, -1.2, 0),
        new THREE.MeshBasicMaterial(),
      ),
    );

    const groundMaterial = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    groundMaterial.customProgramCacheKey = () => "studio-ground";
    groundMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.skyUniforms, this.groundUniforms, {
        uCover: shared.uCover,
        uCoverBox: shared.uCoverBox,
        uLamp: shared.uLamp,
        uNight: shared.uNight,
      });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSpot;")
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\nvSpot = (modelMatrix * vec4(transformed, 1.0)).xyz;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>\nvarying vec3 vSpot;\nuniform float uReach;\nuniform vec3 uCenter;\nuniform float uLamp;\n${skyGlsl}\n${indoorGlsl}`,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
          float near = 0.0;
          float spin = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          for (int i = 0; i < 24; i++) {
            float a = float(i) * 2.399963 + spin;
            float r = uReach * 0.16 * sqrt((float(i) + 0.5) / 24.0);
            vec2 uv = (vSpot.xz + vec2(cos(a), sin(a)) * r - uCoverBox.xy) / uCoverBox.zw;
            near += step(vSpot.y + 0.5, texture2D(uCover, uv).r);
          }
          near /= 24.0;
          outgoingLight *= 1.0 - 0.34 * near;
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.3) * near * uLamp * 0.16;
          float away = length(vSpot.xz - uCenter.xz);
          vec3 view = normalize(vSpot - cameraPosition);
          vec3 far = skyColor(normalize(vec3(view.x, 0.0, view.z)));
          outgoingLight = mix(outgoingLight, far, isOrthographic ? 0.0 : smoothstep(uReach * 0.75, uReach * 4.2, away));
          #include <opaque_fragment>`,
        );
    };
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), groundMaterial);
    this.ground.receiveShadow = true;
    this.ground.raycast = () => {};
    this.ground.frustumCulled = false;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.radius = 1.6;
    this.group.add(dome, this.ground, this.sun, this.sun.target);

    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        vertexShader: quadVertex,
        fragmentShader: "varying vec2 vUv;\n" + fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
    this.aoMaterial = pass(
      /* glsl */ `
      uniform sampler2D tDepth;
      uniform mat4 uProjection;
      uniform mat4 uInverse;
      uniform vec2 uPixel;
      uniform float uRadius;
      vec3 at(vec2 uv) {
        vec4 p = uInverse * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
        return p.xyz / p.w;
      }
      void main() {
        float d = texture2D(tDepth, vUv).r;
        if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
        vec3 p = at(vUv);
        vec3 r = at(vUv + vec2(uPixel.x, 0.0)) - p, l = p - at(vUv - vec2(uPixel.x, 0.0));
        vec3 u = at(vUv + vec2(0.0, uPixel.y)) - p, b = p - at(vUv - vec2(0.0, uPixel.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
        float sum = 0.0;
        const int N = 14;
        for (int i = 0; i < N; i++) {
          // Two scales at once: crisp corners and soft contact.
          float k = (float(i) + 0.5) / float(N);
          float radius = uRadius * (0.12 + 0.88 * k * k);
          float a = float(i) * 2.399963 + turn;
          float up = 0.25 + 0.7 * fract(float(i) * 0.618034);
          vec3 t = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0, 1, 0)) : cross(n, vec3(1, 0, 0)));
          vec3 s = cross(n, t);
          vec3 q = p + (t * cos(a) * sqrt(1.0 - up * up) + s * sin(a) * sqrt(1.0 - up * up) + n * up) * radius;
          vec4 c = uProjection * vec4(q, 1.0);
          vec2 uv = c.xy / c.w * 0.5 + 0.5;
          float z = at(uv).z;
          float gap = z - q.z;
          sum += step(0.012 + 0.0006 * abs(p.z), gap) * smoothstep(0.0, 1.0, radius * 1.6 / max(abs(p.z - z), 1e-4));
        }
        gl_FragColor = vec4(vec3(1.0 - sum / float(N)), 1.0);
      }`,
      {
        tDepth: { value: this.main.depthTexture },
        uProjection: { value: new THREE.Matrix4() },
        uInverse: { value: new THREE.Matrix4() },
        uPixel: { value: new THREE.Vector2() },
        uRadius: { value: 1.4 },
      },
    );
    this.blurMaterial = pass(
      /* glsl */ `
      uniform sampler2D tMap;
      uniform sampler2D tDepth;
      uniform vec2 uStep;
      uniform vec2 uRange;
      uniform bool uFlat;
      float dist(vec2 uv) {
        float d = texture2D(tDepth, uv).r;
        return uFlat ? mix(uRange.x, uRange.y, d) : uRange.x * uRange.y / (uRange.y - d * (uRange.y - uRange.x));
      }
      void main() {
        float c = dist(vUv), sum = 0.0, w = 0.0;
        for (int i = -3; i <= 3; i++) {
          vec2 uv = vUv + uStep * float(i);
          float k = exp(-float(i * i) / 7.0) * step(abs(dist(uv) - c), 0.25 + c * 0.012);
          sum += texture2D(tMap, uv).r * k; w += k;
        }
        gl_FragColor = vec4(vec3(sum / max(w, 1e-4)), 1.0);
      }`,
      {
        tMap: { value: null },
        tDepth: { value: this.main.depthTexture },
        uStep: { value: new THREE.Vector2() },
        uRange: { value: new THREE.Vector2() },
        uFlat: { value: false },
      },
    );
    this.downMaterial = pass(
      /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uPixel;
      uniform float uCut;
      vec3 pick(vec2 o) {
        vec3 c = min(texture2D(tMap, vUv + o * uPixel).rgb, vec3(12.0));
        float l = max(c.r, max(c.g, c.b));
        return uCut > 0.0 ? c * smoothstep(uCut, uCut * 2.2, l) : c;
      }
      void main() {
        gl_FragColor = vec4((pick(vec2(-1, -1)) + pick(vec2(1, -1)) + pick(vec2(-1, 1)) + pick(vec2(1, 1))) * 0.25, 1.0);
      }`,
      { tMap: { value: null }, uPixel: { value: new THREE.Vector2() }, uCut: { value: 0 } },
    );
    this.upMaterial = pass(
      /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uPixel;
      void main() {
        vec3 c = vec3(0.0);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
          c += texture2D(tMap, vUv + vec2(x, y) * uPixel).rgb * float((2 - abs(x)) * (2 - abs(y)));
        gl_FragColor = vec4(c / 16.0, 1.0);
      }`,
      { tMap: { value: null }, uPixel: { value: new THREE.Vector2() } },
    );
    this.upMaterial.transparent = true;
    this.upMaterial.blending = THREE.AdditiveBlending;
    this.finish = pass(
      /* glsl */ `
      uniform sampler2D tMain;
      uniform sampler2D tAo;
      uniform sampler2D tGlow;
      uniform float uGlow;
      uniform float uExposure;
      // Khronos neutral without its toe, which would crush dusk and night:
      // keeps the colours the author gave each material.
      vec3 neutral(vec3 c) {
        float peak = max(c.r, max(c.g, c.b));
        const float start = 0.76;
        if (peak < start) return c;
        float d = 1.0 - start;
        float top = 1.0 - d * d / (peak + d - start);
        c *= top / peak;
        return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
      }
      void main() {
        vec3 c = texture2D(tMain, vUv).rgb;
        float ao = texture2D(tAo, vUv).r;
        c *= mix(vec3(1.0), vec3(ao) * vec3(1.0, 1.0, 1.0), 0.85);
        c += texture2D(tGlow, vUv).rgb * uGlow;
        c = neutral(max(c * uExposure, 0.0));
        vec2 q = vUv - 0.5;
        c *= 1.0 - dot(q, q) * 0.16;
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
      {
        tMain: { value: this.main.texture },
        tAo: { value: this.ao[0].texture },
        tGlow: { value: this.glow[0].texture },
        uGlow: { value: 0 },
        uExposure: { value: 1 },
      },
    );
  }

  /** Horizon and zenith as CSS colours, for the interface around the canvas. */
  get skyline() {
    return { horizon: this.light.horizon.getStyle(), zenith: this.light.zenith.getStyle() };
  }

  setSun(altitude: number, direction: [number, number, number]) {
    this.altitude = altitude;
    const l = (this.light = sampleLight(altitude));
    const u = this.skyUniforms;
    u.uZenith.value.copy(l.zenith);
    u.uHorizon.value.copy(l.horizon);
    u.uSunColor.value.copy(l.sun);
    u.uSunDir.value.set(...direction);
    u.uDay.value = THREE.MathUtils.smoothstep(altitude, -9, 1);
    u.uStars.value = 1 - THREE.MathUtils.smoothstep(altitude, -14, -5);
    this.night = 1 - THREE.MathUtils.smoothstep(altitude, -6, 5);
    this.sun.color.copy(l.sun);
    this.sun.intensity = l.strength;
    // Below the horizon the moon takes over, high and from the opposite side.
    const moon = altitude < -4;
    const d = moon
      ? new THREE.Vector3(-direction[0] || 0.4, 0.95, -direction[2] || 0.6)
      : new THREE.Vector3(direction[0], Math.max(direction[1], 0.035), direction[2]);
    this.toSun.copy(d.normalize());
    this.skyDirty = this.shadowsDirty = true;
  }

  /** Fits light, ground and height map to what is on stage. */
  fit(box: THREE.Box3, gap: number) {
    this.bounds.copy(box);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const pad = 3;
    shared.uCoverBox.value.set(
      box.min.x - pad,
      box.min.z - pad,
      size.x + pad * 2,
      size.z + pad * 2,
    );
    const w = Math.min(2048, Math.ceil((size.x + pad * 2) * 14));
    const h = Math.min(2048, Math.ceil((size.z + pad * 2) * 14));
    if (this.heights.width !== w || this.heights.height !== h) this.heights.setSize(w, h);
    const flat = Math.hypot(size.x, size.z);
    this.groundUniforms.uReach.value = Math.max(30, flat);
    this.groundUniforms.uCenter.value.copy(box.getCenter(new THREE.Vector3()));
    this.ground.scale.setScalar(Math.max(400, flat * 9));
    this.ground.position.set(
      this.groundUniforms.uCenter.value.x,
      box.min.y - 0.03,
      this.groundUniforms.uCenter.value.z,
    );
    const tall = box.clone();
    tall.max.y += gap;
    this.shadowBox.copy(tall);
    this.shadowsDirty = true;
  }
  private shadowBox = new THREE.Box3();
  private toSun = new THREE.Vector3(0, 1, 0);

  private updateSun() {
    const sphere = this.shadowBox.getBoundingSphere(new THREE.Sphere());
    const r = Math.max(4, sphere.radius * 1.04);
    this.sun.target.position.copy(sphere.center);
    this.sun.position.copy(sphere.center).addScaledVector(this.toSun, r * 2.2);
    const c = this.sun.shadow.camera;
    Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: r * 0.1, far: r * 4.4 });
    c.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.012 + r * 0.0006;
    this.sun.shadow.bias = -0.00012;
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
  }

  private updateHeights(twins: Iterable<Twin>) {
    const { heightScene: scene, bounds: box, renderer } = this;
    scene.clear();
    for (const t of twins) scene.add(t.heightMesh);
    const v = shared.uCoverBox.value;
    // Looking straight down, with +Z at the bottom of the image.
    const camera = new THREE.OrthographicCamera(0, v.z, 0, -v.w, 0, 4000);
    camera.position.set(v.x, box.max.y + 2000, v.y);
    camera.up.set(0, 0, -1);
    camera.rotation.set(-Math.PI / 2, 0, 0);
    camera.updateMatrixWorld();
    // Row 0 of the texture must be the smallest Z.
    camera.projectionMatrix.elements[5] *= -1;
    camera.projectionMatrix.elements[13] *= -1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const cover = shared.uCover.value;
    shared.uCover.value = null;
    renderer.setRenderTarget(this.heights);
    renderer.setClearColor(new THREE.Color(-10000, 0, 0), 1);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setClearColor(0x000000, 0);
    shared.uCover.value = cover;
  }

  private updateSky(scene: THREE.Scene) {
    const floor = this.skyScene.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    floor.material.color.copy(this.light.ground).multiplyScalar(0.55);
    this.skyUniforms.uDisc.value = 0;
    // Real skylight is far less saturated than a painted sky.
    const zenith = this.skyUniforms.uZenith.value;
    zenith.lerp(this.light.horizon, 0.42);
    zenith.lerp(new THREE.Color().setScalar((zenith.r + zenith.g + zenith.b) / 3), 0.35);
    const old = this.environment;
    this.environment = this.pmrem.fromScene(this.skyScene, 0, 0.1, 100);
    zenith.copy(this.light.zenith);
    this.skyUniforms.uDisc.value = 1;
    old?.dispose();
    scene.environment = this.environment.texture;
    Object.assign(scene, { environmentIntensity: this.light.ambient * 1.02 });
    this.ground.material.color.copy(this.light.ground);
  }

  private resize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (size.equals(this.size)) return;
    this.size.copy(size);
    const at = (k: number) => [Math.max(1, size.x >> k), Math.max(1, size.y >> k)] as const;
    this.main.setSize(size.x, size.y);
    for (const t of this.ao) t.setSize(...at(0));
    this.glow.forEach((t, i) => t.setSize(...at(i + 1)));
  }

  private draw(material: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
    twins: Iterable<Twin>,
  ) {
    const { renderer } = this;
    this.resize();
    shared.uNight.value = this.night;
    shared.uLamp.value = THREE.MathUtils.lerp(0.03 + (this.open ? 0.5 : 1.5) * this.night, 0.24 + 0.36 * this.night, this.indoorLight);
    shared.uShade.value = THREE.MathUtils.lerp(this.open ? 0.72 : 0.4, THREE.MathUtils.lerp(0.95, 0.4, this.night), this.indoorLight);
    shared.uWalk.value = this.indoorLight;
    shared.uCut.value = this.open ? 1 : 0;
    const auto = renderer.autoClear;
    const planes = renderer.clippingPlanes;
    renderer.clippingPlanes = [];
    renderer.autoClear = true;
    if (this.skyDirty) {
      this.updateSky(scene);
      this.skyDirty = false;
    }
    if (this.shadowsDirty) {
      this.updateHeights(twins);
      this.updateSun();
      renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
    }
    renderer.setRenderTarget(this.main);
    renderer.render(scene, camera);

    const px = new THREE.Vector2(1 / this.size.x, 1 / this.size.y);
    const ao = this.aoMaterial.uniforms;
    ao.uProjection.value.copy(camera.projectionMatrix);
    ao.uInverse.value.copy(camera.projectionMatrixInverse);
    ao.uPixel.value.copy(px);
    ao.uRadius.value = this.indoorLight > 0.5 ? 0.7 : 1.5;
    this.draw(this.aoMaterial, this.ao[0]);
    const blur = this.blurMaterial.uniforms;
    blur.uRange.value.set(camera.near, camera.far);
    blur.uFlat.value = camera instanceof THREE.OrthographicCamera;
    blur.tMap.value = this.ao[0].texture;
    blur.uStep.value.set(px.x * 1.4, 0);
    this.draw(this.blurMaterial, this.ao[1]);
    blur.tMap.value = this.ao[1].texture;
    blur.uStep.value.set(0, px.y * 1.4);
    this.draw(this.blurMaterial, this.ao[0]);

    const strength = (0.1 + 0.55 * this.night) * (1 - 0.6 * this.indoorLight) * (this.open ? 0.45 : 1);
    const down = this.downMaterial.uniforms;
    let from: THREE.WebGLRenderTarget = this.main;
    for (const to of this.glow) {
      down.tMap.value = from.texture;
      down.uCut.value = from === this.main ? THREE.MathUtils.lerp(1.5, 0.42, this.night) : 0;
      down.uPixel.value.set(1 / from.width, 1 / from.height);
      this.draw(this.downMaterial, to);
      from = to;
    }
    renderer.autoClear = false;
    const up = this.upMaterial.uniforms;
    for (let i = this.glow.length - 1; i > 0; i--) {
      up.tMap.value = this.glow[i].texture;
      up.uPixel.value.set(1 / this.glow[i].width, 1 / this.glow[i].height);
      this.draw(this.upMaterial, this.glow[i - 1]);
    }
    renderer.autoClear = true;
    this.finish.uniforms.uGlow.value = strength;
    this.finish.uniforms.uExposure.value = this.light.exposure * (1 + 0.16 * this.indoorLight);
    this.draw(this.finish, null);
    renderer.clippingPlanes = planes;
    renderer.autoClear = auto;
  }
}
