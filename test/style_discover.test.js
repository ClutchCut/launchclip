// style discover (docs/LEARNED_STYLES_RFC.md §2.1, phase 14): a niche's
// winners clustered by their cheap measures, one kit a cluster ranked by
// outperformance, new formats flagged, a kit recommended for a brand. Fixture
// measures, a stubbed search and a stubbed learn: no network, no media.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { clusterVideos, knownFormats, matchFormats, recommend, styleDiscoverCommand, videoMeasures } from "../src/style_discover.js";

const home = await mkdtemp(path.join(os.tmpdir(), "lc-discover-"));
process.env.LAUNCHCLIP_HOME = home; // no kit of the person's own is a known format here
test.after(() => rm(home, { recursive: true, force: true }));

// analyzeReference-shaped fixtures: a fast captioned vertical talking style, and a slow wide one nothing in the kit makes.
const fast = (shot, rate) => ({ width: 1080, height: 1920, duration_seconds: 30, palette: [{ hex: "#d0d0d0", weight: 1 }], captions: { position: "lower", y: 0.7 }, pacing: { duration_seconds: 30, cut_rate_per_minute: rate, shot_seconds: { median: shot } }, energy: { hold_ratio: 0.6 } });
const slow = (shot) => ({ width: 1920, height: 1080, duration_seconds: 600, palette: [{ hex: "#101010", weight: 1 }], captions: { position: null }, pacing: { duration_seconds: 600, cut_rate_per_minute: 1.5, shot_seconds: { median: shot } }, energy: { hold_ratio: 0.97 } });
const FIXTURES = { a: fast(1.8, 25), b: fast(2.1, 22), c: fast(1.6, 28), d: slow(40), e: slow(45) };

test("clusterVideos: two styles fall apart, the same measures give the same groups", () => {
  const measured = ["a", "d", "b", "e", "c"].map((id) => videoMeasures(FIXTURES[id]));
  const groups = clusterVideos(measured);
  assert.deepEqual(groups, [[0, 2, 4], [1, 3]]);
  assert.deepEqual(clusterVideos(measured), groups);
  assert.equal(clusterVideos([measured[0]]).length, 1);
});

test("matchFormats: a known style fits a card; one outside every band is new, with its nearest card", () => {
  const known = knownFormats();
  const talking = matchFormats(videoMeasures(FIXTURES.a), known);
  assert.ok(talking.matches.length > 0, "a fast captioned vertical fits a starter card or skeleton");
  const odd = matchFormats(videoMeasures(FIXTURES.d), known);
  assert.deepEqual(odd.matches, []);
  assert.ok(odd.nearest?.format && odd.nearest?.layout, "the nearest card gives a new format's kit a format and layout to start from");
});

test("recommend: a brand that won't film gets no kit that needs a recording; words and rank decide the rest", () => {
  const kits = [
    { id: "n-1", rank: 1, outperformance: 6, format: "breakdown", layout: "talking-head" },
    { id: "n-2", rank: 2, outperformance: 3, format: "listicle", layout: "motion-graphics" }
  ];
  const faceless = recommend(kits, "We sell budgeting software. We are faceless: no one on camera.");
  assert.equal(faceless.id, "n-2");
  assert.match(faceless.reason, /^n-2: ranked 2 \(3× its channels' usual views\).*no one on camera\.$/);
  assert.equal(recommend(kits, "A bakery that loves to talk to its customers.").id, "n-1", "with no word either way, the top rank wins");
  assert.equal(recommend(kits, "Kinetic typography explainers for a faceless brand").id, "n-2");
  assert.equal(recommend([kits[0]], "faceless, never on camera"), null);
});

test("style discover, no key: links measured, clustered, one kit a style ranked by outperformance, a new format flagged, a brand recommendation", async () => {
  const dir = await mkdtemp(path.join(home, "run-"));
  const local = path.join(dir, "e.mp4");
  await writeFile(local, "");
  await writeFile(path.join(dir, "links.txt"), ["# winners", "https://example.test/a 4", "https://example.test/b 6", "https://example.test/c 5", "https://example.test/d 9", `${local} 11`].join("\n"));
  await writeFile(path.join(dir, "brand.md"), "A faceless finance brand: no one on camera.");
  const downloaded = [], learned = [];
  const report = await styleDiscoverCommand("money-tips", { rights: "public-statistics", links: path.join(dir, "links.txt"), brand: path.join(dir, "brand.md"), out: path.join(dir, "out") }, { LAUNCHCLIP_HOME: home }, {
    download: async (row, folder) => { downloaded.push(row.url); const file = path.join(folder, `${row.url.at(-1)}.mp4`); await writeFile(file, ""); return file; },
    measure: async (file) => FIXTURES[path.basename(file, ".mp4")],
    learn: async (folder, flags) => { learned.push({ id: flags.id, format: flags.format, layout: flags.layout, rights: flags.rights, files: existsSync(folder) }); }
  });
  assert.equal(downloaded.length, 4, "links are fetched; a local path is measured where it is");
  assert.equal(report.videos, 5);
  assert.deepEqual(report.clusters.map((c) => [c.rank, c.outperformance, c.videos.length, c.new_format]), [[1, 10, 2, true], [2, 5, 3, false]]);
  assert.deepEqual(report.kits, ["money-tips-1", "money-tips-2"]);
  assert.equal(report.top, "money-tips-1");
  assert.deepEqual(report.new_formats, ["money-tips-1"]);
  assert.ok(learned.every((kit) => kit.rights === "public-statistics" && kit.format && kit.layout && kit.files));
  assert.match(report.notes[0], /No search key \(APIFY_TOKEN\)/);
  assert.ok(report.recommendation?.reason.startsWith(`${report.recommendation.id}: ranked`));
  const written = JSON.parse(await readFile(path.join(dir, "out", "discover.json"), "utf8"));
  assert.equal(written.top, "money-tips-1");
  assert.match(await readFile(path.join(dir, "out", "DISCOVER.md"), "utf8"), /\| 1 \| money-tips-1 \| 2 \| 10× \|/);
  assert.equal(existsSync(path.join(dir, "out", ".videos")), false, "fetched videos are removed: only measures stay");
});

test("style discover: with no key and nothing to measure it says how to go on; with a key it searches the niche", async () => {
  const dir = await mkdtemp(path.join(home, "key-"));
  await assert.rejects(styleDiscoverCommand("cooking", { rights: "own", dir }, {}, {}), /No search key \(APIFY_TOKEN\).*--links <file>.*--videos <folder>/s);
  await assert.rejects(styleDiscoverCommand("cooking", { dir }, {}, {}), /--rights/);
  const searched = [];
  const row = (id, views) => JSON.stringify({ platform: "tiktok", account: "chef", id, url: `https://example.test/${id}`, metrics: { views } });
  const report = await styleDiscoverCommand("cooking", { rights: "public-statistics", dir, out: path.join(dir, "out") }, { APIFY_TOKEN: "test-token" }, {
    discover: async (niche, flags, io) => { searched.push({ niche, token: io.token }); await mkdir(path.dirname(flags.out), { recursive: true }); await writeFile(flags.out, [row("p1", 100), row("p2", 100), row("p3", 100), row("p4", 100), row("p5", 100), row("a", 900), row("b", 800)].join("\n")); },
    download: async (r, folder) => { const file = path.join(folder, `${r.url.at(-1)}.mp4`); await writeFile(file, ""); return file; },
    measure: async (file) => FIXTURES[path.basename(file, ".mp4")],
    learn: async () => {}
  });
  assert.deepEqual(searched, [{ niche: "cooking", token: "test-token" }]);
  assert.equal(report.videos, 2, "only the winners (2× their channel's usual views or more) are measured");
  assert.deepEqual(report.kits, ["cooking-1"]);
  assert.equal(report.notes.length, 0);
});
