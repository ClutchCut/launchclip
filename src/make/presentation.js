// Meeting decks have their own authored plan; they never enter the social-video
// script, pacing, narration or carousel checks.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CANVAS_DIRECTION, CANVAS_CSS, validateCanvas, renderCanvas } from "./presentation_canvas.js";
import { presentationOverflow } from "./presentation_geometry.js";
import { COMPOSITION_DIRECTION, COMPOSITION_CSS, validateComposition, renderComposition } from "./presentation_composition.js";
import { checkStorage } from "../storage_check.js";

export const PRESENTATION_FORMAT = "presentation";
const WIDTH = 1920;
const HEIGHT = 1080;
const MAX_SLIDES = 40;
const THEMES = ["light", "dark", "warm", "professional", "playful", "indie"];
const DIRECTION_FIELDS = ["audience", "objective", "response", "thesis", "narrative", "artDirection"];
const DIRECTION_SCHEMA = { type: "object", properties: { direction_json: { type:"string", description:"JSON with direction and ordered outline." } }, required:["direction_json"], additionalProperties:false };
const SCHEMA = {
  type: "object",
  properties: { presentation_json: { type: "string", description: "The complete presentation plan as JSON." } },
  required: ["presentation_json"], additionalProperties: false
};

export const PRESENTATION_DIRECTION = `Design a 16:9 meeting presentation, not a social carousel or video. Return one JSON object in presentation_json with title, theme ("light", "dark", "warm", "professional", "playful", "indie"), and slides. Choose the theme to match the audience; playful is colourful and expressive, indie is editorial and distinctive, professional is precise and restrained. For a tailored art direction, supply brand {colors:{bg,paper,ink,primary,accent} as #RRGGBB, fonts:{display,body,meta} from bundled families (e.g. Instrument Serif, DM Serif Display, Fraunces, Space Grotesk, Manrope, DM Sans, JetBrains Mono)}. A requested --style pack takes precedence.
Before choosing layouts, develop a creative direction: audience, objective, desired response, central thesis, narrative approach (e.g. reveal, investigation, teaching, progress review, proposal, celebration), and a coherent art direction (typography, palette, image treatment, rhythm). Record these as direction {audience, objective, response, thesis, narrative, artDirection}. Write the sequence of slide claims first: each earns its place and changes what the audience understands. Open with the right emotional or intellectual question, build a meaningful progression, finish with an earned decision or memorable closing. Not every talk is a pitch; match its purpose. Vary dense evidence slides with quiet or dramatic moments; do not manufacture drama or omit necessary detail. Use informative takeaway titles, consistent hierarchy, restrained editorial typography, and meaningful layout changes. Do not invent facts, statistics, sources, or quotes. Preserve user-supplied detail and exact figures, units, caveats, and ordering if given. Put necessary detail in a table or parallel columns; split crowded sections into consecutive slides rather than removing information or shrinking type. No forced hooks, engagement CTA, captions, narration, music, or rapid visual changes.
Each slide has layout, title, optional intent (what changes for the audience), notes (speaker cues or explanation, not a substitute for required visible content), moment ("normal", "dark", "quiet" to vary rhythm within the art direction), optional eyebrow, body, source, density ("comfortable" default or "compact" for dense material), image, and seconds (reading time for optional video, 1–120; allow 15–30 seconds for dense slides). Use:
- title or section: title and optional body.
- content: items (1–8 strings, 1–12 compact), plus optional body.
- columns: columns (2–3 objects with heading and items, each 1–6 strings, 1–8 compact).
- metrics: metrics (2–4 objects with value, label, optional detail). Use only supplied figures.
- table: headers (2–6 strings), rows (1–8 matching arrays of strings, 1–10 compact); preserve units and source.
- bars: bars (2–6 objects with label and nonnegative numeric value), optional unit. Use for comparable, supplied quantities starting from zero; label all values.
- visual: title and a large image, optional body.
Any layout can include image {src, alt, position ("left" or "right"), size ("third" or "half"), fit ("cover" or "contain")}, using a supplied relative asset filename. Use meaningful pictures when available; preserve product screenshots and diagrams with contain. If generation is explicitly enabled, instead use image {prompt, alt, position, fit} for a relevant original picture without embedded text. Use supplied evidence for real people, places and products; never generate fake evidence. Do not invent filenames or use remote URLs.
${COMPOSITION_DIRECTION}
${CANVAS_DIRECTION}
Use a layout only when it communicates the material better. Keep all content outside the title readable when projected. Review the full sequence for redundancy, visual rhythm, factual fidelity, readable labels, density and whether the ending delivers the opening promise before returning the plan.`;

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

function validateDirection(direction) {
  object(direction, "direction");
  for (const field of DIRECTION_FIELDS) text(direction[field], `direction ${field}`);
  for (const field of Object.keys(direction)) if (!DIRECTION_FIELDS.includes(field)) throw new Error(`unknown direction field: ${field}`);
}
function validateOutline(value) {
  object(value,"creative direction response");
  validateDirection(value.direction);
  list(value.outline,1,MAX_SLIDES,"outline");
  value.outline.forEach((beat,i)=>{object(beat,`outline ${i+1}`);text(beat.claim,"outline claim");text(beat.intent,"outline intent");text(beat.visual,"outline visual direction");});
  return value;
}
const CREATIVE_BRIEF = `You are the creative director of a first-class live presentation. Before designing slides, decide on the audience, objective, desired response, central thesis, narrative approach and art direction. Read the supplied content carefully; do not invent facts or force a marketing arc. Choose a strong opening, intentional sequence of claims or experiences and earned closing. Explore at least three genuinely different art directions internally before selecting one fitting the audience: name their design language, image treatment, geometry, typography, palette and emotional signature. Select for originality, relevance and legibility, not novelty alone. Art-direct the chosen visual world as a series of distinct designed compositions: hero image, intentional visual metaphors, custom diagrams, evidence/data spreads, quiet moments and memorable closing. Describe visual cues and asset needs on each beat. Avoid default boxes, generic bullet lists, generic icons, repeated headers and tiny type. A design should still look distinctive in a thumbnail contact sheet; use the freeform canvas when a template would flatten the idea. Respect exact slide boundaries if provided. Return direction_json: a JSON object with direction {audience, objective, response, thesis, narrative, artDirection} (all nonempty strings) and outline (1–40 objects, each {claim,intent,visual}).`;

function validateImage(image,label){
  object(image, label+" image");
  const {src,prompt,data,alt,position,fit,size}=image;
  if([src,prompt,data].filter(Boolean).length!==1)throw new Error(label+" image needs exactly one src, prompt or embedded data");
  if(data!=null&&(typeof data!=="string"||data.length>16*1024*1024+100||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)))throw new Error(label+" invalid embedded raster image");
  text(src,label+" image src",true);text(prompt,label+" image prompt",true);text(alt,label+" image alt");
  if(position!=null&&!["left","right"].includes(position))throw new Error(label+" invalid image position");
  if(size!=null&&!["third","half"].includes(size))throw new Error(label+" invalid image size");
  if(fit!=null&&!["contain","cover"].includes(fit))throw new Error(label+" invalid image fit");
}
export function validatePresentation(plan) {
  object(plan, "presentation");
  text(plan.title, "presentation title");
  if (plan.theme != null && !THEMES.includes(plan.theme)) throw new Error(`theme must be ${THEMES.join(", ")}`);
  if (plan.direction != null) validateDirection(plan.direction);
  list(plan.slides, 1, MAX_SLIDES, "slides");
  for (const [index, slide] of plan.slides.entries()) {
    const label = `slide ${index + 1}`;
    object(slide, label);
    text(slide.title, `${label} title`);
    for (const field of ["eyebrow", "body", "source", "intent", "notes"]) text(slide[field], `${label} ${field}`, true);
    if (slide.seconds != null && (!Number.isFinite(slide.seconds) || slide.seconds < 1 || slide.seconds > 120)) throw new Error(`${label} seconds must be a number from 1 to 120`);
    if (slide.density != null && !["comfortable", "compact"].includes(slide.density)) throw new Error(`${label} density must be comfortable or compact`);
    if (slide.moment != null && !["normal", "dark", "quiet"].includes(slide.moment)) throw new Error(`${label} invalid moment`);
    const compact = slide.density === "compact";
    if (slide.image != null) validateImage(slide.image,label);
    switch (slide.layout) {
      case "canvas": validateCanvas(slide,label,validateImage); break;
      case "composition": validateComposition(slide, label); break;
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
    const fields = { canvas: ["background", "elements"], composition: ["blocks"], content: ["items"], columns: ["columns"], metrics: ["metrics"], table: ["headers", "rows"], bars: ["bars", "unit"] };
    const allowed = ["layout", "title", "eyebrow", "body", "source", "seconds", "density", "image", "intent", "notes", "moment", ...(fields[slide.layout] ?? [])];
    for (const key of Object.keys(slide)) if (!allowed.includes(key)) throw new Error(`${label}: ${key} is not supported in ${slide.layout} layout`);
  }
  return plan;
}

const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const editable = (value, field) => `<span data-field="${esc(field)}">${esc(value)}</span>`;
const paragraph = (value, cls, field) => value ? `<p class="${cls}">${field ? editable(value, field) : esc(value)}</p>` : "";
const bullets = (items, field) => `<ul>${items.map((item, i) => `<li>${editable(item, field+"."+i)}</li>`).join("")}</ul>`;

function slideContent(slide) {
  switch (slide.layout) {
    case "composition": return renderComposition(slide, esc, editable);
    case "content": return bullets(slide.items, "items");
    case "columns": return `<div class="grid">${slide.columns.map((column,i) => `<article><h2>${editable(column.heading,"columns."+i+".heading")}</h2>${bullets(column.items,"columns."+i+".items")}</article>`).join("")}</div>`;
    case "metrics": return `<div class="grid metrics">${slide.metrics.map((metric,i) => `<article><strong>${editable(metric.value,"metrics."+i+".value")}</strong><h2>${editable(metric.label,"metrics."+i+".label")}</h2>${paragraph(metric.detail, "detail","metrics."+i+".detail")}</article>`).join("")}</div>`;
    case "table": return `<table><thead><tr>${slide.headers.map((header,i) => `<th scope="col">${editable(header,"headers."+i)}</th>`).join("")}</tr></thead><tbody>${slide.rows.map((row,i) => `<tr>${row.map((cell,j) => `<td>${editable(cell,"rows."+i+"."+j)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    case "bars": {
      const max = Math.max(1, ...slide.bars.map((bar) => bar.value));
      return `<div class="bars">${slide.bars.map((bar,i) => `<div class="bar"><span>${editable(bar.label,"bars."+i+".label")}</span><div class="track"><div style="width:${100 * (bar.value / max)}%"></div></div><strong>${esc(bar.value)}${slide.unit ? ` ${esc(slide.unit)}` : ""}</strong></div>`).join("")}</div>`;
    }
    default: return "";
  }
}

export function renderPresentationHtml(plan, { images = new Map(), styleCss = "" } = {}) {
  validatePresentation(plan);
  const sourceJson = JSON.stringify(plan).replace(/</g, "\\u003c");
  const slides = plan.slides.map((slide, index) => {
    if(slide.layout==="canvas")return `<div class="page"><section class="slide canvas" data-notes="${esc(slide.notes??"")}" aria-label="Slide ${index+1}: ${esc(slide.title)}">${renderCanvas(slide,index,images,esc,editable)}</section></div>`;
    const picture = slide.image ? `<figure class="picture ${slide.image.fit ?? "contain"}" data-edit-image="image">${images.has(index)
      ? `<img src="${esc(images.get(index))}" alt="${esc(slide.image.alt)}">`
      : `<p>Image requested: ${esc(slide.image.alt)}</p>`}</figure>` : "";
    const header = `<header>${paragraph(slide.eyebrow ?? plan.title, "eyebrow", "eyebrow")}<h1>${editable(slide.title,"title")}</h1>${paragraph(slide.body, "body", "body")}</header>`;
    const cover = ["title", "section"].includes(slide.layout);
    return `<div class="page"><section class="slide ${slide.layout} ${slide.density ?? "comfortable"}${slide.moment ? ` moment-${slide.moment}` : ""}${picture ? ` has-image image-${slide.image.position ?? "right"} image-${slide.image.size ?? "third"}` : ""}"  data-notes="${esc(slide.notes ?? "")}" aria-label="Slide ${index + 1}">
    ${cover ? "" : header}<main>${cover ? header : `<div class="slide-copy">${slideContent(slide)}</div>`}${picture}</main><footer><span>${editable(slide.source ?? plan.title,"source")}</span><span>${String(index + 1).padStart(2, "0")} / ${String(plan.slides.length).padStart(2, "0")}</span></footer>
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
${COMPOSITION_CSS}
${CANVAS_CSS}
.presentation-controls{position:fixed;top:8px;right:8px;display:flex;gap:6px;z-index:99;opacity:.75}:fullscreen .presentation-controls:not(:hover):not(:focus-within){opacity:0}.presentation-controls:hover,.presentation-controls:focus-within{opacity:1}.presentation-controls button{border:0;border-radius:6px;background:#17202be8;color:white;padding:8px 12px;font:15px Arial;cursor:pointer}.editing .presentation-controls{display:none}.edit-toolbar{display:none}.editing .edit-toolbar{display:flex;gap:12px;align-items:center;position:fixed;top:8px;left:8px;right:8px;padding:10px 14px;background:#111e;color:white;font:16px/1.3 Arial,sans-serif;border-radius:8px;z-index:101;flex-wrap:wrap}.edit-toolbar button{font:inherit;padding:6px 12px;cursor:pointer}.editing [data-field]{outline:1px dashed currentColor;outline-offset:3px;cursor:text}.editing [data-field]:focus{outline:3px solid #ff9d00;outline-offset:3px}.editing [data-field][aria-invalid=true]{outline:4px solid red}.editing .slide{overflow:visible}.editing [data-edit-image]{outline:3px dashed currentColor;outline-offset:3px;cursor:pointer}.layer-controls{display:none}.layer-controls.visible{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.layer-controls label[hidden]{display:none}.layer-controls label{display:flex;gap:3px;align-items:center}.layer-controls input{width:76px;font:inherit}.editing .layer-text.selected-layer,.editing .layer-image.selected-layer{outline:2px solid #ff9d00;outline-offset:3px}.image-controls{display:none}.image-controls.visible{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.image-controls input{font:inherit;max-width:260px}.image-controls label{display:flex;gap:5px;align-items:center}@media print{.presentation-controls,.edit-toolbar{display:none!important}.editing [data-field]{outline:none!important}.editing .slide{overflow:hidden}}
${styleCss}
@page{size:${WIDTH}px ${HEIGHT}px;margin:0}@media print{html,body{background:white;scroll-snap-type:none} .page{display:block;min-height:0;break-after:page}.page:last-child{break-after:auto}.slide{zoom:1;print-color-adjust:exact;-webkit-print-color-adjust:exact}}
</style></head><body class="${plan.theme ?? "light"}">${slides}<div class="presentation-controls"><button id="start-edit">Edit deck</button><button id="toggle-notes">Notes</button><button id="toggle-reveals">Reveal mode</button><button id="fullscreen">Fullscreen</button></div><aside class="presenter-note" aria-live="polite"></aside><div class="edit-toolbar"><strong>Text editing</strong><button id="prev-edit">Previous</button><button id="next-edit">Next</button><button id="download-plan">Save source JSON</button><button id="download-html">Save edited HTML</button><button id="exit-edit">Done</button><span id="edit-status" role="status">Click outlined text to edit. Download saves the plan, not the PDF.</span><div class="layer-controls" id="layer-controls"><strong>Layer</strong><label>X <input id="layer-x" type="number" min="0" max="1919" step="1"></label><label>Y <input id="layer-y" type="number" min="0" max="1079" step="1"></label><label>W <input id="layer-w" type="number" min="1" max="1920" step="1"></label><label>H <input id="layer-h" type="number" min="1" max="1080" step="1"></label><label id="font-size-label">Text size <input id="layer-fontSize" type="number" min="22" max="220"></label><span>Alt-drag to move</span></div><div class="image-controls" id="image-controls"><label>Replace image <input type="file" id="replace-image" accept="image/png,image/jpeg,image/webp"></label><label>Fit <select id="image-fit"><option value="contain">Contain</option><option value="cover">Crop</option></select></label><label>Alt text <input type="text" id="image-alt"></label></div></div><script type="application/json" id="source-plan">${sourceJson}</script>
<script>
const pages = [...document.querySelectorAll(".page")];
function size(){document.documentElement.style.setProperty("--scale", Math.min(innerWidth/${WIDTH},innerHeight/${HEIGHT}));}
size();addEventListener("resize",size);
const note = document.querySelector(".presenter-note");
let reveals=false, step=0, active=-1, notes=false, editing=false, dirty=false, selectedImage=null, selectedLayer=null;
const overflowCheck=${presentationOverflow.toString()};
const sourcePlan=JSON.parse(document.querySelector("#source-plan").textContent);
const editStatus=document.querySelector("#edit-status");
const fields=[...document.querySelectorAll("[data-field]")];
function toggleEdit(){editing=!editing;document.body.classList.toggle("editing",editing);for(const el of fields)el.contentEditable=editing?"plaintext-only":"false";if(editing){reveals=false;notes=false;update();}else {document.querySelector("#image-controls").classList.remove("visible");selectedImage=null;clearLayer();}if(!editing&&dirty){editStatus.textContent="Unsaved text edits. Press E and download updated JSON.";}}
function setField(el){const page=el.closest(".page");const index=pages.indexOf(page);const keys=el.dataset.field.split(".");let obj=sourcePlan.slides[index];for(const key of keys.slice(0,-1))obj=obj[key];const value=el.innerText.trim();el.setAttribute("aria-invalid",String(!value));if(!value){editStatus.textContent="Text cannot be empty. Restore the field before downloading.";return;}obj[keys.at(-1)]=value;dirty=true;const clashing=overflowCheck([page.querySelector(".slide")]).length;editStatus.textContent=clashing?"Text overflows the slide. Shorten it, or save JSON to revise the layout.":"Unsaved changes. Save HTML or portable JSON.";}
for(const el of fields){el.addEventListener("input",()=>setField(el));el.addEventListener("blur",()=>{if(el.getAttribute("aria-invalid")==="true")return;el.textContent=el.innerText.trim();});}
function download(name, bytes, type){const url=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function imageAt(slide,path){return path.split(".").reduce((obj,key)=>obj[key],slide);}
function exportPlan(){if(fields.some(el=>el.getAttribute("aria-invalid")==="true")){editStatus.textContent="Restore empty fields before downloading.";return null;}const plan=JSON.parse(JSON.stringify(sourcePlan));let total=0;for(const [i,slide] of plan.slides.entries()){for(const figure of pages[i].querySelectorAll("[data-edit-image]")){const img=figure.querySelector("img");if(!img)continue;const image=imageAt(slide,figure.dataset.editImage);image.data=img.getAttribute("src");delete image.src;delete image.prompt;total+=Math.ceil(image.data.length*3/4);}}if(total>80*1024*1024){editStatus.textContent="Images exceed the 80 MB export limit. Replace with smaller images.";return null;}return plan;}
document.querySelector("#download-plan").addEventListener("click",()=>{const plan=exportPlan();if(!plan)return;download("PRESENTATION-edited.json",JSON.stringify(plan,null,2)+"\\n","application/json");dirty=false;editStatus.textContent="Downloaded portable source plan. Re-render for PDF, PNG and video.";});
document.querySelector("#download-html").addEventListener("click",()=>{const plan=exportPlan();if(!plan)return;const overflow=overflowCheck(pages.map(page=>page.querySelector(".slide")));if(overflow.length){editStatus.textContent="Overflow on slides "+overflow.join(", ")+". Shorten text or save source JSON for re-layout.";return;}const clone=document.documentElement.cloneNode(true);clone.querySelector("#source-plan").textContent=JSON.stringify(plan).replace(/</g,"\\\\u003c");clone.querySelector("body").classList.remove("editing");clone.querySelector(".image-controls").classList.remove("visible");clone.querySelector(".layer-controls").classList.remove("visible");for(const el of clone.querySelectorAll(".selected-layer"))el.classList.remove("selected-layer");clone.querySelector(".presenter-note").classList.remove("visible");for(const el of clone.querySelectorAll("[data-field]")){el.removeAttribute("contenteditable");el.removeAttribute("aria-invalid");}for(const el of clone.querySelectorAll(".reveal-pending"))el.classList.remove("reveal-pending");download("presentation-edited.html","<!doctype html>"+clone.outerHTML,"text/html");dirty=false;editStatus.textContent="Downloaded edited offline presentation.";});
const imageControls=document.querySelector("#image-controls");
const fileInput=document.querySelector("#replace-image");
const fitInput=document.querySelector("#image-fit");
const altInput=document.querySelector("#image-alt");
const layerControls=document.querySelector("#layer-controls");
const layerKeys=["x","y","w","h","fontSize"];
function clearLayer(){selectedLayer?.element.classList.remove("selected-layer");selectedLayer=null;layerControls.classList.remove("visible");}
function selectLayer(element){
  if(!editing||!element||!element.matches(".layer-text,.layer-image,.layer-chart,.layer-table"))return;
  clearLayer();
  const index=pages.indexOf(element.closest(".page")),i=Number(element.dataset.layer);
  const data=sourcePlan.slides[index].elements[i];
  selectedLayer={element,index,i,data};element.classList.add("selected-layer");layerControls.classList.add("visible");
  document.querySelector("#font-size-label").hidden=data.type!=="text";
  for(const key of layerKeys)document.querySelector("#layer-"+key).value=data[key]??"";
}
function updateLayer(key,value){if(!selectedLayer||!Number.isFinite(value))return;const {data,element}=selectedLayer;
  const max={x:1920-data.w,y:1080-data.h,w:1920-data.x,h:1080-data.y,fontSize:220};const min={x:0,y:0,w:1,h:1,fontSize:22};
  if(value<min[key]||value>max[key]){editStatus.textContent="Layer must remain within the slide.";document.querySelector("#layer-"+key).value=data[key];return;}
  data[key]=value;const property={x:"left",y:"top",w:"width",h:"height",fontSize:"fontSize"}[key];element.style[property]=value+"px";document.querySelector("#layer-"+key).value=value;dirty=true;editStatus.textContent=overflowCheck([element.closest(".slide")]).length?"Layer overlaps or overflows. Adjust geometry or save source JSON.":"Layer updated. Save HTML or JSON.";
}
for(const key of layerKeys)document.querySelector("#layer-"+key).addEventListener("change",event=>updateLayer(key,Number(event.target.value)));
for(const layer of document.querySelectorAll(".canvas-layer:not(.layer-shape)")){
  layer.addEventListener("click",()=>{selectLayer(layer);if(!layer.matches(".layer-image")){imageControls.classList.remove("visible");selectedImage=null;}});
  layer.addEventListener("pointerdown",event=>{if(!editing||!event.altKey)return;event.preventDefault();selectLayer(layer);const {data}=selectedLayer;const rect=layer.closest(".slide").getBoundingClientRect();const scale=rect.width/1920;const start={x:data.x,y:data.y,clientX:event.clientX,clientY:event.clientY};layer.setPointerCapture(event.pointerId);const move=e=>{if(!selectedLayer||selectedLayer.element!==layer)return;updateLayer("x",Math.round(Math.max(0,Math.min(1920-data.w,start.x+(e.clientX-start.clientX)/scale))));updateLayer("y",Math.round(Math.max(0,Math.min(1080-data.h,start.y+(e.clientY-start.clientY)/scale))));};const end=()=>{layer.removeEventListener("pointermove",move);layer.removeEventListener("pointerup",end);layer.removeEventListener("pointercancel",end);};layer.addEventListener("pointermove",move);layer.addEventListener("pointerup",end);layer.addEventListener("pointercancel",end);});
}
function selectImage(figure){if(!editing)return;if(!figure.closest(".canvas-layer"))clearLayer();const index=pages.indexOf(figure.closest(".page"));const path=figure.dataset.editImage;selectedImage={figure,index,path};const image=imageAt(sourcePlan.slides[index],path);fitInput.value=image.fit||"contain";altInput.value=image.alt;fileInput.value="";imageControls.classList.add("visible");}
for(const figure of document.querySelectorAll("[data-edit-image]"))figure.addEventListener("click",()=>selectImage(figure));
fitInput.addEventListener("change",()=>{if(!selectedImage)return;const {figure,index,path}=selectedImage;figure.classList.remove("contain","cover");figure.classList.add(fitInput.value);imageAt(sourcePlan.slides[index],path).fit=fitInput.value;dirty=true;});
altInput.addEventListener("change",()=>{if(!selectedImage)return;const alt=altInput.value.trim();if(!alt){altInput.value=imageAt(sourcePlan.slides[selectedImage.index],selectedImage.path).alt;return;}imageAt(sourcePlan.slides[selectedImage.index],selectedImage.path).alt=alt;const img=selectedImage.figure.querySelector("img");if(img)img.alt=alt;dirty=true;});
fileInput.addEventListener("change",async()=>{const file=fileInput.files[0];const target=selectedImage;if(!file||!target)return;if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>12*1024*1024){editStatus.textContent="Choose a PNG, JPEG or WebP under 12 MB.";return;}try{const bytes=new Uint8Array(await file.arrayBuffer());const kind=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?"image/png":bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"image/jpeg":String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"?"image/webp":"";if(kind!==file.type)throw Error("invalid image");const reader=new FileReader();const data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});const img=new Image();img.src=data;await img.decode();const image=imageAt(sourcePlan.slides[target.index],target.path);img.alt=image.alt;target.figure.replaceChildren(img);image.data=data;delete image.src;delete image.prompt;dirty=true;editStatus.textContent="Image replaced. Save updated HTML or source JSON.";}catch{editStatus.textContent="Couldn't decode that image. Choose a valid PNG, JPEG or WebP.";}});
document.querySelector("#exit-edit").addEventListener("click",toggleEdit);
document.querySelector("#start-edit").addEventListener("click",toggleEdit);
document.querySelector("#toggle-notes").addEventListener("click",()=>{notes=!notes;update();});
document.querySelector("#toggle-reveals").addEventListener("click",()=>{reveals=!reveals;step=0;update();});
document.querySelector("#fullscreen").addEventListener("click",()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.();});
for(const [id,delta] of [["prev-edit",-1],["next-edit",1]])document.querySelector("#"+id).addEventListener("click",()=>pages[Math.max(0,Math.min(pages.length-1,current()+delta))].scrollIntoView());
addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});
function current(){return pages.reduce((best,page,i)=>Math.abs(page.getBoundingClientRect().top)<Math.abs(pages[best].getBoundingClientRect().top)?i:best,0)}
function update(){const i=current();if(i!==active){active=i;step=0;}const slide=pages[i].querySelector(".slide");note.textContent=slide.dataset.notes||"No speaker notes for this slide.";note.classList.toggle("visible",notes);for(const page of pages)for(const el of page.querySelectorAll("[data-reveal]"))el.classList.toggle("reveal-pending",reveals&&page===pages[i]&&Number(el.dataset.reveal)>step);}
addEventListener("scroll",update,{passive:true});update();
addEventListener("keydown",event=>{if(event.target.isContentEditable||["INPUT","SELECT"].includes(event.target.tagName)||(event.target.tagName==="BUTTON"&&event.key===" "))return;if(event.key.toLowerCase()==="e"){toggleEdit();return;}if(editing)return;if(event.key.toLowerCase()==="n"){notes=!notes;update();return;}if(event.key.toLowerCase()==="p"){reveals=!reveals;step=0;update();return;}const delta={ArrowRight:1,ArrowDown:1,PageDown:1," ":1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1}[event.key];if(delta){event.preventDefault();const i=current();const stages=[...pages[i].querySelectorAll("[data-reveal]")].map(el=>Number(el.dataset.reveal));const next=stages.filter(n=>n>step).sort((a,b)=>a-b)[0];if(reveals&&delta>0&&next!=null){step=next;update();return;}pages[Math.max(0,Math.min(pages.length-1,i+delta))].scrollIntoView();update();}else if(event.key==="Home"||event.key==="End"){event.preventDefault();pages[event.key==="Home"?0:pages.length-1].scrollIntoView();update();}});
</script></body></html>`;
}

async function designPresentation(prompt, options, adapters, assets) {
  const env = adapters.env ?? process.env;
  const { createMakeClient, selectMakeModel } = await import("./models.js");
  const model = adapters.client ?? createMakeClient(selectMakeModel(options.model, env).spec);
  adapters.notice?.(`presentation: art direction and layout planning with ${model.provider} ${model.model} (PAID unless local)`);
  const brief = `${prompt}\nSupplied images: ${assets.length ? JSON.stringify(assets) : "none"}\nImage generation: ${options.generate || options.generateImage ? "explicitly enabled; request original pictures when useful" : "not enabled; use supplied images only"}`;
  const parse = (raw) => typeof raw === "string" ? JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) : raw;
  let creative;
  let input = brief;
  for (let attempt=0;attempt<2;attempt++) {
    const result=await model.client.runStructured({instructions:CREATIVE_BRIEF,input,schema:DIRECTION_SCHEMA,schemaName:"launchclip_presentation_direction",maxOutputTokens:5000});
    const raw=result?.value?.direction_json ?? result?.value ?? result?.text;
    try {creative=validateOutline(parse(raw));break;}
    catch(error){if(attempt===1)throw new Error(`presentation direction failed validation: ${error.message}`);input=`Original brief: ${brief}\nRepair direction response: ${JSON.stringify(raw)}\nValidation error: ${error.message}`;}
  }
  const directedBrief = `${brief}\nCreative direction and sequence (preserve the thesis and required content; split a beat if necessary): ${JSON.stringify(creative)}`;
  input=directedBrief;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await model.client.runStructured({ instructions: PRESENTATION_DIRECTION, input, schema: SCHEMA, schemaName: "launchclip_presentation", maxOutputTokens: 16000 });
    const raw = result?.value?.presentation_json ?? result?.value ?? result?.text;
    try { const plan=parse(raw);object(plan,"presentation");return validatePresentation({...plan,direction:creative.direction}); }
    catch (error) {
      if (attempt === 1) throw new Error(`presentation plan failed validation: ${error.message}`);
      input = `Original directed brief: ${directedBrief}\nPrior plan: ${JSON.stringify(raw)}\nValidation error: ${error.message}. Repair the full plan, keeping the supplied information intact.`;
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
    next_steps: [`Review ${path.join(project, files.html)} using arrows or Page Up/Down. N toggles notes; P toggles optional live reveals; E opens in-place text and image editing; save HTML or JSON.`, "Inspect the full contact sheet and each slide, verify the brief and revise PRESENTATION.json before delivery."],
  };
  if (!options.planOnly) {
    try {
      const { exportPresentation } = await import("./presentation_render.js");
      Object.assign(files, await exportPresentation(project, plan, { withVideo: options.withVideo, env: adapters.env }));
      report.presentation.checked = true;
      report.presentation.visual_review = "required";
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
