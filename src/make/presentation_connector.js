// One portable renderer for checked exports and the offline editor. All path
// coordinates are percentages of the layer, so resizing is deterministic.
// This function is embedded verbatim in the editor; keep it self-contained.
export function connectorArtwork(data) {
  const fail=message=>{throw Error(message);};
  const range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
  const roles=["bg","paper","ink","on-paper","panel","on-panel","muted","primary","on-primary","secondary","on-secondary","accent","on-accent","accent-text","line","cover","on-cover"];
  const colour=(v,fallback)=>{
    if(v===undefined)return fallback;
    if(typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v))return v;
    if(typeof v==="string"&&v.startsWith("@")&&roles.includes(v.slice(1)))return "var(--design-"+v.slice(1)+")";
    fail("connector colour must be a six-digit hex or palette role");
  };
  const escape=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const {w,h,points}=data;
  const stroke=data.strokeWidth??5,arrow=data.arrow??"end",dash=data.dash??"solid";
  if(!range(w,1,1920)||!range(h,1,1080)||!range(stroke,2,16))fail("connector requires positive dimensions and strokeWidth 2–16");
  if(!["none","start","end","both"].includes(arrow)||!["solid","dashed"].includes(dash))fail("invalid connector arrow or dash");
  if(!Array.isArray(points)||points.length<2||points.length>8||points.some(p=>!object(p)||Object.keys(p).some(k=>!["x","y"].includes(k))||!range(p.x,0,100)||!range(p.y,0,100)))fail("connector needs 2–8 ordered percentage points (0–100)");
  const px=points.map(p=>[p.x*w/100,p.y*h/100]);
  const inside=([x,y],pad=0)=>range(x,pad,w-pad)&&range(y,pad,h-pad);
  if(px.some(p=>!inside(p,stroke/2)))fail("connector path needs stroke clearance inside its layer");
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  for(let i=1;i<px.length;i++)if(distance(px[i],px[i-1])<stroke*2)fail("connector has a coincident or too-short segment");
  const length=stroke*3.8,half=stroke*1.65;
  const heads=[];
  function head(tip,prev){
    const d=distance(tip,prev);
    if(d<length+stroke)fail("connector arrow segment is too short");
    const ux=(tip[0]-prev[0])/d,uy=(tip[1]-prev[1])/d;
    const base=[tip[0]-ux*length,tip[1]-uy*length];
    const polygon=[tip,[base[0]-uy*half,base[1]+ux*half],[base[0]+uy*half,base[1]-ux*half]];
    if(polygon.some(p=>!inside(p)))fail("connector arrowhead exceeds its layer; add clearance");
    heads.push(polygon);
  }
  if(arrow==="start"||arrow==="both")head(px[0],px[1]);
  if(arrow==="end"||arrow==="both")head(px.at(-1),px.at(-2));
  const paint=colour(data.color,"var(--design-ink,var(--ink))");
  const coord=pts=>pts.map(p=>p.map(v=>Number(v.toFixed(4))).join(",")).join(" ");
  let label="";
  if(data.label!==undefined){
    const l=data.label;
    if(!object(l)||Object.keys(l).some(k=>!["text","x","y","fontSize","color"].includes(k))||typeof l.text!=="string"||!l.text.trim()||l.text.length>120||/[\r\n]/.test(l.text)||!range(l.x,0,100)||!range(l.y,0,100)||!range(l.fontSize??28,22,56))fail("connector label requires single-line text (1–120 characters), x/y 0–100 and fontSize 22–56");
    const font=l.fontSize??28;
    if(!inside([l.x*w/100,l.y*h/100],font/2))fail("connector label needs clearance inside its layer");
    label='<text class="connector-label" x="'+(l.x*w/100)+'" y="'+(l.y*h/100)+'" text-anchor="middle" dominant-baseline="central" font-size="'+font+'" fill="'+colour(l.color,"var(--design-ink,var(--ink))")+'">'+escape(l.text)+'</text>';
  }
  // Arrow polygons have no global marker IDs: copying slides/layers cannot
  // accidentally bind an arrow to a different SVG or palette.
  return '<svg class="canvas-connector" viewBox="0 0 '+w+' '+h+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+escape(data.label?.text??"Directional connector")+'"><polyline class="connector-path" points="'+coord(px)+'" fill="none" stroke="'+paint+'" stroke-width="'+stroke+'" stroke-linejoin="round" stroke-linecap="round"'+(dash==="dashed"?' stroke-dasharray="'+stroke*3+' '+stroke*2+'"':"")+'/>'+heads.map(h=>'<polygon class="connector-arrow" points="'+coord(h)+'" fill="'+paint+'"/>').join("")+label+'</svg>';
}
