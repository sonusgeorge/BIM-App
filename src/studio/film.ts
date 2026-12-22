import * as THREE from "three";
import {
  BufferTarget,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from "mediabunny";
import type { Viewer } from "../core/viewer";
import type { Studio } from ".";
import { ease } from ".";
import { clock, dayLength } from "./sun";

export const FILM_SECONDS = 38;
const FPS = 30;
const W = 1920,
  H = 1080;
/** A pause that background windows do not slow down, unlike a timer. */
const breathe = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(0);
  });
const face = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
const span = (t: number, from: number, to: number) => THREE.MathUtils.clamp((t - from) / (to - from), 0, 1);
const fade = (t: number, from: number, to: number, soft = 0.7) =>
  Math.min(ease(span(t, from, from + soft)), 1 - ease(span(t, to - soft, to)));

export interface FilmFacts {
  title: string;
  facts: [string, string][];
}

/**
 * Directs a short presentation film from the open model and encodes it in the
 * browser. Every frame is a pure function of time and is drawn at full size and
 * encoded one by one, so a slow computer takes longer but the film is the same.
 */
export class Film {
  readonly canvas = document.createElement("canvas");
  private viewer: Viewer;
  private studio: Studio;
  private ctx: CanvasRenderingContext2D;
  private stopped = false;
  private info: FilmFacts;
  private place: string;
  private day: { rise: number; set: number };
  private center: THREE.Vector3;
  private size: THREE.Vector3;
  private spreadTop: number;

  constructor(viewer: Viewer, studio: Studio, info: FilmFacts) {
    this.viewer = viewer;
    this.studio = studio;
    this.info = info;
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext("2d", { alpha: false })!;
    this.place = /in file/.test(studio.place.name)
      ? ""
      : studio.place.name.replace(" (from file)", "");
    this.day = dayLength(studio.place, studio.moment) ?? { rise: 420, set: 1140 };
    this.center = studio.box.getCenter(new THREE.Vector3());
    this.size = studio.box.getSize(new THREE.Vector3());
    this.spreadTop = studio.storeyHeight * 1.5 * Math.max(0, studio.bands.length - 1);
  }

  stop() {
    this.stopped = true;
  }

  /**
   * Draws and encodes the whole film. Resolves with null when it was stopped,
   * or when this browser has no video encoder: then it just plays, unrecorded.
   */
  async make(progress: (part: number, saving: boolean) => void): Promise<Blob | null> {
    const { studio } = this;
    const { controls } = this.viewer.world.camera;
    const before = {
      position: controls.getPosition(new THREE.Vector3()),
      target: controls.getTarget(new THREE.Vector3()),
      moment: { ...studio.moment },
    };
    const size = { width: W, height: H, quality: new Quality({ bitrate: 7e6 }) };
    const mp4 = await getFirstEncodableVideoCodec(["avc"], size);
    const codec = mp4 ?? (await getFirstEncodableVideoCodec(["vp9", "vp8", "av1"], size));
    const output = new Output({
      format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(),
      target: new BufferTarget(),
    });
    controls.enabled = false;
    studio.holdSize(W, H);
    try {
      let source: CanvasSource | undefined;
      if (codec) {
        source = new CanvasSource(this.canvas, { codec, quality: size.quality });
        output.addVideoTrack(source, { frameRate: FPS });
        await output.start();
      }
      const started = performance.now();
      let shown = 0;
      for (let i = 0; i < FILM_SECONDS * FPS && !this.stopped; i++) {
        if (!source) {
          // Nothing to save, so keep real time instead of every frame.
          const due = ((performance.now() - started) / 1000) * FPS;
          if (due < i) await new Promise((r) => setTimeout(r, ((i - due) / FPS) * 1000));
          else i = Math.floor(due);
        }
        this.draw(i / FPS);
        await source?.add(i / FPS, 1 / FPS);
        // Let the page show the frame and hear the stop button.
        if (performance.now() - shown > 30) {
          progress(i / (FILM_SECONDS * FPS), !!source);
          await breathe();
          shown = performance.now();
        }
      }
      if (!source) return null;
      if (this.stopped) {
        await output.cancel();
        return null;
      }
      await output.finalize();
      return new Blob([output.target.buffer!], { type: mp4 ? "video/mp4" : "video/webm" });
    } finally {
      studio.holdSize();
      studio.setBuilt(1);
      studio.setSpread(0);
      studio.setMoment(before.moment);
      controls.enabled = true;
      studio.aim(before.position, before.target);
    }
  }

  /** One finished picture of the film. */
  draw(t: number) {
    this.frame(t);
    this.studio.renderNow();
    this.compose(t);
  }

  /** Puts building, sun and camera where they belong at a moment in the film. */
  frame(t: number) {
    const { studio, day } = this;
    const set = (value: number, now: number, apply: (v: number) => void) => {
      if (Math.abs(value - now) > 1e-5) apply(value);
    };
    // 0 to 11 s: it rises. 20 to 28 s: the floors open and close.
    set(span(t, 1, 11), studio.built, (v) => studio.setBuilt(v));
    set(ease(span(t, 19.5, 22.5)) * (1 - ease(span(t, 26, 28.5))), studio.spread, (v) =>
      studio.setSpread(v),
    );
    const noon = (day.rise + day.set) / 2;
    const path: [number, number][] = [
      [0, day.rise + 50],
      [11, noon - 60],
      [19.5, day.set - 85],
      [28, day.set - 48],
      [30.5, day.set - 16],
      [33, day.set + 38],
      [FILM_SECONDS, day.set + 50],
    ];
    let i = 0;
    while (i < path.length - 2 && t > path[i + 1][0]) i++;
    const m = THREE.MathUtils.lerp(path[i][1], path[i + 1][1], span(t, path[i][0], path[i + 1][0]));
    studio.setMoment({ minutes: ((m % 1440) + 1440) % 1440 });

    const open = studio.spread;
    const camera = this.viewer.world.camera.three as THREE.PerspectiveCamera;
    // The film is 16:9, cropped from whatever shape the window has.
    const half = Math.min(
      Math.tan((camera.fov * Math.PI) / 360),
      (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * 9) / 16,
    );
    const turn = 0.1 + 0.55 * ease(span(t, 0, 20)) * 1.9 - 0.5 * ease(span(t, 20, 38));
    const rise = THREE.MathUtils.degToRad(
      11 + 13 * ease(span(t, 2, 13)) + 4 * open - 13 * ease(span(t, 28, 37)),
    );
    const target = this.center.clone();
    target.y += (open * this.spreadTop) / 2 - this.size.y * 0.04;
    const back = new THREE.Vector3(
      Math.sin(turn) * Math.cos(rise),
      Math.sin(rise),
      Math.cos(turn) * Math.cos(rise),
    );
    const right = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn));
    const up = back.clone().cross(right);
    // Just far enough back that every corner of the building stays in frame.
    const { min, max } = studio.box;
    let distance = 0;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y + open * this.spreadTop])
        for (const z of [min.z, max.z]) {
          const v = new THREE.Vector3(x, y, z).sub(target);
          distance = Math.max(
            distance,
            v.dot(back) +
              Math.max(Math.abs(v.dot(up)) / (half * 0.86), Math.abs(v.dot(right)) / (half * 1.18)),
          );
        }
    distance *= 1.14 - 0.1 * ease(span(t, 2, 12)) - 0.06 * ease(span(t, 28.5, 36));
    const eye = target.clone().addScaledVector(back, distance);
    eye.y = Math.max(eye.y, studio.box.min.y + 1.4);
    // Titles sit on the left, floor names on the right: leave them room.
    const aside = distance * half * (16 / 9) * (0.2 - 0.34 * open);
    for (const v of [eye, target]) {
      v.x -= Math.cos(turn) * aside;
      v.z += Math.sin(turn) * aside;
    }
    studio.aim(eye, target);
  }

  /** Crops the live picture to 16:9 and sets the titles on it. */
  private compose(t: number) {
    const { ctx } = this;
    const from = this.viewer.world.renderer!.three.domElement;
    const scale = Math.max(W / from.width, H / from.height);
    const w = W / scale,
      h = H / scale;
    ctx.globalAlpha = 1;
    ctx.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, W, H);
    const dark = this.studio.stage.altitude < 7;
    const ink = dark ? "#ffffff" : "#13233f";
    const write = (
      text: string, x: number, y: number, size: number, alpha: number,
      weight = 400, align: CanvasTextAlign = "left",
    ) => {
      if (alpha <= 0) return;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ink;
      ctx.textAlign = align;
      ctx.font = `${weight} ${size}px ${face}`;
      ctx.letterSpacing = size > 60 ? `${-size * 0.028}px` : "0px";
      ctx.fillText(text, x, y, W - 240);
    };
    const { title, facts } = this.info;
    const open = fade(t, 0.4, 4.6);
    write(title, 120, 210, 104, open, 300);
    write(this.place, 124, 270, 34, open * 0.8);

    const rising = fade(t, 5, 12);
    if (rising > 0) {
      const { placed, total, floor } = this.studio.progress();
      write(placed.toLocaleString(), 120, 920, 84, rising, 300);
      write(placed < total ? floor : "elements in place", 124, 966, 30, rising * 0.8);
    }
    const sun = fade(t, 12.6, 19.2);
    write(clock(this.studio.moment.minutes), 120, 920, 84, sun, 300);
    write(this.place, 124, 966, 30, sun * 0.8);

    const floors = Math.min(1, Math.max(0, (this.studio.spread - 0.35) * 2.2));
    if (floors > 0) this.labels(floors, ink);

    const end = ease(span(t, 32.6, 34));
    if (end > 0) {
      const shade = ctx.createLinearGradient(0, H * 0.45, 0, H);
      shade.addColorStop(0, "rgba(6,10,22,0)");
      shade.addColorStop(1, "rgba(6,10,22,.78)");
      ctx.globalAlpha = end;
      ctx.fillStyle = shade;
      ctx.fillRect(0, H * 0.45, W, H * 0.55);
      write(title, 120, 880, 88, end, 300);
      let x = 124;
      for (const [value, label] of facts) {
        write(value, x, 958, 40, end, 600);
        const wide = ctx.measureText(value).width;
        write(label, x + wide + 12, 958, 30, end * 0.8);
        x += wide + 12 + ctx.measureText(label).width + 56;
      }
    }
    const black = Math.max(1 - ease(span(t, 0, 0.9)), ease(span(t, FILM_SECONDS - 0.9, FILM_SECONDS - 0.1)));
    if (black > 0) {
      ctx.globalAlpha = black;
      ctx.fillStyle = "#060a16";
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = 1;
  }

  private labels(alpha: number, ink: string) {
    const { ctx, studio } = this;
    const from = this.viewer.world.renderer!.three.domElement;
    const scale = Math.max(W / from.width, H / from.height);
    const camera = this.viewer.world.camera.three;
    const v = new THREE.Vector3();
    const { box } = studio;
    const lift = studio.spread * studio.storeyHeight * 1.5;
    let last = Infinity;
    studio.bands.forEach((band, i) => {
      const top = studio.bands[i + 1]?.y ?? Math.max(band.y + 1, box.max.y);
      let edge = -Infinity,
        at = 0;
      for (const X of [box.min.x, box.max.x])
        for (const Z of [box.min.z, box.max.z]) {
          v.set(X, (band.y + top) / 2 + lift * i, Z).project(camera);
          if (v.x > edge) [edge, at] = [v.x, v.y];
        }
      const x = W / 2 + (edge * from.width * scale) / 2 + 36;
      const y = Math.min(last - 40, H / 2 - (at * from.height * scale) / 2);
      last = y;
      if (y < 40) return;
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillStyle = ink;
      ctx.fillRect(x, y - 1, 54, 2);
      ctx.globalAlpha = alpha;
      ctx.font = `500 28px ${face}`;
      ctx.letterSpacing = "0px";
      ctx.textAlign = "left";
      ctx.fillText(band.names[0] ?? "", x + 70, y + 10, W - x - 100);
    });
  }
}
