// `launchclip demo phone <clip>`: an app recording inside a modern phone
// (titanium rim, black bezel, a pill-shaped island, side buttons, a status
// bar), tilted a little in perspective and floating, over a blurred
// background video or a plain colour. 1080×1920, 30 fps, silent: a cutaway for
// a talking-head ad, where the app is shown whole instead of cropped.
//
// The phone and its screen mask are drawn once in the recorder's Chromium;
// ffmpeg places the recording under them. The float moves inside the
// perspective warp, which works in sub-pixel steps (an overlay offset moves
// in whole pixels and reads as a stutter).
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { recorderAvailability } from "./record.js";

const run = promisify(execFile);
export const PHONE_CANVAS = Object.freeze({ width: 1080, height: 1920, fps: 30 });
// The phone in canvas px: body, screen (inside the bezel) and the status bar the island sits in.
export const PHONE = Object.freeze({ x: 178, y: 100, width: 724, height: 1516, radius: 112, screen: { x: 200, y: 122, width: 680, height: 1472, radius: 92 }, bar: 52 });

const div = (style) => `<div style="position:absolute;${style}"></div>`;

/** The phone (transparent where the screen shows) and the screen's rounded mask, as HTML for a 1080×1920 page. */
export function phoneArt({ time = "9:41", rim = "#9a9ca1" } = {}) {
  const { x, y, width, height, radius, screen: s } = PHONE;
  const body = `<div style="position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px;border-radius:${radius}px;overflow:hidden;box-shadow:0 40px 90px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.08)">`
    + div(`left:8px;top:8px;right:8px;bottom:8px;border-radius:${radius - 8}px;box-shadow:0 0 0 30px ${rim}`)
    + div(`left:2px;top:2px;right:2px;bottom:2px;border-radius:${radius - 2}px;border:2px solid rgba(255,255,255,.35)`)
    + `<div style="position:absolute;left:8px;top:8px;right:8px;bottom:8px;border-radius:${radius - 8}px;overflow:hidden">${div(`left:${s.x - x - 8}px;top:${s.y - y - 8}px;width:${s.width}px;height:${s.height}px;border-radius:${s.radius}px;box-shadow:0 0 0 60px #050506`)}</div></div>`;
  const island = div(`left:${x + width / 2 - 100}px;top:${s.y + 14}px;width:200px;height:58px;border-radius:29px;background:#000`);
  const buttons = [[x - 5, 330, 70], [x - 5, 440, 120], [x - 5, 580, 120], [x + width - 2, 480, 180]].map(([bx, by, bh]) => div(`left:${bx}px;top:${by}px;width:7px;height:${bh}px;border-radius:3px;background:${rim}`)).join("");
  const bars = [10, 15, 20, 25].map((h) => `<i style="display:block;width:7px;height:${h}px;background:#111;border-radius:2px"></i>`).join("");
  const status = `<div style="position:absolute;left:${s.x + 62}px;top:${s.y + 24}px;font:700 30px Helvetica,Arial,sans-serif;color:#111">${time}</div>`
    + `<div style="position:absolute;left:${s.x + s.width - 180}px;top:${s.y + 28}px;display:flex;gap:10px;align-items:flex-end"><div style="display:flex;gap:4px;align-items:flex-end">${bars}</div><div style="width:46px;height:24px;border:2.5px solid #111;border-radius:8px;padding:2px;box-sizing:border-box"><div style="width:70%;height:100%;background:#111;border-radius:4px"></div></div></div>`;
  return {
    frame: `${body}${island}${buttons}${status}`,
    mask: div(`left:${s.x}px;top:${s.y}px;width:${s.width}px;height:${s.height}px;border-radius:${s.radius}px;background:#fff`)
  };
}

/** The ffmpeg filter graph: inputs 0 background (video or colour), 1 the recording, 2 the phone, 3 the mask. */
export function phoneFilter({ speed = 1, background = "video", tilt = 0.026, float = 8, period = 3.2 } = {}) {
  const { width: W, height: H, fps } = PHONE_CANVAS;
  const s = PHONE.screen;
  const v = `fps=${fps},setsar=1,format=yuv420p`;
  const drift = float ? `${float}*sin(2*PI*on/${Math.round(period * fps)})` : "0";
  const lean = Math.round(W * tilt * 2);
  const left = Math.round(W * tilt);
  const warp = `perspective=x0=${left}:y0='${drift}':x1=${W - left}:y1='${lean}+${drift}':x2=${left}:y2='${H}+${drift}':x3=${W - left}:y3='${H - lean}+${drift}':sense=destination:interpolation=cubic:eval=frame`;
  const bg = background === "video" ? `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=24:2,eq=brightness=-0.10:saturation=0.8,${v}[bg]` : `[0:v]${v}[bg]`;
  return [
    bg,
    `[1:v]setpts=PTS/${speed},scale=${s.width}:-2,crop=${s.width}:${s.height - PHONE.bar}:0:0[app]`,
    `color=c=white:s=${W}x${H}:r=${fps}[base]`,
    `[base][app]overlay=${s.x}:${s.y + PHONE.bar}:shortest=1,format=rgb24[screen]`,
    `[3:v]format=gray[mask]`,
    `[screen][mask]alphamerge[masked]`,
    `[masked][2:v]overlay=0:0,format=yuva444p,${warp}[phone]`,
    `[bg][phone]overlay=0:0:shortest=1,${v}[out]`
  ].join(";");
}

/** Draw the phone and its mask to PNGs with the recorder's Chromium. */
async function drawArt(dir, art, { availability = recorderAvailability } = {}) {
  const found = await availability();
  if (!found.chromium || !found.executablePath) throw new Error(`demo phone draws the phone in Chromium: ${found.reasons.join("; ")}`);
  const browser = await found.chromium.launch({ executablePath: found.executablePath });
  try {
    const page = await browser.newPage({ viewport: { width: PHONE_CANVAS.width, height: PHONE_CANVAS.height } });
    const files = {};
    for (const [name, html, bg] of [["frame", art.frame, "transparent"], ["mask", art.mask, "#000"]]) {
      await page.setContent(`<html><body style="margin:0;width:${PHONE_CANVAS.width}px;height:${PHONE_CANVAS.height}px;background:${bg}">${html}</body></html>`);
      files[name] = path.join(dir, `${name}.png`);
      await page.screenshot({ path: files[name], omitBackground: bg === "transparent" });
    }
    return files;
  } finally {
    await browser.close();
  }
}

/**
 * A recording in the phone → {out, duration}. clip: the app recording (portrait, any size);
 * from/duration in source seconds; speed > 1 plays it faster; background: a video to blur
 * behind it, or a colour (#rrggbb, default a dark green-grey).
 */
export async function makePhoneClip({ clip, out, from = 0, duration = null, speed = 1, background = null, tilt = 0.026, float = 8, time = "9:41", availability } = {}) {
  if (!clip) throw new Error("launchclip demo phone needs the app recording");
  if (!(speed > 0)) throw new Error("--speed must be above 0");
  const probe = async (file) => Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])).stdout);
  const length = duration ?? Math.max(0.1, ((await probe(clip)) - from) / speed);
  const work = await mkdtemp(path.join(os.tmpdir(), "launchclip-phone-"));
  try {
    const art = await drawArt(work, phoneArt({ time }), { ...(availability ? { availability } : {}) });
    const video = background && !/^#[0-9a-f]{6}$/i.test(background);
    const bgInput = video ? ["-stream_loop", "-1", "-i", background] : ["-f", "lavfi", "-i", `color=c=${(background ?? "#1d2b26").replace("#", "0x")}:s=${PHONE_CANVAS.width}x${PHONE_CANVAS.height}:r=${PHONE_CANVAS.fps}`];
    await mkdir(path.dirname(path.resolve(out)), { recursive: true });
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...bgInput, "-ss", String(from), "-i", clip, "-loop", "1", "-i", art.frame, "-loop", "1", "-i", art.mask,
      "-filter_complex", phoneFilter({ speed, background: video ? "video" : "colour", tilt, float }), "-map", "[out]", "-t", String(length), "-an", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.resolve(out)], { maxBuffer: 16 << 20 });
    return { out: path.resolve(out), duration: Math.round(length * 1000) / 1000 };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
