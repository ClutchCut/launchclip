// A constrained visual grammar gives the planner freedom without executing LLM-produced HTML/JS.
// Coordinates are 1-based on a 12-column × 6-row editorial grid in the content region.
export const COMPOSITION_DIRECTION = `Use composition when the idea deserves a bespoke arrangement rather than a preset. Its blocks use x (1–12), y (1–6), w (1–12), h (1–6) integer grid coordinates and must fit without overlapping. Use 1–10 blocks. Each block has type and optional tone (plain, panel, accent), reveal (1–6, optional live progressive reveal). Types:
- statement: text (a short, high-impact line); text: heading (optional), text (short paragraph); list: heading (optional), items (1–8 strings); metric: value (string), label, detail (optional); quote: text, attribution (optional, supplied only); flow: steps (2–5 objects with label and optional detail, horizontal process); chart: bars (2–6 {label,value: nonnegative number}), unit (optional). Visualize actual data, never invent quantities. A slide may also use its existing single image alongside the grid; use an image only when it earns the space. Intentionally vary scale, alignment, whitespace and block tone; avoid a wall of equally styled cards.`;
const TYPES = { statement: ["text"], text: ["heading", "text"], list: ["heading", "items"], metric: ["value", "label", "detail"], quote: ["text", "attribution"], flow: ["steps"], chart: ["bars", "unit"] };
const isText = v => typeof v === "string" && Boolean(v.trim());
function str(v, label, optional = false) { if (!(optional && v == null) && !isText(v)) throw new Error(`${label} must be non-empty text`); }
function arr(v, min, max, label) { if (!Array.isArray(v) || v.length < min || v.length > max) throw new Error(`${label} needs ${min}–${max} entries`); }
function record(v, label) { if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`${label} must be an object`); }
function keys(v, allowed, label) { for (const key of Object.keys(v)) if (!allowed.includes(key)) throw new Error(`${label} does not support ${key}`); }
export function validateComposition(slide, label) {
  arr(slide.blocks, 1, 10, `${label} blocks`);
  const occupied = new Set();
  for (const [i, b] of slide.blocks.entries()) {
    const name = `${label} block ${i+1}`;
    record(b, name);
    if (!Object.hasOwn(TYPES, b.type)) throw new Error(`${name} unknown type`);
    keys(b, ["type", "x", "y", "w", "h", "tone", "reveal", ...TYPES[b.type]], name);
    if (![b.x,b.y,b.w,b.h].every(n => Number.isInteger(n) && n > 0) || b.x+b.w-1 > 12 || b.y+b.h-1 > 6) throw new Error(`${name} must fit the 12×6 grid`);
    for (let y=b.y;y<b.y+b.h;y++) for (let x=b.x;x<b.x+b.w;x++) { const cell = `${x},${y}`; if (occupied.has(cell)) throw new Error(`${name} overlaps another block`); occupied.add(cell); }
    if (b.tone != null && !["plain","panel","accent"].includes(b.tone)) throw new Error(`${name} invalid tone`);
    if (b.reveal != null && (!Number.isInteger(b.reveal) || b.reveal < 1 || b.reveal > 6)) throw new Error(`${name} reveal must be 1–6`);
    if (["statement","text","quote"].includes(b.type)) str(b.text, `${name} text`);
    for (const field of ["heading","detail","attribution","unit"]) if (TYPES[b.type].includes(field)) str(b[field], `${name} ${field}`, true);
    if (b.type === "list") { arr(b.items,1,8,`${name} items`); b.items.forEach(v => str(v,name)); }
    if (b.type === "metric") { str(b.value,`${name} value`); str(b.label,`${name} label`); }
    if (b.type === "flow") { arr(b.steps,2,5,`${name} steps`); b.steps.forEach(s => { record(s,name); keys(s,["label","detail"],name); str(s.label,name); str(s.detail,name,true); }); }
    if (b.type === "chart") { arr(b.bars,2,6,`${name} bars`); b.bars.forEach(s => { record(s,name); keys(s,["label","value"],name); str(s.label,name); if (!Number.isFinite(s.value) || s.value < 0) throw new Error(`${name} bar values must be nonnegative numbers`); }); }
  }
}
export function renderComposition(slide, esc, editable) {
  const content = (b,i) => {
    const e = (v,k) => editable(v, "blocks."+i+"."+k);
    const p = (value, cls, field) => value ? `<p class="${cls}">${e(value,field)}</p>` : "";
    const h = b => b.heading ? `<h2>${e(b.heading,"heading")}</h2>` : "";
    switch (b.type) {
      case "statement": return p(b.text,"statement-copy","text");
      case "text": return h(b) + p(b.text,"block-copy","text");
      case "list": return h(b) + `<ul>${b.items.map((item,j)=>`<li>${e(item,"items."+j)}</li>`).join("")}</ul>`;
      case "metric": return `<strong class="block-value">${e(b.value,"value")}</strong>${p(b.label,"block-label","label")}${p(b.detail,"block-detail","detail")}`;
      case "quote": return `<blockquote>${e(b.text,"text")}</blockquote>${p(b.attribution,"block-detail","attribution")}`;
      case "flow": return `<div class="block-flow">${b.steps.map((s,j)=>`<div><span class="flow-index">${String(j+1).padStart(2,"0")}</span>${p(s.label,"block-label","steps."+j+".label")}${p(s.detail,"block-detail","steps."+j+".detail")}</div>`).join("")}</div>`;
      case "chart": { const max=Math.max(1,...b.bars.map(x=>x.value)); return `<div class="block-chart">${b.bars.map((x,j)=>`<div><span>${e(x.label,"bars."+j+".label")}</span><div class="track"><div style="width:${100*x.value/max}%"></div></div><strong>${esc(x.value)}${b.unit?` ${esc(b.unit)}`:""}</strong></div>`).join("")}</div>`; }
    }
  };
  return `<div class="composition-grid">${slide.blocks.map((b,i)=>`<div class="composition-block kind-${b.type} tone-${b.tone??"plain"}" style="grid-column:${b.x}/span ${b.w};grid-row:${b.y}/span ${b.h}"${b.reveal?` data-reveal="${b.reveal}"`:""}>${content(b,i)}</div>`).join("")}</div>`;
}

export const COMPOSITION_CSS = `
.composition main{justify-content:stretch;align-items:stretch}.composition .slide-copy{flex:1;min-width:0;min-height:0;display:flex}.composition-grid{flex:1;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-template-rows:repeat(6,minmax(0,1fr));gap:20px;min-height:0;min-width:0}.composition-block{display:flex;flex-direction:column;justify-content:center;gap:12px;min-width:0;min-height:0;padding:16px 20px;overflow-wrap:anywhere}.composition-block.tone-plain{padding:8px 4px}.composition-block.tone-panel{background:var(--panel);padding:24px 28px;border-top:4px solid var(--accent)}.composition-block.tone-accent{background:var(--cover);color:var(--cover-ink);--accent:var(--cover-accent,#c1e9d9);padding:24px 30px}.composition-block h2{font-size:36px;margin:0 0 4px}.statement-copy{font-family:var(--display-font,Arial),sans-serif;font-size:70px;line-height:1.04;letter-spacing:-1.8px;font-weight:700}.block-copy{font-size:35px;line-height:1.28}.block-value{font-family:var(--display-font,Arial),sans-serif;color:var(--accent);font-size:92px;line-height:1.05;letter-spacing:-2px}.block-label{font-size:34px;font-weight:700;line-height:1.16}.block-detail{font-size:27px;line-height:1.24}.composition-block ul{gap:12px}.composition-block li{font-size:32px;padding-left:34px}.composition-block li::before{left:3px;width:11px;height:11px}.composition-block blockquote{font-family:var(--display-font,Arial),sans-serif;font-size:52px;line-height:1.15;margin:0}.block-flow{display:flex;gap:22px;align-items:flex-start}.block-flow>div{flex:1;min-width:0;border-top:3px solid var(--accent);padding-top:15px;display:grid;gap:10px}.flow-index{font-size:28px;color:var(--accent);font-weight:700}.block-chart{display:grid;gap:15px}.block-chart>div{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,2fr) minmax(0,1fr);align-items:center;gap:16px;font-size:28px}.block-chart .track{height:28px}.composition .picture{align-self:center}.composition.has-image .slide-copy{align-self:stretch}.composition.has-image .composition-grid{gap:12px}.composition.has-image .statement-copy{font-size:49px}.composition.has-image .block-value{font-size:70px}.composition.has-image .block-copy{font-size:30px}.slide.moment-dark{background:var(--cover);color:var(--cover-ink);--accent:var(--cover-accent,#c1e9d9);--muted:var(--cover-muted,#d7e5e2);--line:#71908c;--panel:color-mix(in srgb,var(--cover-ink) 10%,var(--cover))}.slide.moment-dark .tone-accent{background:var(--bg);color:var(--ink);--accent:var(--ink)}.slide.moment-quiet::before{display:none}.slide.moment-quiet .eyebrow{letter-spacing:1px}.presenter-note{display:none}.presenter-note.visible{display:block;position:fixed;bottom:1rem;left:1rem;right:1rem;padding:1rem;background:#111e;color:white;font:20px/1.4 Arial,sans-serif;z-index:100;border-radius:8px;max-height:40vh;overflow:auto;white-space:pre-wrap}.reveal-pending{visibility:hidden}@media print{.presenter-note{display:none!important}.reveal-pending{visibility:visible!important}}
`;
