import * as THREE from "three";
import type { MeshData } from "@thatopen/fragments";
import type { Catalog } from "../features/catalog";
import { bandOf, buildOrder, floorBands, type Placed } from "./schedule";

/**
 * A second copy of a model, merged into one GPU buffer where every vertex
 * knows which element it belongs to. Fragments keeps the data, selection and
 * snapping; the twin is what the studio draws, because one small texture per
 * model can then move, hide, tint or ghost any element without touching
 * geometry. That is what makes the floor lift and the build replay free.
 */
export const MAX_TRIANGLES = 6_000_000;
const WIDTH = 1024;

/** Uniforms every twin shares, so one change moves all open models together. */
export const shared = {
  uGap: { value: 0 },
  uBuild: { value: 1 },
  uDrop: { value: 3 },
  uCover: { value: null as THREE.Texture | null },
  uCoverBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uNight: { value: 0 },
  uLamp: { value: 0 },
  uShade: { value: 0.4 },
  uPaintMix: { value: 0 },
  uPulse: { value: 0 },
  /** 1 while someone stands inside: clearer glass, light from the ceiling. */
  uWalk: { value: 0 },
  /** 1 while a section or cutaway opens the building. */
  uCut: { value: 0 },
};

const vertexPars = /* glsl */ `
attribute uint aItem;
attribute vec4 aTint;
uniform sampler2D uPlan;
uniform sampler2D uState;
uniform sampler2D uPaint;
uniform float uGap;
uniform float uBuild;
uniform float uDrop;
varying vec4 vTint;
varying vec4 vPaint;
varying vec3 vSpot;
varying float vFresh;
varying float vSelected;
varying float vSeed;
bool gone = false;
`;
const vertexMove = /* glsl */ `
{
  ivec2 cell = ivec2(int(aItem) % ${WIDTH}, int(aItem) / ${WIDTH});
  vec4 plan = texelFetch(uPlan, cell, 0);
  vec4 state = texelFetch(uState, cell, 0);
  vPaint = texelFetch(uPaint, cell, 0);
  vTint = vec4(pow(aTint.rgb, vec3(2.2)), aTint.a);
  vSeed = plan.z;
  vSelected = state.g;
  // Each element takes 7% of the replay to settle; uBuild = 1 is complete.
  float t = clamp((uBuild * 1.07 - plan.y) / 0.07, 0.0, 1.0);
  vFresh = 1.0 - t;
  bool ghost = state.b > 0.5;
#ifdef GHOST
  gone = state.r < 0.5 || t <= 0.0 || !ghost;
#else
  gone = state.r < 0.5 || t <= 0.0 || ghost;
#endif
  float ease = 1.0 - pow(t, 0.45);
  transformed.y += plan.x * uGap + ease * uDrop;
  vSpot = transformed;
}
`;
const vertexCull = /* glsl */ `
if (gone) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
`;

/**
 * How far "indoors" a point is, 0 to 1, from a height map of the building seen
 * from above. Cheap, works for any model, and is what separates a lit room
 * from a facade.
 */
export const indoorGlsl = /* glsl */ `
uniform sampler2D uCover;
uniform vec4 uCoverBox;
float indoors(vec3 p, vec3 n) {
  vec2 c = p.xz + n.xz * 1.1;
  float y = p.y + 0.3 - 1.2 * clamp(-n.y, 0.0, 1.0);
  float sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.399963;
    float r = 0.45 + 2.3 * sqrt((float(i) + 0.5) / 12.0);
    vec2 uv = (c + vec2(cos(a), sin(a)) * r - uCoverBox.xy) / uCoverBox.zw;
    sum += smoothstep(0.1, 0.9, texture2D(uCover, uv).r - y);
  }
  sum /= 12.0;
  return sum * sum;
}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float rooms(vec3 p) {
  vec2 g = p.xz / 4.5 + floor(p.y / 3.4) * 7.3;
  vec2 i = floor(g), f = smoothstep(0.0, 1.0, fract(g));
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
`;

const fragmentPars = /* glsl */ `
varying vec4 vTint;
varying vec4 vPaint;
varying vec3 vSpot;
varying float vFresh;
varying float vSelected;
varying float vSeed;
uniform float uNight;
uniform float uLamp;
uniform float uShade;
uniform float uPaintMix;
uniform float uPulse;
uniform float uWalk;
uniform float uCut;
${indoorGlsl}
const vec3 LAMP = vec3(1.0, 0.63, 0.31);
const vec3 PICK = vec3(0.022, 0.17, 1.0);
`;

type Injected = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };

function moveVertices(shader: Injected, own: Record<string, unknown>, define = "") {
  Object.assign(shader.uniforms, shared, own);
  shader.vertexShader =
    define +
    shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + vertexPars)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + vertexMove)
      .replace("#include <project_vertex>", "#include <project_vertex>\n" + vertexCull);
}

const surfaceColor = /* glsl */ `
vec3 tint = mix(vTint.rgb, vPaint.rgb * vPaint.rgb, vPaint.a * uPaintMix);
diffuseColor.rgb = mix(tint, PICK, vSelected * 0.82);
`;
const surfaceLight = /* glsl */ `
vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
float inside = indoors(vSpot, worldNormal);
float sky = mix(1.0, uShade, inside);
reflectedLight.indirectDiffuse *= sky;
reflectedLight.indirectSpecular *= sky * sky;
float room = 0.55 + 0.75 * rooms(vSpot);
// Lamps hang from the ceiling: floors catch more than walls and ceilings.
room *= mix(1.0, 0.74 + 0.3 * worldNormal.y + 0.12 * worldNormal.x, uWalk);
// Sliced walls and slabs show their back faces: solid, not a lit room.
if (!gl_FrontFacing) room *= 1.0 - 0.86 * uCut;
reflectedLight.indirectDiffuse += diffuseColor.rgb * LAMP * inside * uLamp * room;
totalEmissiveRadiance += PICK * vSelected * (0.35 + 0.25 * uPulse);
totalEmissiveRadiance += vec3(0.32, 0.55, 1.0) * vFresh * vFresh * 0.5;
`;

export class Twin {
  readonly group = new THREE.Group();
  readonly heightMesh: THREE.Mesh;
  readonly pickMesh: THREE.Mesh;
  /** Row number in the state textures for each element id. */
  readonly rows: Map<number, number>;
  readonly plan: Float32Array;
  readonly state: Uint8Array;
  readonly paint: Uint8Array;
  readonly data: Catalog;
  readonly items: Placed[];
  readonly box: THREE.Box3;
  ghosted = false;
  private textures: THREE.DataTexture[];
  private ghosts: THREE.Mesh[] = [];
  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[];

  constructor(
    data: Catalog,
    items: Placed[],
    geometry: { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry },
    box: THREE.Box3,
  ) {
    this.data = data;
    this.items = items;
    this.box = box;
    const bands = floorBands(items);
    const bandIndex = items.map((p) => bandOf(p, bands));
    this.rows = new Map(data.parts.map((p, i) => [p.id, i]));
    const height = Math.max(1, Math.ceil(data.parts.length / WIDTH));
    this.plan = new Float32Array(WIDTH * height * 4);
    this.state = new Uint8Array(WIDTH * height * 4);
    this.paint = new Uint8Array(WIDTH * height * 4);
    const starts = buildOrder(items, bandIndex);
    data.parts.forEach((_, i) => {
      this.plan[i * 4] = bandIndex[i];
      this.plan[i * 4 + 1] = starts[i];
      this.plan[i * 4 + 2] = (Math.sin(i * 127.1) * 43758.5453) % 1;
      this.plan[i * 4 + 3] = items[i].y;
      this.state[i * 4] = this.isSpace(i) ? 0 : 255;
    });
    const texture = (array: Float32Array | Uint8Array, type: THREE.TextureDataType) => {
      const t = new THREE.DataTexture(array as never, WIDTH, height, THREE.RGBAFormat, type);
      t.needsUpdate = true;
      return t;
    };
    this.textures = [
      texture(this.plan, THREE.FloatType),
      texture(this.state, THREE.UnsignedByteType),
      texture(this.paint, THREE.UnsignedByteType),
    ];
    const own = {
      uPlan: { value: this.textures[0] },
      uState: { value: this.textures[1] },
      uPaint: { value: this.textures[2] },
    };
    const keep = <T extends THREE.Material>(m: T, key: string) => {
      m.customProgramCacheKey = () => "studio-" + key;
      this.materials.push(m);
      return m;
    };

    const solid = keep(
      new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide }),
      "solid",
    );
    solid.onBeforeCompile = (shader) => {
      moveVertices(shader, own);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\n" + fragmentPars)
        .replace("#include <color_fragment>", surfaceColor)
        // Exporters are careless about winding: always face the viewer.
        .replace(
          "#include <normal_fragment_maps>",
          "if (dot(normal, normalize(vViewPosition)) < 0.0) normal = -normal;",
        )
        .replace("#include <aomap_fragment>", surfaceLight);
    };

    const glass = keep(
      new THREE.MeshStandardMaterial({
        roughness: 0.06,
        metalness: 0,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        envMapIntensity: 1.7,
      }),
      "glass",
    );
    glass.onBeforeCompile = (shader) => {
      moveVertices(shader, own);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\n" + fragmentPars)
        .replace(
          "#include <color_fragment>",
          surfaceColor + "diffuseColor.a = max(min(vTint.a, 0.94) * mix(1.0, 0.35, uWalk), vSelected * 0.8);",
        )
        .replace(
          "#include <normal_fragment_maps>",
          "if (dot(normal, normalize(vViewPosition)) < 0.0) normal = -normal;",
        )
        .replace(
          "#include <aomap_fragment>",
          /* glsl */ `
          float facing = abs(dot(normal, normalize(vViewPosition)));
          float rim = pow(1.0 - facing, 4.0);
          diffuseColor.a = clamp(diffuseColor.a + rim * 0.55 * (1.0 - 0.6 * uWalk), 0.0, 1.0);
          totalEmissiveRadiance += PICK * vSelected * (0.35 + 0.25 * uPulse);
          totalEmissiveRadiance += vec3(0.32, 0.55, 1.0) * vFresh * 0.4;
          // Panes the exporter made opaque hide their room, so light the pane.
          float opaque = step(0.93, vTint.a);
          float lit = step(0.34, fract(vSeed * 7.0 + 1.0));
          totalEmissiveRadiance += LAMP * opaque * lit * uNight * (0.35 + 0.5 * fract(vSeed * 3.0 + 1.0));
          `,
        );
    };

    const ghostDepth = keep(
      new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }),
      "ghost-depth",
    );
    ghostDepth.onBeforeCompile = (s) => moveVertices(s, own, "#define GHOST\n");
    const ghost = keep(
      new THREE.MeshStandardMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        roughness: 1,
      }),
      "ghost",
    );
    ghost.onBeforeCompile = (shader) => {
      moveVertices(shader, own, "#define GHOST\n");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\n" + fragmentPars)
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
          float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          outgoingLight = mix(vec3(0.36, 0.47, 0.62), vec3(0.35, 0.55, 1.0), uNight);
          diffuseColor.a = 0.075 + 0.4 * edge * edge * edge;
          #include <opaque_fragment>`,
        );
    };

    const depth = keep(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), "depth");
    depth.onBeforeCompile = (s) => moveVertices(s, own);

    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
      const o = new THREE.Mesh(g, m);
      o.frustumCulled = false;
      o.matrixAutoUpdate = false;
      o.renderOrder = order;
      o.raycast = () => {};
      this.group.add(o);
      return o;
    };
    this.geometries = [geometry.solid, geometry.glass];
    const body = mesh(geometry.solid, solid, 0);
    body.castShadow = body.receiveShadow = true;
    body.customDepthMaterial = depth;
    this.ghosts = [
      mesh(geometry.solid, ghostDepth, 2),
      mesh(geometry.solid, ghost, 3),
      mesh(geometry.glass, ghost, 4),
    ];
    this.ghosts.forEach((g) => (g.visible = false));
    mesh(geometry.glass, glass, 5).receiveShadow = true;

    const plain = (fragment: string, key: string) => {
      const m = keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), key);
      m.toneMapped = false;
      m.onBeforeCompile = (shader) => {
        moveVertices(shader, own);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\n" + fragmentPars + "flat varying uint vItem;")
          .replace(/#include <opaque_fragment>[\s\S]*$/, fragment + "\n}");
        shader.vertexShader = shader.vertexShader
          .replace("bool gone = false;", "bool gone = false;\nflat varying uint vItem;")
          .replace("vSpot = transformed;", "vSpot = transformed;\n  vItem = aItem;");
      };
      return m;
    };
    this.heightMesh = new THREE.Mesh(
      geometry.solid,
      plain("gl_FragColor = vec4(vSpot.y, 0.0, 0.0, 1.0);", "height"),
    );
    const id = plain(
      `uint n = vItem + 1u;
       gl_FragColor = vec4(float(n & 255u), float((n >> 8) & 255u), float((n >> 16) & 255u), 255.0) / 255.0;`,
      "pick",
    );
    this.pickMesh = new THREE.Mesh(geometry.solid, id);
    this.pickMesh.add(new THREE.Mesh(geometry.glass, id));
    for (const o of [this.heightMesh, this.pickMesh, ...this.pickMesh.children])
      o.frustumCulled = false;
  }

  /** Materials that must follow the viewer's cutting planes. */
  setClipping(planes: readonly THREE.Plane[]) {
    for (const m of this.materials) {
      // The height map must keep the roof, or a cut would switch lamps off.
      if (m === this.heightMesh.material) continue;
      m.clippingPlanes = [...planes];
      m.clipShadows = true;
    }
  }

  isSpace(row: number) {
    return this.data.parts[row].category === "IFCSPACE";
  }

  private write(channel: number, on: (id: number, row: number) => boolean) {
    this.data.parts.forEach((p, row) => {
      this.state[row * 4 + channel] = on(p.id, row) ? 255 : 0;
    });
    this.textures[1].needsUpdate = true;
  }
  setVisible(visible: boolean[]) {
    this.write(0, (_, row) => visible[row] && !this.isSpace(row));
  }
  setSelected(ids: Set<number>) {
    this.write(1, (id) => ids.has(id));
  }
  /** Fades everything except `keep` to a glass-like shell; null restores it. */
  setFocus(keep: Set<number> | null) {
    this.ghosted = !!keep;
    this.write(2, (id) => !!keep && !keep.has(id));
    this.ghosts.forEach((g) => (g.visible = this.ghosted));
  }
  setPaint(color: (row: number) => THREE.Color | null) {
    const c = new THREE.Color();
    this.data.parts.forEach((_, row) => {
      const value = color(row);
      // Stored as a square root: the shader squares it back to linear.
      if (value) c.copy(value);
      this.paint.set(
        value ? [Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, 255] : [0, 0, 0, 0],
        row * 4,
      );
    });
    this.textures[2].needsUpdate = true;
  }
  setBands(bandIndex: number[]) {
    bandIndex.forEach((b, i) => (this.plan[i * 4] = b));
    this.textures[0].needsUpdate = true;
  }

  /** Triangles a visitor can bump into or stand on. */
  collider(keep: (category: string) => boolean) {
    const [solid, glass] = this.geometries;
    const item = solid.getAttribute("aItem").array;
    const wanted = this.data.parts.map((p) => keep(p.category));
    const parts = [solid.index!.array, glass.index!.array];
    let n = 0;
    for (const index of parts) for (let i = 0; i < index.length; i += 3) if (wanted[item[index[i]]]) n += 3;
    const out = new Uint32Array(n);
    n = 0;
    for (const index of parts)
      for (let i = 0; i < index.length; i += 3)
        if (wanted[item[index[i]]]) {
          out[n++] = index[i];
          out[n++] = index[i + 1];
          out[n++] = index[i + 2];
        }
    return { position: solid.getAttribute("position") as THREE.BufferAttribute, index: out };
  }

  dispose() {
    this.group.removeFromParent();
    for (const x of [...this.textures, ...this.materials, ...this.geometries]) x.dispose();
  }
}

const isPane = /^IFC(WINDOW|CURTAINWALL|PLATE|DOOR)$/;

/** Returns null when a model is too heavy for the studio. */
export async function buildTwin(data: Catalog): Promise<Twin | null> {
  const { model, parts } = data;
  const [samples, materials] = await Promise.all([model.getSamples(), model.getMaterials()]);
  const chunks: MeshData[][] = [];
  let vertexCount = 0,
    solidCount = 0,
    glassCount = 0;
  const area = (d: MeshData) => {
    // Bounding size is enough to tell a pane from its frame.
    const p = d.positions!;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], p[i]);
      hi[i % 3] = Math.max(hi[i % 3], p[i]);
    }
    const s = [0, 1, 2].map((k) => hi[k] - lo[k]).sort((a, b) => b - a);
    return s[0] * s[1];
  };
  const looks = new Map<MeshData, { rgba: [number, number, number, number]; glass: boolean }>();
  for (let i = 0; i < parts.length; i += 250) {
    const slice = parts.slice(i, i + 250);
    const rows = await model.getItemsGeometry(slice.map((p) => p.id));
    rows.forEach((meshes, j) => {
      const good = meshes.filter((d) => d.positions?.length && d.indices?.length);
      let pane: MeshData | undefined, best = 0;
      let clear = false;
      for (const d of good) {
        const m = materials.get(samples.get(d.sampleId!)?.material ?? -1);
        const rgba: [number, number, number, number] = m ? [m.r, m.g, m.b, m.a] : [190, 195, 202, 255];
        const glass = rgba[3] < 250;
        clear ||= glass;
        looks.set(d, { rgba, glass });
        if (isPane.test(slice[j].category) && rgba[2] >= rgba[0]) {
          const size = area(d);
          if (size > best) [pane, best] = [d, size];
        }
      }
      // Windows exported without transparency: treat the big bluish face as glass.
      if (pane && !clear && /WINDOW|CURTAIN|PLATE/.test(slice[j].category)) {
        const { rgba } = looks.get(pane)!;
        if (rgba[2] > rgba[0] + 8) looks.get(pane)!.glass = true;
      }
      for (const d of good) {
        vertexCount += d.positions!.length / 3;
        if (looks.get(d)!.glass) glassCount += d.indices!.length;
        else solidCount += d.indices!.length;
      }
      chunks.push(good);
    });
    if ((solidCount + glassCount) / 3 > MAX_TRIANGLES) return null;
  }
  if (!vertexCount) return null;

  const position = new Float32Array(vertexCount * 3);
  const normal = new Int8Array(vertexCount * 4);
  const tint = new Uint8Array(vertexCount * 4);
  const item = new Uint32Array(vertexCount);
  const solid = new Uint32Array(solidCount),
    glass = new Uint32Array(glassCount);
  let v = 0,
    s = 0,
    g = 0;
  model.object.updateMatrixWorld(true);
  const matrix = new THREE.Matrix4();
  const box = new THREE.Box3();
  const items: Placed[] = [];
  let pause = performance.now();
  for (let row = 0; row < chunks.length; row++) {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const d of chunks[row]) {
      const { rgba, glass: isGlass } = looks.get(d)!;
      const p = d.positions!,
        n = d.normals,
        index = d.indices!;
      const e = matrix.multiplyMatrices(model.object.matrixWorld, d.transform).elements;
      const first = v;
      for (let i = 0; i < p.length; i += 3, v++) {
        const x = p[i], y = p[i + 1], z = p[i + 2];
        const X = e[0] * x + e[4] * y + e[8] * z + e[12];
        const Y = e[1] * x + e[5] * y + e[9] * z + e[13];
        const Z = e[2] * x + e[6] * y + e[10] * z + e[14];
        position[v * 3] = X;
        position[v * 3 + 1] = Y;
        position[v * 3 + 2] = Z;
        if (X < minX) minX = X;
        if (X > maxX) maxX = X;
        if (Y < minY) minY = Y;
        if (Y > maxY) maxY = Y;
        if (Z < minZ) minZ = Z;
        if (Z > maxZ) maxZ = Z;
        if (n) {
          const a = n[i], b = n[i + 1], c = n[i + 2];
          const nx = e[0] * a + e[4] * b + e[8] * c;
          const ny = e[1] * a + e[5] * b + e[9] * c;
          const nz = e[2] * a + e[6] * b + e[10] * c;
          const k = 127 / (Math.hypot(nx, ny, nz) || 1);
          normal[v * 4] = nx * k;
          normal[v * 4 + 1] = ny * k;
          normal[v * 4 + 2] = nz * k;
        }
        tint.set(rgba, v * 4);
        item[v] = row;
      }
      if (isGlass) for (let i = 0; i < index.length; i++) glass[g++] = first + index[i];
      else for (let i = 0; i < index.length; i++) solid[s++] = first + index[i];
      looks.delete(d);
    }
    chunks[row] = [];
    const empty = minY === Infinity;
    items.push({
      category: parts[row].category,
      level: parts[row].level,
      y: empty ? 0 : minY,
      x: empty ? 0 : (minX + maxX) / 2,
      z: empty ? 0 : (minZ + maxZ) / 2,
    });
    if (!empty && parts[row].category !== "IFCSPACE") {
      box.expandByPoint(new THREE.Vector3(minX, minY, minZ));
      box.expandByPoint(new THREE.Vector3(maxX, maxY, maxZ));
    }
    if (performance.now() - pause > 24) {
      await new Promise((r) => setTimeout(r));
      pause = performance.now();
    }
  }

  const attributes = {
    position: new THREE.BufferAttribute(position, 3),
    normal: new THREE.BufferAttribute(normal, 4, true),
    aTint: new THREE.BufferAttribute(tint, 4, true),
    aItem: new THREE.BufferAttribute(item, 1),
  };
  const geometry = (index: Uint32Array) => {
    const out = new THREE.BufferGeometry();
    for (const [name, value] of Object.entries(attributes)) out.setAttribute(name, value);
    out.setIndex(new THREE.BufferAttribute(index, 1));
    return out;
  };
  return new Twin(data, items, { solid: geometry(solid), glass: geometry(glass) }, box);
}
