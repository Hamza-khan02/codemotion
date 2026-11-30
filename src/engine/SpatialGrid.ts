/**
 * Uniform hash grid built with a counting sort every time `build` is called.
 * Allocation-free after construction; used for pointer / explosion queries so
 * that interactions only touch particles near the pointer.
 */
export class SpatialGrid {
  private cellSize: number;
  private cols = 1;
  private rows = 1;
  private cellStart: Int32Array = new Int32Array(2);
  private cellCount: Int32Array = new Int32Array(1);
  private indices: Int32Array;
  private cellOf: Int32Array;
  private capacity: number;
  private width = 1;
  private height = 1;
  private count = 0;
  private x: Float32Array | null = null;
  private y: Float32Array | null = null;

  constructor(capacity: number, cellSize = 48) {
    this.capacity = capacity;
    this.cellSize = cellSize;
    this.indices = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
  }

  ensureCapacity(capacity: number): void {
    if (capacity <= this.capacity) return;
    this.capacity = capacity;
    this.indices = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
  }

  build(x: Float32Array, y: Float32Array, count: number, width: number, height: number): void {
    this.ensureCapacity(count);
    this.x = x;
    this.y = y;
    this.count = count;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const cs = this.cellSize;
    const cols = Math.max(1, Math.ceil(this.width / cs));
    const rows = Math.max(1, Math.ceil(this.height / cs));
    if (cols !== this.cols || rows !== this.rows) {
      this.cols = cols;
      this.rows = rows;
      this.cellStart = new Int32Array(cols * rows + 1);
      this.cellCount = new Int32Array(cols * rows);
    } else {
      this.cellCount.fill(0);
    }
    const cellOf = this.cellOf;
    const cellCount = this.cellCount;
    const maxC = cols - 1;
    const maxR = rows - 1;
    for (let i = 0; i < count; i++) {
      let c = (x[i] / cs) | 0;
      let r = (y[i] / cs) | 0;
      if (c < 0) c = 0; else if (c > maxC) c = maxC;
      if (r < 0) r = 0; else if (r > maxR) r = maxR;
      const cell = r * cols + c;
      cellOf[i] = cell;
      cellCount[cell]++;
    }
    const cellStart = this.cellStart;
    cellStart[0] = 0;
    for (let i = 0; i < cols * rows; i++) cellStart[i + 1] = cellStart[i] + cellCount[i];
    cellCount.fill(0);
    const indices = this.indices;
    for (let i = 0; i < count; i++) {
      const cell = cellOf[i];
      indices[cellStart[cell] + cellCount[cell]] = i;
      cellCount[cell]++;
    }
  }

  /**
   * Writes the indices of particles within `radius` of (px, py) into `out`.
   * Returns the number of indices written.
   */
  query(px: number, py: number, radius: number, out: Int32Array): number {
    const x = this.x;
    const y = this.y;
    if (!x || !y || this.count === 0) return 0;
    const cs = this.cellSize;
    const cols = this.cols;
    const rows = this.rows;
    const c0 = Math.max(0, Math.floor((px - radius) / cs));
    const c1 = Math.min(cols - 1, Math.floor((px + radius) / cs));
    const r0 = Math.max(0, Math.floor((py - radius) / cs));
    const r1 = Math.min(rows - 1, Math.floor((py + radius) / cs));
    if (c1 < 0 || r1 < 0 || c0 >= cols || r0 >= rows) return 0;
    const r2 = radius * radius;
    const cellStart = this.cellStart;
    const indices = this.indices;
    let n = 0;
    const max = out.length;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cell = r * cols + c;
        const start = cellStart[cell];
        const end = cellStart[cell + 1];
        for (let k = start; k < end; k++) {
          const i = indices[k];
          const dx = x[i] - px;
          const dy = y[i] - py;
          if (dx * dx + dy * dy <= r2) {
            if (n >= max) return n;
            out[n++] = i;
          }
        }
      }
    }
    return n;
  }
}
