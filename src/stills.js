// `launchclip stills <project>`: frames of a planned video without a render.
// The live preview's page (the one the player and the studio storyboard play)
// is loaded headless, its timeline set to each time, and the screen captured:
// one contact sheet (out ends in .jpg or .png) or a folder of PNGs. No encode,
// no audio, no render slot; seconds, for looking at a plan while it changes.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PREVIEW_DIR, buildPreview } from "./preview.js";

const SHEET = /\.(jpe?g|png)$/i;

/** The times to capture: --at "1,3.5" and/or --every 2 (default every 2 s), inside the video. → [seconds] */
export function stillTimes(duration, { at, every } = {}) {
  const end = Number(duration);
  if (!(end > 0)) throw new Error("the plan has no duration");
  const listed = at == null ? [] : String(at).split(",").map((value) => {
    const seconds = Number(value.trim());
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error(`--at takes seconds, comma-separated; got "${value}"`);
    return seconds;
  });
  const step = every == null ? (listed.length ? null : 2) : Number(every);
  if (step != null && !(step > 0)) throw new Error(`--every takes seconds above 0; got "${every}"`);
  const stepped = step ? Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => i * step) : [];
  // The last frame is a hair before the end: at the end itself the page has nothing left to draw.
  const last = Math.max(0, end - 0.05);
  return [...new Set([...listed, ...stepped].map((t) => Math.round(Math.min(t, last) * 100) / 100))].sort((a, b) => a - b);
}

/** The preview folder of the plan as it is now: built again only when the plan changed. → {dir, format} */
export async function currentPreview(project, adapters = {}) {
  const manifestFile = path.join(project, "PLAYER-MANIFEST.json");
  if (!existsSync(manifestFile)) throw new Error(`${project} is not planned yet: run launchclip finish ${project} --plan-only first`);
  const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  const sha = createHash("sha256").update(await readFile(path.join(project, manifest.story), "utf8")).digest("hex");
  const dir = path.join(project, PREVIEW_DIR);
  const built = await readFile(path.join(dir, "preview.json"), "utf8").then(JSON.parse, () => null);
  if (built?.story_sha256 !== sha || !existsSync(path.join(dir, "composition.html"))) await (adapters.buildPreview ?? buildPreview)(project, { poster: false });
  return { dir, format: manifest.format };
}

/**
 * Runs in the page: each <video> clip is put at the media time the composition shows at t (as the renderer's
 * runtime and the preview player do: data-media-start + (t - data-start) × data-playback-rate, held at the file's
 * end) and hidden outside its own stretch; resolves once every clip on screen has decoded that frame.
 */
export function seekVideos(t) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const seek = (el, target) => {
    // The frame callback is asked for before the seek: once the seek is done its frame may already be presented.
    const presented = el.requestVideoFrameCallback ? new Promise((resolve) => el.requestVideoFrameCallback(resolve)) : null;
    const seeked = new Promise((resolve) => { el.addEventListener("seeked", resolve, { once: true }); el.addEventListener("error", resolve, { once: true }); });
    el.pause();
    el.currentTime = target;
    // Decoded data first: on a slow machine `seeked` can come before it, and the still is the black video layer.
    const decoded = async () => { for (let ms = 0; el.readyState < 2 && ms < 5000; ms += 20) await wait(20); };
    // A clip the page does not draw (transparent at t) presents no frame, so that wait is capped; 300 ms was too short on a slow machine.
    return Promise.race([seeked, wait(5000)]).then(decoded).then(() => presented && el.readyState >= 2 ? Promise.race([presented, wait(1000)]) : null);
  };
  const loaded = (el) => (el.readyState >= 1 ? null : new Promise((resolve) => {
    el.preload = "auto";
    el.addEventListener("loadedmetadata", resolve, { once: true });
    el.addEventListener("error", resolve, { once: true });
    setTimeout(resolve, 5000);
  }));
  const clips = [...document.querySelectorAll("video[data-start]")].map((el) => {
    const start = Number(el.dataset.start) || 0;
    const duration = Number(el.dataset.duration) || Infinity;
    const local = t - start;
    return { el, local, on: local >= 0 && local < duration };
  });
  for (const { el, on } of clips) el.style.visibility = on ? "" : "hidden";
  const shown = clips.filter((clip) => clip.on);
  return Promise.all(shown.map(({ el }) => loaded(el))).then(() => Promise.all(shown.map(({ el, local }) => {
    const rate = Number(el.dataset.playbackRate) > 0 ? Number(el.dataset.playbackRate) : 1;
    const want = (Number(el.dataset.playbackStart ?? el.dataset.mediaStart) || 0) + local * rate;
    const end = el.duration > 0.1 ? el.duration - 0.05 : Infinity;
    const target = Math.min(want, end);
    // A clip already at that frame (the same scene in two stills) needs no seek.
    return Math.abs(el.currentTime - target) > 0.001 || el.seeking ? seek(el, target) : null;
  })));
}

/** The real capture: Chromium on the compiled page. → [{t, png: Buffer}] and, for a sheet, the sheet's bytes. */
export async function captureFrames({ dir, format, times, width, sheet }) {
  const { chromiumSearch, loadPlaywright } = await import("./demo/record.js");
  const chromium = await loadPlaywright();
  if (!chromium) throw new Error("launchclip stills needs the optional dependency playwright");
  let pinned = null;
  try { pinned = chromium.executablePath(); } catch { pinned = null; }
  const found = await chromiumSearch({ playwrightPath: pinned });
  if (!found.path) throw new Error(`launchclip stills found no browser; looked for ${found.looked.join(", ")}`);
  const browser = await chromium.launch({ executablePath: found.path });
  try {
    const page = await browser.newPage({ viewport: { width: format.width, height: format.height }, deviceScaleFactor: width / format.width });
    await page.goto(pathToFileURL(path.join(dir, "composition.html")).href, { timeout: 20000 });
    await page.waitForFunction(() => window.__timelines && Object.keys(window.__timelines).length > 0, null, { timeout: 15000 });
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 3000))]));
    const frames = [];
    for (const t of times) {
      // The timeline is set, not returned: a returned timeline would be copied out of the page.
      await page.evaluate((at) => { Object.values(window.__timelines)[0].time(at); }, t);
      await page.evaluate(seekVideos, t);
      frames.push({ t, png: await page.screenshot({ type: "png", timeout: 15000 }) });
    }
    if (!sheet) return { frames };
    // The sheet is laid out in the same browser: the frames in a grid, each with its time.
    const height = Math.round(width * format.height / format.width);
    const columns = Math.min(frames.length, format.height > format.width ? 6 : 4);
    const sheetPage = await browser.newPage({ viewport: { width: columns * (width + 8) + 8, height: 200 } });
    const cells = frames.map(({ t, png }) => `<figure><img src="data:image/png;base64,${png.toString("base64")}" width="${width}" height="${height}"><figcaption>${t.toFixed(1)} s</figcaption></figure>`).join("");
    await sheetPage.setContent(`<!doctype html><style>body{margin:0;padding:8px;background:#111;display:grid;grid-template-columns:repeat(${columns},${width}px);gap:8px;font:12px system-ui;color:#ccc}figure{margin:0}img{display:block}figcaption{padding:3px 0}</style>${cells}`);
    const type = /\.png$/i.test(sheet) ? "png" : "jpeg";
    return { frames, sheet: await sheetPage.screenshot({ type, fullPage: true, ...(type === "jpeg" ? { quality: 85 } : {}) }) };
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * options: {at, every, out (default qa/stills.jpg; a folder for PNGs), width (px a frame, default 270)}
 * adapters: {capture, buildPreview}
 * → {project, out, sheet, times, files, seconds}
 */
export async function takeStills(projectPath, options = {}, adapters = {}) {
  const started = performance.now();
  const project = path.resolve(String(projectPath));
  const { dir, format } = await currentPreview(project, adapters);
  const times = stillTimes(format.duration, options);
  const out = path.resolve(project, options.out ?? "qa/stills.jpg");
  const sheet = SHEET.test(out);
  const width = Number(options.width ?? 270);
  if (!(width >= 32 && width <= format.width)) throw new Error(`--width takes 32 to ${format.width} pixels a frame`);
  const captured = await (adapters.capture ?? captureFrames)({ dir, format, times, width, sheet: sheet ? out : null });
  let files;
  if (sheet) {
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, captured.sheet);
    files = [out];
  } else {
    await mkdir(out, { recursive: true });
    files = [];
    for (const { t, png } of captured.frames) {
      const file = path.join(out, `still-${t.toFixed(2).replace(".", "_")}.png`);
      await writeFile(file, png);
      files.push(file);
    }
  }
  return { project, out, sheet, times, files, seconds: Math.round((performance.now() - started) / 100) / 10 };
}
