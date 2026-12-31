// Original presentation design worlds, not copied templates. They are a
// vocabulary for the director: shared brand roles, type, image medium and
// composition grammar. A deck can override the palette or choose its own.
const world=(name,forAudience,colors,fonts,art,composition)=>Object.freeze({
  name,forAudience,colors:Object.freeze(colors),fonts:Object.freeze(fonts),art,composition
});
export const PRESENTATION_WORLDS=Object.freeze({
  "tidepool":world("Tidepool field guide","illustrated learning and curious families",
    {bg:"#F8F2DF",paper:"#FFFDF5",ink:"#153346",primary:"#176B73",secondary:"#638B68",accent:"#F1B84B"},
    {display:"Fraunces",body:"DM Sans",meta:"DM Sans"},
    "Hand-painted gouache natural-history illustrations, tactile paper, warm ink contours, expressive but age-appropriate subjects; teal, ochre and kelp tones.",
    "Large illustrative focal areas, compact labels beside diagrams, editorial captions, varied visual scale, playful quiet and colourful feature spreads."),
  "salt-and-linen":world("Salt & linen","luxury hospitality, interiors, editorial lifestyle",
    {bg:"#F5F0E6",paper:"#FDFBF6",ink:"#273C3C",primary:"#49645E",secondary:"#B28A6D",accent:"#D5B98E"},
    {display:"Instrument Serif",body:"Manrope",meta:"DM Sans"},
    "Quiet travel editorial, atmospheric natural light, warm linen and coastal textures, refined close crops; no fake property photos.",
    "Magazine spreads, generous margins, full-bleed hero alternated with restrained type, detail diptychs and quiet closing."),
  "harbour-modern":world("Harbour modern","investor, climate, mobility, modern enterprise",
    {bg:"#F1F5F1",paper:"#FFFFFF",ink:"#152F32",primary:"#175B59",secondary:"#628692",accent:"#E4B642"},
    {display:"Space Grotesk",body:"Manrope",meta:"JetBrains Mono"},
    "Grounded editorial photography of materials, infrastructure and human-scale details, diffuse daylight, deep teal with warm accents; keep real proof supplied.",
    "Confident split cover, strong evidence spreads, big decisive chart or number, attractive documentary crop and clear action."),
  "operating-room":world("Operating room","dense operational and finance reports",
    {bg:"#F5F4EE",paper:"#FFFFFF",ink:"#172D2B",primary:"#23574C",secondary:"#778E80",accent:"#D6B85A"},
    {display:"Manrope",body:"Inter",meta:"JetBrains Mono"},
    "Restrained editorial documentary photography, utilitarian surfaces, warm neutral light; use real evidence when supplied.",
    "Precise type grid, readable native tables and threshold charts, decisive opening, sparse colour highlighting, one substantial photographic context view when useful."),
  "orchard-letterpress":world("Orchard letterpress","personal milestones, family, warm workshops",
    {bg:"#FAF3E5",paper:"#FFFCF6",ink:"#472E32",primary:"#824F52",secondary:"#59765C",accent:"#D89D71"},
    {display:"Fraunces",body:"DM Sans",meta:"DM Sans"},
    "Soft ink and watercolour editorial illustration, organic brushwork, familiar objects and inviting warmth; never invent personal likenesses.",
    "Intimate large statements, chapters with layered paper, evocative visual metaphors, generous space for reflection."),
  "signal-lab":world("Signal lab","technical architecture, research, engineering",
    {bg:"#EEF2F8",paper:"#FFFFFF",ink:"#19283F",primary:"#31558A",secondary:"#337A86",accent:"#E8A84D"},
    {display:"Space Grotesk",body:"Inter",meta:"JetBrains Mono"},
    "Precise conceptual isometric illustration, subtle dimensional materials, clean technical contours; exact system relationships and data must remain native.",
    "Diagram-led narrative with clear nodes, technical labels, honest evidence tables, controlled light and dark concept breaks."),
  "gallery-noir":world("Gallery noir","premium fashion, cultural exhibition, cinematic keynote",
    {bg:"#191D22",paper:"#282D34",ink:"#F7F0E2",primary:"#813C45",secondary:"#6C8D89",accent:"#E9B266"},
    {display:"Bodoni Moda",body:"Manrope",meta:"DM Sans"},
    "Cinematic editorial photography or sophisticated still life, soft directional light, dark grain and controlled warm highlights.",
    "Oversized editorial headlines, asymmetric images, black-space pauses, selective high-contrast figures, gallery-style detail studies."),
  "citrine-studio":world("Citrine studio","indie creative work, playful product ideas, design teams",
    {bg:"#F7F2E9",paper:"#FFFDF8",ink:"#262441",primary:"#5146A6",secondary:"#277B78",accent:"#FFD064"},
    {display:"Bricolage Grotesque",body:"DM Sans",meta:"JetBrains Mono"},
    "Tactile mixed-media collage, bold graphic shapes, paper cutouts and authentic product details; deliberate lavender and golden colour.",
    "Playful poster compositions, art-led comparison, bold but sparse accent placement, surprising scale, purposeful negative space."),
  "terracotta-field":world("Terracotta field","community, sustainability, wellbeing, arts",
    {bg:"#F8F0E4",paper:"#FFFCF3",ink:"#3B352C",primary:"#8C483C",secondary:"#62785C",accent:"#D6A05D"},
    {display:"DM Serif Display",body:"Manrope",meta:"DM Sans"},
    "Warm documentary or textured botanical illustrations, earthy colour, authentic natural materials and humane visual storytelling.",
    "Contextual photographs, expressive pull quotes, grounding evidence, tactile section breaks and simple action summaries."),
  "electric-press":world("Electric press","energetic youth, sport and launches",
    {bg:"#EAF0ED",paper:"#FFFFFF",ink:"#132524",primary:"#18563F",secondary:"#4A58A5",accent:"#E2EE68"},
    {display:"Big Shoulders Display",body:"Outfit",meta:"JetBrains Mono"},
    "Dynamic editorial action photography or graphic ink illustration, selective vivid hits, confident diagonals and breathable compositions.",
    "Poster-style opening, image-led motion cues, strong contrasting information pages and rhythm; don't use display type for body.")
});
export const DESIGN_WORLD_NAMES=Object.freeze(Object.keys(PRESENTATION_WORLDS));
export const DESIGN_WORLD_BRIEF=DESIGN_WORLD_NAMES.map(id=>{
  const w=PRESENTATION_WORLDS[id];
  return `- ${id}: ${w.name} — ${w.forAudience}. ${w.art} ${w.composition}`;
}).join("\n");
export const PALETTE_ROLES=Object.freeze(["bg","paper","ink","on-paper","panel","on-panel","muted","primary","on-primary","secondary","on-secondary","accent","on-accent","accent-text","line","cover","on-cover"]);
export const validHex=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
export const paletteRole=v=>typeof v==="string"&&v.startsWith("@")&&PALETTE_ROLES.includes(v.slice(1));
export const presentationColor=v=>validHex(v)||paletteRole(v);
export const colorCSS=v=>paletteRole(v)?`var(--design-${v.slice(1)})`:v;
export function selectedWorld(id){
  return typeof id==="string"&&Object.hasOwn(PRESENTATION_WORLDS,id)?PRESENTATION_WORLDS[id]:null;
}
export function worldBrand(id){
  const w=selectedWorld(id);return w?{colors:{...w.colors},fonts:{...w.fonts}}:null;
}
// Self-contained so the identical calculation runs in the exported HTML's
// offline palette editor without importing code or contacting a host.
export function resolvePalette(source){
  const validHex=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
  const pick=(c,f)=>validHex(c)?c:f;
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
  const lum=c=>rgb(c).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
  const contrastRatio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  const mixColor=(fg,bg,alpha)=>"#"+rgb(fg).map((v,i)=>Math.round(v*alpha+rgb(bg)[i]*(1-alpha)).toString(16).padStart(2,"0")).join("");
  function readable(surface,preferred){
    return [preferred,"#111111","#FFFFFF"].filter(validHex).find(c=>contrastRatio(c,surface)>=4.5)
      ?? (contrastRatio("#000000",surface)>contrastRatio("#FFFFFF",surface)?"#000000":"#FFFFFF");
  }
  const bg=pick(source?.bg,"#F8F7F3");
  const ink=readable(bg,pick(source?.ink,"#182734"));
  const paper=pick(source?.paper,contrastRatio("#FFFFFF",bg)>3?mixColor(ink,bg,.08):"#FFFFFF");
  const primary=pick(source?.primary,"#123F3E");
  const secondary=pick(source?.secondary,mixColor(primary,bg,.72));
  const accent=pick(source?.accent,"#00695D");
  const panel=mixColor(ink,bg,.06);
  const mutedCandidate=mixColor(ink,bg,.70);
  const muted=contrastRatio(mutedCandidate,bg)>=4.5?mutedCandidate:ink;
  const accentText=[accent,primary,ink].find(c=>contrastRatio(c,bg)>=4.5&&contrastRatio(c,panel)>=4.5)??ink;
  return {bg,paper,ink,"on-paper":readable(paper,ink),panel,"on-panel":readable(panel,ink),muted,primary,"on-primary":readable(primary,ink),secondary,"on-secondary":readable(secondary,ink),accent,"on-accent":readable(accent,ink),"accent-text":accentText,line:mixColor(ink,bg,.28),cover:primary,"on-cover":readable(primary,ink)};
}
export function paletteCSS(roles){
  return PALETTE_ROLES.map(key=>`--design-${key}:${roles[key]}`).join(";")+";";
}
export const ROLE_DIRECTION=`Canvas colours can be a literal #RRGGBB or a semantic role ${PALETTE_ROLES.map(k=>"@"+k).join(", ")}. Use @primary/@on-primary, @secondary/@on-secondary, @accent/@on-accent for paired colour surfaces; @bg/@ink for the default page, @paper/@on-paper for a pale inset, @cover/@on-cover for a dramatic opener, @accent-text for small coloured text. Do not invent new hex colours for a chosen design world unless required for accurate evidence. @accent is a decorative fill, not automatically readable as small text.`;
