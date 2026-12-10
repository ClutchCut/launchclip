// The generated presenter (docs/GENERATED_PRESENTER_RFC.md): script and
// takes, prompts, personas, checks, the fal adapter against a mocked fetch,
// and a whole run with a fake provider that makes real clips with ffmpeg.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { parseFlags, runCli } from "../src/cli.js";
import { readLedger } from "../src/generate/ledger.js";
import { checkTake, grabFrames, probeMedia, wordDiff } from "../src/presenter/checks.js";
import { burnCaptions, captionChunks, captionsAss } from "../src/presenter/captions.js";
import { AUDIO_FIELDS, createFalJudge, createFalPresenter, parseJsonReply, pickResolution, takeInput } from "../src/presenter/fal.js";
import { checkPersona, loadPersona, loadSets, resolveSet } from "../src/presenter/persona.js";
import { NEVER, keyframePrompt, takePrompt } from "../src/presenter/prompt.js";
import { joinTakes, planPresenter, recordTake, runPresenter } from "../src/presenter/run.js";
import { estimateSeconds, lintScript, splitTakes } from "../src/presenter/script.js";
import { createTestVoiceProvider } from "../src/voice/index.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const run = promisify(execFile);
const PNG = path.resolve("test/fixtures/parity/assets/testsrc.png");
const SCRIPT = "Okay so nobody talks about this. Your phone camera is lying to you about your skin. The front camera smooths everything, so you buy products for problems you do not have. Here is what to do instead. Turn off the beauty filter, stand by a window, and take one photo a week. Compare the photos, not the mirror. That is the whole trick. Save this so you remember.";

async function tempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "presenter-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function writePersona(dir, extra = {}) {
  await copyFile(PNG, path.join(dir, "identity.png"));
  const persona = { id: "maya", identity_image: "identity.png", identity_rights: "owned", description: "woman in her late twenties, dark brown hair, olive skin", voice: { provider: "test", voice_id: "tone" }, set: "armchair-night", wardrobe: "an oversized cream sweater", prop: "She holds a small white wired earphone microphone near her mouth.", ...extra };
  const file = path.join(dir, "persona.json");
  await writeFile(file, JSON.stringify(persona));
  return file;
}

// These make and probe real clips: media tests, with ffmpeg.
const MEDIA = { skip: mediaSkip(ffmpegMissing()) };

// A clip of `seconds`, vertical unless told otherwise, with a tone for sound.
async function makeClip(file, seconds, { width = 270, height = 480, audio = true } = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=gray:s=${width}x${height}:d=${seconds}:r=30`];
  if (audio) args.push("-f", "lavfi", "-i", `sine=frequency=220:duration=${seconds}`);
  args.push("-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", ...(audio ? ["-c:a", "aac"] : []), file);
  await run("ffmpeg", args);
  return file;
}

// A provider stand-in: records submits, returns a clip as long as the take's audio.
function fakeProvider({ route = "lipsync", price = 0.07, shape = {}, failFirst = 0, refuse = null } = {}) {
  const submits = [];
  let failures = failFirst;
  let refusals = refuse?.times ?? 0;
  return {
    id: "fal", route, model: "fake/lip-sync",
    submits,
    async quote(take) { return { amount: price == null ? null : Math.round(price * (take.audio_seconds ?? take.seconds) * 10000) / 10000, unit: "usd" }; },
    async submit(take, tier, { startFrame, audio }) {
      submits.push({ take: take.id, tier, startFrame, audio });
      if (refusals > 0) { refusals--; throw new Error(refuse.message); }
      return { id: `${take.id}-${submits.length}`, seconds: take.audio_seconds ?? take.seconds };
    },
    async poll() {
      if (failures > 0) { failures--; return { state: "failed", error: "runner_server_error: busy" }; }
      return { state: "done" };
    },
    async fetch(job, outDir) { return { file: await makeClip(path.join(outDir, `${job.id}.mp4`), job.seconds + 0.2, shape), model: "fake/lip-sync", licence: "test licence" }; }
  };
}

test("splitTakes cuts at sentence ends into the fewest, most even takes under the cap", () => {
  const { takes, problems } = splitTakes(SCRIPT, { maxSeconds: 15 });
  assert.deepEqual(problems, []);
  assert.ok(takes.length >= 3);
  assert.ok(takes.every((take) => take.seconds <= 15));
  assert.equal(takes.map((take) => take.text).join(" "), SCRIPT);
  assert.equal(takes[0].role, "hook");
  assert.equal(takes.at(-1).role, "close");
  assert.equal(splitTakes("Just one line here.").takes[0].role, "single");
});

test("splitTakes splits a long sentence at commas and flags one it cannot fit", () => {
  const long = Array.from({ length: 8 }, (_, i) => `step ${i} is to do the thing carefully and slowly`).join(", ") + ".";
  const split = splitTakes(long, { maxSeconds: 15 });
  assert.ok(split.takes.length > 1);
  assert.deepEqual(split.problems, []);
  const run = splitTakes(`${"word ".repeat(60).trim()}.`, { maxSeconds: 15 });
  assert.equal(run.problems.length, 1);
  assert.match(run.problems[0], /over the 15 s/);
  assert.ok(estimateSeconds("one two three four five") > 2);
});

test("lintScript refuses testimonials, review claims and stage directions for a generated presenter", () => {
  assert.deepEqual(lintScript(SCRIPT).errors, []);
  const bad = lintScript("I've been using this serum for six months and it changed my skin. Honest review, not sponsored. [laughs]");
  assert.ok(bad.errors.some((error) => /first-person claim/.test(error)));
  assert.ok(bad.errors.some((error) => /personal result/.test(error)));
  assert.ok(bad.errors.some((error) => /genuine review/.test(error)));
  assert.ok(bad.errors.some((error) => /not an ad/.test(error)));
  assert.ok(bad.errors.some((error) => /stage directions/.test(error)));
  assert.ok(lintScript("As a dermatologist I can tell you this works.").errors.some((error) => /professional/.test(error)));
  // A person's own script may say they use it.
  assert.deepEqual(lintScript("I've been using this for a year.", { generated: false }).errors, []);
  const warned = lintScript("Introducing the revolutionary game-changer that will unlock everything you ever wanted from a morning routine today.");
  assert.ok(warned.warnings.some((warning) => /hook/.test(warning)));
  assert.ok(warned.warnings.some((warning) => /ad words/.test(warning)));
});

test("takePrompt: lipsync leaves the script out, native puts it in word for word; never-list and role beats", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "presenter-prompt-"));
  try {
    const { persona } = checkPersona(JSON.parse(await readFile(await writePersona(dir), "utf8")), { base: dir });
    const set = await resolveSet("armchair-night");
    const take = { id: "t1", text: 'She said "hi" to me.', seconds: 6.4, role: "hook" };
    const lipsync = takePrompt({ persona, set, take, route: "lipsync" });
    const native = takePrompt({ persona, set, take, route: "native" });
    assert.doesNotMatch(lipsync.prompt, /SCRIPT/);
    assert.match(lipsync.prompt, /Lip sync exactly to the supplied audio/);
    assert.match(native.prompt, /SCRIPT \(say exactly this/);
    assert.match(native.prompt, /"She said 'hi' to me\."/);
    assert.match(native.prompt, /6-second vertical 9:16/);
    assert.match(native.prompt, /beige armchair/);
    assert.match(native.prompt, /leaning in slightly/);
    for (const never of NEVER) assert.ok(native.prompt.includes(never));
    assert.notEqual(lipsync.hash, native.hash);
    assert.equal(takePrompt({ persona, set, take, route: "native" }).hash, native.hash);
    assert.match(keyframePrompt({ persona, set }), /mouth closed/);
    assert.throws(() => takePrompt({ persona, set, take, route: "other" }), /route/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("takePrompt: calm gestures by default (fast hands smear), lively on request; never asks for motion blur", async (t) => {
  const dir = await tempDir(t);
  const set = (await loadSets())[0];
  const persona = await loadPersona(await writePersona(dir));
  const take = { text: "Save this.", seconds: 3, role: "body" };
  const calm = takePrompt({ persona, set, take });
  assert.match(calm.prompt, /moves slowly and smoothly/);
  assert.match(calm.prompt, /gentle hand movement/);
  assert.doesNotMatch(calm.prompt, /motion blur/);
  const lively = takePrompt({ persona: { ...persona, gestures: "lively" }, set, take });
  assert.match(lively.prompt, /pinches, open palms/);
  assert.match(lively.prompt, /a little more hand movement/);
  assert.notEqual(calm.hash, lively.hash);
  assert.match(checkPersona({ ...JSON.parse(await readFile(path.join(dir, "persona.json"), "utf8")), gestures: "wild" }, { base: dir }).problems.join(" "), /gestures/);
});

test("checkPersona needs identity rights, a description and a real image, and refuses public figures", async (t) => {
  const dir = await tempDir(t);
  const ok = checkPersona(JSON.parse(await readFile(await writePersona(dir), "utf8")), { base: dir });
  assert.deepEqual(ok.problems, []);
  const bad = checkPersona({ id: "Bad Id", identity_image: "missing.png", description: "a person", set: "car-yap", wardrobe: "", public_figure: true }, { base: dir });
  assert.ok(bad.problems.some((p) => /identity_rights is required/.test(p)));
  assert.ok(bad.problems.some((p) => /public figure/.test(p)));
  assert.ok(bad.problems.some((p) => /not found/.test(p)));
  assert.ok(bad.problems.some((p) => /^id:/.test(p)));
  assert.ok(bad.problems.some((p) => /description/.test(p)));
  assert.ok((await loadSets()).length >= 6);
  await assert.rejects(resolveSet("nowhere"), /unknown set/);
  assert.equal((await resolveSet({ scene: "A garage.", framing: "medium", light: "Neon." })).id, "custom");
});

test("wordDiff hears numbers as words and names what was skipped, added and changed", () => {
  assert.equal(wordDiff("It costs 15 dollars.", "it costs fifteen dollars").accuracy, 1);
  const diff = wordDiff("save this so you remember", "please save this so you forget");
  assert.deepEqual(diff.inserted, ["please"]);
  assert.deepEqual(diff.changed, [["remember", "forget"]]);
  assert.deepEqual(wordDiff("one two three", "one three").skipped, ["two"]);
});

test("checkTake: shape, audio, length and words; nothing unchecked passes", () => {
  const media = { duration: 6, width: 1080, height: 1920, audio: true };
  const take = { text: "save this so you remember", role: "close" };
  const words = (text) => text.split(" ").map((word, i) => ({ word, start: i * 0.4, end: i * 0.4 + 0.3 }));
  const native = checkTake({ take, route: "native", media, transcript: words("save this so you remember") });
  assert.equal(native.ok, true);
  const slipped = checkTake({ take, route: "native", media, transcript: words("save this so you forget") });
  assert.equal(slipped.ok, false);
  assert.match(slipped.checks.find((check) => check.id === "words").detail, /remember→forget/);
  // Lipsync tolerates a transcription slip, not a silent stretch.
  assert.equal(checkTake({ take: { text: "one two three four five six seven eight nine ten" }, route: "lipsync", media, audioSeconds: 5.8, transcript: words("one two three four five six seven eight nine then") }).ok, true);
  assert.equal(checkTake({ take, route: "lipsync", media, audioSeconds: 7 }).checks.find((check) => check.id === "length").status, "fail");
  const flat = checkTake({ take, route: "lipsync", media: { ...media, width: 1920, height: 1080, audio: false }, audioSeconds: 5 });
  assert.deepEqual(flat.checks.filter((check) => check.status === "fail").map((check) => check.id).sort(), ["audio", "shape"]);
  const unchecked = checkTake({ take, route: "native", media });
  assert.deepEqual(unchecked.checks.filter((check) => check.status === "not-checked").map((check) => check.id).sort(), ["length", "look", "words"]);
  assert.equal(checkTake({ take, route: "native", media, look: { ok: false, problems: ["captions in frame"] } }).ok, false);
});

test("takeInput maps a take onto each model's own field names", async (t) => {
  const dir = await tempDir(t);
  const wav = path.join(dir, "t1.wav");
  await createTestVoiceProvider().synthesize({ text: "hello there", outFile: wav });
  const take = { id: "t1", prompt: "P", negative: "N", seconds: 6.2, audio_seconds: 4.1 };
  const lipsync = await takeInput({ take, route: "lipsync", startFrame: PNG, audio: wav, props: { image_url: {}, audio_url: {}, prompt: {}, resolution: { enum: ["480p", "720p", "1080p"] } } });
  assert.match(lipsync.image_url, /^data:image\/png;base64,/);
  assert.match(lipsync.audio_url, /^data:audio\/wav;base64,/);
  assert.equal(lipsync.prompt, "P");
  assert.equal(lipsync.resolution, "1080p");
  const other = await takeInput({ take, route: "lipsync", startFrame: PNG, audio: wav, props: { image: {}, audio: {} } });
  assert.ok(other.image && other.audio && !("prompt" in other));
  await assert.rejects(takeInput({ take, route: "lipsync", startFrame: PNG, audio: wav, props: { image_url: {}, prompt: {} } }), /takes no audio input/);
  const native = await takeInput({ take, route: "native", tier: "draft", startFrame: PNG, props: { image_url: {}, prompt: {}, negative_prompt: {}, generate_audio: {}, duration: { enum: ["5", "10", "15"] }, aspect_ratio: { enum: ["16:9", "9:16"] }, resolution: { enum: ["720p", "1080p"] }, seed: {} }, seed: 4 });
  assert.deepEqual({ duration: native.duration, aspect: native.aspect_ratio, audio: native.generate_audio, negative: native.negative_prompt, resolution: native.resolution, seed: native.seed }, { duration: "10", aspect: "9:16", audio: true, negative: "N", resolution: "720p", seed: 4 });
  assert.equal(pickResolution(["720p", "1080p", "4k"], "final"), "1080p");
  assert.ok(AUDIO_FIELDS.includes("audio_url"));
});

test("createFalPresenter: submit with the model's fields, poll, fetch the video; quote per second", async (t) => {
  const dir = await tempDir(t);
  const wav = path.join(dir, "t1.wav");
  await createTestVoiceProvider().synthesize({ text: "hello there friend", outFile: wav });
  const requests = [];
  const fetch = async (url, init = {}) => {
    requests.push({ url, ...init, body: init.body && JSON.parse(init.body) });
    const json = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
    const u = new URL(url);
    if (u.pathname === "/v1/models") return json({ models: [{ endpoint_id: u.searchParams.get("endpoint_id"), metadata: { license_type: "commercial" }, openapi: { components: { schemas: { LipSyncInput: { properties: { image_url: {}, audio_url: {}, prompt: {} } } } } } }] });
    if (u.pathname === "/v1/models/pricing") return json({ prices: [{ endpoint_id: u.searchParams.get("endpoint_id"), currency: "USD", unit: "seconds", unit_price: 0.05 }] });
    if (u.host === "queue.fal.run" && init.method === "POST") return json({ request_id: "r1", status_url: "https://queue.fal.run/x/requests/r1/status", response_url: "https://queue.fal.run/x/requests/r1", cancel_url: "https://queue.fal.run/x/requests/r1/cancel" });
    if (u.pathname.endsWith("/status")) return json({ status: "COMPLETED" });
    if (u.host === "queue.fal.run") return json({ video: { url: "https://v3.fal.media/files/a/take.mp4", content_type: "video/mp4" } });
    if (u.host === "v3.fal.media") return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode("video bytes").buffer };
    throw new Error(`unexpected ${url}`);
  };
  const fal = createFalPresenter({ model: "minimax/h3-max/lip-sync/image-to-video", fetch, env: { FAL_KEY: "test-key" } });
  assert.deepEqual(await fal.quote({ seconds: 6, audio_seconds: 4 }), { amount: 0.2, unit: "usd" });
  const job = await fal.submit({ id: "t1", prompt: "P", seconds: 6, audio_seconds: 4 }, "final", { startFrame: PNG, audio: wav });
  const posted = requests.find((request) => request.method === "POST").body;
  assert.deepEqual(Object.keys(posted).sort(), ["audio_url", "image_url", "prompt"]);
  assert.equal((await fal.poll(job)).state, "done");
  const out = await fal.fetch(job, dir);
  assert.equal(await readFile(out.file, "utf8"), "video bytes");
  assert.match(out.licence, /commercial/);
  assert.ok(requests.filter((request) => request.url.startsWith("https://v3.fal.media")).every((request) => !request.headers), "the key never goes to the CDN");
  await assert.rejects(fal.submit({ id: "t1", prompt: "P", seconds: 6 }, "final", { startFrame: PNG }), /needs its audio/);
  assert.throws(() => createFalPresenter({}), /name a model/);
});

test("runPresenter: voice first, quote refused without a budget, then takes made, checked, joined and labelled", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const workspace = path.join(dir, "ws");
  const provider = fakeProvider();
  const options = { script: SCRIPT, persona, provider, voice: createTestVoiceProvider(), transcribe: null, pollMs: 1 };
  await assert.rejects(runPresenter(workspace, options), /refused: pass --budget/);
  assert.equal(provider.submits.length, 0, "nothing is paid for before the quote is agreed");
  const notes = [];
  const manifest = await runPresenter(workspace, { ...options, budget: { usd: 10 }, notice: (line) => notes.push(line) });
  assert.equal(manifest.status, "ready", JSON.stringify(manifest.takes));
  assert.ok(provider.submits.every((submit) => submit.audio?.endsWith(".wav") && submit.startFrame.endsWith("identity.png")));
  assert.equal(manifest.disclosure.ai_generated, true);
  assert.equal(manifest.source.generated, true);
  assert.ok(existsSync(path.join(workspace, manifest.recording)));
  const words = JSON.parse(await readFile(path.join(workspace, manifest.words), "utf8"));
  assert.equal(words.length, SCRIPT.split(/\s+/).length);
  assert.ok(words.every((word, i) => i === 0 || word.start >= words[i - 1].start), "words run forward across takes");
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.join(workspace, manifest.recording)]);
  assert.match(stdout, /1080,1920/);
  assert.ok(Math.abs(manifest.duration - words.at(-1).end) < 1.5);
  assert.ok(notes.some((line) => /within the budget/.test(line)));
  const ledger = await readLedger(workspace);
  assert.ok(ledger.every((entry) => entry.step === "presenter" && entry.cost.unit === "usd"));
  // Again: every take is reused, nothing is paid for.
  const before = provider.submits.length;
  const again = await runPresenter(workspace, { ...options, budget: { usd: 10 } });
  assert.equal(again.status, "ready");
  assert.equal(provider.submits.length, before);
});

test("runPresenter retries a failed job, rejects a landscape take three times, then fails without a recording", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const retried = fakeProvider({ failFirst: 1 });
  const ok = await runPresenter(path.join(dir, "a"), { script: "Save this so you remember it later.", persona, provider: retried, voice: createTestVoiceProvider(), transcribe: null, budget: { usd: 5 }, pollMs: 1 });
  assert.equal(ok.status, "ready");
  assert.equal(retried.submits.length, 2);
  const flat = fakeProvider({ shape: { width: 480, height: 270 } });
  const failed = await runPresenter(path.join(dir, "b"), { script: "Save this so you remember it later.", persona, provider: flat, voice: createTestVoiceProvider(), transcribe: null, budget: { usd: 5 }, pollMs: 1 });
  assert.equal(failed.status, "failed");
  assert.equal(flat.submits.length, 3);
  assert.match(failed.takes[0].reason, /shape/);
  assert.equal(failed.recording, undefined);
});

test("runPresenter: a refused request costs nothing; a refused account stops the run at once", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const SCRIPT = "Save this so you remember it later.";
  // A request refused before it ran (a bad input, a busy queue) is retried, and the refusal is not spend.
  const blip = fakeProvider({ price: 1, refuse: { times: 1, message: "fal: POST https://queue.fal.run/x failed (422): bad input" } });
  const ok = await runPresenter(path.join(dir, "a"), { script: SCRIPT, persona, provider: blip, voice: createTestVoiceProvider(), transcribe: null, budget: { usd: 5 }, pollMs: 1 });
  assert.equal(ok.status, "ready");
  assert.equal(blip.submits.length, 2);
  const firstTry = (await readLedger(path.join(dir, "a")))[0];
  assert.equal(firstTry.cost.amount, 0);
  assert.equal(firstTry.not_submitted, true);
  const kept = (await readLedger(path.join(dir, "a")))[1];
  assert.equal(ok.spend.usd, kept.cost.amount, "only the job that ran is spend");
  assert.ok(kept.cost.amount > 0);
  // An empty balance: no retries, no spend, no recording, and the reason says so.
  const broke = fakeProvider({ refuse: { times: 9, message: 'fal: POST https://queue.fal.run/x failed (403): {"detail":"User is locked. Reason: Exhausted balance."}' } });
  const failed = await runPresenter(path.join(dir, "b"), { script: "Save this so you remember it later. Then try it tonight.", persona, provider: broke, voice: createTestVoiceProvider(), transcribe: null, budget: { usd: 5 }, maxTakeSeconds: 4, pollMs: 1 });
  assert.equal(failed.status, "failed");
  assert.equal(broke.submits.length, 1);
  assert.equal(failed.spend.usd ?? 0, 0);
  assert.ok(failed.takes.length >= 2 && failed.takes.every((take) => /Exhausted balance/.test(take.reason)));
  assert.equal(failed.recording, undefined);
});

test("runPresenter stops at the budget, and a priceless provider needs a call cap", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  await assert.rejects(runPresenter(path.join(dir, "a"), { script: SCRIPT, persona, provider: fakeProvider({ price: 1 }), voice: createTestVoiceProvider(), transcribe: null, budget: { usd: 1 }, pollMs: 1 }), /would pass the budget/);
  await assert.rejects(runPresenter(path.join(dir, "b"), { script: SCRIPT, persona, provider: fakeProvider({ price: null }), voice: createTestVoiceProvider(), transcribe: null, pollMs: 1 }), /--max-generations/);
  const capped = await runPresenter(path.join(dir, "c"), { script: "Save this so you remember it later.", persona, provider: fakeProvider({ price: null }), voice: createTestVoiceProvider(), transcribe: null, maxCalls: 2, pollMs: 1 });
  assert.equal(capped.status, "ready");
  // An attended run asks, and the yes covers the stated cap (retries included).
  const asked = [];
  const yes = await runPresenter(path.join(dir, "d"), { script: "Save this so you remember it later.", persona, provider: fakeProvider(), voice: createTestVoiceProvider(), transcribe: null, approve: async (quote) => { asked.push(quote); return true; }, pollMs: 1 });
  assert.equal(yes.status, "ready");
  assert.match(asked[0], /at most .* usd if every take needs all 3 attempts/);
});

test("planPresenter: one scene per paragraph, each with its own set and start frame; one hook and one close", async (t) => {
  const dir = await tempDir(t);
  await copyFile(PNG, path.join(dir, "car.png"));
  const persona = await writePersona(dir, { keyframes: { "car-yap": "car.png" } });
  const script = "Okay, nobody tells you this. Your front camera lies.\n\nStand by a window instead.\n\nSave this for later.";
  const plan = await planPresenter(path.join(dir, "ws"), { script, persona, set: "armchair-night,car-yap,kitchen-counter" });
  assert.deepEqual(plan.scenes.map((scene) => scene.set), ["armchair-night", "car-yap", "kitchen-counter"]);
  assert.deepEqual(plan.takes.map((take) => [take.id, take.set, take.role]), [["t1", "armchair-night", "hook"], ["t2", "car-yap", "body"], ["t3", "kitchen-counter", "close"]]);
  assert.equal(path.basename(plan.takes[1].start_frame), "car.png");
  assert.equal(path.basename(plan.takes[0].start_frame), "identity.png");
  assert.match(plan.takes[1].prompt, /driver's seat/);
  assert.match(plan.takes[2].prompt, /kitchen/i);
  assert.equal(plan.warnings.filter((warning) => /no keyframe/.test(warning)).length, 2);
  // A take never crosses a scene, and the take hash follows the scene's start frame.
  assert.notEqual(plan.takes[0].take_hash, (await planPresenter(path.join(dir, "ws2"), { script, persona, set: "car-yap,car-yap,kitchen-counter" })).takes[0].take_hash);
  await assert.rejects(planPresenter(path.join(dir, "ws3"), { script, persona, set: "armchair-night,car-yap" }), /2 sets were given .* 3 paragraph/);
  // One set: paragraphs are not scenes, and the plan is as before.
  const single = await planPresenter(path.join(dir, "ws4"), { script, persona });
  assert.equal(single.scenes, undefined);
  assert.ok(single.takes.every((take) => take.set === undefined && take.scene === undefined));
});

test("runPresenter: a multi-scene video starts each take from its scene's frame and joins them in order", MEDIA, async (t) => {
  const dir = await tempDir(t);
  await copyFile(PNG, path.join(dir, "car.png"));
  const persona = await writePersona(dir, { keyframes: { "car-yap": "car.png" } });
  const provider = fakeProvider();
  const manifest = await runPresenter(path.join(dir, "ws"), { script: "Save this for later.\n\nThen try it tonight.", persona, set: "armchair-night,car-yap", provider, voice: createTestVoiceProvider(), transcribe: null, budget: { usd: 5 }, pollMs: 1 });
  assert.equal(manifest.status, "ready");
  assert.deepEqual(provider.submits.map((submit) => path.basename(submit.startFrame)), ["identity.png", "car.png"]);
  assert.deepEqual(manifest.set, ["armchair-night", "car-yap"]);
});

test("fal judge: a vision model on fal answers the look check as JSON", async () => {
  const calls = [];
  const json = (value) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
    if (init.method === "POST") return json({ request_id: "j1", status_url: "https://queue.fal.run/r/requests/j1/status", response_url: "https://queue.fal.run/r/requests/j1" });
    if (String(url).endsWith("/status")) return json({ status: "COMPLETED" });
    return json({ output: '```json\n{"same_person": true, "has_text": true, "malformed": false, "problems": ["subtitle in tile 7"]}\n```' });
  };
  const judge = createFalJudge({ fetch, env: { FAL_KEY: "k" }, pollMs: 1 });
  const out = await judge.runStructured({ instructions: "Check.", input: "Frames.", images: [{ url: "data:image/png;base64,AA" }], schema: { type: "object" } });
  assert.deepEqual(out.value.problems, ["subtitle in tile 7"]);
  assert.match(calls[0].url, /openrouter\/router\/vision$/);
  assert.equal(calls[0].body.model, "anthropic/claude-haiku-5.5");
  assert.deepEqual(calls[0].body.image_urls, ["data:image/png;base64,AA"]);
  assert.match(calls[0].body.system_prompt, /one JSON object/);
  assert.deepEqual(parseJsonReply('Sure: {"a": 1}'), { a: 1 });
  assert.throws(() => parseJsonReply("no idea"), /no answer object/);
  // Seen live (2026-12): the model echoed the schema, then answered.
  const echoed = '{"type":"object","additionalProperties":false,"required":["has_text"],"properties":{"has_text":{"type":"boolean"}}}\n{"has_text": true, "problems": ["a {brace} in text"]}';
  assert.deepEqual(parseJsonReply(echoed, ["has_text"]), { has_text: true, problems: ["a {brace} in text"] });
});

test("the look check sees the whole take: three frames and a contact sheet", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const clip = await makeClip(path.join(dir, "take.mp4"), 9);
  const frames = await grabFrames(clip, 9, undefined, { sheet: true });
  t.after(() => rm(frames.dir, { recursive: true, force: true }));
  assert.equal(frames.files.length, 3);
  assert.equal(frames.tiles, 9);
  assert.ok((await readFile(frames.sheet)).length > 0);
});

test("a take made without a look check is looked at before it is reused, and made again when it fails", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const ws = path.join(dir, "ws");
  const options = { script: "Save this so you remember it later.", persona, voice: createTestVoiceProvider(), transcribe: null, budget: { usd: 5 }, pollMs: 1 };
  const first = fakeProvider();
  assert.equal((await runPresenter(ws, { ...options, provider: first })).status, "ready");
  // Judged now: the first file fails (a made-up subtitle), the remake passes.
  const looked = [];
  const look = async ({ file }) => { looked.push(path.basename(file)); return looked.length === 1 ? { ok: false, problems: ["subtitle text low in the frame"] } : { ok: true, problems: [] }; };
  const second = fakeProvider();
  const notes = [];
  const again = await runPresenter(ws, { ...options, provider: second, look, notice: (line) => notes.push(line) });
  assert.equal(again.status, "ready");
  assert.equal(second.submits.length, 1, "the rejected take is made again");
  assert.ok(notes.some((line) => /looked now: fail \(subtitle/.test(line)));
  const ledger = await readLedger(ws);
  const recheck = ledger.find((entry) => entry.recheck);
  assert.equal(recheck.verdict, "rejected");
  assert.equal(recheck.cost.amount, 0);
  assert.equal(again.spend.usd, Math.round(ledger.filter((entry) => !entry.recheck).reduce((sum, entry) => sum + entry.cost.amount, 0) * 10000) / 10000);
  // A look check that cannot run changes nothing: no rejection, no spend, the take is reused.
  const broken = async () => { throw new Error("judge offline"); };
  const fourth = fakeProvider();
  const kept = await runPresenter(path.join(dir, "ws-b"), { ...options, provider: fakeProvider() });
  assert.equal(kept.status, "ready");
  const reused = await runPresenter(path.join(dir, "ws-b"), { ...options, provider: fourth, look: broken });
  assert.equal(fourth.submits.length, 0);
  assert.equal(reused.status, "ready");
  // A new take whose look cannot run is accepted with look not-checked, not retried.
  const fresh = fakeProvider();
  const unjudged = await runPresenter(path.join(dir, "ws-c"), { ...options, provider: fresh, look: broken });
  assert.equal(fresh.submits.length, 1);
  assert.match(unjudged.takes[0].checks.find((check) => check.id === "look").status, /not-checked/);
  // A third run reuses the passed remake without looking again.
  const third = fakeProvider();
  await runPresenter(ws, { ...options, provider: third, look });
  assert.equal(third.submits.length, 0);
  assert.equal(looked.length, 2);
});

test("captions: a few words at a time, never ending on a small word, the spoken word highlighted", () => {
  const words = "Here's what actually works. Sit facing a window, honestly.".split(" ").map((word, index) => ({ word, start: index * 0.4, end: index * 0.4 + 0.3 }));
  const chunks = captionChunks(words).map((chunk) => chunk.words.map((entry) => entry.word).join(" "));
  assert.deepEqual(chunks, ["Here's what", "actually works.", "Sit facing", "a window,", "honestly."]);
  const ass = captionsAss(captionChunks(words));
  assert.match(ass, /PlayResX: 1080/);
  assert.equal(ass.split("\n").filter((line) => line.startsWith("Dialogue:")).length, words.length);
  assert.match(ass, /\{\\c&H004DE1FF\}works\./);
  assert.match(captionsAss(captionChunks(words), { style: "bold" }), /HONESTLY\./);
  assert.throws(() => captionsAss([], { style: "neon" }), /caption style/);
});

test("presenter captions burns the captions into the recording", MEDIA, async (t) => {
  const dir = await tempDir(t);
  await makeClip(path.join(dir, "presenter", "recording.mp4"), 2);
  await writeFile(path.join(dir, "presenter", "words.json"), JSON.stringify([{ word: "Save", start: 0.1, end: 0.4 }, { word: "this.", start: 0.5, end: 0.9 }]));
  const made = await burnCaptions(dir);
  assert.equal(made.chunks, 1);
  const probe = await probeMedia(made.file);
  assert.equal(probe.width, 1080);
  assert.equal(probe.height, 1920);
});

test("planPresenter refuses a testimonial script before anything is made, and writes prompts", async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  await assert.rejects(planPresenter(path.join(dir, "ws"), { script: "I've been using this every day and it changed my life.", persona }), /cannot speak as a customer/);
  const plan = await planPresenter(path.join(dir, "ws"), { script: SCRIPT, persona, route: "native", set: "car-yap" });
  assert.equal(plan.set.id, "car-yap");
  assert.equal(plan.start_frame_kind, "identity-image");
  assert.ok(plan.warnings.some((warning) => /no keyframe/.test(warning)));
  const markdown = await readFile(path.join(dir, "ws", "presenter", "prompts.md"), "utf8");
  assert.match(markdown, /## t1 \(hook/);
  assert.match(markdown, /SCRIPT \(say exactly this/);
});

test("the skill path: record takes made elsewhere, then join them", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const workspace = path.join(dir, "ws");
  const plan = await planPresenter(workspace, { script: "Here is the trick. Save this so you remember.", persona, route: "native", maxTakeSeconds: 3 });
  assert.equal(plan.takes.length, 2);
  for (const take of plan.takes) {
    const clip = await makeClip(path.join(dir, `${take.id}.mp4`), take.seconds);
    const words = take.text.split(" ").map((word, i) => ({ word, start: 0.2 + i * 0.3, end: 0.4 + i * 0.3 }));
    const recorded = await recordTake(workspace, { take: take.id, file: clip, madeWith: "fal:alibaba/wan-3.0/image-to-video", licence: "see provider terms", cost: "0.5usd", transcribe: async () => words });
    assert.equal(recorded.ok, true, JSON.stringify(recorded.checks));
  }
  const joined = await joinTakes(workspace);
  assert.equal(joined.takes, 2);
  assert.ok(existsSync(path.join(workspace, joined.recording)));
  const words = JSON.parse(await readFile(path.join(workspace, joined.words), "utf8"));
  assert.equal(words[0].word, "Here");
  assert.ok(words[0].start < 0.2, "trimmed to the speech");
  await assert.rejects(recordTake(workspace, { take: "t9", file: PNG, madeWith: "x", licence: "y" }), /no take t9/);
});

test("launchclip presenter: sets, persona init and check, plan", async (t) => {
  const dir = await tempDir(t);
  const out = [];
  const io = { stdout: { write: (value) => out.push(value) }, stderr: { write: () => {} } };
  await runCli(["presenter", "sets", "--json"], io);
  assert.ok(JSON.parse(out.pop()).some((set) => set.id === "car-yap"));
  const file = path.join(dir, "maya", "persona.json");
  await runCli(["presenter", "persona", "init", file], io);
  assert.match(out.pop(), /wrote/);
  await copyFile(PNG, path.join(dir, "maya", "identity.png"));
  await runCli(["presenter", "persona", "check", file, "--json"], io);
  assert.equal(JSON.parse(out.pop()).ok, true);
  const persona = await writePersona(dir);
  await runCli(["presenter", "plan", path.join(dir, "ws"), "--script", SCRIPT, "--persona", persona], io);
  assert.match(out.join(""), /take\(s\), about/);
  process.exitCode = 0;
  // --align is a switch, also as the last flag (the guide's quick start ends with it).
  assert.equal(parseFlags(["--budget", "5usd", "--align"]).align, true);
});

test("the voice is made once per take and kept; a take is reused only with the audio its lips match", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const workspace = path.join(dir, "ws");
  let synths = 0;
  const base = createTestVoiceProvider();
  let speed = 1;
  const voice = { name: "test", synthesize: async (request) => { synths++; return base.synthesize({ ...request, speed }); } };
  const provider = fakeProvider();
  const options = { script: "Here is the trick. Save this so you remember.", persona, provider, voice, transcribe: null, budget: { usd: 5 }, pollMs: 1 };
  await runPresenter(workspace, options);
  const firstSynths = synths;
  const firstSubmits = provider.submits.length;
  await runPresenter(workspace, options);
  assert.equal(synths, firstSynths, "kept voice, no new synthesis");
  assert.equal(provider.submits.length, firstSubmits, "kept takes, nothing paid");
  // Re-voiced to the same bytes: the take still matches its audio and is kept.
  await rm(path.join(workspace, "presenter", "audio", "t1.json"));
  await runPresenter(workspace, options);
  assert.equal(synths, firstSynths + 1);
  assert.equal(provider.submits.length, firstSubmits);
  // Re-voiced differently: the lips no longer match, so the take is made again.
  await rm(path.join(workspace, "presenter", "audio", "t1.json"));
  speed = 1.2;
  await runPresenter(workspace, options);
  assert.equal(synths, firstSynths + 2);
  assert.equal(provider.submits.length, firstSubmits + 1);
});

test("the lipsync skill path: voice, record, join; record refuses a take with no voice", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const workspace = path.join(dir, "ws");
  const plan = await planPresenter(workspace, { script: "Save this so you remember it later.", persona });
  const take = plan.takes[0];
  const clip = await makeClip(path.join(dir, "t1.mp4"), 4);
  await assert.rejects(recordTake(workspace, { take: take.id, file: clip, madeWith: "agent:lipsync", licence: "terms" }), /presenter voice/);
  const out = [];
  await runCli(["presenter", "voice", workspace, "--voice", "test", "--json"], { stdout: { write: (value) => out.push(value) }, stderr: { write: () => {} } });
  const voiced = JSON.parse(out.join(""));
  assert.equal(voiced[0].take, "t1");
  const longEnough = await makeClip(path.join(dir, "t1b.mp4"), voiced[0].seconds + 0.3);
  const recorded = await recordTake(workspace, { take: take.id, file: longEnough, madeWith: "agent:lipsync", licence: "terms", transcribe: null });
  assert.equal(recorded.ok, true, JSON.stringify(recorded.checks));
  assert.match(recorded.entry.audio_sha, /^sha256:/);
  const joined = await joinTakes(workspace);
  const words = JSON.parse(await readFile(path.join(workspace, joined.words), "utf8"));
  assert.deepEqual(words.map((word) => word.word), take.text.split(" "));
  assert.ok(Math.abs(joined.duration - voiced[0].seconds) < 0.05, "trimmed to the voice");
});

// Field shapes copied from fal's live schemas (read 2026-12-04).
const WAN3 = { enable_prompt_expansion: { type: "boolean", default: true }, resolution: { type: "string", enum: ["480p", "720p", "1080p"] }, prompt: { anyOf: [{ type: "string" }, { type: "null" }] }, end_image_url: { anyOf: [{ type: "string" }, { type: "null" }] }, audio: { type: "boolean", default: true }, duration: { default: 5, anyOf: [{ type: "integer", minimum: 2, maximum: 30 }, { type: "null" }] }, start_image_url: { type: "string" }, seed: { anyOf: [{ type: "integer" }, { type: "null" }] }, aspect_ratio: { type: "string", enum: ["adaptive", "16:9", "4:3", "1:1", "3:4", "9:16"] } };
const H3MAX = { resolution: { type: "string", enum: ["480P", "768P", "1080P", "2K"] }, audio_url: { type: "string" }, enable_transcription: { type: "boolean" }, seed: { anyOf: [{ type: "integer" }, { type: "null" }] }, image_url: { type: "string" } };
const openapiOf = (properties) => ({ components: { schemas: { ModelInput: { properties } } } });

test("takeInput on fal's real schemas: Wan 3.0 native (boolean audio switch, no prompt rewriting, integer duration) and H3 Max lipsync", async (t) => {
  const { inputProperties } = await import("../src/generate/providers/fal.js");
  const dir = await tempDir(t);
  const wav = path.join(dir, "t1.wav");
  await createTestVoiceProvider().synthesize({ text: "hello there", outFile: wav });
  const take = { id: "t1", prompt: "P", negative: "N", seconds: 11.4, audio_seconds: 4.1 };
  const wan = await takeInput({ take, route: "native", startFrame: PNG, props: inputProperties(openapiOf(WAN3)), seed: 9 });
  assert.match(wan.start_image_url, /^data:image\/png/);
  assert.deepEqual({ audio: wan.audio, expansion: wan.enable_prompt_expansion, duration: wan.duration, aspect: wan.aspect_ratio, resolution: wan.resolution, seed: wan.seed, prompt: wan.prompt }, { audio: true, expansion: false, duration: 12, aspect: "9:16", resolution: "1080p", seed: 9, prompt: "P" });
  assert.equal((await takeInput({ take: { ...take, seconds: 40 }, route: "native", startFrame: PNG, props: inputProperties(openapiOf(WAN3)) })).duration, 30, "held to the model's maximum");
  // Wan's boolean `audio` is a switch, not an audio input: the lipsync route refuses the model.
  await assert.rejects(takeInput({ take, route: "lipsync", startFrame: PNG, audio: wav, props: inputProperties(openapiOf(WAN3)) }), /takes no audio input/);
  const h3 = await takeInput({ take, route: "lipsync", startFrame: PNG, audio: wav, props: inputProperties(openapiOf(H3MAX)) });
  assert.deepEqual(Object.keys(h3).sort(), ["audio_url", "image_url", "resolution"]);
  assert.equal(h3.resolution, "1080P");
});

test("wordsFromChunks spreads a multi-word chunk and skips untimed ones", async () => {
  const { wordsFromChunks } = await import("../src/presenter/fal.js");
  assert.deepEqual(wordsFromChunks([{ text: " Okay", timestamp: [0.1, 0.4] }, { text: "so nobody", timestamp: [0.5, 1.1] }, { text: "lost", timestamp: [null, null] }]).map((w) => [w.word, w.start, w.end]), [["Okay", 0.1, 0.4], ["so", 0.5, 0.8], ["nobody", 0.8, 1.1]]);
});
