import type * as THREE from 'three';
import type { GpuTimer } from './gpuTimer';

/**
 * Lightweight frame-time / renderer.info overlay (toggle with `P`). Costs nothing while hidden:
 * no DOM writes and no renderer.info bookkeeping. Used to compare before/after each realism stage.
 */
export class PerfOverlay {
  private el: HTMLPreElement;
  private enabled = false;
  private frames = 0;
  private accum = 0;
  private worst = 0;
  private lastPaint = 0;
  private reportUntil = 0;
  private extra = '';
  private gpuTimer: GpuTimer | null = null;

  constructor(
    container: HTMLElement,
    private renderer: THREE.WebGLRenderer,
  ) {
    this.el = document.createElement('pre');
    Object.assign(this.el.style, {
      position: 'absolute',
      left: '8px',
      top: '96px',
      margin: '0',
      padding: '6px 8px',
      font: '11px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace',
      color: '#d7f5c4',
      background: 'rgba(0,0,0,0.55)',
      borderRadius: '4px',
      pointerEvents: 'none',
      zIndex: '20',
      display: 'none',
      whiteSpace: 'pre',
    } satisfies Partial<CSSStyleDeclaration>);
    container.appendChild(this.el);
  }

  /** Extra status line (e.g. the active quality tier) shown under the live readout. */
  public setExtra(text: string): void {
    this.extra = text;
  }

  public setGpuTimer(timer: GpuTimer): void {
    this.gpuTimer = timer;
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    this.el.style.display = this.enabled ? 'block' : 'none';
    // The composer renders several passes per frame: accumulate info across them, reset per tick
    this.renderer.info.autoReset = !this.enabled;
    this.frames = 0;
    this.accum = 0;
    this.worst = 0;
    this.lastPaint = performance.now();
    return this.enabled;
  }

  /** Call at the start of every frame (before rendering). */
  public beginFrame(): void {
    if (this.enabled) this.renderer.info.reset();
  }

  /** Call after rendering with the unclamped frame delta in seconds. */
  public endFrame(deltaSec: number): void {
    if (!this.enabled) return;
    const ms = deltaSec * 1000;
    this.frames++;
    this.accum += ms;
    this.worst = Math.max(this.worst, ms);

    const now = performance.now();
    if (now < this.reportUntil || now - this.lastPaint < 500) return;

    const avg = this.accum / this.frames;
    const { render, memory } = this.renderer.info;
    this.el.textContent =
      `${(1000 / avg).toFixed(0)} fps  ${avg.toFixed(1)} ms (worst ${this.worst.toFixed(1)})\n` +
      (this.gpuTimer?.available
        ? `gpu ${Number.isNaN(this.gpuTimer.recentAvg) ? '…' : this.gpuTimer.recentAvg.toFixed(1)} ms\n`
        : 'gpu timer n/a (Chrome/Edge only)\n') +
      `calls ${render.calls}  tris ${(render.triangles / 1000).toFixed(0)}k\n` +
      `geo ${memory.geometries}  tex ${memory.textures}` +
      (this.extra ? `\n${this.extra}` : '');
    this.frames = 0;
    this.accum = 0;
    this.worst = 0;
    this.lastPaint = now;
  }

  /** Replaces the live readout with a static report (e.g. benchmark results) for `ms` milliseconds. */
  public showReport(text: string, ms = 90000): void {
    if (!this.enabled) this.toggle();
    this.el.textContent = text;
    this.reportUntil = performance.now() + ms;
  }

  public dispose(): void {
    this.renderer.info.autoReset = true;
    this.el.remove();
  }
}
