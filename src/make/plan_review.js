// The visual review of a planned story (--plan-review, with --stop-after storyboard).
//
// The headless critic judges a rendered draft, so a run that stops at the plan
// and is rendered later with `launchclip finish` is never looked at. This
// review looks at the plan itself: one still per scene, drawn by the project's
// renderer at the moment the scene has settled, plus the first frame a viewer
// sees. Its findings go to the planner with the plan's failed checks
// (plan_repair.js), and the plan is shown after that.
//
// Stills show composition, type, hierarchy and sameness. They do not show
// motion, transitions or sound, so the review is told not to judge those.
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { estimateModelUsageCost } from "../cost_tracker.js";

// The stills are working files: the findings that came of them are kept.
export const PLAN_REVIEW_DIR = ".launchclip/tmp/plan-review";
export const PLAN_REVIEW_FILE = "qa/plan-review.json";
export const PLAN_REVIEW_CATEGORIES = Object.freeze(["hook", "legibility", "composition", "sparseness", "sameness", "specificity", "brand-consistency", "asset"]);
const SEVERITIES = Object.freeze(["blocking", "major", "minor"]);
// Stills sent to the model, the opening's first. A longer story is sampled evenly.
export const MAX_REVIEW_STILLS = 12;
// The first still: after the opening's entrance has begun, inside the moment a viewer decides.
const FIRST_LOOK_SECONDS = 0.5;
// Where in a scene its still is taken: entrances done, exits not begun.
const SETTLED_SHARE = 0.6;

const SCHEMA = Object.freeze({
  type: "object", additionalProperties: false, required: ["summary", "findings"],
  properties: {
    summary: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["scene", "severity", "category", "message"],
        properties: { scene: { type: "string" }, severity: { type: "string", enum: [...SEVERITIES] }, category: { type: "string", enum: [...PLAN_REVIEW_CATEGORIES] }, message: { type: "string" } }
      }
    }
  }
});

const INSTRUCTIONS = `You are a fresh-context art director looking at a short video before it is rendered. You see one still per scene, in order, at delivery size. The first image is the video half a second in: what a viewer sees while deciding to stay.

Judge what the stills show, as a viewer on a phone would:
- hook: the first image gives no reason to stay. It is blank, a bare title, or does not show the subject or the promise.
- legibility: text too small, too low in contrast, clipped, or covered by something else. The phone shows the whole frame about 7 cm wide, so check labels, units, axis text and notes, not only the headline.
- composition: elements that overlap or crowd each other, no clear focal point, or everything pushed into one part of the frame.
- sparseness: most of the frame is empty and nothing in it earns the space.
- sameness: several scenes in a row share one layout and backdrop, so the video looks like one slide.
- specificity: swap the subject for another and the picture would still fit.
- brand-consistency: a scene that leaves the palette or type the others share.
- asset: missing, stretched or badly cropped media, or a placeholder.

Rules:
- Name the scene by its id, exactly as listed. A finding about several scenes names the one to change first.
- "blocking": the scene cannot ship. "major": a viewer would notice. "minor": polish.
- Each message says what is wrong and the smallest change that fixes it.
- You see stills. Do not judge motion, timing, transitions or sound, and do not report an element as missing when the narration alone could carry it.
- An empty list is the right answer for scenes that work. Do not look for something to say.

Return only the JSON object.`;

const baseScenes = (story) => (story?.scenes ?? []).filter((scene) => (scene.track ?? 0) === 0 && Number(scene.end) > Number(scene.start)).sort((a, b) => Number(a.start) - Number(b.start));

/** Which stills to take of a resolved story: → [{scene, at, first?}], the opening's first look, then one per scene. */
export function reviewStills(story, { limit = MAX_REVIEW_STILLS } = {}) {
  const scenes = baseScenes(story);
  if (!scenes.length) return [];
  const settled = scenes.map((scene) => ({ scene: scene.id, module: scene.module ?? null, at: Math.round((Number(scene.start) + (Number(scene.end) - Number(scene.start)) * SETTLED_SHARE) * 1000) / 1000 }));
  const room = limit - 1;
  const kept = settled.length <= room ? settled : Array.from({ length: room }, (_, i) => settled[Math.round((i * (settled.length - 1)) / (room - 1))]);
  const opening = scenes[0];
  return [{ scene: opening.id, module: opening.module ?? null, at: Math.round(Math.min(Number(opening.start) + FIRST_LOOK_SECONDS, Number(opening.end) - 0.05) * 1000) / 1000, first: true }, ...kept];
}

/** A plan review's findings → problems for the planner, worst first; minor ones are left out. */
export function reviewProblems(review) {
  return [...(review?.findings ?? [])]
    .filter((finding) => finding.severity !== "minor")
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
    .map((finding) => `review (${finding.severity} ${finding.category}, scene ${finding.scene}): ${finding.message}`);
}

/**
 * Draw the stills and have the model look at them.
 * still(story, seconds, outFile, {dir}) renders one frame (src/make/candidates.js rendererStill).
 * → {status: "written", findings, summary, stills, dropped, cost}, also written to qa/plan-review.json.
 */
export async function reviewPlan({ project, story, still, client, model = null, provider = null, prompt = "", notes = [], limiter = (job) => job() }) {
  const dir = path.join(project, PLAN_REVIEW_DIR);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const stills = reviewStills(story);
  if (!stills.length) throw new Error("the story has no scene to look at");
  await Promise.all(stills.map((entry, index) => limiter(async () => {
    entry.file = `${PLAN_REVIEW_DIR}/${String(index).padStart(2, "0")}-${String(entry.scene).replace(/[^\w-]/g, "_")}.png`;
    // A folder each: stills drawn side by side do not write each other's props.
    await still(story, entry.at, path.join(project, entry.file), { dir: path.join(dir, String(index)) });
  })));
  const bytes = await Promise.all(stills.map((entry) => readFile(path.join(project, entry.file))));
  const lines = [`The video: ${String(prompt).replace(/\s+/g, " ").trim().slice(0, 1500)}`, "", "The stills, in order:"];
  for (const [index, entry] of stills.entries()) lines.push(`  Image ${index + 1}: scene ${entry.scene} (${entry.module ?? "scene"}) at ${entry.at} s${entry.first ? ", the viewer's first look" : ""}`);
  if (notes.length) lines.push("", "The layout check measured this. Look at the stills there: when the frame does look empty or top-heavy, report the scene; when the space is calm on purpose, leave it:", ...notes.map((note) => `  ${note}`));
  const result = await client.runStructured({
    instructions: INSTRUCTIONS, input: `${lines.join("\n")}\n`, schema: SCHEMA, schemaName: "launchclip_make_plan_review", maxOutputTokens: 4000,
    images: bytes.map((data) => ({ url: `data:image/png;base64,${data.toString("base64")}`, detail: "high" }))
  });
  const usage = result?.usage ?? {};
  const cost = { cost_usd: estimateModelUsageCost(provider ?? client.provider ?? "openai", result?.model ?? model, usage).estimated_usd, usage, model: result?.model ?? model };
  const value = result?.value;
  if (!Array.isArray(value?.findings)) throw Object.assign(new Error("the review returned no findings list"), { cost });
  const shown = new Set(stills.map((entry) => entry.scene));
  // A finding outside the rubric, or about a scene it was not shown, cannot be acted on.
  const usable = (finding) => shown.has(finding?.scene) && SEVERITIES.includes(finding?.severity) && PLAN_REVIEW_CATEGORIES.includes(finding?.category) && String(finding?.message ?? "").trim();
  const findings = value.findings.filter(usable).map((finding) => ({ scene: finding.scene, severity: finding.severity, category: finding.category, message: String(finding.message).replace(/\s+/g, " ").trim() }));
  const review = {
    schema: "launchclip.plan-review.v1",
    summary: String(value.summary ?? "").trim(),
    findings,
    dropped: value.findings.length - findings.length,
    stills: stills.map((entry, index) => ({ scene: entry.scene, at: entry.at, file: entry.file, sha256: createHash("sha256").update(bytes[index]).digest("hex"), ...(entry.first ? { first: true } : {}) })),
    model: result?.model ?? model
  };
  await mkdir(path.dirname(path.join(project, PLAN_REVIEW_FILE)), { recursive: true });
  await writeFile(path.join(project, PLAN_REVIEW_FILE), `${JSON.stringify(review, null, 2)}\n`);
  return { status: "written", ...review, cost };
}
