// launchclip style discover <niche> (docs/LEARNED_STYLES_RFC.md §2.1, phase 14):
// a niche's winning videos grouped by style, because their cheap measures
// cluster; one kit a cluster (style learn), ranked by how far its videos
// outperform their channels; a cluster no format card or skeleton fits is
// flagged as a new format; --brand picks one kit for a brand.
//
//   videoMeasures(reference)        → the cheap measures one video is clustered and matched on
//   clusterVideos(measured)         → [[index]]: average-linkage groups, deterministic
//   knownFormats({env})             → the cards and skeletons a cluster can match
//   matchFormats(measures, known)   → {matches, nearest}
//   recommend(kits, brandText)      → {id, reason} | null
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { compareMeasures } from "@launchclip/core/profiles.mjs";
import { REFERENCE_VIDEO } from "./cadence_measures.js";
import { editingStyles } from "./editing_style.js";
import { COMMUNITY_DIR, formatNames, formatsDir, RECIPES_DIR } from "./format_card.js";
import { resolveProfile, shippedProfiles } from "./profile_store.js";
import { loadSkeletonLibrary } from "./skeletons.js";
import { HIT_OUTLIER, withOutliers } from "./scoring/library.js";
import { nichesDir } from "./scoring/niche.js";
import { analyzeReference } from "./style_reference.js";

// RMS distance, in the units below, under which two groups are one style.
export const SAME_STYLE = 1;
// One video is not a style: a cluster needs this many to become a kit.
export const MIN_KIT_VIDEOS = 2;
// How far apart counts as clearly different, per measure.
const SCALE = { shot: 1, changes: 15, hold: 0.25, captions: 1, lightness: 0.25, portrait: 0.5, duration: 1.5 };
// A skeleton's media → the cadence profile format it is rendered with.
const MEDIA_PROFILE = { motion: "motion", character: "characters", footage: "footage-led", demo: "demo-led" };
const COMPARED = ["shot_seconds", "visual_changes_per_min", "hold_ratio"];

const median = (values) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = (value, places = 2) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null);
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const luminance = (hex) => { const n = parseInt(String(hex).slice(1, 7), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };

/** The cheap measures of one analyzeReference result (src/style_reference.js). */
export function videoMeasures(ref) {
  const weight = (ref.palette ?? []).reduce((sum, entry) => sum + (entry.weight ?? 0), 0);
  return {
    aspect: ref.height > ref.width ? "9:16" : ref.width > ref.height ? "16:9" : "1:1",
    duration_seconds: round(ref.pacing?.duration_seconds ?? ref.duration_seconds),
    shot_seconds: round(ref.pacing?.shot_seconds?.median),
    visual_changes_per_min: round(ref.pacing?.cut_rate_per_minute),
    hold_ratio: round(ref.energy?.hold_ratio, 3),
    captions: ref.captions ? (ref.captions.position ? 1 : 0) : null,
    lightness: weight ? round((ref.palette ?? []).reduce((sum, entry) => sum + luminance(entry.hex) * (entry.weight ?? 0), 0) / weight, 3) : null
  };
}

const features = (m) => ({
  shot: m.shot_seconds > 0 ? Math.log2(m.shot_seconds) / SCALE.shot : null,
  changes: Number.isFinite(m.visual_changes_per_min) ? m.visual_changes_per_min / SCALE.changes : null,
  hold: Number.isFinite(m.hold_ratio) ? m.hold_ratio / SCALE.hold : null,
  captions: Number.isFinite(m.captions) ? m.captions / SCALE.captions : null,
  lightness: Number.isFinite(m.lightness) ? m.lightness / SCALE.lightness : null,
  portrait: m.aspect ? (m.aspect === "9:16" ? 1 : 0) / SCALE.portrait : null,
  duration: m.duration_seconds > 0 ? Math.log2(m.duration_seconds) / SCALE.duration : null
});

// RMS over the measures both videos have; a measure one lacks is no evidence either way.
function distance(a, b) {
  const diffs = Object.keys(a).filter((key) => a[key] !== null && b[key] !== null).map((key) => (a[key] - b[key]) ** 2);
  return diffs.length ? Math.sqrt(diffs.reduce((sum, d) => sum + d, 0) / diffs.length) : Infinity;
}

/**
 * Average-linkage clustering: every video starts alone, and the two closest
 * groups merge while their mean distance is under SAME_STYLE. No k to choose,
 * no seed: the same measures always give the same groups. → [[index]]
 */
export function clusterVideos(measured, { threshold = SAME_STYLE } = {}) {
  const points = measured.map(features);
  const d = points.map((a) => points.map((b) => distance(a, b)));
  const groups = points.map((_, i) => [i]);
  const link = (x, y) => x.reduce((sum, i) => sum + y.reduce((inner, j) => inner + d[i][j], 0), 0) / (x.length * y.length);
  for (;;) {
    let best = null;
    for (let i = 0; i < groups.length; i += 1) for (let j = i + 1; j < groups.length; j += 1) {
      const gap = link(groups[i], groups[j]);
      if (gap < threshold && (!best || gap < best.gap)) best = { i, j, gap };
    }
    if (!best) return groups;
    groups[best.i] = [...groups[best.i], ...groups[best.j]].sort((a, b) => a - b);
    groups.splice(best.j, 1);
  }
}

/** A cluster's measures: the median of its videos'. */
export function clusterMeasures(list) {
  const aspects = list.map((m) => m.aspect).filter(Boolean);
  const out = { aspect: aspects.sort((a, b) => aspects.filter((x) => x === b).length - aspects.filter((x) => x === a).length)[0] ?? null };
  for (const key of ["duration_seconds", "shot_seconds", "visual_changes_per_min", "hold_ratio", "captions", "lightness"]) out[key] = round(median(list.map((m) => m[key])), 3);
  return out;
}

const profileOf = (value, dir) => {
  if (dir && existsSync(path.join(dir, "profile.json"))) return readJson(path.join(dir, "profile.json"));
  try { return typeof value === "string" ? resolveProfile(value).profile : value ?? null; } catch { return null; }
};

/** The format cards (starters, yours, community kits) and the library skeletons a cluster can match. */
export function knownFormats({ env = process.env } = {}) {
  const cards = [];
  const read = (root, file) => {
    if (!existsSync(root)) return;
    for (const id of readdirSync(root).sort()) {
      const at = path.join(root, id, file);
      if (!existsSync(at)) continue;
      const card = readJson(at);
      cards.push({ kind: "card", id: card.id ?? id, format: card.format, layout: card.layout, aspect: card.aspect ?? null, profile: profileOf(card.profile, file === "card.json" ? path.join(root, id) : null) });
    }
  };
  read(RECIPES_DIR, "recipe.json");
  read(formatsDir(env), "card.json");
  read(COMMUNITY_DIR, "card.json");
  const profiles = shippedProfiles();
  const skeletons = loadSkeletonLibrary().skeletons.map((skeleton) => ({
    kind: "skeleton", id: skeleton.id, aspects: skeleton.aspects ?? [], duration: skeleton.duration ?? null,
    profiles: profiles.filter((profile) => (skeleton.media ?? []).some((media) => MEDIA_PROFILE[media] === profile.format))
  }));
  return { cards, skeletons };
}

// How many of the compared measures fall outside a profile's bands; null when none could be compared.
function misses(measures, profile) {
  const measured = { shot_seconds: { p50: measures.shot_seconds }, visual_changes_per_min: measures.visual_changes_per_min, hold_ratio: measures.hold_ratio };
  const results = compareMeasures(measured, profile, { only: COMPARED });
  return results.length ? results.filter((entry) => entry.status !== "inside").length : null;
}

/**
 * Which known formats a cluster's measures fit. A card fits when its aspect
 * agrees and its cadence profile's bands hold every compared measure; a
 * skeleton when the aspect and duration fit and a profile of its media holds
 * them. → {matches: [{kind, id}], nearest: card (for the kit's format and layout)}
 */
export function matchFormats(measures, { cards, skeletons }) {
  const matches = [];
  let nearest = null;
  for (const card of cards) {
    const aspectOk = !card.aspect || !measures.aspect || card.aspect === measures.aspect;
    const missed = card.profile ? misses(measures, card.profile) : null;
    if (aspectOk && missed === 0) matches.push({ kind: "card", id: card.id });
    const score = (aspectOk ? 0 : 10) + (missed ?? 5);
    if (!nearest || score < nearest.score) nearest = { score, card };
  }
  for (const skeleton of skeletons) {
    const aspectOk = !measures.aspect || !skeleton.aspects.length || skeleton.aspects.includes(measures.aspect);
    const d = measures.duration_seconds, range = skeleton.duration;
    const durationOk = !range || !Number.isFinite(d) || (d >= range.min && d <= range.max);
    if (aspectOk && durationOk && skeleton.profiles.some((profile) => misses(measures, profile) === 0)) matches.push({ kind: "skeleton", id: skeleton.id });
  }
  return { matches, nearest: nearest?.card ?? null };
}

const words = (text) => new Set(String(text ?? "").toLowerCase().match(/[a-z0-9]+/g) ?? []);
const FACELESS = /\b(faceless|no (one|person|presenter|face) on camera|not on camera|(don't|do not|never|won't|can't|cannot) (film|be on camera|show (our|my) face)|no camera)\b/i;
const STOP = new Set(["a", "an", "and", "the", "of", "or", "to", "in", "on", "for", "with", "video", "videos", "one", "is", "it", "its"]);

/**
 * One kit for a brand: among the kits the brand can make (a brand that says it
 * does not film gets no kit whose layout needs a recording), the one whose
 * layout and format words its context uses most; ties go to the higher rank.
 * kits: ranked [{id, rank, outperformance, format, layout}]. → {id, reason} | null
 */
export function recommend(kits, brandText) {
  const brand = words(brandText);
  const faceless = FACELESS.test(brandText);
  const layouts = new Map(editingStyles().map((style) => [style.id, style]));
  const formats = new Map(formatNames().map((format) => [format.id, format]));
  let best = null;
  for (const kit of kits) {
    const layout = layouts.get(kit.layout), format = formats.get(kit.format);
    if (faceless && (layout?.needs ?? []).includes("recording")) continue;
    const vocabulary = words([layout?.title, layout?.definition, ...(layout?.aliases ?? []), format?.title, format?.definition, ...(format?.aliases ?? [])].join(" "));
    const hits = [...vocabulary].filter((word) => !STOP.has(word) && word.length > 2 && brand.has(word));
    if (!best || hits.length > best.hits.length) best = { kit, hits, layout, format };
  }
  if (!best) return null;
  const { kit, hits, layout, format } = best;
  const proof = Number.isFinite(kit.outperformance) ? `${kit.outperformance}× its channels' usual views` : "no outperformance known";
  const fit = hits.length ? `; the brand's context names ${hits.slice(0, 4).map((word) => `"${word}"`).join(", ")}` : "; nothing in the brand's context points elsewhere";
  return { id: kit.id, reason: `${kit.id}: ranked ${kit.rank} (${proof}), a ${(layout?.title ?? kit.layout ?? "").toLowerCase()} ${(format?.title ?? kit.format ?? "").toLowerCase()}${fit}${faceless ? ", and it needs no one on camera" : ""}.` };
}

// ---------------------------------------------------------------------------
// The command

const readJsonl = async (file) => (existsSync(file) ? (await readFile(file, "utf8")).split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line)) : []);
const NO_KEY = "No search key (APIFY_TOKEN), so nothing was searched";

/**
 * The videos to measure: [{id, source (a link or a local file), outperformance}], and notes.
 * --videos <folder> (outperformance from <folder>/outperformance.json, {"<file name>": ratio});
 * --links <file> (a link or a path a line, optionally followed by its ratio);
 * else a search with APIFY_TOKEN, or --accounts listed free, into the niche's library
 * (the one `reference watch` keeps); else that library's winners as they are.
 */
async function findVideos(niche, flags, env, io) {
  const notes = [];
  if (flags.videos) {
    const dir = path.resolve(String(flags.videos));
    if (!existsSync(dir)) throw new Error(`--videos ${flags.videos} does not exist`);
    const ratios = existsSync(path.join(dir, "outperformance.json")) ? readJson(path.join(dir, "outperformance.json")) : {};
    const files = (await readdir(dir)).filter((name) => REFERENCE_VIDEO.test(name)).sort();
    if (!env.APIFY_TOKEN) notes.push(`${NO_KEY}: measured the videos in ${dir}.`);
    return { notes, videos: files.map((name) => ({ id: slug(name.replace(/\.[^.]+$/, "")), source: path.join(dir, name), outperformance: Number(ratios[name]) || null })) };
  }
  if (flags.links) {
    const lines = (await readFile(path.resolve(String(flags.links)), "utf8")).split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
    if (!env.APIFY_TOKEN) notes.push(`${NO_KEY}: measured the links in ${flags.links}.`);
    return { notes, videos: lines.map((line, index) => { const [source, ratio] = line.split(/\s+/); return { id: `v${index + 1}`, source: /^https?:\/\//i.test(source) ? source : path.resolve(source), outperformance: Number(ratio) || null }; }) };
  }
  const library = path.join(nichesDir(flags), niche, "library.jsonl");
  if (env.APIFY_TOKEN || flags.accounts) {
    const discover = io.discover ?? (await import("./scoring/discover.js")).runDiscover;
    await mkdir(path.dirname(library), { recursive: true });
    await discover(niche, { out: library, platform: flags.platform, accounts: flags.accounts, ...(env.APIFY_TOKEN ? {} : { free: true }) }, { token: env.APIFY_TOKEN, fetch: io.fetch, stderr: io.stderr });
    if (!env.APIFY_TOKEN) notes.push(`${NO_KEY}: listed the named --accounts free.`);
  } else if (existsSync(library)) notes.push(`${NO_KEY}: used the winners already in ${library} (reference watch).`);
  else throw new Error(`style discover ${niche}: ${NO_KEY}. Set APIFY_TOKEN to search the niche, or pass --links <file> (a link a line, optionally with how many times its channel's usual views it got), --videos <folder>, or --accounts <name,name> to list named creators free.`);
  const winners = withOutliers(await readJsonl(library)).filter((row) => row.url && row.outlier >= HIT_OUTLIER).sort((a, b) => b.outlier - a.outlier);
  if (!winners.length) throw new Error(`${library} has no winners (posts at ${HIT_OUTLIER}× their channel's usual views or more) yet`);
  return { notes, videos: winners.slice(0, Number(flags.top ?? 20)).map((row) => ({ id: slug(`${row.platform ?? "post"}-${row.id}`), source: row.url, outperformance: round(row.outlier) })) };
}

const USAGE = "usage: launchclip style discover <niche> --rights own|licensed|public-statistics [--videos <folder> | --links <file> | --accounts <name,name>] [--top 20] [--brand <context file>] [--make \"<topic>\"] [--out <dir>]";

/**
 * launchclip style discover <niche>: find the winners, measure them cheaply,
 * cluster, learn one kit a cluster, rank, flag new formats, recommend.
 * io: {measure(file), download(row, folder), learn(folder, flags, env, adapters), discover, fetch, stderr}.
 */
export async function styleDiscoverCommand(niche, flags = {}, env = process.env, io = {}) {
  if (!niche || !/^[a-z0-9][a-z0-9-]*$/i.test(niche)) throw new Error(USAGE);
  if (!flags.rights || flags.rights === true) throw new Error(`style discover needs --rights (passed to style learn): only videos you have the right to analyse are measured. ${USAGE}`);
  const name = niche.toLowerCase();
  const out = path.resolve(String(flags.out ?? path.join(nichesDir(flags), name, "discover")));
  const brandText = flags.brand ? await readFile(path.resolve(String(flags.brand)), "utf8") : null;
  const { videos, notes } = await findVideos(name, flags, env, io);
  const work = path.join(out, ".videos");
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  try {
    // Measure: a link is fetched into the work folder, which is removed at the end; only the measures stay.
    const measure = io.measure ?? ((file) => analyzeReference(file, {}, { transitions: null, entrances: null, rhythm: null, drawing: null, refineCase: null }));
    const download = io.download ?? (async (row, folder) => (await import("./scoring/video.js")).downloadVideo(row, folder));
    const measured = [];
    for (const video of videos) {
      try {
        let file = video.source;
        if (/^https?:\/\//i.test(file)) { const folder = path.join(work, video.id); await mkdir(folder, { recursive: true }); file = await download({ url: file }, folder); }
        measured.push({ ...video, file, measures: videoMeasures(await measure(file)) });
      } catch (error) {
        notes.push(`${video.source}: not measured (${String(error.message ?? error).split("\n")[0]})`);
      }
    }
    if (!measured.length) throw new Error(`style discover ${name}: no video could be measured`);

    const known = knownFormats({ env });
    const clusters = clusterVideos(measured.map((video) => video.measures)).map((members) => {
      const list = members.map((i) => measured[i]);
      const measures = clusterMeasures(list.map((video) => video.measures));
      const { matches, nearest } = matchFormats(measures, known);
      return { videos: list.map((video) => ({ id: video.id, source: video.source, outperformance: video.outperformance })), outperformance: round(median(list.map((video) => video.outperformance))), measures, new_format: matches.length === 0, matches, nearest: nearest?.id ?? null, format: nearest?.format ?? null, layout: nearest?.layout ?? null, files: list.map((video) => video.file) };
    }).sort((a, b) => (b.outperformance ?? -1) - (a.outperformance ?? -1) || b.videos.length - a.videos.length);

    // One kit a cluster, best first; calibration runs once for all of them.
    const learn = io.learn ?? (await import("./style_learn.js")).styleLearnCommand;
    let calibration = null;
    const adapters = { ...io.adapters, calibrate: io.adapters?.calibrate ?? (async () => (calibration ??= (await import("./style_calibrate.js")).calibrateMeasures({ log: (line) => process.stderr.write(`${line}\n`) }))) };
    const kits = [];
    for (const [index, cluster] of clusters.entries()) {
      cluster.rank = index + 1;
      if (cluster.videos.length < MIN_KIT_VIDEOS) { cluster.kit = null; cluster.why_no_kit = `one video is not a style: ${MIN_KIT_VIDEOS} or more are`; continue; }
      const id = `${slug(name)}-${cluster.rank}`;
      const folder = path.join(work, `set-${id}`);
      await mkdir(folder, { recursive: true });
      for (const [i, file] of cluster.files.entries()) await symlink(path.resolve(file), path.join(folder, `${cluster.videos[i].id}${path.extname(file) || ".mp4"}`));
      try {
        await learn(folder, { id, rights: flags.rights, format: cluster.format, layout: cluster.layout, force: true }, env, adapters);
        cluster.kit = id;
        kits.push({ id, rank: cluster.rank, outperformance: cluster.outperformance, format: cluster.format, layout: cluster.layout, new_format: cluster.new_format });
      } catch (error) {
        cluster.kit = null;
        cluster.why_no_kit = String(error.message ?? error).split("\n")[0];
      }
    }
    for (const cluster of clusters) delete cluster.files;
    const recommendation = brandText ? recommend(kits, brandText) : null;
    const report = { stage: "style", action: "discover", status: kits.length ? "discovered" : "no-kits", niche: name, out, videos: measured.length, clusters, kits: kits.map((kit) => kit.id), top: kits[0]?.id ?? null, new_formats: clusters.filter((cluster) => cluster.new_format).map((cluster) => cluster.kit ?? `cluster ${cluster.rank}`), ...(recommendation ? { recommendation } : {}), notes };
    await mkdir(out, { recursive: true });
    await writeFile(path.join(out, "discover.json"), `${JSON.stringify(report, null, 2)}\n`);
    await writeFile(path.join(out, "DISCOVER.md"), summaryMarkdown(report));
    return { ...report, files: [path.join(out, "discover.json"), path.join(out, "DISCOVER.md")], ...(kits[0] ? { use: `launchclip make "<topic>" --style ${(recommendation?.id ?? kits[0].id)}` } : {}) };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

function summaryMarkdown(report) {
  const show = (value, unit = "") => (value === null || value === undefined ? "—" : `${value}${unit}`);
  return [
    `# ${report.niche}: styles that win`,
    "",
    `${report.videos} winning video${report.videos === 1 ? "" : "s"} measured, ${report.clusters.length} style${report.clusters.length === 1 ? "" : "s"}, ranked by the median of how many times their channels' usual views the videos got. Measurements only: no frame, word or sound of a video is kept.`,
    "",
    "| Rank | Kit | Videos | Outperformance | Shot (s) | Changes/min | Format | New format |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...report.clusters.map((c) => `| ${c.rank} | ${c.kit ?? `none (${c.why_no_kit})`} | ${c.videos.length} | ${show(c.outperformance, "×")} | ${show(c.measures.shot_seconds)} | ${show(c.measures.visual_changes_per_min)} | ${c.new_format ? `nearest: ${c.nearest ?? "—"}` : c.matches.map((m) => m.id).slice(0, 3).join(", ")} | ${c.new_format ? "yes" : "no"} |`),
    "",
    ...(report.recommendation ? ["## For the brand", "", report.recommendation.reason, ""] : []),
    ...(report.notes.length ? ["## Notes", "", ...report.notes.map((note) => `- ${note}`), ""] : [])
  ].join("\n");
}
