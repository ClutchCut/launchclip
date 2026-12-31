// Meeting decks have their own authored plan; they never enter the social-video
// script, pacing, narration or carousel checks.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkStorage } from "../storage_check.js";

export const PRESENTATION_FORMAT = "presentation";
const WIDTH = 1920;
const HEIGHT = 1080;
const MAX_SLIDES = 40;
const THEMES = ["light", "dark", "warm", "professional", "playful", "indie"];
const SCHEMA = {
  type: "object",
  properties: { presentation_json: { type: "string", description: "The complete presentation plan as JSON." } },
  required: ["presentation_json"], additionalProperties: false
};

export const PRESENTATION_DIRECTION = `Design a 16:9 meeting presentation, not a social carousel or video. Return one JSON object in presentation_json with title, theme ("light", "dark", "warm", "professional", "playful", "indie"), and slides. Choose the theme to match the audience; playful is colourful and expressive, indie is editorial and distinctive, professional is precise and restrained.
Start with the meeting's purpose and audience, then the evidence, decisions, and next steps when appropriate. Use informative takeaway titles, consistent hierarchy, restrained editorial typography, and meaningful layout changes. Do not invent facts, statistics, sources, or quotes. Preserve user-supplied detail and exact figures, units, caveats, and ordering if given. Put necessary detail in a table or parallel columns; split crowded sections into consecutive slides rather than removing information or shrinking type. No forced hooks, engagement CTA, captions, narration, music, or rapid visual changes.
Each slide has layout, title, optional eyebrow, body, source, density ("comfortable" default or "compact" for dense material), image, and seconds (reading time for optional video, 1–120; allow 15–30 seconds for dense slides). Use:
- title or section: title and optional body.
- content: items (1–8 strings, 1–12 compact), plus optional body.
- columns: columns (2–3 objects with heading and items, each 1–6 strings, 1–8 compact).
- metrics: metrics (2–4 objects with value, label, optional detail). Use only supplied figures.
- table: headers (2–6 strings), rows (1–8 matching arrays of strings, 1–10 compact); preserve units and source.
- bars: bars (2–6 objects with label and nonnegative numeric value), optional unit. Use for comparable, supplied quantities starting from zero; label all values.
- visual: title and a large image, optional body.
Any layout can include image {src, alt, position ("left" or "right"), size ("third" or "half"), fit ("cover" or "contain")}, using a supplied relative asset filename. Use meaningful pictures when available; preserve product screenshots and diagrams with contain. If generation is explicitly enabled, instead use image {prompt, alt, position, fit} for a relevant original picture without embedded text. Use supplied evidence for real people, places and products; never generate fake evidence. Do not invent filenames or use remote URLs.
Use a layout only when it communicates the material better. Keep all content outside the title readable when projected.`;

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
}
function text(value, label, optional = false) {
  if (value == null && optional) return;
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} must be non-empty text`);
}
function list(value, min, max, label) {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new Error(`${label} must contain ${min}–${max} entries`);
}
function texts(values, min, max, label) {
  list(values, min, max, label);
  values.forEach((value, index) => text(value, `${label}[${index + 1}]`));
}

export function validatePresentation(plan) {
  object(plan, "presentation");
  text(plan.title, "presentation title");
  if (plan.theme != null && !THEMES.includes(plan.theme)) throw new Error(`theme must be ${THEMES.join(", ")}`);
  list(plan.slides, 1, MAX_SLIDES, "slides");
  for (const [index, slide] of plan.slides.entries()) {
    const label = `slide ${index + 1}`;
    object(slide, label);
    text(slide.title, `${label} title`);
    for (const field of ["eyebrow", "body", "source"]) text(slide[field], `${label} ${field}`, true);
    if (slide.seconds != null && (!Number.isFinite(slide.seconds) || slide.seconds < 1 || slide.seconds > 120)) throw new Error(`${label} seconds must be a number from 1 to 120`);
    if (slide.density != null && !["comfortable", "compact"].includes(slide.density)) throw new Error(`${label} density must be comfortable or compact`);
    const compact = slide.density === "compact";
    if (slide.image != null) {
      object(slide.image, `${label} image`);
      const { src, prompt, alt, position, fit, size } = slide.image;
      if (Boolean(src) === Boolean(prompt)) throw new Error(`${label} image needs exactly one src or prompt`);
      text(src, `${label} image src`, true); text(prompt, `${label} image prompt`, true); text(alt, `${label} image alt`);
      if (position != null && !["left", "right"].includes(position)) throw new Error(`${label} image position must be left or right`);
      if (size != null && !["third", "half"].includes(size)) throw new Error(`${label} image size must be third or half`);
      if (fit != null && !["contain", "cover"].includes(fit)) throw new Error(`${label} image fit must be contain or cover`);
    }
    switch (slide.layout) {
      case "title": case "section": break;
      case "visual": if (!slide.image) throw new Error(`${label} visual layout needs an image`); break;
      case "content": texts(slide.items, 1, compact ? 12 : 8, `${label} items`); break;
      case "columns":
        list(slide.columns, 2, 3, `${label} columns`);
        for (const column of slide.columns) {
          object(column, `${label} column`);
          text(column.heading, `${label} column heading`);
          texts(column.items, 1, compact ? 8 : 6, `${label} column items`);
        }
        break;
      case "metrics":
        list(slide.metrics, 2, 4, `${label} metrics`);
        for (const metric of slide.metrics) {
          object(metric, `${label} metric`);
          text(metric.value, `${label} metric value`);
          text(metric.label, `${label} metric label`);
          text(metric.detail, `${label} metric detail`, true);
        }
        break;
      case "table":
        texts(slide.headers, 2, 6, `${label} headers`);
        list(slide.rows, 1, compact ? 10 : 8, `${label} rows`);
        slide.rows.forEach((row, i) => texts(row, slide.headers.length, slide.headers.length, `${label} row ${i + 1}`));
        break;
      case "bars":
        list(slide.bars, 2, 6, `${label} bars`);
        text(slide.unit, `${label} unit`, true);
        for (const bar of slide.bars) {
          object(bar, `${label} bar`);
          text(bar.label, `${label} bar label`);
          if (!Number.isFinite(bar.value) || bar.value < 0) throw new Error(`${label} bar value must be a nonnegative number`);
        }
        break;
      default: throw new Error(`${label} has unknown layout: ${slide.layout}`);
    }
    // Reject content specified in fields that the chosen layout cannot display.
    const fields = { content: ["items"], columns: ["columns"], metrics: ["metrics"], table: ["headers", "rows"], bars: ["bars", "unit"] };
    const allowed = ["layout", "title", "eyebrow", "body", "source", "seconds", "density", "image", ...(fields[slide.layout] ?? [])];
    for (const key of Object.keys(slide)) if (!allowed.includes(key)) throw new Error(`${label}: ${key} is not supported in ${slide.layout} layout`);
  }
  return plan;
}

const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const paragraph = (value, cls) => value ? `<p class="${cls}">${esc(value)}</p>` : "";
const bullets = (items) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;

function slideContent(slide) {
  switch (slide.layout) {
    case "content": return bullets(slide.items);
    case "columns": return `<div class="grid">${slide.columns.map((column) => `<article><h2>${esc(column.heading)}</h2>${bullets(column.items)}</article>`).join("")}</div>`;
    case "metrics": return `<div class="grid metrics">${slide.metrics.map((metric) => `<article><strong>${esc(metric.value)}</strong><h2>${esc(metric.label)}</h2>${paragraph(metric.detail, "detail")}</article>`).join("")}</div>`;
    case "table": return `<table><thead><tr>${slide.headers.map((header) => `<th scope="col">${esc(header)}</th>`).join("")}</tr></thead><tbody>${slide.rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    case "bars": {
      const max = Math.max(1, ...slide.bars.map((bar) => bar.value));
      return `<div class="bars">${slide.bars.map((bar) => `<div class="bar"><span>${esc(bar.label)}</span><div class="track"><div style="width:${100 * (bar.value / max)}%"></div></div><strong>${esc(bar.value)}${slide.unit ? ` ${esc(slide.unit)}` : ""}</strong></div>`).join("")}</div>`;
    }
    default: return "";
  }
}

export function renderPresentationHtml(plan, { images = new Map(), styleCss = "" } = {}) {
  validatePresentation(plan);
  const slides = plan.slides.map((slide, index) => {
    const picture = slide.image ? `<figure class="picture ${slide.image.fit ?? "contain"}">${images.has(index)
      ? `<img src="${esc(images.get(index))}" alt="${esc(slide.image.alt)}">`
      : `<p>Image requested: ${esc(slide.image.alt)}</p>`}</figure>` : "";
    const header = `<header>${paragraph(slide.eyebrow ?? plan.title, "eyebrow")}<h1>${esc(slide.title)}</h1>${paragraph(slide.body, "body")}</header>`;
    const cover = ["title", "section"].includes(slide.layout);
    return `<div class="page"><section class="slide ${slide.layout} ${slide.density ?? "comfortable"}${picture ? ` has-image image-${slide.image.position ?? "right"} image-${slide.image.size ?? "third"}` : ""}" aria-label="Slide ${index + 1}">
    ${cover ? "" : header}<main>${cover ? header : `<div class="slide-copy">${slideContent(slide)}</div>`}${picture}</main><footer><span>${slide.source ? esc(slide.source) : esc(plan.title)}</span><span>${String(index + 1).padStart(2, "0")} / ${String(plan.slides.length).padStart(2, "0")}</span></footer>
  </section></div>`;
  }).join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${esc(plan.title)}</title><style>
*{box-sizing:border-box}html{scroll-snap-type:y mandatory;background:#17202b}body{margin:0;font-family:var(--body-font,Arial),Helvetica,sans-serif;color:var(--ink)}
body.light{--bg:#f8f7f3;--ink:#182734;--muted:#485965;--accent:#00695d;--panel:#e8efeb;--line:#c2d1ca;--cover:#123f3e;--cover-ink:#fff}
body.dark{--bg:#182432;--ink:#f5f5f1;--muted:#b6c4cd;--accent:#83dbc4;--panel:#263b49;--line:#58717b;--cover:#173e44;--cover-ink:#fff}
body.warm{--bg:#f8eee0;--ink:#372820;--muted:#664d44;--accent:#963b27;--panel:#f0ded0;--line:#d2b2a0;--cover:#663521;--cover-ink:#fff}
.page{min-height:100vh;display:grid;place-items:center;scroll-snap-align:start}
.slide{width:${WIDTH}px;height:${HEIGHT}px;flex:none;zoom:var(--scale,1);background:var(--bg);padding:66px 80px 42px;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:24px;overflow:hidden;position:relative}
.slide::before{content:"";position:absolute;top:0;left:80px;width:130px;height:10px;background:var(--accent)}
h1,h2,p,ul{margin:0}h1{font-family:var(--display-font,Arial),sans-serif;font-size:76px;line-height:1.06;letter-spacing:-2px;overflow-wrap:anywhere}h2{font-size:42px;line-height:1.2;margin-bottom:24px;overflow-wrap:anywhere}
.eyebrow{font-family:var(--meta-font,Arial),sans-serif;font-size:26px;font-weight:700;color:var(--accent);letter-spacing:3px;margin-bottom:20px;text-transform:uppercase;overflow-wrap:anywhere}
.body{font-size:38px;line-height:1.28;color:var(--muted);margin-top:22px;overflow-wrap:anywhere}
main{min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:24px}.slide-copy{min-width:0;min-height:0}.content main,.columns main,.table main{justify-content:flex-start;padding-top:30px}
ul{padding:0;list-style:none;display:grid;gap:22px}li{font-size:40px;line-height:1.28;padding-left:50px;position:relative;overflow-wrap:anywhere}li::before{content:"";width:14px;height:14px;background:var(--accent);position:absolute;left:10px;top:.48em}
.grid{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:30px;align-items:stretch}
article{border-top:5px solid var(--accent);background:var(--panel);padding:36px 40px;min-width:0}
article li{font-size:34px;padding-left:34px}article li::before{width:10px;height:10px;left:4px}article ul{gap:18px}
.metrics strong{display:block;font-size:76px;line-height:1.08;color:var(--accent);overflow-wrap:anywhere;margin-bottom:24px}.metrics h2{font-size:37px}.detail{font-size:30px;line-height:1.28;overflow-wrap:anywhere}
table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:31px;line-height:1.18}th,td{text-align:left;padding:17px 24px;overflow-wrap:anywhere;border-bottom:2px solid var(--line);vertical-align:middle}th{color:var(--accent);font-weight:700;background:var(--panel)}tbody tr:nth-child(even){background:var(--panel)}
.bars{display:grid;gap:24px}.bar{display:grid;grid-template-columns: minmax(0,420px) minmax(0,1fr) minmax(0,260px);gap:28px;align-items:center;font-size:36px;overflow-wrap:anywhere}.track{height:42px;background:var(--panel)}.track div{height:100%;background:var(--accent)}
footer{border-top:2px solid var(--line);padding-top:20px;font-size:24px;color:var(--muted);display:flex;gap:50px;justify-content:space-between;overflow-wrap:anywhere}footer span:last-child{white-space:nowrap}
.title,.section{background:var(--cover);color:var(--cover-ink);--accent:var(--cover-accent,#c1e9d9);--muted:var(--cover-muted,#d7e5e2);--line:#71908c;grid-template-rows:minmax(0,1fr) auto}.title header,.section header{align-self:center;max-width:1560px}.title main,.section main{justify-content:center}.title h1{font-size:124px;letter-spacing:-5px}.section h1{font-size:108px}.title .body,.section .body{font-size:49px;max-width:1300px;margin-top:40px}
body.professional{--bg:#f6f8fb;--ink:#12223a;--muted:#43556d;--accent:#2546bc;--panel:#e7edf6;--line:#c0cde2;--cover:#152647;--cover-ink:#fff}
body.playful{--bg:#fff3de;--ink:#2d2525;--muted:#51494a;--accent:#9c2850;--panel:#f4d3e4;--line:#ba8a9d;--cover:#782651;--cover-ink:#fff}
body.indie{--bg:#f0e6d6;--ink:#262626;--muted:#504c45;--accent:#8a330d;--panel:#e0d7c3;--line:#b8ae99;--cover:#222222;--cover-ink:#fff}
body.playful article,body.playful .picture{border-radius:36px;border:4px solid var(--ink);box-shadow:10px 10px 0 var(--accent)}
body.playful .slide::before{width:220px;height:20px;border-radius:0 0 24px 24px}
body.playful .eyebrow{letter-spacing:1px}body.playful h1{font-weight:400;letter-spacing:1px}
body.indie article,body.indie .picture{border:3px solid var(--ink);box-shadow:10px 10px 0 var(--line)}
body.indie .slide::before{width:42px;height:42px;transform:rotate(45deg);top:24px;left:auto;right:80px}
body.indie h1{letter-spacing:-1px;text-transform:uppercase}
.compact h1{font-size:62px}.compact .body{font-size:32px;margin-top:12px}.compact .eyebrow{margin-bottom:12px}
.compact main{padding-top:4px}.compact ul{gap:12px}.compact li{font-size:33px;line-height:1.22;padding-left:34px}.compact li::before{width:10px;height:10px;left:4px}
.compact article{padding:24px 26px}.compact article li{font-size:30px;line-height:1.2}.compact h2{font-size:36px;margin-bottom:16px}
.compact table{font-size:28px;line-height:1.16}.compact th,.compact td{padding:12px 17px}
.has-image main{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);align-items:center;gap:38px}.has-image.image-left main{grid-template-columns:minmax(0,1fr) minmax(0,1.65fr)}.has-image.image-half main{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.image-left .picture{grid-column:1;grid-row:1}.image-left .slide-copy,.image-left main header{grid-column:2;grid-row:1}
.picture{margin:0;min-height:0;min-width:0;height:100%;max-height:680px;background:var(--panel);display:grid;place-items:center;overflow:hidden}.picture img{width:100%;height:100%;min-height:0;object-fit:contain}.picture.cover img{object-fit:cover}.picture.contain{height:auto;background:transparent}.picture.contain img{height:auto;max-height:680px}.visual .picture.contain{height:100%;max-height:none}.visual .picture.contain img{height:100%;max-height:none}.picture p{padding:30px;font-size:31px;color:var(--ink)}
.has-image.title h1,.has-image.section h1{font-size:94px;letter-spacing:-2px}.has-image.title .body,.has-image.section .body{font-size:42px}
.has-image .grid{gap:15px}.has-image article{padding:23px}.has-image article li{font-size:30px}.has-image table{font-size:28px}.has-image td,.has-image th{padding:12px}.has-image .metrics strong{font-size:55px}.has-image .bar{grid-template-columns:minmax(0,2fr) minmax(80px,3fr) minmax(0,1fr);font-size:30px;gap:16px}
.visual.has-image main,.visual.has-image.image-half main{grid-template-columns:1fr;align-items:stretch}.visual .slide-copy{display:none}.visual .picture{grid-row:1;grid-column:1;max-height:none}
${styleCss}
@page{size:${WIDTH}px ${HEIGHT}px;margin:0}@media print{html,body{background:white;scroll-snap-type:none} .page{display:block;min-height:0;break-after:page}.page:last-child{break-after:auto}.slide{zoom:1;print-color-adjust:exact;-webkit-print-color-adjust:exact}}
</style></head><body class="${plan.theme ?? "light"}">${slides}
<script>
const pages = [...document.querySelectorAll(".page")];
function size(){document.documentElement.style.setProperty("--scale", Math.min(innerWidth/${WIDTH},innerHeight/${HEIGHT}));}
size();addEventListener("resize",size);
addEventListener("keydown",event=>{const delta={ArrowRight:1,ArrowDown:1,PageDown:1," ":1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1}[event.key];if(delta){event.preventDefault();const current=pages.reduce((best,page,i)=>Math.abs(page.getBoundingClientRect().top)<Math.abs(pages[best].getBoundingClientRect().top)?i:best,0);pages[Math.max(0,Math.min(pages.length-1,current+delta))].scrollIntoView();}else if(event.key==="Home"||event.key==="End"){event.preventDefault();pages[event.key==="Home"?0:pages.length-1].scrollIntoView();}});
</script></body></html>`;
}

async function designPresentation(prompt, options, adapters, assets) {
  const env = adapters.env ?? process.env;
  const { createMakeClient, selectMakeModel } = await import("./models.js");
  const model = adapters.client ?? createMakeClient(selectMakeModel(options.model, env).spec);
  adapters.notice?.(`presentation: planning with ${model.provider} ${model.model} (PAID unless local)`);
  const brief = `${prompt}\nSupplied images: ${assets.length ? JSON.stringify(assets) : "none"}\nImage generation: ${options.generate || options.generateImage ? "explicitly enabled; request original pictures when useful" : "not enabled; use supplied images only"}`;
  let input = brief;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await model.client.runStructured({ instructions: PRESENTATION_DIRECTION, input, schema: SCHEMA, schemaName: "launchclip_presentation", maxOutputTokens: 12000 });
    const raw = result?.value?.presentation_json ?? result?.value ?? result?.text;
    try { return validatePresentation(typeof raw === "string" ? JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) : raw); }
    catch (error) {
      if (attempt === 1) throw new Error(`presentation plan failed validation: ${error.message}`);
      input = `Original brief: ${brief}\nPrior plan: ${JSON.stringify(raw)}\nValidation error: ${error.message}. Repair the full plan, keeping the supplied information intact.`;
    }
  }
}

/** Design and export one deck from a brief or the agent's exact authored plan. */
export async function runPresentation(prompt, options, adapters = {}) {
  if (!String(prompt ?? "").trim()) throw new Error("presentation needs a meeting brief");
  if (options.aspect && options.aspect !== "16:9") throw new Error("presentation format requires --aspect 16:9");
  if (options.withVideo && options.planOnly) throw new Error("--with-video requires rendering; omit --plan-only");
  if (options.animation || options.persona || options.stopAfter || options.approve) throw new Error("presentation accepts a brief or --slide-plan, not video animation or approval flags");
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const library = options.library;
  const slug = String(prompt).toLowerCase().match(/[a-z0-9]+/g)?.join("-").slice(0, 50) || "deck";
  const project = path.resolve(options.out || !library ? cwd : library.storage.projects, options.out ?? `launchclip-presentation-${slug}`);
  const { availablePresentationImages, preparePresentationImages, presentationStyle } = await import("./presentation_assets.js");
  const planPath = options.slidePlan ? path.resolve(cwd, options.slidePlan) : null;
  const root = options.assets ? path.resolve(cwd, options.assets) : planPath ? path.dirname(planPath) : cwd;
  const assets = options.assets ? await availablePresentationImages(root) : [];
  const plan = planPath ? validatePresentation(JSON.parse(await readFile(planPath, "utf8"))) : await designPresentation(prompt, options, adapters, assets);
  const style = await presentationStyle(plan, options, cwd);
  if (library) await checkStorage(project, { minFreeGb: library.storage.min_free_gb, label: options.out ? "--out" : "storage.projects", source: library.file });
  await mkdir(project, { recursive: true });
  if (style.brand) { plan.brand = style.brand; plan.style = style.name; }
  const files = { plan: "PRESENTATION.json", html: "presentation.html" };
  // Keep the authored/model plan available even if a requested image is missing or declined.
  await writeFile(path.join(project, files.plan), `${JSON.stringify(plan, null, 2)}\n`);
  const images = await preparePresentationImages(plan, { project, root, options, adapters, prompt, brand: style.brand });
  await writeFile(path.join(project, files.plan), `${JSON.stringify(plan, null, 2)}\n`);
  await writeFile(path.join(project, files.html), renderPresentationHtml(plan, { images, styleCss: style.css }));
  const report = {
    schema_version: "launchclip.make.v1", project, status: "ready-for-review",
    routing: { lane: PRESENTATION_FORMAT, aspect: "16:9", format: { width: WIDTH, height: HEIGHT }, reasons: ["meeting presentation; no social-video pacing or narration"] },
    presentation: { slides: plan.slides.length, theme: plan.theme ?? "light", style: style.name, images: images.size, files, checked: false },
    next_steps: [`Review ${path.join(project, files.html)} using the arrow keys or Page Up/Down.`],
  };
  if (!options.planOnly) {
    try {
      const { exportPresentation } = await import("./presentation_render.js");
      Object.assign(files, await exportPresentation(project, plan, { withVideo: options.withVideo, env: adapters.env }));
      report.presentation.checked = true;
      if (files.video) report.final = files.video;
    } catch (error) {
      report.status = "failed";
      report.failed_stage = "presentation-export";
      report.stages = { "presentation-export": { status: "failed", error: error.message } };
      await writeFile(path.join(project, "MAKE.json"), `${JSON.stringify(report, null, 2)}\n`);
      throw error;
    }
  }
  await writeFile(path.join(project, "MAKE.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}
