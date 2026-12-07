// Kit modules (docs/LEARNED_STYLES_RFC.md §10.0, phase 13; contract:
// docs/KIT_CONTRACTS.md, "Kit modules"). A kit carries the parts no catalogue
// module draws in template/modules/<name>/:
//
//   module.mjs    export const schema (JSON Schema of params), export function paint(ctx, f),
//                 optional export const helpers = [named function declarations] (may come from
//                 kit/core), optional export const part ("figure", "set", ...) and about
//   fixture.json  {params, duration, times?}: what the contract checks paint
//   parity.json   written by `launchclip module check <kit>`: both renderers' fixture frames
//                 compared, for the module's current hash
//
// and template/parts.json, the parts the style needs: [{part, module} | {part, stand_in}],
// where a stand-in is a catalogue module allowed only as a labelled draft.
//
// Loading checks each module's contracts and refuses one that fails, with the
// reason: a params schema its fixture passes; code that is frame-pure (no
// chance, clock, timer, network or page access; the same frame painted twice,
// and out of order, draws the same calls, checked on a recording canvas with no
// browser); and a passing parity record for this exact code. The modules that
// pass go on the story as `kit_modules` (kit/core/kit-modules.mjs), so both
// renderers draw them with no rebuild of LaunchClip.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { KIT_MODULES_FIELD, kitPainters, kitRuntime } from "@launchclip/core/kit-modules.mjs";
import { validateAgainstSchema } from "@launchclip/core/module-schemas.mjs";
import { COMMUNITY_DIR, formatsDir } from "./format_card.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** Promoted kit modules (`module promote`): shared by every story whose scenes name one. */
export const CORE_KIT_MODULES = path.join(ROOT, "kit", "core", "kit-modules");
export const PARITY_FILE = "parity.json";
// The parity harness's pass rule (scripts/parity.mjs samplePasses): SSIM at 0.97, or an invisible error on a near-black frame.
export const PARITY = Object.freeze({ ssim: 0.97, darkSsim: 0.9, darkPsnr: 48 });
const NAME = /^[a-z][a-z0-9-]{1,40}$/;

/** What module code may not use: [pattern, why]. Kit code draws on its canvas and nowhere else. */
export const KIT_CODE_RULES = Object.freeze([
  [/\bMath\s*\.\s*random\b/, "Math.random (a frame must not depend on chance; derive values from params)"],
  [/\bDate\b|\bperformance\s*\.\s*now\b/, "a clock (Date, performance.now); time is f.t"],
  [/\bset(?:Timeout|Interval)\b|\brequestAnimationFrame\b|\brequestIdleCallback\b/, "a timer or animation-frame callback"],
  [/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bImage\s*\(|\bFontFace\b/, "a download (fetch, XMLHttpRequest, WebSocket, Image, FontFace); draw, paint or synthesise in code"],
  [/\bimport\s*\(|\bimportScripts\b|\beval\s*\(|\bnew\s+Function\b/, "dynamic code loading"],
  [/\b(?:window|document|globalThis|self|localStorage)\b/, "the page outside its canvas (window, document, globalThis); draw on ctx"]
]);

const sha = (text) => createHash("sha256").update(text).digest("hex");

/** The code a module contributes to the runtime: its helpers, then paint. Throws with the reason when it cannot be inlined. */
export function moduleSource(mod) {
  if (typeof mod.paint !== "function" || !/^function paint\s*\(/.test(String(mod.paint))) throw new Error("module.mjs must export function paint(ctx, f) as a function declaration");
  const helpers = mod.helpers ?? [];
  if (!Array.isArray(helpers)) throw new Error("helpers must be an array of named function declarations");
  for (const fn of helpers) if (typeof fn !== "function" || !/^function\s+[A-Za-z_$][\w$]*\s*\(/.test(String(fn))) throw new Error(`helpers must be named function declarations (${String(fn?.name || fn).slice(0, 40)} is not); an arrow or method cannot be inlined`);
  return [...helpers.map(String), String(mod.paint)].join("\n");
}

/** What breaks the code rules: [reason]. */
export function lintKitCode(source) {
  const code = String(source).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
  return KIT_CODE_RULES.filter(([pattern]) => pattern.test(code)).map(([, why]) => `uses ${why}`);
}

/**
 * A 2D context that records every call and property set, so a frame can be
 * compared without a browser: → {ctx, log}. Objects it returns (gradients,
 * paths) are recorded by creation order.
 */
export function recordingContext(width, height) {
  const log = [];
  const ids = new WeakMap();
  let next = 0;
  const clean = (value) => (typeof value === "number" ? (Number.isFinite(value) ? Math.round(value * 1e4) / 1e4 : String(value)) : value && typeof value === "object" ? (ids.get(value) ?? (Array.isArray(value) ? value.map(clean) : "{}")) : value);
  const handler = (prefix) => ({
    get(target, key) {
      if (typeof key === "symbol") return undefined;
      if (prefix === "" && key === "canvas") return { width, height };
      if (key === "measureText") return (text) => { log.push(["measureText", String(text)]); return { width: String(text).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }; };
      if (Object.hasOwn(target, key)) return target[key];
      if (prefix === "" && Object.hasOwn(CONTEXT_DEFAULTS, key)) return CONTEXT_DEFAULTS[key];
      return (...args) => {
        log.push([`${prefix}${key}`, ...args.map(clean)]);
        const made = new Proxy({}, handler(`#${next}.`));
        ids.set(made, `#${next++}`);
        return made;
      };
    },
    set(target, key, value) { log.push([`${prefix}${String(key)}=`, clean(value)]); target[key] = value; return true; }
  });
  return { ctx: new Proxy({}, handler("")), log };
}

// What a fresh 2D context reads before anything is set.
const CONTEXT_DEFAULTS = Object.freeze({ globalAlpha: 1, lineWidth: 1, filter: "none", globalCompositeOperation: "source-over", fillStyle: "#000000", strokeStyle: "#000000", lineCap: "butt", lineJoin: "miter", font: "10px sans-serif", textAlign: "start", textBaseline: "alphabetic", shadowBlur: 0, shadowColor: "rgba(0, 0, 0, 0)", shadowOffsetX: 0, shadowOffsetY: 0, imageSmoothingEnabled: true });
const NAN = (log) => log.find((entry) => entry.some((value) => value === "NaN" || value === "Infinity" || value === "-Infinity"));

/**
 * Paint each module's fixture on recording canvases: the fixture's times in
 * order, then in reverse, then the first again from a fresh runtime; each time
 * must draw the same calls every time, with no NaN. → Map(name → reason) of the
 * modules that fail.
 */
export function purityProblems(modules) {
  const problems = new Map();
  const runtime = kitRuntime(modules.map(({ name, source }) => ({ name, source })));
  let painters, fresh;
  try { painters = kitPainters(runtime); fresh = kitPainters(runtime); }
  catch (error) { for (const { name } of modules) problems.set(name, `the kit's code does not evaluate: ${error.message}`); return problems; }
  for (const mod of modules) {
    const { params = {}, duration = 2 } = mod.fixture;
    const times = mod.fixture.times ?? [0, duration / 3, duration * 2 / 3, Math.max(0, duration - 1 / 30)];
    const draw = (set, t) => {
      const { ctx, log } = recordingContext(1080, 1920);
      set[mod.name](ctx, { t, duration, width: 1080, height: 1920, params, brand: { colors: {} }, modules: set });
      return JSON.stringify(log);
    };
    try {
      const first = new Map(times.map((t) => [t, draw(painters, t)]));
      for (const t of [...times].reverse()) if (draw(painters, t) !== first.get(t)) throw new Error(`painting t=${t} again, after other frames, draws something else: it keeps state between frames`);
      if (draw(fresh, times[0]) !== first.get(times[0])) throw new Error(`t=${times[0]} draws differently on a fresh page: it keeps state between frames`);
      for (const [t, log] of first) {
        const bad = NAN(JSON.parse(log));
        if (bad) throw new Error(`draws ${bad[0]} with a non-finite number at t=${t}`);
        if (JSON.parse(log).length === 0) throw new Error(`draws nothing at t=${t}`);
      }
    } catch (error) { problems.set(mod.name, `is not frame-pure: ${error.message.replace(/^is not frame-pure: /, "")}`); }
  }
  return problems;
}

async function readJson(file) { return JSON.parse(await readFile(file, "utf8")); }

/** One module folder → {name, dir, source, hash, schema, fixture, part, about, parity} or {name, dir, error}. */
export async function readKitModule(dir) {
  const name = path.basename(dir);
  if (!NAME.test(name)) return { name, dir, error: `"${name}" is not a module name (lower-case letters, digits and dashes)` };
  try {
    const file = path.join(dir, "module.mjs");
    if (!existsSync(file)) throw new Error("has no module.mjs");
    const text = await readFile(file, "utf8");
    // The query keys the import to the text, so an edited module loads fresh.
    const mod = await import(`${pathToFileURL(file).href}?v=${sha(text).slice(0, 12)}`);
    const source = moduleSource(mod);
    if (!mod.schema || typeof mod.schema !== "object" || mod.schema.type !== "object") throw new Error('needs export const schema, a JSON Schema with type "object" for its params');
    if (!existsSync(path.join(dir, "fixture.json"))) throw new Error("has no fixture.json ({params, duration, times?})");
    const fixture = await readJson(path.join(dir, "fixture.json"));
    if (!(fixture.duration > 0)) throw new Error("fixture.json needs a duration in seconds");
    const parityFile = path.join(dir, PARITY_FILE);
    const parity = existsSync(parityFile) ? await readJson(parityFile) : null;
    const hash = `sha256:${sha(JSON.stringify([source, mod.schema, fixture]))}`;
    return { name, dir, source, hash, schema: mod.schema, fixture, part: typeof mod.part === "string" ? mod.part : null, about: typeof mod.about === "string" ? mod.about : null, parity };
  } catch (error) {
    return { name, dir, error: error.message };
  }
}

/**
 * Check modules against the contracts. → {modules: [passing], refused: [{name, reason}]}.
 * parity: false skips the parity record (module check, which writes it).
 */
export function checkKitModules(entries, { parity = true } = {}) {
  const refused = [];
  const refuse = (mod, reason) => refused.push({ name: mod.name, reason: `kit module "${mod.name}" ${reason}` });
  let passing = [];
  for (const mod of entries) {
    if (mod.error) { refuse(mod, mod.error); continue; }
    const lint = lintKitCode(mod.source);
    if (lint.length) { refuse(mod, lint.join("; ")); continue; }
    const schema = validateAgainstSchema(mod.schema, mod.fixture.params ?? {}, "/params");
    if (schema.length) { refuse(mod, `fixture does not pass its schema: ${schema.map((e) => `${e.path} ${e.message}`).join("; ")}`); continue; }
    if (parity && !(mod.parity?.hash === mod.hash && mod.parity?.pass === true)) {
      refuse(mod, mod.parity?.hash === mod.hash ? `fails parity between the renderers (${mod.parity.samples?.filter((s) => !s.pass).map((s) => `t=${s.time} ssim ${s.ssim}`).join(", ")})` : `has not passed its parity fixture in both renderers${mod.parity ? " since it changed" : ""}; run launchclip module check <kit>`);
      continue;
    }
    passing.push(mod);
  }
  // A module that draws another must fail with it: check purity until no more fall.
  for (;;) {
    const problems = purityProblems(passing);
    if (!problems.size) break;
    for (const [name, reason] of problems) refuse({ name }, reason);
    passing = passing.filter((mod) => !problems.has(mod.name));
    if (!passing.length) break;
  }
  return { modules: passing, refused };
}

/** The module folders of a kit's template dir, read. */
export function readKitModules(templateDir) {
  return readModuleDirs(path.join(templateDir, "modules"));
}

async function readModuleDirs(dir) {
  return Promise.all(subdirs(dir).map((name) => readKitModule(path.join(dir, name))));
}

function subdirs(dir) {
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort() : [];
}

/** template/parts.json → [{part, module, stand_in}]. */
export async function readKitParts(templateDir) {
  const file = path.join(templateDir, "parts.json");
  if (!existsSync(file)) return [];
  const parts = (await readJson(file)).parts;
  if (!Array.isArray(parts)) throw new Error(`${file}: parts must be [{part, module} | {part, stand_in}]`);
  return parts.map((entry) => ({ part: String(entry.part), module: entry.module ?? null, stand_in: entry.stand_in ?? null }));
}

/**
 * Put a kit's modules on a story. templateDir: the resolved style's folder (a
 * kit's template/); the promoted modules (kit/core/kit-modules) join when a
 * scene names one the kit lacks. → {story, refused: [{name, reason}]}; the
 * story is unchanged when there is nothing to add.
 */
export async function withKitModules(story, templateDir, { kit = null, coreDir = CORE_KIT_MODULES } = {}) {
  const own = templateDir ? await readKitModules(templateDir) : [];
  const named = new Set((story?.scenes ?? []).map((scene) => scene?.module));
  const shared = (await readModuleDirs(coreDir)).filter((mod) => named.has(mod.name) && !own.some((entry) => entry.name === mod.name));
  const entries = [...own, ...shared];
  const parts = templateDir ? await readKitParts(templateDir) : [];
  if (!entries.length && !parts.length) return { story, refused: [] };
  const { modules, refused } = checkKitModules(entries);
  const field = {
    kit: kit ?? (templateDir ? path.basename(path.dirname(templateDir)) : null),
    runtime: kitRuntime(modules.map(({ name, source }) => ({ name, source }))),
    modules: Object.fromEntries(modules.map((mod) => [mod.name, { hash: mod.hash, part: mod.part, schema: mod.schema }])),
    refused: Object.fromEntries(refused.map((entry) => [entry.name, entry.reason])),
    parts
  };
  return { story: { ...story, [KIT_MODULES_FIELD]: field }, refused };
}

/**
 * Scenes drawn by a catalogue module standing in for a part the kit has no
 * module of its own for (template/parts.json): the finish report and the gap
 * report label each as a draft. → [{part, scene, module, reason}]
 */
export function kitStandIns(story) {
  const field = story?.[KIT_MODULES_FIELD];
  const out = [];
  for (const { part, module, stand_in: standIn } of field?.parts ?? []) {
    if (!standIn || (module && field.modules?.[module])) continue;
    for (const scene of (story.scenes ?? []).filter((entry) => entry.module === standIn)) {
      out.push({ part, scene: scene.id, module: standIn, reason: `scene "${scene.id}" draws the kit's ${part} with the catalogue module ${standIn}, a stand-in: a draft until the kit has its own ${module ?? part} module` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// launchclip module check <kit>: every module's contracts, and its fixture
// rendered by both renderers and compared; writes each module's parity.json.

/** A kit name or path → its template dir. */
export function kitTemplateDir(kit, { env = process.env } = {}) {
  const value = String(kit ?? "").trim();
  if (!value) throw new Error("name a kit: launchclip module check <kit | path to the kit>");
  const candidates = value.includes("/") || value.startsWith(".") ? [path.resolve(value)] : [path.join(formatsDir(env), value), path.join(COMMUNITY_DIR, value)];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "template", "modules"))) return path.join(dir, "template");
    if (path.basename(dir) === "template" && existsSync(path.join(dir, "modules"))) return dir;
  }
  throw new Error(`no kit with template/modules/ at ${candidates.join(" or ")}`);
}

/** The fixture story: one scene per module, back to back, the kit's own painters on it. */
export function fixtureStory(modules, kit) {
  let at = 0;
  const scenes = modules.map((mod) => {
    const scene = { id: mod.name, module: mod.name, start: at, end: at + mod.fixture.duration, params: mod.fixture.params ?? {} };
    at += mod.fixture.duration;
    return scene;
  });
  return {
    schema: "launchclip.story.v1", lane: "motion", title: `${kit} kit module fixtures`,
    format: { width: 1080, height: 1920, fps: 30, duration: at },
    brand: { colors: { bg: "#000000", primary: "#ffffff", accent: "#ffffff", ink: "#000000", paper: "#ffffff" }, fonts: { display: "anton", body: "space-grotesk", meta: "jetbrains-mono" } },
    scenes,
    [KIT_MODULES_FIELD]: { kit, runtime: kitRuntime(modules.map(({ name, source }) => ({ name, source }))), modules: Object.fromEntries(modules.map((mod) => [mod.name, { hash: mod.hash, part: mod.part }])), refused: {}, parts: [] }
  };
}

/** Sample times of each module, in story seconds: its fixture's times, kept a frame inside the scene. */
export function fixtureSamples(story, modules) {
  const out = [];
  for (const mod of modules) {
    const scene = story.scenes.find((entry) => entry.id === mod.name);
    const times = mod.fixture.times ?? [scene.end - scene.start].flatMap((d) => [d * 0.2, d * 0.55, d * 0.9]);
    for (const t of times) out.push({ module: mod.name, time: Math.round(Math.min(scene.end - 2 / 30, scene.start + t) * 1000) / 1000 });
  }
  return out;
}

export function samplePasses({ ssim, psnr }, threshold = PARITY.ssim) {
  return ssim >= threshold || (ssim >= PARITY.darkSsim && psnr >= PARITY.darkPsnr);
}

export async function compareFrames(a, b) {
  const { stderr } = await promisify(execFile)("ffmpeg", ["-hide_banner", "-nostats", "-i", a, "-i", b, "-filter_complex", "[0:v]format=rgb24,split[a0][a1];[1:v]format=rgb24,split[b0][b1];[a0][b0]ssim;[a1][b1]psnr", "-f", "null", "-"]);
  const ssim = Number(/SSIM .*All:([0-9.]+)/.exec(stderr)?.[1]);
  const raw = /PSNR .*average:([0-9.]+|inf)/.exec(stderr)?.[1];
  return { ssim: Math.round(ssim * 1e4) / 1e4, psnr: raw === "inf" ? 99 : Math.round(Number(raw) * 100) / 100 };
}

/**
 * launchclip module check <kit> [--out <dir>]: refuse what fails the
 * contracts, render the rest's fixtures as stills in HyperFrames and Remotion, compare them and write parity.json beside each module.
 * --out keeps the frames (HyperFrames | Remotion side by side).
 */
export async function moduleCheckCommand(kit, flags = {}, adapters = {}) {
  const templateDir = kitTemplateDir(kit);
  const entries = await readKitModules(templateDir);
  const { modules, refused } = checkKitModules(entries, { parity: false });
  const result = { stage: "module", action: "check", kit: path.basename(path.dirname(templateDir)), template: templateDir, refused, modules: [] };
  if (!modules.length) return { ...result, status: refused.length ? "failed" : "empty" };
  const story = fixtureStory(modules, result.kit);
  const samples = fixtureSamples(story, modules);
  const work = await mkdtemp(path.join(os.tmpdir(), "launchclip-kit-check-"));
  const out = flags.out ? path.resolve(String(flags.out)) : null;
  try {
    const { resolveStory } = await import("@launchclip/core/story.mjs");
    const resolved = resolveStory(story);
    const stills = await (adapters.stillsBoth ?? stillsBoth)(resolved, samples.map((sample) => sample.time), work);
    if (out) await mkdir(out, { recursive: true });
    const scored = [];
    for (const [i, sample] of samples.entries()) {
      const [hf, rm_] = [stills.hyperframes[i], stills.remotion[i]];
      const score = await compareFrames(hf, rm_);
      scored.push({ ...sample, ...score, pass: samplePasses(score) });
      if (out) await promisify(execFile)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", hf, "-i", rm_, "-filter_complex", "hstack=inputs=2", path.join(out, `${sample.module}-${sample.time}.png`)]);
    }
    for (const mod of modules) {
      const own = scored.filter((sample) => sample.module === mod.name).map(({ module, ...rest }) => rest);
      const record = { hash: mod.hash, renderers: ["hyperframes", "remotion"], threshold: PARITY, samples: own, pass: own.every((sample) => sample.pass) };
      await writeFile(path.join(mod.dir, PARITY_FILE), `${JSON.stringify(record, null, 2)}\n`);
      result.modules.push({ name: mod.name, pass: record.pass, samples: own });
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  const failed = refused.length || result.modules.some((mod) => !mod.pass);
  return { ...result, status: failed ? "failed" : "passed" };
}

/**
 * Stills of a resolved story at story times from both renderers, as PNGs (an
 * encode would add its own differences on dark frames): HyperFrames snapshots
 * of the compiled page, Remotion stills of LaunchclipStory from one bundle.
 * → {hyperframes: [file], remotion: [file]}
 */
export async function stillsBoth(resolved, times, work) {
  const { compileStoryToHyperFrames } = await import("../kit/hyperframes/story-compiler.mjs");
  const { hyperframesInvocation } = await import("./toolchain.js");
  const { hyperframesEnv } = await import("./renderers/hyperframes_env.js");
  const { snapshotTime } = await import("./renderers/hyperframes.js");
  const { DEFAULT_REMOTION_ENTRY, COMPOSITION_ID } = await import("./renderers/remotion.js");
  const { remotionBrowserExecutable, remotionRoot } = await import("./renderers/remotion_segments.js");
  const hfDir = path.join(work, "hyperframes"), shots = path.join(work, "hf-shots"), empty = path.join(work, "public");
  await mkdir(empty, { recursive: true });
  await compileStoryToHyperFrames(resolved, { projectDir: hfDir, sourceDir: hfDir });
  const invocation = hyperframesInvocation(["snapshot", "--at", times.map(snapshotTime).join(","), "--no-end", "--output", shots, "--describe", "false", hfDir]);
  await promisify(execFile)(invocation.command, invocation.args, { cwd: hfDir, env: hyperframesEnv(), maxBuffer: 64 << 20 });
  const hyperframes = (await readdir(shots)).filter((name) => /^frame-\d+.*\.png$/i.test(name)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((name) => path.join(shots, name));
  if (hyperframes.length !== times.length) throw new Error(`hyperframes snapshot wrote ${hyperframes.length} frames for ${times.length} times`);
  const { bundle } = await import("@remotion/bundler");
  const { openBrowser, selectComposition, renderStill } = await import("@remotion/renderer");
  const serveUrl = await bundle({ entryPoint: DEFAULT_REMOTION_ENTRY, publicDir: empty, outDir: path.join(work, "bundle"), rootDir: remotionRoot(empty), onProgress: () => {} });
  const browser = await openBrowser("chrome", { browserExecutable: remotionBrowserExecutable() });
  const remotion = [];
  try {
    const composition = await selectComposition({ serveUrl, id: COMPOSITION_ID, inputProps: resolved, puppeteerInstance: browser, logLevel: "error" });
    for (const [i, time] of times.entries()) {
      const output = path.join(work, `${i}-rm.png`);
      await renderStill({ serveUrl, composition, inputProps: resolved, frame: Math.round(time * composition.fps), output, imageFormat: "png", puppeteerInstance: browser, logLevel: "error" });
      remotion.push(output);
    }
  } finally {
    await browser.close({ silent: true }).catch(() => {});
  }
  return { hyperframes, remotion };
}

// ---------------------------------------------------------------------------
// launchclip module promote <kit>/<name>: when two or more kits carry a module
// of the same name, copy one into kit/core/kit-modules/<name>/ (its fixture and
// parity record with it), where every story can use it and
// test/kit_modules.test.js checks its contracts.

/** The kits (yours, then community) with a module of this name: [{kit, dir}]. */
export function kitsWithModule(name, { env = process.env } = {}) {
  const roots = [formatsDir(env), COMMUNITY_DIR];
  const found = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const kit of subdirs(root)) {
      const dir = path.join(root, kit, "template", "modules", name);
      if (existsSync(path.join(dir, "module.mjs")) && !found.some((entry) => entry.kit === kit)) found.push({ kit, dir });
    }
  }
  return found;
}

export async function modulePromoteCommand(target, flags = {}, { env = process.env, coreDir = CORE_KIT_MODULES } = {}) {
  const [kit, name] = String(target ?? "").split("/");
  if (!kit || !name) throw new Error("name the module as <kit>/<name>: launchclip module promote rimlit-stick/letterbox");
  const kits = kitsWithModule(name, { env });
  const source = kits.find((entry) => entry.kit === kit);
  if (!source) throw new Error(`kit ${kit} has no module ${name} (looked in ${formatsDir(env)} and ${COMMUNITY_DIR})`);
  if (kits.length < 2) throw new Error(`only ${kit} carries a ${name} module; a kit module is promoted when two or more kits need it (RFC §10.0)`);
  // kit/core holds it alone: an import of its kit's own files (lib/) would not resolve there.
  const text = await readFile(path.join(source.dir, "module.mjs"), "utf8");
  const local = [...text.matchAll(/\bfrom\s+["'](\.{1,2}\/[^"']+)["']/g)].map((match) => match[1]).filter((spec) => spec.startsWith("../"));
  if (local.length) throw new Error(`${kit}/${name} imports files of its kit (${local.join(", ")}); inline them or import them from @launchclip/core before it is promoted`);
  // A module that draws another kit module cannot stand alone in kit/core: purity is checked on its own.
  const checked = checkKitModules([await readKitModule(source.dir)]);
  if (checked.refused.length) throw new Error(checked.refused[0].reason);
  const destination = path.join(coreDir, name);
  if (existsSync(destination) && !flags.force) throw new Error(`kit/core already has a kit module ${name} (${destination})`);
  await mkdir(coreDir, { recursive: true });
  await cp(source.dir, destination, { recursive: true });
  return { stage: "module", action: "promote", status: "promoted", module: name, from: source.dir, to: destination, kits: kits.map((entry) => entry.kit), notes: ["its fixture is checked by test/kit_modules.test.js with every promoted module", "run launchclip module check on a kit that uses it after changing it"] };
}
