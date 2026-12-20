/**
 * Reads the lowest inked point of a saved page without the native engine, so
 * the editor can tell before a page shrinks whether anything sits below the
 * new bottom edge.
 *
 * A page payload is JSON `{"pages": {"0": base64}}`; the base64 is the
 * engine's little-endian binary drawing (versions 1-4). Coordinates are
 * page-local device pixels.
 */

const MAX_STROKES = 10_000_000;

class Reader {
  private offset = 0;
  private readonly view: DataView;

  constructor(bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  private need(count: number): void {
    if (this.offset + count > this.view.byteLength) throw new Error('Drawing payload is truncated');
  }

  u8(): number {
    this.need(1);
    return this.view.getUint8(this.offset++);
  }

  u32(): number {
    this.need(4);
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }

  f32(): number {
    this.need(4);
    const value = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return value;
  }

  skip(count: number): void {
    this.need(count);
    this.offset += count;
  }
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Lowest y (device pixels, including half the stroke width) of visible ink in one binary drawing. */
export function drawingContentBottom(bytes: Uint8Array): number | null {
  const reader = new Reader(bytes);
  const version = reader.u32();
  if (version < 1 || version > 4) throw new Error(`Unsupported drawing version ${version}`);
  const strokeCount = reader.u32();
  if (strokeCount > MAX_STROKES) throw new Error('Drawing payload has an invalid stroke count');
  let bottom: number | null = null;
  for (let stroke = 0; stroke < strokeCount; stroke++) {
    const isEraser = reader.u8() !== 0;
    reader.u32(); // color
    const width = reader.f32();
    reader.u8(); // alpha
    const pointCount = reader.u32();
    for (let point = 0; point < pointCount; point++) {
      reader.f32(); // x
      const y = reader.f32();
      reader.skip(3 * 4); // pressure, azimuth, altitude
      const calculatedWidth = reader.f32();
      if (isEraser || !Number.isFinite(y)) continue;
      const half = Math.max(0, Number.isFinite(calculatedWidth) && calculatedWidth > 0 ? calculatedWidth : width) / 2;
      const edge = y + half;
      if (bottom === null || edge > bottom) bottom = edge;
    }
    const affected = reader.u32();
    reader.skip(affected * 4);
    if (version >= 2) reader.f32();
    if (version >= 3) reader.skip(reader.u32());
    if (version >= 4) reader.skip(reader.u32() * 3 * 4);
  }
  return bottom;
}

/** Lowest ink edge of a saved page payload in device pixels, or null when the page has no ink. */
export function payloadContentBottom(payload: string | undefined): number | null {
  if (!payload) return null;
  const parsed = JSON.parse(payload) as { pages?: Record<string, unknown> };
  let bottom: number | null = null;
  for (const encoded of Object.values(parsed.pages ?? {})) {
    if (typeof encoded !== 'string' || !encoded) continue;
    const pageBottom = drawingContentBottom(decodeBase64(encoded));
    if (pageBottom !== null && (bottom === null || pageBottom > bottom)) bottom = pageBottom;
  }
  return bottom;
}
