import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath, geoContains } from 'd3-geo';
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { CountryFeature, CountryProps } from './data';

type Rot = [number, number];
export interface GlobeStyle { fill: (f: CountryFeature) => string; }

/**
 * Globo 3D su canvas: si gira trascinando, si ingrandisce con rotella o due dita,
 * ruota piano da solo finché nessuno lo tocca.
 */
export class Globe {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private proj = geoOrthographic().clipAngle(90).precision(0.5);
  private path = geoPath(this.proj);
  private features: CountryFeature[] = [];
  private rot: Rot = [-12, -30];
  private zoom = 1;
  private targetZoom = 1;
  private vel: Rot = [0, 0];
  private auto = true;
  private anim: { from: Rot; to: Rot; z0: number; z1: number; t0: number; dur: number } | null = null;
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  private w = 0;
  private h = 0;
  private inset = { top: 0, bottom: 0, right: 0 };
  private raf = 0;
  private running = false;
  private onPick: ((f: CountryFeature) => void) | null = null;
  fill: (f: CountryFeature) => string = () => '#e9e2cf';

  constructor(private host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'globe';
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(host);
    this.bindInput();
  }

  async load(url: string) {
    const topo = await fetch(url).then((r) => r.json());
    const fc = feature(topo, topo.objects[Object.keys(topo.objects)[0]]) as unknown as FeatureCollection<Geometry, CountryProps>;
    this.features = fc.features;
    this.resize();
  }

  setInsets(top: number, bottom: number, right = 0) {
    this.inset = { top, bottom, right };
    this.resize();
  }

  setPickHandler(h: ((f: CountryFeature) => void) | null) { this.onPick = h; }

  start() {
    if (this.running) return;
    this.running = true;
    this.host.classList.add('globe-on');
    let last = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(50, now - last);
      last = now;
      this.step(dt, now);
      this.draw();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    this.host.classList.remove('globe-on');
    cancelAnimationFrame(this.raf);
  }

  /** Ruota e ingrandisce verso un punto (per esempio il centro di un continente). null = vista iniziale. */
  focusView(view: { lon: number; lat: number; zoom: number } | null) {
    this.auto = !view;
    const to: Rot = view ? [-view.lon, -view.lat] : [this.rot[0], -25];
    this.anim = { from: [...this.rot], to, z0: this.zoom, z1: view?.zoom ?? 1, t0: performance.now(), dur: 1100 };
    this.vel = [0, 0];
  }

  private step(dt: number, now: number) {
    if (this.anim) {
      const a = this.anim;
      const t = Math.min(1, (now - a.t0) / a.dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const interp = geoInterpolate([-a.from[0], -a.from[1]], [-a.to[0], -a.to[1]]);
      const p = interp(e);
      this.rot = [-p[0], -p[1]];
      this.zoom = this.targetZoom = a.z0 + (a.z1 - a.z0) * e;
      if (t >= 1) this.anim = null;
      return;
    }
    if (this.dragging) return;
    if (Math.abs(this.vel[0]) + Math.abs(this.vel[1]) > 0.01) {
      this.rot = [this.rot[0] + this.vel[0] * dt, clampLat(this.rot[1] + this.vel[1] * dt)];
      this.vel = [this.vel[0] * 0.94, this.vel[1] * 0.94];
    } else if (this.auto && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.rot = [this.rot[0] + dt * 0.006, this.rot[1]];
    }
    this.zoom += (this.targetZoom - this.zoom) * 0.2;
  }

  private resize() {
    const r = this.host.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.canvas.style.width = r.width + 'px';
    this.canvas.style.height = r.height + 'px';
    this.draw();
  }

  private geometry() {
    const vw = this.w - this.inset.right;
    const vh = this.h - this.inset.top - this.inset.bottom;
    const base = Math.max(60, Math.min(vw, vh) * 0.44);
    return { cx: vw / 2, cy: this.inset.top + vh / 2, r: base * this.zoom };
  }

  draw() {
    if (!this.w) return;
    const { ctx } = this;
    const { cx, cy, r } = this.geometry();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    this.proj.scale(r).translate([cx, cy]).rotate([this.rot[0], this.rot[1], 0]);
    const css = getComputedStyle(this.host);
    const v = (n: string) => css.getPropertyValue(n).trim();

    // alone dell'atmosfera
    const glow = ctx.createRadialGradient(cx, cy, r * 0.95, cx, cy, r * 1.18);
    glow.addColorStop(0, v('--glow'));
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // oceano
    const sea = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    sea.addColorStop(0, v('--sea-light'));
    sea.addColorStop(1, v('--sea'));
    ctx.fillStyle = sea;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    const p = this.path.context(ctx);
    ctx.beginPath();
    p(geoGraticule10());
    ctx.strokeStyle = v('--grid');
    ctx.lineWidth = 0.6;
    ctx.stroke();

    ctx.lineJoin = 'round';
    for (const f of this.features) {
      ctx.beginPath();
      p(f);
      ctx.fillStyle = this.fill(f);
      ctx.fill();
    }
    ctx.beginPath();
    for (const f of this.features) p(f);
    ctx.strokeStyle = v('--globe-border');
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // luce: lato illuminato e ombra sul bordo
    const shade = ctx.createRadialGradient(cx - r * 0.45, cy - r * 0.5, r * 0.05, cx, cy, r * 1.02);
    shade.addColorStop(0, 'rgba(255,255,255,0.18)');
    shade.addColorStop(0.55, 'rgba(255,255,255,0)');
    shade.addColorStop(1, 'rgba(0,10,30,0.38)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- input ----
  private dragging = false;
  private bindInput() {
    const c = this.canvas;
    const pts = new Map<number, { x: number; y: number }>();
    let last = { x: 0, y: 0, t: 0 };
    let moved = 0;
    let pinch0 = 0;
    let zoom0 = 1;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragging = true;
      this.auto = false;
      this.anim = null;
      this.vel = [0, 0];
      last = { x: e.clientX, y: e.clientY, t: performance.now() };
      moved = 0;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
        zoom0 = this.targetZoom;
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0) this.targetZoom = this.zoom = clamp(zoom0 * (d / pinch0), 0.8, 4);
        moved += 10;
        return;
      }
      const now = performance.now();
      const { r } = this.geometry();
      const k = 75 / r; // gradi per pixel
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      moved += Math.abs(dx) + Math.abs(dy);
      this.rot = [this.rot[0] + dx * k, clampLat(this.rot[1] - dy * k)];
      const dt = Math.max(1, now - last.t);
      this.vel = [(dx * k) / dt, (-dy * k) / dt];
      last = { x: e.clientX, y: e.clientY, t: now };
    });
    const end = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch0 = 0;
      if (pts.size) return;
      this.dragging = false;
      if (performance.now() - last.t > 80) this.vel = [0, 0];
      if (moved < 6 && e.type === 'pointerup') this.pick(e);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.auto = false;
      this.anim = null;
      this.targetZoom = clamp(this.targetZoom * Math.exp(-e.deltaY * 0.0015), 0.8, 4);
    }, { passive: false });
  }

  private pick(e: PointerEvent) {
    if (!this.onPick) return;
    const r = this.canvas.getBoundingClientRect();
    const ll = this.proj.invert?.([e.clientX - r.left, e.clientY - r.top]);
    if (!ll || !Number.isFinite(ll[0])) return;
    const center: [number, number] = [-this.rot[0], -this.rot[1]];
    if (geoDistance(ll as [number, number], center) > Math.PI / 2) return;
    const f = this.features.find((x) => geoContains(x, ll as [number, number]));
    if (f) this.onPick(f);
  }
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const clampLat = (x: number) => clamp(x, -85, 85);
