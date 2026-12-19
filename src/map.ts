import { geoCircle, geoGraticule10, geoNaturalEarth1, geoPath, geoContains, type GeoProjection } from 'd3-geo';
import 'd3-transition';
import { select, type Selection } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import type { Country, CountryFeature, GameData } from './data';
import type { LonLat } from './geo';

const SVGNS = 'http://www.w3.org/2000/svg';
const SMALL_KM2 = 5000; // gli stati più piccoli di così hanno anche un cerchietto toccabile

export type TapHandler = (p: LonLat, country: Country | undefined) => void;

export class MapView {
  readonly svg: Selection<SVGSVGElement, unknown, null, undefined>;
  private root: Selection<SVGGElement, unknown, null, undefined>;
  private overlay: Selection<SVGGElement, unknown, null, undefined>;
  private projection: GeoProjection;
  private path: ReturnType<typeof geoPath>;
  private zoomer: ZoomBehavior<SVGSVGElement, unknown>;
  private transform: ZoomTransform = zoomIdentity;
  private paths = new Map<string, SVGPathElement>();
  private marks = new Map<string, Set<string>>(); // sopravvivono al ridisegno
  private dots = new Map<string, SVGCircleElement>();
  private onTap: TapHandler | null = null;
  private width = 0;
  private height = 0;
  private inset = { top: 0, bottom: 0 };

  constructor(private el: HTMLElement, private data: GameData) {
    this.projection = geoNaturalEarth1();
    this.path = geoPath(this.projection);
    this.svg = select(el).append('svg').attr('class', 'map') as any;
    const defs = this.svg.append('defs');
    const grad = defs.append('radialGradient').attr('id', 'ocean').attr('cx', '50%').attr('cy', '45%').attr('r', '75%');
    grad.append('stop').attr('offset', '0%').style('stop-color', 'var(--ocean-light)');
    grad.append('stop').attr('offset', '100%').style('stop-color', 'var(--ocean)');
    this.root = this.svg.append('g');
    this.overlay = this.svg.append('g').attr('class', 'overlay');

    this.zoomer = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 60])
      .clickDistance(6)
      .on('zoom', (ev) => {
        this.transform = ev.transform;
        this.root.attr('transform', ev.transform.toString());
        this.svg.style('--k', String(ev.transform.k));
        this.redrawOverlay();
      });
    this.svg.call(this.zoomer).on('dblclick.zoom', null);
    this.svg.on('click', (ev: MouseEvent) => this.handleClick(ev));

    // Safari (Mac con trackpad, iPhone): il pizzico arriva come "gesture" e, se non lo fermiamo,
    // ingrandisce tutta la pagina invece della mappa: il pannello con "Avanti" finisce fuori schermo.
    let lastScale = 1;
    const node = this.svg.node()!;
    node.addEventListener('gesturestart', (e: any) => { e.preventDefault(); lastScale = 1; });
    node.addEventListener('gesturechange', (e: any) => {
      e.preventDefault();
      const r = node.getBoundingClientRect();
      const at: [number, number] = [e.clientX - r.left, e.clientY - r.top];
      this.zoomer.scaleBy(this.svg, e.scale / lastScale, at);
      lastScale = e.scale;
    });
    node.addEventListener('gestureend', (e: any) => e.preventDefault());

    new ResizeObserver(() => this.layout()).observe(el);
    this.layout();
  }

  setTapHandler(h: TapHandler | null) {
    this.onTap = h;
    this.svg.classed('tappable', !!h);
  }

  /** Spazio coperto dai pannelli in alto e in basso: la mappa si centra nella parte visibile. */
  setInsets(top: number, bottom: number) {
    if (top === this.inset.top && bottom === this.inset.bottom) return;
    this.inset = { top, bottom };
    this.width = 0;
    this.layout();
    this.lastFocus?.(false);
  }

  private lastFocus: ((animate: boolean) => void) | null = null;
  private applyTransform(t: ZoomTransform, animate: boolean) {
    if (animate) (this.svg.transition().duration(750) as any).call(this.zoomer.transform, t);
    else { this.svg.interrupt(); this.svg.call(this.zoomer.transform, t); }
  }

  private layout() {
    const r = this.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (r.width === this.width && r.height === this.height) return;
    this.width = r.width;
    this.height = r.height;
    this.svg.attr('viewBox', `0 0 ${r.width} ${r.height}`);
    // Su schermi stretti il pannello copre metà schermo: il mondo va nello spazio sopra.
    // Su schermi larghi il pannello è basso: si lascia spazio anche lì se non toglie troppo alla mappa.
    const bottom = r.width < 700 || this.inset.bottom < r.height * 0.3 ? this.inset.bottom : 0;
    this.projection.fitExtent([[8, 8 + this.inset.top], [r.width - 8, Math.max(this.inset.top + 120, r.height - 8 - bottom)]], { type: 'Sphere' } as any);
    this.zoomer.translateExtent([[-r.width * 0.5, -r.height * 0.5], [r.width * 1.5, r.height * 1.5]]).extent([[0, 0], [r.width, r.height]]);
    this.draw();
  }

  private draw() {
    const g = this.root;
    g.selectAll('*').remove();
    this.paths.clear();
    this.dots.clear();
    g.append('path').attr('class', 'sphere').attr('d', this.path({ type: 'Sphere' } as any) ?? '');
    g.append('path').attr('class', 'graticule').attr('d', this.path(geoGraticule10()) ?? '');
    const land = g.append('g').attr('class', 'land');
    for (const f of this.data.all) {
      const p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', this.path(f) ?? '');
      p.setAttribute('class', f.properties.gioca ? 'country' : 'country other');
      p.dataset.id = f.properties.id;
      land.node()!.appendChild(p);
      if (f.properties.gioca) this.paths.set(f.properties.id, p);
    }
    const dots = g.append('g').attr('class', 'dots');
    for (const c of this.data.playable) {
      if (c.area * 6371 ** 2 > SMALL_KM2) continue;
      const [x, y] = this.projection(c.centroid) ?? [0, 0];
      const d = document.createElementNS(SVGNS, 'circle');
      d.setAttribute('cx', String(x));
      d.setAttribute('cy', String(y));
      d.setAttribute('class', 'dot');
      d.dataset.id = c.id;
      dots.node()!.appendChild(d);
      this.dots.set(c.id, d);
    }
    this.hintsG = g.append('g').attr('class', 'hints');
    this.drawHints();
    this.reapplyMarks();
    this.redrawOverlay();
  }

  private handleClick(ev: MouseEvent) {
    if (!this.onTap) return;
    const [sx, sy] = this.pointer(ev);
    const [x, y] = this.transform.invert([sx, sy]);
    const ll = this.projection.invert?.([x, y]) as LonLat | undefined;
    if (!ll || !Number.isFinite(ll[0])) return;
    const target = ev.target as Element;
    const id = (target as HTMLElement).dataset?.id;
    let country = id ? this.data.byId.get(id) : undefined;
    if (!country) country = this.data.playable.find((c) => geoContains(c.feature, ll));
    this.onTap(ll, country);
  }

  private pointer(ev: MouseEvent): [number, number] {
    const r = this.svg.node()!.getBoundingClientRect();
    return [((ev.clientX - r.left) / r.width) * this.width, ((ev.clientY - r.top) / r.height) * this.height];
  }

  /** Classi di stato (giusto, sbagliato, obiettivo, livello di padronanza...) */
  mark(id: string, cls: string, on = true) {
    const set = this.marks.get(id) ?? new Set<string>();
    if (on) set.add(cls); else set.delete(cls);
    this.marks.set(id, set);
    this.paths.get(id)?.classList.toggle(cls, on);
    this.dots.get(id)?.classList.toggle(cls, on);
  }

  // Aree di aiuto (cerchi geografici: scalano con lo zoom)
  private hints: { center: LonLat; rDeg: number }[] = [];
  private hintsG: Selection<SVGGElement, unknown, null, undefined> | null = null;
  hintCircle(center: LonLat, rKm: number) {
    this.hints.push({ center, rDeg: (rKm / 6371) * (180 / Math.PI) });
    this.drawHints();
  }
  private drawHints() {
    if (!this.hintsG) return;
    this.hintsG.selectAll('*').remove();
    for (const h of this.hints) {
      this.hintsG.append('path').attr('class', 'hint-area').attr('d', this.path(geoCircle().center(h.center).radius(h.rDeg)()) ?? '');
    }
  }

  clearMarks() {
    this.hints = [];
    this.drawHints();
    for (const [id, set] of this.marks) for (const c of set) this.mark(id, c, false);
    this.marks.clear();
    this.pins = [];
    this.redrawOverlay();
  }

  private reapplyMarks() {
    for (const [id, set] of this.marks) for (const c of set) {
      this.paths.get(id)?.classList.add(c);
      this.dots.get(id)?.classList.add(c);
    }
  }

  // Segnaposto e linee disegnati sopra la mappa (non scalano con lo zoom)
  private pins: { p: LonLat; cls: string; label?: string; line?: LonLat }[] = [];
  pin(p: LonLat, cls: string, label?: string, lineTo?: LonLat) {
    this.pins.push({ p, cls, label, line: lineTo });
    this.redrawOverlay();
  }

  private screen(p: LonLat): [number, number] {
    const xy = this.projection(p) ?? [0, 0];
    return this.transform.apply(xy as [number, number]);
  }

  private redrawOverlay() {
    const o = this.overlay;
    o.selectAll('*').remove();
    for (const pin of this.pins) {
      const [x, y] = this.screen(pin.p);
      if (pin.line) {
        const [x2, y2] = this.screen(pin.line);
        o.append('line').attr('class', 'pin-line').attr('x1', x).attr('y1', y).attr('x2', x2).attr('y2', y2);
      }
      o.append('circle').attr('class', `pin ${pin.cls}`).attr('cx', x).attr('cy', y).attr('r', 7);
      if (pin.label) o.append('text').attr('class', 'pin-label').attr('x', x + 11).attr('y', y + 4).text(pin.label);
    }
  }

  private visibleHeight() {
    return Math.max(120, this.height - this.inset.top - this.inset.bottom);
  }

  private center(): [number, number] {
    return [this.width / 2, this.inset.top + this.visibleHeight() / 2];
  }

  /** Inquadra uno o più stati con un'animazione morbida. */
  focus(features: CountryFeature[] | null, maxK = 8, animate = true) {
    this.lastFocus = (a) => this.focus(features, maxK, a);
    if (!features?.length) { this.applyTransform(this.worldView(), animate); return; }
    const [[x0, y0], [x1, y1]] = this.path.bounds({ type: 'FeatureCollection', features } as any);
    const k = Math.max(1, Math.min(maxK, 0.7 / Math.max((x1 - x0) / this.width, (y1 - y0) / this.visibleHeight())));
    const t = zoomIdentity.translate(...this.center()).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    this.applyTransform(t, animate);
  }

  /** Vista del mondo intero; sui telefoni un po' più vicina, così la mappa riempie lo spazio libero. */
  private worldView(): ZoomTransform {
    if (this.width >= 700) return zoomIdentity;
    const [[, y0], [, y1]] = this.path.bounds({ type: 'Sphere' } as any);
    const k = Math.max(1, Math.min(1.6, (this.visibleHeight() * 0.92) / (y1 - y0)));
    const [cx, cy] = this.projection([12, 8]) ?? [this.width / 2, this.height / 2];
    return zoomIdentity.translate(...this.center()).scale(k).translate(-cx, -cy);
  }

  /** Inquadra un riquadro [[ovest, sud], [est, nord]] in gradi. */
  focusBox(box: [[number, number], [number, number]], maxK = 12) {
    const [[w, so], [e, n]] = box;
    const pts: LonLat[] = [];
    for (let i = 0; i <= 8; i++) {
      const lon = w + ((e - w) * i) / 8, lat = so + ((n - so) * i) / 8;
      pts.push([lon, so], [lon, n], [w, lat], [e, lat]);
    }
    this.focusPoints(pts, maxK, true, 0.92);
  }

  /** Evidenzia un gruppo di stati e attenua gli altri. */
  highlight(ids: Set<string> | null) {
    this.svg.classed('has-region', !!ids);
    for (const [id] of this.paths) this.mark(id, 'region', !!ids?.has(id));
  }

  focusPoints(points: LonLat[], maxK = 6, animate = true, fill = 0.6) {
    this.lastFocus = (a) => this.focusPoints(points, maxK, a, fill);
    const xy = points.map((p) => this.projection(p) ?? [0, 0]);
    const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.max(1, Math.min(maxK, fill / Math.max((x1 - x0 + 1) / this.width, (y1 - y0 + 1) / this.visibleHeight())));
    const t = zoomIdentity.translate(...this.center()).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    this.applyTransform(t, animate);
  }
}
