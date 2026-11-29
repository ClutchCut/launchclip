// A QR code for an address, so a phone can open the studio by pointing its
// camera at the screen. Bytes only, error correction level M, versions 1 to 9
// (up to 180 bytes, which is far more than an address on a tailnet needs).
// No imports: the page draws it and the tests read the same file.

// Per version at level M: [error-correction codewords per block, [blocks, data codewords per block], …]
const BLOCKS = [null, [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

// Reed-Solomon over GF(256) with the QR polynomial.
function multiply(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z;
}
function divisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) { result[j] = multiply(result[j], root); if (j + 1 < degree) result[j] ^= result[j + 1]; }
    root = multiply(root, 2);
  }
  return result;
}
function remainder(data, by) {
  const result = new Array(by.length).fill(0);
  for (const byte of data) { const factor = byte ^ result.shift(); result.push(0); by.forEach((coefficient, i) => { result[i] ^= multiply(coefficient, factor); }); }
  return result;
}

const dataCodewords = (version) => BLOCKS[version].slice(1).reduce((sum, [count, size]) => sum + count * size, 0);

/**
 * text → {size, modules}: modules[y][x] is true where the code is dark. A quiet
 * border of four modules belongs around it when it is drawn.
 * Throws when the text is longer than a version 9 code holds (180 bytes).
 */
export function qrCode(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  const version = BLOCKS.findIndex((entry, index) => index > 0 && bytes.length + 2 <= dataCodewords(index));
  if (version < 0) throw new Error("too long for a QR code here (180 bytes at most)");
  const capacity = dataCodewords(version), size = 17 + 4 * version;

  // Mode (bytes), length, the bytes, a terminator, then padding to the capacity.
  const bits = [];
  const push = (value, length) => { for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1); };
  push(4, 4);
  push(bytes.length, 8);
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

  // Blocks of data, each with its error correction, read out a column at a time.
  const [ecLength, ...groups] = BLOCKS[version], by = divisor(ecLength), blocks = [];
  let from = 0;
  for (const [count, length] of groups) for (let i = 0; i < count; i += 1) { const part = data.slice(from, from + length); blocks.push({ part, ec: remainder(part, by) }); from += length; }
  const stream = [];
  for (let i = 0; i < Math.max(...blocks.map((block) => block.part.length)); i += 1) for (const block of blocks) if (i < block.part.length) stream.push(block.part[i]);
  for (let i = 0; i < ecLength; i += 1) for (const block of blocks) stream.push(block.ec[i]);

  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { if (x >= 0 && x < size && y >= 0 && y < size) { modules[y][x] = Boolean(dark); fixed[y][x] = true; } };
  // The three corner squares with their light surround, the timing lines, the small squares.
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy += 1) for (let dx = -4; dx <= 4; dx += 1) { const far = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, far !== 2 && far !== 4); }
  for (let i = 8; i < size - 8; i += 1) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const centres = ALIGN[version];
  for (const cy of centres) for (const cx of centres) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const format = (mask) => {
    // Level M is 0 in the format bits; fifteen bits with their own error correction, written twice.
    let rest = mask;
    for (let i = 0; i < 10; i += 1) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const word = ((mask << 10) | rest) ^ 0x5412, bit = (i) => (word >>> i) & 1;
    for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i += 1) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const word = (version << 12) | rest;
    for (let i = 0; i < 18; i += 1) { const a = size - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, (word >>> i) & 1); set(b, a, (word >>> i) & 1); }
  }

  // The codewords go in two-module columns from the right, up then down, around everything already placed.
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) for (let j = 0; j < 2; j += 1) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      if (fixed[y][x]) continue;
      modules[y][x] = at < stream.length * 8 && ((stream[at >>> 3] >>> (7 - (at & 7))) & 1) === 1;
      at += 1;
    }
  }

  // Of the eight masks, the one that leaves the fewest long runs and the most even mix of dark and light.
  // shortcut: two of the standard's four penalty rules; any mask reads, the full scoring only picks a slightly easier one.
  let best = null;
  for (let mask = 0; mask < 8; mask += 1) {
    const tried = modules.map((row, y) => row.map((dark, x) => (fixed[y][x] ? dark : dark !== (MASKS[mask](x, y) === 0))));
    let penalty = 0, darkCount = 0;
    for (let a = 0; a < size; a += 1) for (const line of [tried[a], tried.map((row) => row[a])]) {
      let run = 1;
      for (let b = 1; b <= size; b += 1) { if (b < size && line[b] === line[b - 1]) run += 1; else { if (run >= 5) penalty += run - 2; run = 1; } }
    }
    for (const row of tried) for (const dark of row) darkCount += dark ? 1 : 0;
    penalty += Math.floor(Math.abs(darkCount / (size * size) - 0.5) * 20) * 10;
    if (!best || penalty < best.penalty) best = { penalty, mask, tried };
  }
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (!fixed[y][x]) modules[y][x] = best.tried[y][x];
  format(best.mask);
  return { size, modules };
}

/** The code as the `d` of one SVG path, a module to a unit, inside a quiet border: for a viewBox of 0 0 side side. */
export function qrPath(text, quiet = 4) {
  const { size, modules } = qrCode(text);
  let d = "";
  modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z`; }));
  return { d, side: size + quiet * 2 };
}
