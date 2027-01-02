// Freeform, editable slide primitives. Deliberately no executable markup or arbitrary CSS.
import { validateVideo } from "./presentation_video.js";
import { connectorArtwork } from "./presentation_connector.js";
import { colorCSS, presentationColor, ROLE_DIRECTION } from "./presentation_theme.js";
export const CANVAS_DIRECTION = `For highly designed slides use layout:"canvas" (preferred for covers, visual explanations, editorial pages, launches and custom diagram/data layouts). No automatic header, footer, border or template look. The title is slide metadata; include visible text layers for all required content, titles, sources and caveats. The canvas is exactly 1920×1080. Supply background (colour or {from:colour,to:colour,angle:0–360}) and 1–36 elements back-to-front. Each has type,x,y,w,h in pixels (positive w/h, in bounds), optional opacity 0–1 and reveal 1–6. Use:
- text: text, fontSize (22–220px), optional font ("display","body","meta"), color (hex or palette role), weight (400,500,600,700,800), align ("left","center","right"), valign ("top","center","bottom"), leading (0.8–1.7), tracking (-8–12px). Use separate text layers for distinct sizes; keep meaning and details editable.
- shape: shape ("rect","ellipse","triangle","diamond","ring"), fill (colour or gradient), optional stroke (colour), strokeWidth (0–20), radius (0–250), opacity; create intentional framing, motifs, rules, diagrams and layered depth, not gratuitous decoration.
- connector: points (2–8 ordered {x,y} as percentages of its layer), arrow ("end" default, "start","both","none"), color, strokeWidth (2–16px), dash ("solid","dashed"), optional label {text,x,y,fontSize,color}. Leave clearance for stroke, arrowhead and label. Use real arrowheads, not rotated triangles or text glyphs. Reuse node positions and route topology across related slides, terminate at node boundaries, route around unrelated nodes, and label each request/response direction.
- image: image {src|prompt,alt,fit:"cover"|"contain"}, optional radius, opacity; multiple photos on one slide, including edge-to-edge backgrounds and detail crops. Specify distinct, thoughtful visual briefs, not filler stock. Use actual supplied paths or explicitly enabled generation; never invent filenames.
- video: video {src,alt,fit:"contain"|"cover", optional poster:{src,alt}} for a supplied local MP4/WebM, or existing embedded data. Plays on click in live HTML; PDF, stills and silent slideshow-video use the poster (or descriptive placeholder). Never invent media paths or generate video here. Optional radius.
- chart: bars (2–8 {label,value:nonnegative}), optional unit, color, ink, fontSize (22–56); axisMax (positive fixed zero-based axis maximum; all values must fit), target {value,label} within the fixed axis, and optional per-bar highlight ("@primary","@secondary","@accent"). Use a fixed 100 axis for percentages when the full scale matters; never normalize away the target. Honest zero-based horizontal bars with editable labels and true values.
- table: headers (2–6 strings), rows (1–10 equal-length string arrays), optional color, ink, fontSize (22–56), emphasisRows (unique 1-based data row numbers), emphasisColor ("@primary","@secondary","@accent", default "@accent"). Emphasize a meaningful exception, not every row.
Canvas does not support legacy slide-level moment, density, eyebrow, body, source or image; use explicit canvas layers. Leave headroom for real font metrics. ${ROLE_DIRECTION}
Layers can overlap intentionally (photo + tint + text, shape + text, diagrams), but text must never clip or accidentally obscure another text layer. Design each slide's geometry deliberately: no repetitive header/footer by default, no identical rounded card stacks, no meaningless icons, no tiny text merely to fit. Think editorial cover, magazine spread, poster, exhibition graphic, art-directed pitch, professional data/diagram, immersive keynote or playful illustration. Choose the composition that communicates the claim, not one template for the whole deck.`;
const TYPES = {
  text: ["text","fontSize","font","color","weight","align","valign","leading","tracking"],
  shape: ["shape","fill","stroke","strokeWidth","radius"],
  connector: ["points","arrow","color","strokeWidth","dash","label"],
  image: ["image","radius"],
  video: ["video","radius"],
  chart: ["bars","unit","color","ink","fontSize","axisMax","target"],
  table: ["headers","rows","color","ink","fontSize","emphasisRows","emphasisColor"]
};

const EMPHASIS_COLORS=["@primary","@secondary","@accent"];
const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
function fail(label,msg){throw Error(label+" "+msg);}
function range(v,lo,hi,label){if(!Number.isFinite(v)||v<lo||v>hi)fail(label,`must be ${lo}–${hi}`);}
function one(v,values,label){if(!values.includes(v))fail(label,`must be one of ${values.join(", ")}`);}
function color(v,label){if(!presentationColor(v))fail(label,"must be a six-digit hex color or a known palette role");}
function fill(v,label){
  if(presentationColor(v))return;
  if(!obj(v)||Object.keys(v).some(k=>!["from","to","angle"].includes(k)))fail(label,"must be hex, palette role or a structured gradient");
  color(v.from,label);color(v.to,label);range(v.angle,0,360,label);
}
function textList(v,lo,hi,label){if(!Array.isArray(v)||v.length<lo||v.length>hi||!v.every(str))fail(label,"must be a list of nonempty strings");}
function paint(v){return typeof v==="string"?colorCSS(v):`linear-gradient(${v.angle}deg,${colorCSS(v.from)},${colorCSS(v.to)})`;}
export function validateCanvas(slide,label,imageValidator){
  if(slide.background!=null)fill(slide.background,label+" background");
  if(!Array.isArray(slide.elements)||slide.elements.length<1||slide.elements.length>36)fail(label,"needs 1–36 canvas elements");
  if(slide.image||slide.body||slide.eyebrow||slide.source||slide.moment||slide.density)fail(label,"canvas must express these visual fields as explicit elements");
  for(const [i,b] of slide.elements.entries()){
    const name=label+" element "+(i+1);
    if(!obj(b)||!Object.hasOwn(TYPES,b.type))fail(name,"has invalid type");
    const allowed=["type","x","y","w","h","opacity","reveal",...TYPES[b.type]];
    for(const key of Object.keys(b))if(!allowed.includes(key))fail(name,"does not support "+key);
    range(b.x,0,1919,name+" x");range(b.y,0,1079,name+" y");range(b.w,1,1920-b.x,name+" w");range(b.h,1,1080-b.y,name+" h");
    if(b.opacity!=null)range(b.opacity,0,1,name+" opacity");
    if(b.reveal!=null&&(!Number.isInteger(b.reveal)||b.reveal<1||b.reveal>6))fail(name,"invalid reveal");
    switch(b.type){
      case "text":
        if(!str(b.text))fail(name,"needs text");
        range(b.fontSize,22,220,name+" fontSize");
        if(b.font!=null)one(b.font,["display","body","meta"],name+" font");
        if(b.color!=null)color(b.color,name+" color");
        if(b.weight!=null)one(b.weight,[400,500,600,700,800],name+" weight");
        if(b.align!=null)one(b.align,["left","center","right"],name+" align");
        if(b.valign!=null)one(b.valign,["top","center","bottom"],name+" valign");
        if(b.leading!=null)range(b.leading,.8,1.7,name+" leading");
        if(b.tracking!=null)range(b.tracking,-8,12,name+" tracking");
        break;
      case "shape":
        one(b.shape,["rect","ellipse","triangle","diamond","ring"],name+" shape");
        fill(b.fill,name+" fill");
        if(b.stroke!=null)color(b.stroke,name+" stroke");
        if(b.strokeWidth!=null)range(b.strokeWidth,0,20,name+" stroke width");
        if(b.radius!=null)range(b.radius,0,250,name+" radius");
        break;
      case "connector":
        try {connectorArtwork(b);} catch(error) {fail(name,error.message);}
        break;
      case "image":
        imageValidator(b.image,name);
        if(b.image.position||b.image.size)fail(name,"canvas image placement uses explicit geometry");
        if(b.radius!=null)range(b.radius,0,250,name+" radius");
        break;
      case "video":
        validateVideo(b.video,name,imageValidator);
        if(b.radius!=null)range(b.radius,0,250,name+" radius");
        break;
      case "chart":
        if(!Array.isArray(b.bars)||b.bars.length<2||b.bars.length>8)fail(name,"needs 2–8 bars");
        for(const item of b.bars)if(!obj(item)||Object.keys(item).some(k=>!["label","value","highlight"].includes(k))||!str(item.label)||!Number.isFinite(item.value)||item.value<0)fail(name,"invalid bar");
        if(b.unit!=null&&!str(b.unit))fail(name,"invalid unit");
        for(const item of b.bars)if(item.highlight!=null)one(item.highlight,EMPHASIS_COLORS,name+" bar highlight");
        if(b.axisMax!==undefined&&(!Number.isFinite(b.axisMax)||b.axisMax<=0||b.bars.some(item=>item.value>b.axisMax)))fail(name,"axisMax must be positive and at least every bar value");
        if(b.target!==undefined){
          if(b.axisMax===undefined||!obj(b.target)||Object.keys(b.target).some(k=>!["value","label"].includes(k))||!Number.isFinite(b.target.value)||b.target.value<0||b.target.value>b.axisMax||!str(b.target.label))fail(name,"target requires axisMax, a value within the axis and a nonempty label");
        }
        break;
      case "table":
        textList(b.headers,2,6,name+" headers");
        if(!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>10)fail(name,"invalid rows");
        for(const row of b.rows)textList(row,b.headers.length,b.headers.length,name+" row");
        if(b.emphasisRows!==undefined&&(!Array.isArray(b.emphasisRows)||new Set(b.emphasisRows).size!==b.emphasisRows.length||b.emphasisRows.some(n=>!Number.isInteger(n)||n<1||n>b.rows.length)))fail(name,"emphasisRows must contain unique 1-based data row numbers");
        if(b.emphasisColor!==undefined)one(b.emphasisColor,EMPHASIS_COLORS,name+" emphasisColor");
        break;
    }
    if(["chart","table"].includes(b.type)){
      if(b.color!=null)color(b.color,name+" color");
      if(b.ink!=null)color(b.ink,name+" ink");
      if(b.fontSize!=null)range(b.fontSize,22,56,name+" fontSize");
    }
  }
}
export function presentationImageSlots(plan){
  return plan.slides.flatMap((slide,index)=>{
    const slots=slide.image?[{image:slide.image,index,key:index,path:"image",name:`slide-${String(index+1).padStart(2,"0")}`,width:1200,height:900}]:[];
    (slide.elements??[]).forEach((element,i)=>{
      if(element.type==="video"&&element.video.poster)slots.push({image:element.video.poster,index,key:`${index}:${i}:poster`,path:`elements.${i}.video.poster`,name:`slide-${String(index+1).padStart(2,"0")}-layer-${i+1}-poster`,width:element.w,height:element.h});
      if(element.type==="image")slots.push({image:element.image,index,key:`${index}:${i}`,path:`elements.${i}.image`,name:`slide-${String(index+1).padStart(2,"0")}-layer-${i+1}`,width:element.w,height:element.h});
    });
    return slots;
  });
}
export function renderCanvas(slide,index,images,esc,editable){
  const content=slide.elements.map((b,i)=>{
    const prefix=`elements.${i}`;
    const e=(v,key)=>editable(v,prefix+"."+key);
    const geometry=`left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;opacity:${b.opacity??1}`;
    const reveal=b.reveal?` data-reveal="${b.reveal}"`:"";
    const start=(style="")=>`<div class="canvas-layer layer-${b.type}" data-layer="${i}" style="${geometry};${style}"${reveal}>`;
    if(b.type==="text"){
      const family=b.font??"body";
      const align=b.align??"left";
      const valign={top:"flex-start",center:"center",bottom:"flex-end"}[b.valign??"top"];
      return start(`font-family:var(--${family}-font,Arial),var(--symbols-font,Arial),var(--emoji-font),sans-serif;font-size:${b.fontSize}px;color:${colorCSS(b.color)??"var(--ink)"};font-weight:${b.weight??400};text-align:${align};justify-content:${valign};line-height:${b.leading??1.15};letter-spacing:${b.tracking??0}px`)+`<div class="canvas-text">${e(b.text,"text")}</div></div>`;
    }
    if(b.type==="shape"){
      const radius=b.shape==="ellipse"||b.shape==="ring"?"50%":`${b.radius??0}px`;
      const pattern=b.shape==="triangle"?"clip-path:polygon(50% 0%,100% 100%,0% 100%)":b.shape==="diamond"?"clip-path:polygon(50% 0%,100% 50%,50% 100%,0% 50%)":"";
      const border=b.shape==="ring"?`border:${b.strokeWidth??12}px solid ${colorCSS(b.stroke??(typeof b.fill==="string"?b.fill:b.fill.from))};background:transparent`:`background:${paint(b.fill)};border:${b.strokeWidth??0}px solid ${colorCSS(b.stroke)??"transparent"}`;
      return start(`${border};border-radius:${radius};${pattern}`)+"</div>";
    }
    if(b.type==="connector")return start()+connectorArtwork(b)+"</div>";
    if(b.type==="image"){
      const key=`${index}:${i}`;const src=images.get(key);
      return start(`border-radius:${b.radius??0}px`)+`<figure class="canvas-image ${b.image.fit??"contain"}" data-edit-image="${prefix}.image">${src?`<img src="${esc(src)}" alt="${esc(b.image.alt)}">`:`<div class="image-placeholder">${esc(b.image.alt)}</div>`}</figure></div>`;
    }
    if(b.type==="video"){
      const key=`${index}:${i}`,src=images.get(key+":video"),poster=images.get(key+":poster");
      return start(`border-radius:${b.radius??0}px`)+`<figure class="canvas-video ${b.video.fit??"contain"}" data-edit-video="${prefix}.video">${src?`<video src="${esc(src)}" ${poster?`poster="${esc(poster)}" `:""}controls playsinline preload="none" aria-label="${esc(b.video.alt)}"></video>`:""}${poster?`<img class="video-poster" src="${esc(poster)}" alt="${esc(b.video.poster.alt)}">`:`<div class="video-poster placeholder">Video: ${esc(b.video.alt)}</div>`}${src?`<button class="video-play" type="button" aria-label="Play video: ${esc(b.video.alt)}">▶ Play video</button>`:""}</figure></div>`;
    }
    if(b.type==="chart"){
      const max=b.axisMax??Math.max(1,...b.bars.map(x=>x.value));
      const unit=b.unit?" "+esc(b.unit):"";
      return start(`font-size:${b.fontSize??34}px;--chart-accent:${colorCSS(b.color)??"var(--accent)"};color:${colorCSS(b.ink)??"var(--ink)"}`)+`<div class="canvas-chart">${b.bars.map((v,j)=>`<div class="canvas-chart-row"><span>${e(v.label,"bars."+j+".label")}</span><div class="canvas-track"><div style="width:${v.value/max*100}%${v.highlight?";background:"+colorCSS(v.highlight):""}"></div>${b.target?`<i class="canvas-target" style="left:${b.target.value/max*100}%" aria-hidden="true"></i>`:""}</div><strong>${esc(v.value)}${unit}</strong></div>`).join("")}${b.axisMax!==undefined?`<div class="canvas-chart-axis"><span${b.target?' class="canvas-target-legend"':""}>${b.target?`<i class="target-key" aria-hidden="true"></i> ${esc(b.target.label)}: ${esc(b.target.value)}${unit}`:"Scale"}</span><div class="axis-endpoints"><span>0${unit}</span><span>${esc(b.axisMax)}${unit}</span></div><span></span></div>`:""}</div></div>`;
    }
    return start(`font-size:${b.fontSize??32}px;--chart-accent:${colorCSS(b.color)??"var(--accent)"};color:${colorCSS(b.ink)??"var(--ink)"};--table-emphasis:${colorCSS(b.emphasisColor??"@accent")}`)+`<table class="canvas-table"><thead><tr>${b.headers.map((v,j)=>`<th>${e(v,"headers."+j)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((row,j)=>`<tr${b.emphasisRows?.includes(j+1)?' class="emphasized-row"':""}>${row.map((v,k)=>`<td>${e(v,"rows."+j+"."+k)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }).join("");
  return `<div class="canvas-surface" style="background:${slide.background?paint(slide.background):"var(--bg)"}">${content}</div>`;
}
export const CANVAS_CSS=`
.slide.canvas{display:block;padding:0;position:relative;overflow:hidden}.slide.canvas::before{display:none}.canvas-surface{position:absolute;inset:0;overflow:hidden}.canvas-layer{position:absolute;min-width:0;min-height:0}.layer-shape,.layer-connector{pointer-events:none}.canvas-connector{display:block;width:100%;height:100%;overflow:hidden;font-family:var(--body-font,Arial),sans-serif;font-weight:600}.editing .layer-connector .connector-path,.editing .layer-connector .connector-arrow,.editing .layer-connector .connector-label{pointer-events:visiblePainted;cursor:pointer}.editing .layer-connector.selected-layer{pointer-events:auto}.layer-text{display:flex;flex-direction:column;overflow-wrap:anywhere}.canvas-text{white-space:pre-line;max-width:100%;flex:none}.canvas-image{margin:0;width:100%;height:100%;overflow:hidden;border-radius:inherit}.canvas-image img{display:block;width:100%;height:100%;object-fit:contain}.canvas-image.cover img{object-fit:cover}.canvas-image .image-placeholder{height:100%;display:grid;place-items:center;background:#dedbd2;color:#252525;padding:24px;text-align:center;font-size:30px}.canvas-video{position:relative;margin:0;width:100%;height:100%;overflow:hidden;border-radius:inherit;background:#101820;color:white}.canvas-video video,.canvas-video .video-poster{display:block;width:100%;height:100%;object-fit:contain}.canvas-video.cover video,.canvas-video.cover .video-poster{object-fit:cover}.canvas-video video+.video-poster{display:none}.canvas-video .video-play{position:absolute;inset:0;margin:auto;width:max-content;max-width:90%;height:max-content;border:1px solid #ffffff55;border-radius:12px;background:#101820e8;color:white;font:600 32px/1.2 Arial,sans-serif;padding:20px 32px;cursor:pointer;box-shadow:0 8px 32px #0006}.canvas-video .video-play:focus-visible{outline:4px solid white;outline-offset:4px}.canvas-video.video-started .video-play,.editing .canvas-video .video-play,.static-media .canvas-video .video-play,.thumb-frame .canvas-video .video-play{display:none}.canvas-video .placeholder{display:grid;place-items:center;padding:24px;font-size:36px;text-align:center}.editing .canvas-video video,.thumb-frame .canvas-video video,.static-media .canvas-video video{display:none}.editing .canvas-video .video-poster,.thumb-frame .canvas-video .video-poster,.static-media .canvas-video .video-poster{display:block}.editing .canvas-video .placeholder,.thumb-frame .canvas-video .placeholder,.static-media .canvas-video .placeholder{display:grid}@media print{.canvas-video .video-play{display:none!important}.canvas-video video{display:none!important}.canvas-video .video-poster{display:block!important}.canvas-video .placeholder{display:grid!important}}.layer-chart,.layer-table{display:flex;align-items:center}.canvas-chart{width:100%;display:grid;gap:22px}.canvas-chart-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,2fr) minmax(0,.7fr);gap:18px;align-items:center;overflow-wrap:anywhere}.canvas-track{position:relative;height:1.15em;background:color-mix(in srgb,var(--chart-accent) 12%,transparent)}.canvas-track div{height:100%;background:var(--chart-accent);border-radius:0 5px 5px 0}.canvas-chart-row strong{text-align:right}.canvas-target{position:absolute;top:-.18em;height:1.51em;width:3px;background:repeating-linear-gradient(to bottom,currentColor 0 6px,var(--bg) 6px 10px);transform:translateX(-1.5px);pointer-events:none}.canvas-chart-axis{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,2fr) minmax(0,.7fr);gap:18px;align-items:center;font-size:.78em;overflow-wrap:anywhere}.canvas-target-legend{grid-column:1/-1;grid-row:2}.axis-endpoints{grid-column:2;grid-row:1;display:flex;justify-content:space-between;gap:6px;border-top:2px solid currentColor;padding-top:.25em}.axis-endpoints span:last-child{text-align:right}.target-key{display:inline-block;height:1em;border-left:3px dashed currentColor;vertical-align:middle;margin-right:.2em}.canvas-table{font-size:inherit;color:inherit;table-layout:fixed}.canvas-table th{color:inherit;border-bottom:3px solid var(--chart-accent);background:transparent}.canvas-table td{border-bottom:1px solid var(--chart-accent);background:transparent}.canvas-table tr:nth-child(even){background:transparent}.canvas-table .emphasized-row td{background:color-mix(in srgb,var(--table-emphasis) 14%,transparent);font-weight:650}.canvas-table .emphasized-row td:first-child{box-shadow:inset 6px 0 var(--table-emphasis)}.editing .canvas-surface{overflow:visible}.editing .canvas-image:hover{outline:3px solid #ff9d00}.canvas-layer[data-reveal].reveal-pending{visibility:hidden}
`;
