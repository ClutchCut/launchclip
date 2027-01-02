// Meeting decks have their own authored plan; they never enter the social-video
// script, pacing, narration or carousel checks.
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { EDITOR_CSS, editorMarkup, bootPresentationEditor } from "./presentation_editor.js";
import { CANVAS_DIRECTION, CANVAS_CSS, validateCanvas, renderCanvas } from "./presentation_canvas.js";
import { videoKind, MAX_VIDEO_BYTES, MAX_DECK_VIDEO_BYTES } from "./presentation_video.js";
import { validateSoundtracks, audioKind, audioMime, remapSoundtracks, MAX_TRACK_BYTES, MAX_SOUNDTRACK_BYTES } from "./presentation_audio.js";
import { connectorArtwork } from "./presentation_connector.js";
import { presentationOverflow } from "./presentation_geometry.js";
import { COMPOSITION_DIRECTION, COMPOSITION_CSS, validateComposition, renderComposition } from "./presentation_composition.js";
import { checkStorage } from "../storage_check.js";
import { DESIGN_WORLD_BRIEF, DESIGN_WORLD_NAMES, selectedWorld, resolvePalette } from "./presentation_theme.js";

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

export const PRESENTATION_DIRECTION = `Design a 16:9 meeting presentation, not a social carousel or video. Return one JSON object in presentation_json with title, theme ("light", "dark", "warm", "professional", "playful", "indie"), and slides. Select one optional designWorld ID for a coherent palette, font pairing, art medium and visual rhythm; this is a flexible design language, not a template. Choose the legacy theme to match the audience; playful is colourful and expressive, indie is editorial and distinctive, professional is precise and restrained. For a tailored art direction, supply brand {colors:{bg,paper,ink,primary,secondary,accent} as #RRGGBB, fonts:{display,body,meta} from bundled families (e.g. Instrument Serif, DM Serif Display, Fraunces, Space Grotesk, Manrope, DM Sans, JetBrains Mono)}. A requested --style pack takes precedence.
Before choosing layouts, develop a creative direction: audience, objective, desired response, central thesis, narrative approach (e.g. reveal, investigation, teaching, progress review, proposal, celebration), and a coherent art direction (typography, palette, image treatment, rhythm). Record these as direction {audience, objective, response, thesis, narrative, artDirection}. Write the sequence of slide claims first: each earns its place and changes what the audience understands. Open with the right emotional or intellectual question, build a meaningful progression, finish with an earned decision or memorable closing. Not every talk is a pitch; match its purpose. Vary dense evidence slides with quiet or dramatic moments; do not manufacture drama or omit necessary detail. Use informative takeaway titles, consistent hierarchy, restrained editorial typography, and meaningful layout changes. Do not invent facts, statistics, sources, or quotes. Preserve user-supplied detail and exact figures, units, caveats, and ordering if given. Put necessary detail in a table or parallel columns; split crowded sections into consecutive slides rather than removing information or shrinking type. No forced hooks, engagement CTA, captions, narration, music, or rapid visual changes. Do not invent soundtrack references or generate music; an authored plan or editor may supply optional live soundtracks.
For non-canvas layouts, each slide has layout, title, optional intent (what changes for the audience), notes (speaker cues or explanation, not a substitute for required visible content), moment ("normal", "dark", "quiet" to vary rhythm within the art direction), optional eyebrow, body, source, density ("comfortable" default or "compact" for dense material), image, and seconds (reading time for optional video, 1–120; allow 15–30 seconds for dense slides). Use:
- title or section: title and optional body.
- content: items (1–8 strings, 1–12 compact), plus optional body.
- columns: columns (2–3 objects with heading and items, each 1–6 strings, 1–8 compact).
- metrics: metrics (2–4 objects with value, label, optional detail). Use only supplied figures.
- table: headers (2–6 strings), rows (1–8 matching arrays of strings, 1–10 compact); preserve units and source.
- bars: bars (2–6 objects with label and nonnegative numeric value), optional unit. Use for comparable, supplied quantities starting from zero; label all values.
- visual: title and a large image, optional body.
Any layout can include image {src, alt, position ("left" or "right"), size ("third" or "half"), fit ("cover" or "contain")}, using a supplied relative asset filename. Use meaningful pictures when available; preserve product screenshots and diagrams with contain. If generation is explicitly enabled, instead use image {prompt, alt, position, fit} for a relevant original picture without embedded text. Use supplied evidence for real people, places and products; never generate fake evidence. Do not invent filenames or use remote URLs.
Design worlds available (choose one appropriate to the audience or use the user's custom brand):
${DESIGN_WORLD_BRIEF}
Art-direct the assets BEFORE arranging the slide: establish a subject, image medium, palette, framing, lighting, texture, and what each image contributes. Plan a consistent family of original illustrations or editorial photographs, not generic geometric placeholders. When image generation is enabled, explicitly request purposeful generated artwork for visual/concept/cover slides when the brief permits it; not just a description. Prefer supplied evidence for real people/products/sites. Match illustration style to the audience, not merely topic: children need legible expressive characters and concrete visual mechanisms; executives need purposeful documentary images and clear evidence. Scientific illustrations must not visually invent species, structures, anatomy or causal relationships; use separate labeled specimens or explicitly mark a collage. Use native charts/tables/diagrams for factual quantities, geometry, labels and relationships; combine rich illustration with native overlays. A data-dense spread or deliberate quiet slide can be entirely native, with no decorative image quota. If images are not enabled or supplied, create meaningful native diagrams and expressive typography instead of invented stock photos.
${COMPOSITION_DIRECTION}
${CANVAS_DIRECTION}
Use a layout only when it communicates the material better. Do not repeat a KPI card and a table containing the same facts unless the second slide adds a distinct comparison, consequence or decision. Sparse slides need purposeful emphasis (not small cards/rows stranded in empty space); use a large value, comparison or clear typeset statement at projector scale. Keep the narrative varied even in a dense deck: use precise tables for detail, proportional timelines or labelled relationship diagrams for processes, a quiet decision or lesson for the close, not a repeated preset on every slide. Make visual encodings truthful: area models use identical whole dimensions and exact subdivisions; bar tracks normalized to observed maximum are comparative only, not a full percentage or known denominator; show an explicit labelled full scale using native geometry when the brief requires one (or avoid the misleading track). Distinguish explanatory illustrations from evidence: a screenshot of one view cannot prove a different feature, label unshown details as unshown; crop intentionally and keep labels readable. Use visual motifs only when they reinforce the subject; do not add ambiguous generic icons or unlabeled repeated numbers. Prioritize visible contrast for meaningful text (even failed-contrast examples need a readable outside label), body copy and label size at projection distance, and clear placement of visible source/units/caveats.
Review the sequence as thumbnails for hierarchy, contrast, diversity and redundant or empty beats, then inspect each actual rendered slide full size before delivery; geometry validation alone is not a visual approval. Correct concrete issues in the source and rerender. Keep all content outside the title readable when projected; do not force a canvas when a clear table is better.`;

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
  if (value.designWorld!=null&&!selectedWorld(value.designWorld)) throw new Error("unknown designWorld in creative direction");
  list(value.outline,1,MAX_SLIDES,"outline");
  value.outline.forEach((beat,i)=>{object(beat,`outline ${i+1}`);text(beat.claim,"outline claim");text(beat.intent,"outline intent");text(beat.visual,"outline visual direction");});
  return value;
}
const CREATIVE_BRIEF = `You are the creative director of a first-class live presentation. Before designing slides, decide on the audience, objective, desired response, central thesis, narrative approach and art direction. Read the supplied content carefully; do not invent facts or force a marketing arc. Choose a strong opening, intentional sequence of claims or experiences and earned closing. Explore at least three genuinely different art directions internally before selecting one fitting the audience: name their design language, image treatment, geometry, typography, palette and emotional signature. Select for originality, relevance and legibility, not novelty alone. Art-direct the chosen visual world as a series of distinct designed compositions: hero image, intentional visual metaphors, custom diagrams, evidence/data spreads, quiet moments and memorable closing. Describe visual cues and asset needs on each beat. Think like a visual art director commissioning original artwork, not an analyst filling rectangles: a mood board, shared colour scheme, consistent image medium, art treatment and crop. If pictures can be made, specify the original scene or illustration and its composition; reserve native type and data for precision. Avoid default boxes, generic bullet lists, generic icons, repeated headers and tiny type. For each beat choose the best explanatory device: an annotated comparison, exact proportional diagram or timeline, readable evidence table, photo-led moment, or strong type. If two beats simply repeat the same data, make the second advance the audience toward an implication or action; don't manufacture filler. For sparse evidence, design a strong hierarchy and make the key value legible at thumbnail and room scale rather than defaulting to tiny equal cards. Specify a visual mechanism and asset role, not a style adjective alone. A design should still look distinctive in a thumbnail contact sheet; use the freeform canvas when a template would flatten the idea, and prefer a well-typeset native table when it is clearer. Respect exact slide boundaries if provided. Select a designWorld ID from this catalogue, or omit it for a custom brand:
${DESIGN_WORLD_BRIEF}
Return direction_json: a JSON object with optional designWorld and direction {audience, objective, response, thesis, narrative, artDirection} (all nonempty strings) and outline (1–40 objects, each {claim,intent,visual}).`;

function validateImage(image,label){
  object(image, label+" image");
  const {src,prompt,data,alt,position,fit,size}=image;
  if([src,prompt,data].filter(Boolean).length!==1)throw new Error(label+" image needs exactly one src, prompt or embedded data");
  if(data!=null&&(typeof data!=="string"||data.length>16*1024*1024+100||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)))throw new Error(label+" invalid embedded raster image");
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
  if (plan.designWorld != null && !selectedWorld(plan.designWorld)) throw new Error(`unknown designWorld; choose ${DESIGN_WORLD_NAMES.join(", ")}`);
  list(plan.slides, 1, MAX_SLIDES, "slides");
  validateSoundtracks(plan.soundtracks,plan.slides.length);
  for (const [index, slide] of plan.slides.entries()) {
    const label = `slide ${index + 1}`;
    object(slide, label);
    text(slide.title, `${label} title`);
    for (const field of ["eyebrow", "body", "source", "intent"]) text(slide[field], `${label} ${field}`, true);
    // Empty optional notes mean no speaker cues, not missing visible content.
    if (slide.notes != null && typeof slide.notes !== "string") throw new Error(`${label} notes must be text`);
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

export function renderPresentationHtml(plan, { images = new Map(), styleCss = "", audio = new Map() } = {}) {
  validatePresentation(plan);
  const portable={...plan,...(plan.soundtracks?{soundtracks:plan.soundtracks.map((t,i)=>audio.has(i)?(({src,...rest})=>({...rest,data:audio.get(i)}))(t):t)}:{})};
  const sourceJson = JSON.stringify(portable).replace(/</g, "\\u003c");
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
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${esc(plan.title)}</title><style>
*{box-sizing:border-box}html{scroll-snap-type:y mandatory;background:#17202b}body{--emoji-font:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji";margin:0;font-family:var(--body-font,Arial),var(--symbols-font,Arial),var(--emoji-font),Helvetica,sans-serif;color:var(--ink)}
body.light{--bg:#f8f7f3;--ink:#182734;--muted:#485965;--accent:#00695d;--panel:#e8efeb;--line:#c2d1ca;--cover:#123f3e;--cover-ink:#fff}
body.dark{--bg:#182432;--ink:#f5f5f1;--muted:#b6c4cd;--accent:#83dbc4;--panel:#263b49;--line:#58717b;--cover:#173e44;--cover-ink:#fff}
body.warm{--bg:#f8eee0;--ink:#372820;--muted:#664d44;--accent:#963b27;--panel:#f0ded0;--line:#d2b2a0;--cover:#663521;--cover-ink:#fff}
body[class]{--design-bg:var(--bg);--design-paper:var(--panel);--design-ink:var(--ink);--design-on-paper:var(--ink);--design-panel:var(--panel);--design-on-panel:var(--ink);--design-muted:var(--muted);--design-primary:var(--cover);--design-on-primary:var(--cover-ink);--design-secondary:var(--line);--design-on-secondary:var(--ink);--design-accent:var(--accent);--design-on-accent:var(--bg);--design-accent-text:var(--accent);--design-line:var(--line);--design-cover:var(--cover);--design-on-cover:var(--cover-ink)}
.page{min-height:100vh;display:grid;place-items:center;scroll-snap-align:start}
.slide{width:${WIDTH}px;height:${HEIGHT}px;flex:none;zoom:var(--scale,1);background:var(--bg);padding:66px 80px 42px;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:24px;overflow:hidden;position:relative}
.slide::before{content:"";position:absolute;top:0;left:80px;width:130px;height:10px;background:var(--accent)}
h1,h2,p,ul{margin:0}h1{font-family:var(--display-font,Arial),var(--symbols-font,Arial),var(--emoji-font),sans-serif;font-size:76px;line-height:1.06;letter-spacing:-2px;overflow-wrap:anywhere}h2{font-size:42px;line-height:1.2;margin-bottom:24px;overflow-wrap:anywhere}
.eyebrow{font-family:var(--meta-font,Arial),var(--symbols-font,Arial),var(--emoji-font),sans-serif;font-size:26px;font-weight:700;color:var(--accent);letter-spacing:3px;margin-bottom:20px;text-transform:uppercase;overflow-wrap:anywhere}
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
${EDITOR_CSS}
${styleCss}
@page{size:${WIDTH}px ${HEIGHT}px;margin:0}@media print{html,body{background:white;scroll-snap-type:none} .page{display:block;min-height:0;break-after:page}.page:last-child{break-after:auto}.slide{zoom:1;print-color-adjust:exact;-webkit-print-color-adjust:exact}}
</style></head><body class="${plan.theme ?? "light"}"><div id="deck-pages">${slides}</div>${editorMarkup(plan.title,esc)}<script type="application/json" id="source-plan">${sourceJson}</script>
<script>
(${bootPresentationEditor.toString()})(${presentationOverflow.toString()},${WIDTH},${HEIGHT},${resolvePalette.toString()},${connectorArtwork.toString()},${videoKind.toString()},${MAX_VIDEO_BYTES},${MAX_DECK_VIDEO_BYTES},${audioKind.toString()},${audioMime.toString()},${validateSoundtracks.toString()},${remapSoundtracks.toString()},${MAX_TRACK_BYTES},${MAX_SOUNDTRACK_BYTES});
</script></body></html>`;
}

async function designPresentation(prompt, options, adapters, assets, videos) {
  const env = adapters.env ?? process.env;
  const { createMakeClient, selectMakeModel } = await import("./models.js");
  const model = adapters.client ?? createMakeClient(selectMakeModel(options.model, env).spec);
  adapters.notice?.(`presentation: art direction and layout planning with ${model.provider} ${model.model} (PAID unless local)`);
  const brief = `${prompt}\nSupplied images: ${assets.length ? JSON.stringify(assets) : "none"}\nSupplied videos: ${videos.length ? JSON.stringify(videos) : "none"}\nImage generation: ${options.generate || options.generateImage ? "explicitly enabled; commission an intentional family of original assets wherever imagery strengthens the message" : "not enabled; use supplied images and precisely art-directed native layers only"}`;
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
    try { const plan=parse(raw);object(plan,"presentation");return validatePresentation({...plan, ...(creative.designWorld?{designWorld:creative.designWorld}:{}),direction:creative.direction}); }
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
  if (options.critic === true && options.planOnly) throw new Error("presentation --critic requires rendered pixels; omit --plan-only");
  if (options.withVideo && options.planOnly) throw new Error("--with-video requires rendering; omit --plan-only");
  if (options.animation || options.persona || options.stopAfter || options.approve) throw new Error("presentation accepts a brief or --slide-plan, not video animation or approval flags");
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const library = options.library;
  const slug = String(prompt).toLowerCase().match(/[a-z0-9]+/g)?.join("-").slice(0, 50) || "deck";
  const project = path.resolve(options.out || !library ? cwd : library.storage.projects, options.out ?? `launchclip-presentation-${slug}`);
  const { availablePresentationImages, availablePresentationVideos, preparePresentationImages, preparePresentationVideos, preparePresentationAudio, presentationStyle } = await import("./presentation_assets.js");
  const planPath = options.slidePlan ? path.resolve(cwd, options.slidePlan) : null;
  const root = options.assets ? path.resolve(cwd, options.assets) : planPath ? path.dirname(planPath) : cwd;
  const assets = options.assets ? await availablePresentationImages(root) : [];
  const suppliedVideos=options.assets?await availablePresentationVideos(root):[];
  const plan = planPath ? validatePresentation(JSON.parse(await readFile(planPath, "utf8"))) : await designPresentation(prompt, options, adapters, assets, suppliedVideos);
  const style = await presentationStyle(plan, options, cwd);
  if (library) await checkStorage(project, { minFreeGb: library.storage.min_free_gb, label: options.out ? "--out" : "storage.projects", source: library.file });
  await mkdir(project, { recursive: true });
  if (style.brand) { plan.brand = style.brand; plan.style = style.name; }
  const files = { plan: "PRESENTATION.json", html: "presentation.html" };
  const { reviewPresentation, PRESENTATION_REVIEW } = await import("./presentation_review.js");
  await rm(path.join(project, PRESENTATION_REVIEW), { force: true });
  // Keep the authored/model plan available even if a requested image is missing or declined.
  await writeFile(path.join(project, files.plan), `${JSON.stringify(plan, null, 2)}\n`);
  const images = await preparePresentationImages(plan, { project, root, options, adapters, prompt, brand: style.brand });
  const videos=await preparePresentationVideos(plan,{project,root});
  const {audio,receipts:soundtrackGeneration}=await preparePresentationAudio(plan,{project,root,options,adapters});
  await writeFile(path.join(project, files.plan), `${JSON.stringify(plan, null, 2)}\n`);
  await writeFile(path.join(project, files.html), renderPresentationHtml(plan, { images:new Map([...images,...videos]), styleCss: style.css, audio }));
  const report = {
    schema_version: "launchclip.make.v1", project, status: "ready-for-review",
    routing: { lane: PRESENTATION_FORMAT, aspect: "16:9", format: { width: WIDTH, height: HEIGHT }, reasons: ["meeting presentation; no social-video pacing or narration"] },
    presentation: { slides: plan.slides.length, theme: plan.theme ?? "light", ...(plan.designWorld?{design_world:plan.designWorld}:{}), style: style.name, images: images.size, videos:videos.size, soundtracks:audio.size, ...(soundtrackGeneration.length?{soundtrack_generation:soundtrackGeneration}:{}), files, checked: false },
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
    try {
      const review = await reviewPresentation({ project, files, plan, prompt, options, adapters });
      files.review = PRESENTATION_REVIEW;
      report.presentation.review_status = review.status;
      report.presentation.reviewed_slides = review.reviewed;
      report.next_steps.push("Open presentation-review.json, review its evidence at full size, and make scoped edits without changing supplied facts. A model review is advisory, not a delivery approval.");
    } catch (error) {
      report.presentation.review_status = "unavailable";
      report.presentation.review_error = error.message;
      report.next_steps.push("Review packet could not be written. Keep the exported slides and visually inspect the contact sheet and full-size PNGs manually.");
    }
  }
  await writeFile(path.join(project, "MAKE.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}
