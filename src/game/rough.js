// The rough cut: the filmed shots end to end with the voices and a plain sound
// where each thing lands, and the whole film as contact sheets. It takes
// seconds, so a film can be put in front of somebody who has never seen it
// many times over, while it is still cheap to change.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { readWav, writeWav } from "../voice/words.js";
import { layVoices } from "./cut.js";
import { VOICE_RATE } from "./voice.js";

const execute = promisify(execFile);
const ffmpeg = (...args) => execute("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 8 << 20 });
export const ROUGH_DIR = "qa/game/rough";
/** Pictures a second on the sheets: enough to follow a joke, few enough to read. */
const SHEET_FPS = 3;
const HEAVY = /impact|thud|boom|crash|subdrop/;

/** A stand-in for each sound, so a rough can be timed by ear: low for heavy things, a click for the rest. */
export function layHits(track, solved, rate = VOICE_RATE) {
  for (const shot of solved.shots) for (const { t, sound } of shot.cues) {
    if (!sound || sound === "none") continue;
    const heavy = HEAVY.test(sound);
    const length = Math.round((heavy ? 0.45 : 0.09) * rate);
    const from = Math.round((shot.start + t) * rate);
    let phase = 0;
    for (let i = 0; i < length && from + i < track.length; i += 1) {
      const s = i / rate;
      phase += (2 * Math.PI * (heavy ? 45 + 70 * Math.exp(-s * 12) : 1100)) / rate;
      track[from + i] = Math.max(-1, Math.min(1, track[from + i] + Math.sin(phase) * Math.exp(-s * (heavy ? 8 : 45)) * (heavy ? 0.4 : 0.15)));
    }
  }
  return track;
}

export async function roughCut(project, { solved, takes }) {
  const files = solved.shots.map((shot) => path.join(project, "assets", "game", `${shot.id}.mp4`));
  const missing = solved.shots.filter((_, i) => !existsSync(files[i])).map((shot) => shot.id);
  if (missing.length) throw new Error(`not filmed yet: ${missing.join(", ")}; run launchclip game film ${project} --rough --shot ${missing.join(",")}`);
  const dir = path.join(project, ROUGH_DIR);
  await mkdir(dir, { recursive: true });
  for (const name of await readdir(dir)) if (/^sheet-\d+\.jpg$/.test(name)) await rm(path.join(dir, name));
  const samples = new Map();
  for (const [id, take] of Object.entries(takes)) samples.set(id, (await readWav(path.join(project, take.file))).samples);
  const track = layHits(layVoices(solved, (id) => samples.get(id)), solved);
  const sound = path.join(dir, "rough.wav");
  await writeWav(sound, track, VOICE_RATE);
  // Shots may have been filmed at different sizes; the rough takes the first one's.
  const { stdout } = await execute("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", files[0]]);
  const [width, height] = stdout.trim().split(",").map(Number);
  const parts = files.map((_, i) => `[${i}:v]scale=${width}:${height},setsar=1,fps=${solved.fps},trim=end_frame=${solved.shots[i].frames},setpts=PTS-STARTPTS[v${i}]`);
  const video = path.join(dir, "rough.mp4");
  await ffmpeg(...files.flatMap((file) => ["-i", file]), "-i", sound, "-filter_complex", `${parts.join(";")};${files.map((_, i) => `[v${i}]`).join("")}concat=n=${files.length}[v]`, "-map", "[v]", "-map", `${files.length}:a`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", video);
  await ffmpeg("-i", video, "-vf", `fps=${SHEET_FPS},scale=-2:400,tile=6x2:padding=4`, "-q:v", "4", path.join(dir, "sheet-%02d.jpg"));
  const said = solved.shots.flatMap((shot) => shot.lines.map((line) => `${(shot.start + line.start).toFixed(1)} s  ${line.words.map((word) => word.text).join(" ")}`));
  // What a stranger is given: the pictures and the words, never what they are meant to find.
  const page = path.join(dir, "WATCH.md");
  await writeFile(page, `# Watch this\n\nThe pictures run left to right, then down, ${SHEET_FPS} a second (sheet-01.jpg, sheet-02.jpg and so on). It is a rough: ignore how sharp it is.\n\nWhat is said, and when:\n\n${said.join("\n") || "Nobody speaks."}\n\nYou are a tired, dry-humoured parent, and also their six-year-old. Say plainly:\n\n1. The story, in four sentences, only from what you saw. Where were you lost?\n2. The moment each of you would laugh, gasp or feel something. If there is none, say so.\n3. Every shot that is confusing, too long, too short or badly framed: which sheet, which picture, what would fix it.\n4. A score from 1 to 10 from each of you. Do not be kind.\n`);
  return { video: path.relative(project, video), sheets: (await readdir(dir)).filter((name) => /^sheet-\d+\.jpg$/.test(name)).sort().map((name) => `${ROUGH_DIR}/${name}`), watch: `${ROUGH_DIR}/WATCH.md` };
}
