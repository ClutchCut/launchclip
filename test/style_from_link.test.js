// style learn --from <link> (docs/LEARNED_STYLES_RFC.md §2.1, phase 14): the
// link resolves to its channel, the set is its best by outperformance, a 429
// resumes, PROVENANCE.md states the sources and the media is deleted.
// Everything outside is stubbed: no network, no downloads.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { channelOf, rankSet, routeOf, styleLearnFromLink } from "../src/style_from_link.js";

// A channel of 30 posts at 1,000 views, with posts p0–p11 at 3,000–14,000.
const listing = () => Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, webVideoUrl: `https://www.youtube.com/shorts/p${i}`, description: "", authorMeta: { name: "somechannel" }, playCount: i < 12 ? (14 - i) * 1000 : 1000 }));
// The tests before agent labels: with no model, the beats go unlabelled (--labels model).
const flags = { format: "breakdown", layout: "animated-explainer", labels: "model" };

async function harness({ download, model = { client: null, why: "no model key (test)" } } = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), "from-link-"));
  const calls = { info: [], list: [], download: [], learn: [], make: [], log: [], breakDown: [] };
  const io = {
    log: (line) => calls.log.push({ line, before: calls.download.length }), sleep: async () => {}, gap: 0, delay: 1,
    model: async () => model,
    transcribe: async () => ({ segments: [{ text: "Hi.", words: [{ word: "Hi.", start: 0, end: 0.4 }] }] }),
    info: async (link) => { calls.info.push(link); return { platform: "youtube", account: "somechannel" }; },
    list: async (account, options) => { calls.list.push({ account, ...options }); return listing(); },
    download: download ?? (async (row, folder) => { calls.download.push(row.id); const file = path.join(folder, "video.mp4"); await writeFile(file, "x"); return file; }),
    learn: async (dir, options) => {
      const files = await readdir(dir);
      calls.learn.push({ files: files.filter((name) => name.endsWith(".mp4")).sort(), transcripts: files.filter((name) => /^p\d+\.json$/.test(name)).length, breakdowns: files.filter((name) => name.endsWith(".breakdown.json")).length, options });
      const kit = path.join(home, "formats", options.id);
      await mkdir(kit, { recursive: true });
      await writeFile(path.join(kit, "PROVENANCE.md"), "# kit: provenance\n");
      await writeFile(path.join(kit, "card.json"), JSON.stringify({ layout: options.layout }));
      return { status: "learned", id: options.id, kit };
    },
    make: async (topic, id) => { calls.make.push({ topic, id }); return 0; }
  };
  return { home, env: { LAUNCHCLIP_HOME: home }, io, calls };
}

test("channelOf: a channel's link is the channel; a video's link needs looking up", () => {
  assert.deepEqual(channelOf("https://www.youtube.com/@somechannel/shorts"), { platform: "youtube", account: "somechannel" });
  assert.deepEqual(channelOf("https://www.tiktok.com/@some.channel"), { platform: "tiktok", account: "some.channel" });
  assert.equal(channelOf("https://www.youtube.com/shorts/abc123"), null);
  assert.equal(channelOf("https://www.tiktok.com/@some.channel/video/123"), null);
});

test("rankSet: the posts furthest above the channel's usual views, best first", async () => {
  const { importPosts } = await import("../src/scoring/library.js");
  const best = rankSet(await importPosts(listing(), { platform: "youtube" }), 10);
  assert.deepEqual(best.map((row) => row.id), ["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"]);
  assert.equal(best[0].outlier, 14, "14,000 views over the usual 1,000");
});

test("routeOf: code for drawn and explainer layouts, a presenter with a key, else the shoot plan", () => {
  assert.equal(routeOf("animated-explainer", {}), "code");
  assert.equal(routeOf("talking-head", { FAL_KEY: "k" }), "ugc");
  assert.equal(routeOf("talking-head", {}), "talking-head");
});

test("a video's link resolves to its channel; its best become the set; the kit is learned and the media deleted", async () => {
  const { env, io, calls, home } = await harness();
  const result = await styleLearnFromLink("https://www.youtube.com/shorts/p3", { ...flags, count: "10" }, env, io);
  assert.deepEqual(calls.info, ["https://www.youtube.com/shorts/p3"]);
  assert.equal(calls.list[0].account, "somechannel");
  assert.deepEqual(calls.learn[0].files, ["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"].map((id) => `${id}.mp4`));
  assert.equal(calls.learn[0].options.rights, "public-statistics", "public videos: statistics only");
  assert.equal(calls.learn[0].options.from, undefined, "the link-only flags stay out of style learn");
  assert.equal(result.from.media, "deleted");
  assert.equal(existsSync(path.join(home, "sets", "somechannel")), false, "no media left behind");
  const provenance = await readFile(path.join(home, "formats", "somechannel", "PROVENANCE.md"), "utf8");
  assert.match(provenance, /## Sources/);
  assert.match(provenance, /Set from https:\/\/www\.youtube\.com\/shorts\/p3 \(youtube channel somechannel\): its 10 videos/);
  assert.match(provenance, /Used for: measurements only/);
  assert.match(provenance, /deleted after learning/);
  assert.match(provenance, /\| https:\/\/www\.youtube\.com\/shorts\/p0 \| 14000 \|/);
  assert.equal(result.make, undefined);
});

test("--keep-media keeps the set; provenance says so", async () => {
  const { env, io, home } = await harness();
  const result = await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 10, "keep-media": true }, env, io);
  assert.equal(result.from.media, path.join(home, "sets", "somechannel"));
  assert.equal((await readdir(result.from.media)).filter((name) => name.endsWith(".mp4")).length, 10);
  assert.match(await readFile(path.join(result.kit, "PROVENANCE.md"), "utf8"), /kept on this machine \(--keep-media\)/);
});

test("a 429 backs off, then stops with the fetched videos kept; the next run resumes from them", async () => {
  let limited = true, tries = 0;
  const fetchedIds = [];
  const download = async (row, folder) => {
    if (row.id === "p4" && limited) { tries++; throw new Error("ERROR: HTTP Error 429: Too Many Requests"); }
    fetchedIds.push(row.id);
    const file = path.join(folder, "video.mp4");
    await writeFile(file, "x");
    return file;
  };
  const { env, io, calls } = await harness({ download });
  await assert.rejects(styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 10 }, env, io), /429.*4 of 10 videos.*resume/);
  assert.equal(tries, 5, "the first try and four retries");
  assert.equal(calls.learn.length, 0, "nothing is learned from half a set");
  limited = false;
  fetchedIds.length = 0;
  await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 10 }, env, io);
  assert.deepEqual(fetchedIds, ["p4", "p5", "p6", "p7", "p8", "p9"], "the four already fetched are not fetched again");
  assert.equal(calls.list.length, 1, "the set is not listed again");
  assert.equal(calls.learn[0].files.length, 10);
});

test("--make: a code layout runs make with the kit; a person-on-camera layout stops after the kit and says so", async () => {
  const code = await harness();
  const made = await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 10, make: "why bridges sing" }, code.env, code.io);
  assert.deepEqual(code.calls.make, [{ topic: "why bridges sing", id: "somechannel" }]);
  assert.equal(made.make.route, "code");
  const person = await harness();
  const stopped = await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, layout: "talking-head", count: 10, make: "why bridges sing" }, person.env, person.io);
  assert.equal(person.calls.make.length, 0);
  assert.equal(stopped.make.status, "not-built");
  assert.match(stopped.make.message, /not built yet/);
});

test("each video gets its transcript and, with a model, its checked breakdown before learning", async () => {
  const { env, io, calls } = await harness({ model: { client: { runStructured: async () => ({}) } } });
  io.breakDown = async (video, options) => { calls.breakDown.push({ video: path.basename(video), client: Boolean(options.client), words: (await options.adapters.transcribe()).segments.length }); return { status: "ready", problems: [], doc: { schema: "launchclip.breakdown.v1", analysis: { script: { beats: [] } } } }; };
  const result = await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 10 }, env, io);
  assert.equal(calls.breakDown.length, 10);
  assert.ok(calls.breakDown.every((entry) => entry.client && entry.words === 1), "the breakdown reuses the transcript");
  assert.equal(calls.learn[0].transcripts, 10, "the sound layer reads the same words as the script layer");
  assert.equal(calls.learn[0].breakdowns, 10);
  assert.deepEqual(result.beats, { status: "learned", breakdowns: 10, of: 10 });
  assert.ok(!calls.log.some((entry) => /warning/.test(entry.line)));
});

test("--labels model with no model: warned before fetching, the kit kept, its beats marked unreliable with the reason", async () => {
  const { env, io, calls } = await harness();
  const result = await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 10, make: "why bridges sing" }, env, io);
  const warning = calls.log.find((entry) => /^warning: no model for the breakdowns or --make \(no model key \(test\)\)/.test(entry.line));
  assert.ok(warning && warning.before === 0, "said before any video is fetched");
  assert.match(warning.line, /--make will fail after learning/);
  assert.equal(calls.learn[0].breakdowns, 0);
  assert.equal(result.status, "learned");
  assert.deepEqual(result.beats, { status: "unreliable", breakdowns: 0, of: 10, reason: "no model for the breakdowns: no model key (test)" });
});

test("a failed --make fails the command, with the kit kept and the reason given", async () => {
  const { env, io, home } = await harness();
  io.make = async () => 1;
  const result = await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 10, make: "why bridges sing" }, env, io);
  assert.equal(result.status, "make-failed");
  assert.equal(result.make.exit, 1);
  assert.match(result.make.message, /launchclip make failed \(exit 1: no model key \(test\)\)\. The kit is kept in .*somechannel: make it again with launchclip make "why bridges sing" --style somechannel/);
  assert.ok(existsSync(path.join(home, "formats", "somechannel", "card.json")));
});

test("the format and layout are checked before anything is fetched", async () => {
  const { env, io, calls } = await harness();
  await assert.rejects(styleLearnFromLink("https://www.youtube.com/@somechannel", { layout: "animated-explainer" }, env, io), /--format/);
  await assert.rejects(styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, count: 30 }, env, io), /--count/);
  assert.equal(calls.list.length, 0);
});

test("no model: the agent labels the beats, so --from stops after the other layers with labels-needed.md and runs no --make", async () => {
  const { env, io, calls, home } = await harness();
  io.breakDown = async (video, options) => {
    calls.breakDown.push({ client: options.client });
    const folder = path.join(options.dir, path.parse(video).name);
    return { status: "needs-analysis", problems: ["analysis is empty"], folder, doc: { schema: "launchclip.breakdown.v1", measured: { duration_seconds: 12 }, transcript: [], analysis: null } };
  };
  const result = await styleLearnFromLink("https://www.youtube.com/@somechannel", { ...flags, labels: undefined, count: 10, make: "why bridges sing" }, env, io);
  const dir = path.join(home, "sets", "somechannel");
  assert.equal(result.status, "waiting-for-labels");
  assert.ok(calls.breakDown.length === 10 && calls.breakDown.every((entry) => entry.client === null), "nothing is sent to a model");
  assert.equal(calls.learn.length, 1, "every other layer is learned now");
  assert.equal(calls.make.length, 0);
  assert.ok(calls.log.some((entry) => /^labels: the agent running the skill labels/.test(entry.line) && entry.before === 0));
  const needed = await readFile(path.join(dir, "labels-needed.md"), "utf8");
  for (const id of ["p0", "p9"]) assert.match(needed, new RegExp(`## ${id}\\n\\n- duration: 12 s\\n- transcript: .*${id}\\.json\\n- frame strips: .*hook\\.jpg, .*sheet\\.jpg\\n- clause frames.*\\n- \\d+ clauses, start–end in seconds.*\\n- write: .*${id}\\.breakdown\\.json`));
  assert.match(needed, /script\.beats: each beat's role \(one of hook, setup, /);
  assert.match(needed, new RegExp(`launchclip style labels check ${dir}\\nlaunchclip style learn ${dir} --only script --id somechannel`));
  assert.ok(existsSync(path.join(dir, "p0.mp4")), "the media stays for the labelling");
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, "set.json"), "utf8")).labels, { status: "waiting", id: "somechannel", format: "breakdown", layout: "animated-explainer", failed: [], keep_media: false, make: "why bridges sing" });
  assert.deepEqual(result.next, [`launchclip style labels check ${dir}`, `launchclip style learn ${dir} --only script --id somechannel`]);
});
