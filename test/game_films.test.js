// Films made in a browser game (src/game/, docs/guide/game-films.md): the
// stage and shot contracts, the script checks, the film clock, the voices, the
// cut, and one tiny game really filmed when a browser and ffmpeg are here.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import vm from "node:vm";
import { validateStory } from "@launchclip/core/story.mjs";
import { runCli } from "../src/cli.js";
import { recorderAvailability } from "../src/demo/record.js";
import * as motion from "../kit/game/motion.mjs";
import { handFile } from "../src/game/byhand.js";
import { installFilmClock } from "../src/game/clock.js";
import { gameDirection, gameNarration, gameStory, layVoices, withHits } from "../src/game/cut.js";
import { bledFov, chains, framingFindings, isBlank } from "../src/game/film.js";
import { compareFrames, findMoves, meant } from "../src/game/moves.js";
import { checkGameScript } from "../src/game/script.js";
import { cameraAt, framing, shotProblems, timeline, quietStretches } from "../src/game/shots.js";
import { gameProblems, stageProblems } from "../src/game/stage.js";
import { cutBetween, splitTake, togetherTakes, voiceLines } from "../src/game/voice.js";
import { getVoiceProvider } from "../src/voice/index.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const EXAMPLE = path.resolve(import.meta.dirname, "../examples/game/last-stop/film");
const readExample = async (name) => JSON.parse(await readFile(path.join(EXAMPLE, name), "utf8"));
const temporary = async (t) => { const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-game-")); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const near = (actual, expected, by = 1e-3) => assert.ok(Math.abs(actual - expected) <= by, `${actual} is not ${expected}`);

const STAGE = { places: [{ id: "yard" }], actors: [{ id: "bo" }, { id: "nan" }], cues: [{ do: "face" }] };
const SCRIPT = { beats: [{ beat: "setup", lines: [{ id: "l1", speaker: "bo", text: "Who moved it?" }, { id: "a1", speaker: null, action: "It moves.", seconds: 1 }, { id: "l2", speaker: "nan", text: "Moved what?" }] }] };
const camera = [{ at: 0, position: [0, 1, 5], target: [0, 1, 0] }];
const shots = (list, format = { width: 1080, height: 1920, fps: 30 }) => ({ schema: "launchclip.game-shots.v1", format, shots: list });
const ONE = () => shots([
  { id: "ask", lines: ["l1"], scene: { place: "yard", actors: { bo: { at: [0, 0, 0] } } }, camera },
  { id: "answer", lines: ["l2"], lead: 1, continues: true, camera: [{ at: 0, position: [0, 1, 5], target: { of: "nan", head: true } }], cues: [{ at: "l2:what", do: "face", actor: "nan", sound: "tick", shake: 0.4 }] }
]);
const TAKES = {
  l1: { seconds: 0.9, speaker: "bo", words: [{ text: "Who", start: 0, end: 0.2 }, { text: "moved", start: 0.3, end: 0.6 }, { text: "it?", start: 0.6, end: 0.8 }] },
  l2: { seconds: 0.8, speaker: "nan", words: [{ text: "Moved", start: 0, end: 0.3 }, { text: "what?", start: 0.4, end: 0.7 }] }
};

test("GAME.json opens one way, and only on this machine", () => {
  const game = { schema: "launchclip.game.v1", title: "Yard" };
  assert.deepEqual(gameProblems({ ...game, serve: { dir: ".." }, adapter: "stage.js" }), []);
  assert.deepEqual(gameProblems({ ...game, url: "http://localhost:5173" }), []);
  assert.match(gameProblems(game).join(), /one way to open/);
  assert.match(gameProblems({ ...game, url: "http://localhost:1", serve: { dir: "." } }).join(), /one way to open/);
  assert.match(gameProblems({ ...game, url: "https://example.com" }).join(), /on this machine/);
  assert.match(gameProblems({ ...game, serve: { dir: ".", page: "../secret.html" } }).join(), /inside serve\.dir/);
});

test("a stage says what is missing", () => {
  assert.match(stageProblems({ present: false }).join(), /no window\.launchclipStage/);
  assert.deepEqual(stageProblems({ present: true, functions: ["describe", "scene", "camera", "cue"] }), ["window.launchclipStage.where is missing"]);
  const functions = ["describe", "scene", "camera", "cue", "where"];
  assert.deepEqual(stageProblems({ present: true, functions, description: STAGE }), []);
  assert.match(stageProblems({ present: true, functions, description: { ...STAGE, actors: [{ id: "bo" }, { id: "bo" }] } }).join(), /"bo" twice/);
});

test("a shot list is checked against the script and the game", () => {
  assert.deepEqual(shotProblems(ONE(), { script: SCRIPT, stage: STAGE }), []);
  const found = (change) => { const doc = ONE(); change(doc.shots); return shotProblems(doc, { script: SCRIPT, stage: STAGE }).join("\n"); };
  assert.match(found((list) => { list[0].scene.place = "moon"; }), /no place "moon"/);
  assert.match(found((list) => { list[1].cues[0].do = "fly"; }), /cannot do "fly"/);
  assert.match(found((list) => { list[1].camera[0].target.of = "ghost"; }), /not in the game/);
  assert.match(found((list) => { list[1].lines = []; list[1].cues = []; }), /no shot plays "l2"/);
  assert.match(found((list) => { list[0].lines = ["l2"]; list[1].lines = ["l1"]; list[1].cues = []; }), /another order/);
  assert.match(found((list) => { list[1].cues[0].at = "l1.end"; }), /names line "l1", which this shot does not play/);
  assert.match(found((list) => { delete list[0].scene; list[0].continues = true; }), /first shot/);
});

test("the shots set the time, and moments follow the takes", () => {
  const solved = timeline(ONE(), TAKES);
  assert.equal(solved.shots[0].start, 0);
  near(solved.shots[0].lines[0].start, 0.15);
  // 0.15 + 0.9 + 0.25, on whole frames.
  near(solved.shots[0].seconds, 1.3, 1 / 30);
  assert.equal(Number.isInteger(solved.shots[0].frames), true);
  assert.equal(solved.shots[1].start, solved.shots[0].end);
  near(solved.shots[1].cues[0].t, 1.4);
  assert.throws(() => timeline(ONE(), {}), /no take/);
});

test("the camera eases, cuts, and stays with somebody", () => {
  const keys = [{ t: 0, position: [0, 0, 0], target: [0, 0, -1], fov: 40 }, { t: 2, position: [2, 0, 0], target: [0, 0, -1], fov: 20 }];
  near(cameraAt(keys, 1).position[0], 1);
  near(cameraAt(keys, 1).fov, 30);
  assert.equal(cameraAt([keys[0], { ...keys[1], ease: "cut" }], 1.9).position[0], 0);
  const follow = [{ t: 0, position: [0, 1, 5], target: { of: "bo", head: true } }];
  assert.deepEqual(cameraAt(follow, 0, () => ({ feet: [1, 0, 0], head: [1, 1.6, 0] })).target, [1, 1.6, 0]);
});

test("framing says who cannot be seen", () => {
  const frame = { width: 1080, height: 1920 };
  const view = { position: [0, 1, 5], target: [0, 1, 0], fov: 30 };
  const middle = framing(view, { feet: [0, 0, 0], head: [0, 1.2, 0] }, frame);
  near(middle.x, 0.5);
  assert.ok(middle.y < 0.5 && middle.tall > 0.3);
  const shot = { id: "s", camera: [{}], lines: [{ id: "l1" }] };
  const ids = (head, at = view) => framingFindings(shot, [{ line: "l1", speaker: "bo", seen: framing(at, { feet: [head[0], 0, 0], head }, frame) }]).map((entry) => entry.id);
  assert.deepEqual(ids([0, 1.2, 0]), []);
  assert.deepEqual(ids([3, 1.2, 0]), ["speaker-off-screen"]);
  assert.deepEqual(ids([0.65, 1.2, 0]), ["speaker-cut-off"]);
  assert.deepEqual(ids([0, 1.2, 0], { ...view, position: [0, 1, 20] }), ["speaker-small"]);
  // The picture inside the bleed keeps the field of view it was given.
  near(Math.tan((bledFov(40, 1920, 64) * Math.PI) / 360) / Math.tan((40 * Math.PI) / 360), 2048 / 1920);
  assert.deepEqual(chains([{ id: "a" }, { id: "b", continues: true }, { id: "c" }]).map((chain) => chain.length), [2, 1]);
});

test("the example's script passes, and each fault is named", async () => {
  const script = await readExample("SCRIPT.json");
  const passed = checkGameScript(script, { duration: 17 });
  assert.deepEqual(passed.errors, []);
  assert.deepEqual(passed.warnings, []);
  const line = (copy, id) => copy.beats.flatMap((beat) => beat.lines).find((entry) => entry.id === id);
  const found = (list, change) => { const copy = structuredClone(script); change(copy, (id) => line(copy, id)); return checkGameScript(copy, {})[list].map((entry) => entry.id); };
  const errors = (change) => found("errors", change);
  const warnings = (change) => found("warnings", change);
  assert.deepEqual(errors((copy) => { delete copy.build; }), ["build-wish", "build-act"]);
  assert.ok(errors((copy) => { copy.build.wish.who = "driver"; }).includes("build-wish"));
  assert.ok(errors((copy) => { copy.build.wish.shown = "l1"; }).includes("build-wish"), "a wish that is only said");
  assert.ok(errors((copy) => { copy.build.wish.shown = "a3"; }).includes("build-wish"), "a wish seen too late");
  assert.ok(errors((copy) => { copy.build.act.line = "a9"; }).includes("build-act"));
  assert.ok(errors((copy) => { copy.build.act.line = "l3"; }).includes("build-act"), "an act that is only said");
  assert.ok(warnings((copy) => { copy.build.act.line = "a1"; }).includes("early-act"));
  assert.ok(errors((copy, at) => { at("a3").reaction = "driver"; }).includes("reaction"));
  assert.ok(warnings((copy) => { copy.beats[2].lines.pop(); }).includes("ends-on-talk"));
  assert.ok(warnings((copy, at) => { for (const id of ["l1", "l2", "l3"]) at(id).text = "One two three four five six seven eight nine ten."; for (const id of ["a1", "a2", "a3", "a4", "a5"]) at(id).seconds = 1; }).includes("too-many-words"));
  assert.ok(checkGameScript(script, { duration: 8 }).errors.some((entry) => entry.id === "fits-length"));
});

const exampleTakes = (script) => Object.fromEntries(script.beats.flatMap((beat) => beat.lines).filter((entry) => entry.speaker).map((line) => {
  const words = line.text.split(" ");
  return [line.id, { seconds: words.length * 0.3, speaker: line.speaker, words: words.map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.25 })) }];
}));

test("the example's shots fit its script and make a storyboard LaunchClip accepts", async () => {
  const script = await readExample("SCRIPT.json");
  const doc = await readExample("GAME-SHOTS.json");
  assert.deepEqual(shotProblems(doc, { script }), []);
  for (const shot of doc.shots) assert.ok(existsSync(path.join(EXAMPLE, shot.file)), shot.file);
  const takes = exampleTakes(script);
  const solved = withHits(timeline(doc, takes), [{ id: "nine", hits: [{ t: 1.9, sound: "tick" }, { t: 90, sound: "late" }] }]);
  const story = gameStory(doc, solved, script);
  const narration = gameNarration(solved, takes, script);
  assert.equal(story.scenes.length, doc.shots.length);
  assert.equal(narration.words.length, narration.text.split(" ").length);
  assert.deepEqual(validateStory(story, { words: narration.words }).errors, []);
  const nine = story.scenes.find((scene) => scene.id === "nine");
  assert.deepEqual(nine.hits, [{ at: Math.round((nine.start + 1.9) * 1000) / 1000, event: "hit", cue: "tick" }], "the sound is where the picture landed");
  const lines = gameDirection(solved, script).sections.flatMap((section) => section.lines);
  assert.equal(lines[0].words[0], 0);
  assert.equal(lines.at(-1).words[1], narration.words.length - 1);
});

test("a shot written by hand is a file in the film's folder and nothing else", async (t) => {
  const found = (change) => { const doc = ONE(); doc.shots[0] = { id: "ask", lines: ["l1"], file: "shots/ask.js" }; doc.shots[1].continues = undefined; doc.shots[1].scene = { place: "yard", actors: {} }; change?.(doc.shots); return shotProblems(doc, { script: SCRIPT, stage: STAGE }).join("\n"); };
  assert.equal(found(), "");
  assert.match(found((list) => { list[0].file = "../ask.js"; }), /inside the film's folder/);
  assert.match(found((list) => { list[0].file = "/etc/ask.js"; }), /inside the film's folder/);
  assert.match(found((list) => { list[0].camera = camera; }), /belongs in that file/);
  assert.match(found((list) => { list[0].cues = [{ at: 0, do: "face" }]; }), /only be a sound/);
  assert.match(found((list) => { delete list[1].scene; list[1].continues = true; }), /written in a file/);
  const dir = await temporary(t);
  await mkdir(path.join(dir, "film"));
  await writeFile(path.join(dir, "secret.js"), "");
  await writeFile(path.join(dir, "film", "shot.js"), "");
  await writeFile(path.join(dir, "film", "notes.txt"), "");
  await symlink(path.join(dir, "secret.js"), path.join(dir, "film", "link.js"));
  const film = path.join(dir, "film");
  assert.ok((await handFile("/__launchclip/film/shot.js", film)).endsWith("shot.js"));
  assert.ok((await handFile("/__launchclip/kit/motion.mjs", film)).endsWith("motion.mjs"));
  for (const no of ["/__launchclip/film/../secret.js", "/__launchclip/film/link.js", "/__launchclip/film/notes.txt", "/__launchclip/other/shot.js"]) assert.equal(await handFile(no, film), null, no);
});

test("a film with nothing in it is named", () => {
  const frames = Buffer.alloc(512, 20);
  assert.equal(isBlank(frames), true);
  frames[300] = 90;
  assert.equal(isBlank(frames), false);
});

test("the kit's timing starts and ends where it says", () => {
  near(motion.ramp(1, 1, 2), 0); near(motion.ramp(1.5, 1, 2), 0.5); near(motion.ramp(9, 1, 2), 1);
  assert.deepEqual(motion.along(0.5, [[0, [0, 2]], [1, [2, 4]]]), [1, 3]);
  assert.equal(motion.along(9, [[0, 1], [1, 5]]), 5);
  assert.equal(motion.ring(0.9, 1), 0);
  assert.ok(Math.abs(motion.ring(3, 1)) < 1e-4, "a wobble dies away");
  near(motion.hop(0.15, 0, 0.3, 2), 2); near(motion.hop(1, 0, 0.3, 2), 0);
  assert.equal(motion.fall(10, { most: 3 }), 3);
  assert.equal(motion.tip(-1), 0);
  near(motion.blink(0.565, [0.5], 0.13), 1);
  const still = { position: [0, 1, 5], target: [0, 1, 0], fov: 40 };
  const held = motion.handheld(still, 1.3);
  assert.equal(held.fov, 40);
  assert.ok(Math.hypot(held.position[0], held.position[1] - 1) < 0.08, "it drifts, it does not wander off");
});

test("the film clock moves only when it is stepped, and deals the same chances twice", () => {
  const page = { WeakMap, Map, Math: Object.create(Math), Date, Promise, Number, performance: {}, document: { getAnimations: () => [] }, console, setTimeout };
  page.window = page;
  vm.createContext(page);
  vm.runInContext(`Math = Object.create(Math); (${installFilmClock})({ start: 0 })`, page);
  const seen = vm.runInContext(`(() => {
    const out = [];
    setTimeout(() => out.push("timer " + Math.round(performance.now())), 10);
    const every = setInterval(() => { out.push("tick"); if (out.filter((x) => x === "tick").length === 2) clearInterval(every); }, 12);
    requestAnimationFrame((t) => out.push("frame " + t));
    __launchclipClock.step(16);
    __launchclipClock.step(16);
    __launchclipClock.step(16);
    __launchclipClock.seed(4); const a = [Math.random(), Math.random()];
    __launchclipClock.seed(4); const b = [Math.random(), Math.random()];
    return { out, same: a[0] === b[0] && a[1] === b[1] && a[0] !== a[1] };
  })()`, page);
  assert.deepEqual([...seen.out], ["timer 10", "tick", "frame 16", "tick"]);
  assert.equal(seen.same, true);
});

test("a character's lines are one take, apart where they must be", () => {
  const line = (id, speaker, extra = {}) => ({ id, speaker, text: "A few words.", ...extra });
  const ids = (groups) => groups.map((group) => group.map((entry) => entry.id).join("+"));
  const lines = [line("1", "bo"), line("2", "nan"), line("3", "bo"), line("4", "bo", { speed: 1.3 }), line("5", "nan")];
  assert.deepEqual(ids(togetherTakes(lines, { same: (entry) => String(entry.speed ?? "") })), ["1+3", "2+5", "4"]);
  assert.deepEqual(ids(togetherTakes(lines, { apart: (entry) => entry.id === "3" })), ["1", "2+5", "4"]);
  assert.deepEqual(ids(togetherTakes(lines, { maxChars: 25 })), ["1+3", "2+5", "4"]);
});

test("a take is cut in the longest quiet between two lines", () => {
  const rate = 24000;
  const samples = new Float32Array(rate * 3);
  const say = (from, to) => { for (let i = from * rate; i < to * rate; i += 1) samples[Math.round(i)] = 0.3 * Math.sin(i / 20); };
  say(0.1, 0.9); say(1.0, 1.3); say(1.8, 2.7);
  near(cutBetween(samples, rate, 1.2, 1.9) / rate, 1.55, 0.03);
  const words = [["a", 0.1, 0.9], ["b.", 1.0, 1.3], ["c.", 1.8, 2.7]].map(([text, start, end]) => ({ text, start, end }));
  const [first, second] = splitTake(samples, words, [{ text: "a b." }, { text: "c." }], rate);
  assert.equal(first.words.length, 2);
  near(second.words[0].start, 0.25, 0.03);
  assert.equal(splitTake(samples, words, [{ text: "a b." }, { text: "c d." }], rate), null);
});

test("lines may talk over each other on the voice track", () => {
  const solved = { duration: 1, shots: [{ start: 0, lines: [{ id: "a", start: 0 }, { id: "b", start: 0.1 }] }] };
  const track = layVoices(solved, () => new Float32Array(20).fill(0.25), 100);
  assert.equal(track[5], 0.25);
  assert.equal(track[15], 0.5);
});

test("game voice, script and usage from the command line", { skip: mediaSkip(ffmpegMissing()) }, async (t) => {
  const dir = await temporary(t);
  await writeFile(path.join(dir, "SCRIPT.json"), JSON.stringify(await readExample("SCRIPT.json")));
  let out = "";
  const io = { stdout: { write: (text) => { out += text; } }, stderr: { write() {} } };
  await runCli(["game", "script", dir, "--duration", "17"], io);
  assert.equal(JSON.parse(out).status, "passed");
  const asked = [];
  const script = await readExample("SCRIPT.json");
  const takes = await voiceLines(dir, script, { provider: "test", voiceProvider: (name) => { const real = getVoiceProvider(name); return { synthesize: (request) => { asked.push(request); return real.synthesize(request); } }; } });
  assert.equal(asked.length, 2, "one request a character");
  assert.ok(asked.every((request) => request.whole === true));
  assert.equal(Object.keys(takes).length, 3);
  assert.ok(Object.values(takes).every((take) => existsSync(path.join(dir, take.file)) && take.words.at(-1).end <= take.seconds + 1e-6));
  await assert.rejects(runCli(["game", "fly", dir], io), /Unknown game action/);
});

const recorder = await recorderAvailability();
test("a tiny game is filmed, one frame a picture", { skip: mediaSkip(ffmpegMissing() || (recorder.ok ? false : recorder.reasons.join("; "))) }, async (t) => {
  const dir = await temporary(t);
  await mkdir(path.join(dir, "game"));
  await writeFile(path.join(dir, "game", "index.html"), `<body style="margin:0;background:#224"><div id="bo" style="position:absolute;top:40%;width:20vw;height:20vw;background:#fc4"></div><script>
    let x = 0, going = false; const bo = document.querySelector("#bo");
    const loop = () => { if (going) x += 1; bo.style.left = x + "px"; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    window.launchclipStage = {
      describe: () => ({ places: [{ id: "yard" }], actors: [{ id: "bo" }], cues: [{ do: "go" }] }),
      scene: () => { x = 0; going = false; }, camera() {}, cue() { going = true; },
      where: () => ({ feet: [0, 0, 0], head: [0, 1.4, 0] }), moved: () => x
    };</script></body>`);
  await writeFile(path.join(dir, "GAME.json"), JSON.stringify({ schema: "launchclip.game.v1", title: "Yard", serve: { dir: "game" } }));
  await writeFile(path.join(dir, "SCRIPT.json"), JSON.stringify({ title: "Go", beats: [{ beat: "setup", lines: [{ id: "a1", speaker: null, action: "Bo goes.", seconds: 1 }] }] }));
  await mkdir(path.join(dir, "shots"));
  await writeFile(path.join(dir, "shots", "stop.js"), `import { ramp } from "/__launchclip/kit/motion.mjs";
    let ready = false;
    export async function setup({ stage, run }) { stage.scene({}); await run(0.1); ready = true; }
    export function act(t, { camera, hit, once }) { if (!ready) throw new Error("not set up"); document.querySelector("#bo").style.top = 40 * ramp(t, 0, 0.5) + "%"; once("lands", t >= 0.5, () => hit("thud")); camera({ position: [0, 1, 5], target: [0, 1, 0], fov: 40 }); }`);
  await writeFile(path.join(dir, "GAME-SHOTS.json"), JSON.stringify(shots([{ id: "go", seconds: 1, scene: { place: "yard", actors: { bo: { at: [0, 0, 0] } } }, camera, cues: [{ at: 0, do: "go" }] }, { id: "stop", seconds: 1, file: "shots/stop.js" }], { width: 240, height: 426, fps: 30 })));
  let out = "";
  const io = { stdout: { write: (text) => { out += text; } }, stderr: { write() {} } };
  await runCli(["game", "look", dir], io);
  assert.equal(JSON.parse(out).status, "ready");
  assert.ok(existsSync(path.join(dir, "qa/game/look/actor-bo.jpg")));
  out = "";
  await runCli(["game", "film", dir], io);
  const filmed = JSON.parse(out);
  assert.deepEqual(filmed.page_errors, []);
  assert.deepEqual(filmed.filmed.map((shot) => shot.seconds), [1, 1]);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, "qa/game/FILM.json"), "utf8")).shots[1].hits, [{ t: 0.5, sound: "thud" }]);
  const { stdout } = await promisify(execFile)("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", path.join(dir, "assets/game/go.mp4")]);
  assert.equal(parseInt(stdout, 10), 30);
  out = "";
  await runCli(["game", "cut", dir], io);
  assert.equal(JSON.parse(out).scenes, 2);
  assert.equal(JSON.parse(await readFile(path.join(dir, "storyboard.json"), "utf8")).scenes[1].hits[0].cue, "thud");
  out = "";
  await runCli(["game", "rough", dir], io);
  const rough = JSON.parse(out);
  assert.equal(rough.sheets.length, 1);
  assert.match(await readFile(path.join(dir, rough.watch), "utf8"), /Nobody speaks/);
  const { stdout: length } = await promisify(execFile)("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(dir, rough.video)]);
  near(Number(length), 2, 0.1);
});

test("a picture that jumps or rattles is named, and one that moves is not", () => {
  const size = { width: 120, height: 210 };
  // Blotches with no pattern to them, slid about: sin of a sum, so every block looks different.
  const at = (dx, dy = 0) => Uint8Array.from({ length: size.width * size.height }, (_, i) => { const x = (i % size.width) - dx, y = Math.floor(i / size.width) - dy; return 128 + 60 * Math.sin(x * 0.31 + 2 * Math.sin(y * 0.17)) + 60 * Math.sin(y * 0.23 + 2 * Math.sin(x * 0.13)); });
  const film = (places) => places.map(([x, y], i) => (i ? compareFrames(at(...places[i - 1]), at(x, y), size) : null));
  const frames = (count, place) => Array.from({ length: count }, (_, i) => place(i));

  assert.deepEqual(findMoves(film(frames(20, (i) => [i * 2, 0]))), [], "a pan");
  assert.deepEqual(findMoves(film(frames(12, (i) => [Math.round(20 * motion.ramp(i, 2, 10)), 0]))), [], "an eased move");
  const jump = findMoves(film(frames(10, (i) => [i < 5 ? 0 : 6, 0])));
  assert.deepEqual(jump.map(({ kind, first }) => [kind, first]), [["leap", 5]]);
  const shaken = findMoves(film(frames(40, (i) => [i % 2 ? 3 : 0, 0]))).filter(({ kind }) => kind === "rattle");
  assert.equal(shaken.length, 1);
  assert.equal(shaken[0].serious, true);
  const knock = findMoves(film(frames(20, (i) => [i > 5 && i < 12 && i % 2 ? 3 : 0, 0]))).filter(({ kind }) => kind === "rattle");
  assert.deepEqual(knock, [], "a short knock");

  assert.equal(meant({ sudden: [{ at: 4.1, why: "the light comes on" }] }, 4.2), true);
  assert.equal(meant({}, 4.2), false);
  assert.match(shotProblems(shots([{ ...ONE().shots[0], sudden: [{ at: 1 }] }]), { script: SCRIPT, stage: STAGE }).join(), /sudden must list/);
});

test("nothing in the kit is somewhere else in every frame", () => {
  const still = { position: [0, 1, 10], target: [0, 1, 0], fov: 35 };
  const path = (of) => Array.from({ length: 30 }, (_, i) => of(i / 30));
  const turns = (values) => values.slice(2).filter((value, i) => (value - values[i + 1]) * (values[i + 1] - values[i]) < 0).length;
  assert.ok(turns(path((t) => motion.handheld(still, t, { shake: 1 }).position[0])) <= 8);
  assert.ok(turns(path((t) => motion.ring(t, 0, { rate: 20, dies: 0 }))) <= 9);
  assert.ok(Math.abs(motion.ring(1 / 30, 0)) < 0.4);
});

test("a shot can carry a title, and a long stretch with nothing to hear is named", () => {
  const camera = [{ at: 0, position: [0, 1, 4], target: [0, 1, 0] }];
  const shot = (id, extra) => ({ id, seconds: 3, scene: { place: "yard" }, camera, ...extra });
  const doc = { schema: "launchclip.game-shots.v1", format: { width: 1080, height: 1920, fps: 30 }, shots: [shot("open", { title: "Every toll costs a year" }), shot("wait", { mix: { music: "out" } }), shot("still", { mix: { music: "out" }, cues: [{ at: 2.5, sound: "thud" }] })] };
  assert.deepEqual(shotProblems(doc), []);
  assert.match(shotProblems({ ...doc, shots: [shot("open", { title: "x".repeat(37) })] }).join(), /title must be words/);
  const solved = timeline(doc, {});
  assert.deepEqual(gameStory(doc, solved, { title: "Bell" }).scenes[0].params.callouts, [{ text: "Every toll costs a year" }]);
  const [quiet, ...more] = quietStretches(solved);
  assert.deepEqual([quiet.start, quiet.end, quiet.shots, more], [3, 8.5, ["wait", "still"], []]);
});
