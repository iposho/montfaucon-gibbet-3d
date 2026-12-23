/**
 * GPU frame timer built on EXT_disjoint_timer_query_webgl2 (Chromium/Edge; Safari and Firefox do not expose it).
 * Frame time alone is useless when the browser caps requestAnimationFrame (vsync, Low Power Mode, a 30 Hz
 * display): every variant then reads exactly 33.3 ms. The GPU time is the real cost of one frame.
 * Results arrive 1–3 frames late; they are delivered through `onSample`.
 */
export class GpuTimer {
  public readonly available: boolean;
  /** Called with the GPU time of one finished frame in milliseconds. */
  public onSample: ((ms: number) => void) | null = null;
  /** Rolling average of the last samples, NaN until the first one arrives. */
  public recentAvg = NaN;

  private readonly gl: WebGL2RenderingContext | null;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  private recent: number[] = [];

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    const isGl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    this.gl = isGl2 ? gl : null;
    this.ext = isGl2 ? (gl.getExtension('EXT_disjoint_timer_query_webgl2') as GpuTimer['ext']) : null;
    this.available = !!this.gl && !!this.ext;
  }

  /** Start timing; call right before the first GPU work of the frame. Also collects finished queries. */
  public begin(): void {
    if (!this.available || this.active) return;
    this.collect();
    if (this.pending.length >= 8) return; // GPU is far behind: skip this frame rather than pile up queries
    const gl = this.gl!;
    const q = gl.createQuery();
    if (!q) return;
    gl.beginQuery(this.ext!.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  /** Stop timing; call right after the last draw of the frame. */
  public end(): void {
    if (!this.available || !this.active) return;
    this.gl!.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  private collect(): void {
    const gl = this.gl!;
    const disjoint = gl.getParameter(this.ext!.GPU_DISJOINT_EXT) as boolean;
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      gl.deleteQuery(q);
      if (disjoint) continue; // the GPU was reset/throttled while measuring: discard
      const ms = ns / 1e6;
      this.recent.push(ms);
      if (this.recent.length > 30) this.recent.shift();
      this.recentAvg = this.recent.reduce((a, b) => a + b, 0) / this.recent.length;
      this.onSample?.(ms);
    }
  }

  public dispose(): void {
    if (!this.gl) return;
    for (const q of this.pending) this.gl.deleteQuery(q);
    if (this.active) {
      this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
      this.gl.deleteQuery(this.active);
    }
    this.pending = [];
    this.active = null;
  }
}
