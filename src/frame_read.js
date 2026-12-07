// One frame reader for every measure (docs/LEARNED_STYLES_RFC.md §4.0).
//
// Decode: Rec.709 matrix and TV range stated, accurate rounding and full
// chroma interpolation, as src/grade.js reads. ffmpeg's plain
// `format=rgb24` is a level off on some channels, and its `format=gray` is
// Rec.601 luma (a red reads 89 instead of 74), so grey frames are the Y'
// plane expanded to full range: Rec.709 Y' on encoded values.
//
// Masks before statistics: the caption band (bandRows, framesWithoutBand)
// and the ink mask (inkMask). The figure mask needs a vision check and lands
// with the look layer.

// Look measures read every LOOK_STEP-th frame (2 a second at 30 fps).
export const LOOK_STEP = 15;
const DECODE = "accurate_rnd+full_chroma_int:in_color_matrix=bt709:out_color_matrix=bt709:in_range=tv:out_range=pc";

/**
 * The -vf chain that decodes frames correctly: optional fps and crop, then a
 * scale to width × height (source size when omitted; `area` when it shrinks)
 * and rgb24 or grey (Rec.709 Y'). An image keeps ffmpeg's own conversion:
 * a JPEG is full-range BT.601 and says so.
 */
export function frameFilter({ width = null, height = null, fps = null, crop = null, format = "rgb24", image = false } = {}) {
  const size = width && height ? `${width}:${height}:` : "";
  const scale = image ? (size ? `scale=${size}flags=area` : null) : `scale=${size}flags=area+${DECODE}`;
  const out = format === "gray" ? (image ? "format=gray" : "format=yuv444p,extractplanes=y") : `format=${format}`;
  return [fps ? `fps=${fps}` : null, crop ? `crop=${crop}` : null, scale, out].filter(Boolean).join(",");
}

/** ffmpeg arguments that decode `file` to raw frames on stdout (frameFilter); at/duration/frames seek and limit. */
export function frameArgs(file, { at = null, duration = null, frames = null, ...filter } = {}) {
  const seconds = (value) => String(Math.round(Number(value) * 1000) / 1000);
  return ["-hide_banner", "-loglevel", "error",
    ...(at === null ? [] : ["-ss", seconds(Math.max(0, at))]), ...(duration === null ? [] : ["-t", seconds(duration)]),
    "-i", file, ...(frames === null ? [] : ["-frames:v", String(frames)]),
    "-vf", frameFilter(filter), "-an", "-f", "rawvideo", "pipe:1"];
}

/**
 * The caption band of a frame `height` rows tall, from detectCaptions'
 * {y, text_height_fraction} (fractions of the height): the lines' centre ±
 * 1.5 text heights (at least 4% of the height), with `pad` rows more for
 * local-contrast measures. → [firstRow, lastRow] or null.
 */
export function bandRows(captions, height, pad = 5) {
  if (!captions?.position || !Number.isFinite(captions.y)) return null;
  const half = Math.max(0.04, 1.5 * Number(captions.text_height_fraction ?? 0.03));
  return [Math.max(0, Math.floor((captions.y - half) * height) - pad), Math.min(height - 1, Math.ceil((captions.y + half) * height) + pad)];
}

/**
 * rgb24 frames with the caption band removed: each frame cropped to the
 * larger part above or below the band, so text never counts as line work
 * and no edge is drawn where the band was.
 * shortcut: drops the smaller side of the band; split into both parts when a
 * measure needs the whole picture outside the band.
 */
export function framesWithoutBand(frames, captions) {
  return frames.map((frame) => {
    const rows = bandRows(captions, frame.height);
    if (!rows) return frame;
    const above = rows[0], below = frame.height - 1 - rows[1];
    const [y0, y1] = above >= below ? [0, above] : [rows[1] + 1, frame.height];
    const height = y1 - y0;
    if (height < 16) return frame;
    const stride = frame.width * 3;
    return { ...frame, height, data: frame.data.subarray(y0 * stride, y1 * stride) };
  });
}

/**
 * Ink mask of a Y' plane (0–255, width × height): a black top-hat — the 7×7
 * grey closing minus Y' — above 0.12 where Y' is under 0.30, dilated 1 px.
 * Thin dark lines are ink; a large dark area (a night sky, a true black) is
 * not, so "non-ink p5" says whether a style has true blacks. → Uint8Array
 * (1 = ink).
 */
export function inkMask(luma, width, height) {
  const closed = erode(dilate(luma, width, height, 3), width, height, 3);
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i += 1) if (luma[i] < 0.30 * 255 && closed[i] - luma[i] > 0.12 * 255) ink[i] = 1;
  const out = new Uint8Array(ink);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (!ink[y * width + x]) continue;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < height && xx >= 0 && xx < width) out[yy * width + xx] = 1;
    }
  }
  return out;
}

// Separable max (dilate) and min (erode) over a (2r+1)² square.
const dilate = (plane, width, height, r) => rank(rank(plane, width, height, r, true, true), width, height, r, false, true);
const erode = (plane, width, height, r) => rank(rank(plane, width, height, r, true, false), width, height, r, false, false);
// Max (or min) over ±r along a row or a column, clamped at the edges; plain loops, since this runs on every pixel three times a frame.
function rank(plane, width, height, r, along, max) {
  const out = new Float32Array(plane.length), step = along ? 1 : width, last = along ? width - 1 : height - 1;
  for (let y = 0, i = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, i += 1) {
    const at = along ? x : y, from = i - Math.min(r, at) * step, to = i + Math.min(r, last - at) * step;
    let value = plane[from];
    for (let j = from + step; j <= to; j += step) { const v = plane[j]; if (max ? v > value : v < value) value = v; }
    out[i] = value;
  }
  return out;
}
