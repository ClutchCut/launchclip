// Shared browser-side geometry gate for editing and checked exports.
// The same self-contained function is embedded in the local HTML editor.
export const presentationOverflow = (slides, detailed = false) => slides.flatMap((slide, index) => {
  const within = slide.getBoundingClientRect();
  const scale = within.width / 1920 || 1;
  const gap = 10 * scale;
  const tolerance = Math.max(0.5, scale);
  const issues = [];
  const size = rect => ({ x: Math.round((rect.left-within.left)/scale), y: Math.round((rect.top-within.top)/scale), w: Math.round(rect.width/scale), h: Math.round(rect.height/scale) });
  const report=(kind,message,layer=null,box=null,actual=null)=>issues.push({slide:index+1,...(layer!=null?{layer}:{}),kind,message,...(box?{box:size(box)}:{}),...(actual?{actual:size(actual)}:{})});
  const beyond=(r,b)=>r.left<b.left-tolerance||r.top<b.top-tolerance||r.right>b.right+tolerance||r.bottom>b.bottom+tolerance;
  if (slide.classList.contains("canvas")) {
    const layers=[...slide.querySelectorAll(".canvas-layer")];
    const textRects=[];
    layers.forEach((layer,i)=>{
      const box=layer.getBoundingClientRect(), number=i+1;
      if(beyond(box,within))report("layer-bounds","Layer extends outside the slide",number,within,box);
      if(layer.matches(".layer-connector")){
        const label=layer.querySelector(".connector-label");
        if(label){
          const rect=label.getBoundingClientRect();
          if(beyond(rect,box))report("connector-label-overflow","Connector label exceeds its layer; enlarge the layer, reposition the label or use a separate text layer.",number,box,rect);
          textRects.push({number,rects:[rect]});
        }
        return;
      }
      if(!layer.matches(".layer-text,.layer-chart,.layer-table"))return;
      const child=layer.firstElementChild;
      if(!child){report("missing-content","Layer contains no renderable content",number,box);return;}
      const inner=child.getBoundingClientRect();
      if(layer.matches(".layer-text")){
        // A font's scroll height may include unused line-box/overhang space.
        // Test actual text line rectangles; do not reject the full unused
        // width of a text box or silently shrink the font.
        const range=document.createRange();range.selectNodeContents(child);
        // Range rectangles include the font ascent/descent rather than
        // the CSS line box (a bundled math fallback can make the range
        // ~10px taller even on ordinary Latin text). Intersect their
        // vertical extent with the actual laid-out child, then test the
        // child height independently. This avoids false rejection for
        // unused font overhang while still catching wrapped/clipped text.
        const rects=[...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:Math.max(r.top,inner.top),bottom:Math.min(r.bottom,inner.bottom)}))
          .filter(r=>r.right>r.left&&r.bottom>r.top);
        if(!rects.length){report("missing-text","Text layer has no rendered text",number,box);return;}
        const bounds={left:Math.min(...rects.map(r=>r.left)),top:Math.min(inner.top,...rects.map(r=>r.top)),right:Math.max(...rects.map(r=>r.right)),bottom:Math.max(inner.bottom,...rects.map(r=>r.bottom))};
        bounds.width=bounds.right-bounds.left;bounds.height=bounds.bottom-bounds.top;
        if(beyond(bounds,box)){
          const extraW=Math.ceil(Math.max(0,box.left-bounds.left,bounds.right-box.right)/scale);
          const extraH=Math.ceil(Math.max(0,box.top-bounds.top,bounds.bottom-box.bottom)/scale);
          report("text-overflow",`Rendered text extends past the box (additional width ${extraW}px, height ${extraH}px). Enlarge/reposition within free space or split the text.`,number,box,bounds);
        }
        textRects.push({number,rects});
      }else{
        if(layer.scrollWidth>layer.clientWidth+2||layer.scrollHeight>layer.clientHeight+2||beyond(inner,box))
          report("data-overflow","Chart or table exceeds its allocated box. Expand or split the data without changing its values.",number,box,inner);
        textRects.push({number,rects:[inner]});
      }
    });
    // Compare actual rendered ink/line bounds, not the width of the layer.
    for(let i=0;i<textRects.length;i++)for(let j=i+1;j<textRects.length;j++){
      const a=textRects[i],b=textRects[j];
      if(a.rects.some(r=>b.rects.some(s=>Math.min(r.right,s.right)-Math.max(r.left,s.left)>2*scale&&Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>2*scale)))
        report("overlap",`Rendered content overlaps layer ${b.number}; separate the text/data.`,a.number);
    }
  } else {
    [...slide.querySelectorAll("header, main, footer, h1, h2, li, td, th, article, .bar, .picture, .slide-copy")].forEach(el=>{
      const box=el.getBoundingClientRect();
      if(box.width>0&&beyond(box,within))report("layout-overflow",`${el.tagName.toLowerCase()} extends outside slide bounds`,null,within,box);
    });
    [...slide.querySelectorAll(".composition-block")].forEach((block,i)=>{
      const boundary=block.getBoundingClientRect();
      if(block.scrollHeight>block.clientHeight+2||block.scrollWidth>block.clientWidth+2||[...block.querySelectorAll("p,h2,li,strong,blockquote,.block-flow,.block-chart")].some(el=>beyond(el.getBoundingClientRect(),boundary)))
        report("composition-overflow",`Composition block ${i+1} exceeds its grid cell; enlarge or split the block.`,null,boundary);
    });
    const header=slide.querySelector("header"),main=slide.querySelector("main"),footer=slide.querySelector("footer");
    if(main&&footer&&main.getBoundingClientRect().height>0&&[...main.children].some(el=>el.getBoundingClientRect().bottom>footer.getBoundingClientRect().top-gap||el.getBoundingClientRect().top<main.getBoundingClientRect().top-tolerance))
      report("footer-overlap","Main content overlaps footer or starts outside its area.");
    if(header&&main&&!main.contains(header)&&header.getBoundingClientRect().bottom>main.getBoundingClientRect().top-gap)
      report("header-overlap","Title/header overlaps the main content.");
  }
  return detailed?issues:issues.length?[index+1]:[];
});
