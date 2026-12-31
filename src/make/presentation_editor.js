// The local editor is deliberately a self-contained HTML workspace, with no
// browser server or framework dependency and no editor chrome in exports.
const icons = {
  logo:'<path d="M5 4l14 8-14 8V4z" fill="currentColor" stroke="none"/><path d="m5 4 5 8-5 8" stroke="white"/>',
  prev:'<path d="m15 18-6-6 6-6"/>', next:'<path d="m9 18 6-6-6-6"/>',
  play:'<path d="m8 5 12 7-12 7Z"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',
  select:'<path d="m5 3 14 10-7 1-4 7Z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14M12 5v14"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
export function editorMarkup(title,esc){
  return `<div class="presentation-controls"><button id="start-edit">${icon("select")} Edit deck</button><button id="toggle-notes">Notes</button><button id="toggle-reveals">Reveal mode</button><button id="fullscreen">Fullscreen</button></div>
  <aside class="presenter-note" aria-live="polite"></aside>
  <div class="editor-shell" aria-label="Presentation editor">
    <header class="editor-header">
      <div class="editor-brand"><span class="editor-logo">${icon("logo")}</span><strong>LaunchClip</strong><span class="editor-divider"></span><span class="editor-title" title="${esc(title)}">${esc(title)}</span></div>
      <nav class="editor-navigation" aria-label="Slide navigation"><button id="prev-edit">${icon("prev")} <span>Previous</span></button><span id="editor-slide-count" aria-live="polite"></span><button id="next-edit"><span>Next</span> ${icon("next")}</button></nav>
      <div class="editor-actions"><button id="exit-edit">${icon("play")} <span>Present</span></button><button id="download-html" class="editor-primary">Save HTML</button></div>
    </header>
    <aside class="editor-slides" aria-label="Slides"><h2>Slides</h2><div id="slide-thumbnails"></div></aside>
    <aside class="editor-inspector" aria-label="Selection inspector">
      <h2 id="inspector-title">Properties</h2>
      <div id="inspector-empty" class="editor-empty"><span>${icon("select")}</span><strong>Select an object</strong><p>Choose text or an image on the slide to edit its properties.</p></div>
      <div id="text-controls" class="editor-text-controls" hidden><p>Edit text directly on the slide. Use the handles to move or resize the selected layer.</p></div>
      <div id="image-controls" class="image-controls">
        <div class="inspector-preview" id="image-preview"><span>No image yet</span></div>
        <label class="editor-replace" for="replace-image" tabindex="0" role="button">${icon("image")} Replace image</label><input id="replace-image" type="file" accept="image/png,image/jpeg,image/webp" class="editor-file-input">
        <div id="image-fit" class="editor-segment" role="group" aria-label="Image fit"><button id="fit-contain" data-fit="contain">Contain</button><button id="fit-cover" data-fit="cover">Crop</button></div>
        <label class="editor-field">Alt text<input type="text" id="image-alt"></label>
      </div>
      <div id="layer-controls" class="layer-controls"><h3>Position &amp; size</h3><div class="editor-grid">
        <label class="editor-field">X<div class="editor-measure"><input id="layer-x" type="number" min="0" max="1919" step="1"><span>px</span></div></label>
        <label class="editor-field">Y<div class="editor-measure"><input id="layer-y" type="number" min="0" max="1079" step="1"><span>px</span></div></label>
        <label class="editor-field">W<div class="editor-measure"><input id="layer-w" type="number" min="1" max="1920" step="1"><span>px</span></div></label>
        <label class="editor-field">H<div class="editor-measure"><input id="layer-h" type="number" min="1" max="1080" step="1"><span>px</span></div></label>
        </div><label class="editor-field" id="font-size-label">Text size<div class="editor-measure"><input id="layer-fontSize" type="number" min="22" max="220"><span>px</span></div></label>
      </div>
      <div class="editor-inspector-footer"><button id="download-plan">${icon("download")} Save source JSON</button><p>Use the source to regenerate PDF, PNG or video with LaunchClip.</p></div>
    </aside>
    <footer class="editor-footer"><div class="editor-zoom" aria-label="Canvas zoom"><button id="zoom-out" aria-label="Zoom out">${icon("minus")}</button><button id="zoom-reset" title="Fit slide to workspace">Fit</button><button id="zoom-in" aria-label="Zoom in">${icon("plus")}</button></div><span id="edit-status" role="status">Select any text or image to edit.</span><span id="editor-save-state">Local deck</span></footer>
  </div>`;
}
export const EDITOR_CSS=`
.presentation-controls{position:fixed;top:14px;right:14px;display:flex;gap:7px;z-index:99;opacity:.82}.presentation-controls:hover,.presentation-controls:focus-within{opacity:1}.presentation-controls button{display:flex;align-items:center;gap:7px;border:1px solid #fff3;border-radius:8px;background:#202637ef;color:#fff;padding:9px 14px;font:500 14px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;cursor:pointer}.presentation-controls button:hover{background:#383f55}:fullscreen .presentation-controls:not(:hover):not(:focus-within){opacity:0}.editor-shell{display:none}
body.editing{--editor-left:232px;--editor-right:300px;--editor-top:64px;--editor-bottom:54px;--editor-accent:#4938ed;--editor-ink:#161722;--editor-muted:#656875;--editor-line:#e4e5eb;overflow:hidden;background:#eceef2}
html:has(body.editing){scroll-snap-type:none;overflow:hidden;background:#eceef2}.editing .presentation-controls{display:none}.editing .editor-shell{display:block;color:var(--editor-ink);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;letter-spacing:0;text-transform:none}.editor-shell *{box-sizing:border-box}.editor-shell h2,.editor-shell h3,.editor-shell p{color:inherit;letter-spacing:0;text-transform:none;margin:0;font-family:inherit;line-height:inherit}.editor-shell h2{font-size:19px;font-weight:650}.editor-shell h3{font-size:15px;font-weight:650}.editor-shell button,.editor-shell input{font:inherit;color:inherit}.editor-shell button{cursor:pointer;display:inline-flex;justify-content:center;align-items:center;gap:7px;border:1px solid #dedfe5;background:#fff;border-radius:8px;padding:9px 13px;line-height:1.2;white-space:nowrap}.editor-shell button:hover{background:#f4f3ff;border-color:#bdb6f9}.editor-shell button:focus-visible,.editor-replace:focus-visible,.editor-shell input:focus-visible{outline:2px solid var(--editor-accent);outline-offset:2px}.editor-shell button:disabled{opacity:.42;cursor:default}.editor-shell button:disabled:hover{background:white;border-color:#dedfe5}.editor-shell .editor-primary{background:var(--editor-accent);color:#fff;border-color:var(--editor-accent);font-weight:650;padding-inline:20px}.editor-shell .editor-primary:hover{background:#3627ce}
.editor-header{position:fixed;z-index:103;left:0;right:0;top:0;height:var(--editor-top);background:#fff;border-bottom:1px solid var(--editor-line);display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;padding:0 20px}.editor-brand,.editor-navigation,.editor-actions{display:flex;align-items:center;gap:12px;min-width:0}.editor-brand strong{font-size:20px;letter-spacing:-.65px;white-space:nowrap}.editor-logo{display:grid;place-items:center;color:var(--editor-accent);width:28px;height:28px}.editor-logo svg{width:28px;height:28px}.editor-divider{height:27px;width:1px;background:var(--editor-line);flex:none}.editor-title{font-size:16px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.editor-navigation{justify-content:center}.editor-navigation button{padding:8px 12px}.editor-navigation #editor-slide-count{font-variant-numeric:tabular-nums;min-width:50px;text-align:center;color:var(--editor-muted);font-size:13px}.editor-actions{justify-content:flex-end}
.editor-slides,.editor-inspector{position:fixed;top:var(--editor-top);bottom:var(--editor-bottom);background:#fff;overflow:auto;z-index:102}.editor-slides{left:0;width:var(--editor-left);border-right:1px solid var(--editor-line);padding:20px 14px}.editor-inspector{right:0;width:var(--editor-right);border-left:1px solid var(--editor-line);padding:20px;display:flex;flex-direction:column;gap:17px}.editor-slides h2{padding:0 8px;margin-bottom:17px}.editor-inspector h2{padding-bottom:4px}
#slide-thumbnails{display:grid;gap:10px}.editor-shell .slide-thumb{width:100%;display:grid;grid-template-columns:22px minmax(0,1fr);gap:8px;align-items:center;padding:4px;border:1px solid transparent;background:transparent;border-radius:8px;text-align:left}.editor-shell .slide-thumb:hover{background:#f4f3ff}.editor-shell .slide-thumb[aria-current=true]{background:#f5f3ff;border-color:transparent}.slide-thumb .thumb-no{font-size:12px;color:var(--editor-muted);text-align:center;font-variant-numeric:tabular-nums}.thumb-frame{width:100%;aspect-ratio:16/9;position:relative;overflow:hidden;border:1px solid #daddE6;border-radius:6px;background:#202637;pointer-events:none}.slide-thumb[aria-current=true] .thumb-frame{box-shadow:0 0 0 2px var(--editor-accent);border-color:#fff}.thumb-frame .slide{font-family:var(--body-font,Arial),Helvetica,sans-serif;color:var(--ink);position:absolute;left:0;top:0;pointer-events:none!important;box-shadow:none!important;overflow:hidden!important}
.editing #deck-pages{position:fixed;left:var(--editor-left);right:var(--editor-right);top:var(--editor-top);bottom:var(--editor-bottom);display:flex;align-items:safe center;justify-content:safe center;overflow:auto;padding:32px;background:#eceef2}.editing #deck-pages>.page{display:none;min-height:0;min-width:0;scroll-snap-align:none;flex:none;position:relative}.editing #deck-pages>.page.editor-active{display:grid;place-items:center}.editing #deck-pages .slide{box-shadow:0 12px 32px #252a3b22;outline:1px solid #7772;overflow:visible}.editing #deck-pages .slide.canvas .canvas-surface{overflow:visible}
.editing #deck-pages [data-field]{cursor:text;outline:none}.editing #deck-pages [data-field]:hover{outline:1px solid #6763e5aa;outline-offset:3px}.editing #deck-pages [data-field]:focus{outline:2px solid #4c45ed;outline-offset:3px}.editing #deck-pages [data-field][aria-invalid=true]{outline:3px solid #d92d43}.editing #deck-pages [data-edit-image]{cursor:pointer;outline:none}.editing #deck-pages [data-edit-image]:hover{outline:2px solid #4c45ed80}.editing #deck-pages .selected-image:not(.canvas-image){outline:3px solid #5142ee;outline-offset:2px}.editing #deck-pages .selected-layer{outline:3px solid #5142ee!important;outline-offset:0}
.selection-overlay{display:none}.editing #deck-pages .selection-overlay{display:block;position:absolute;inset:0;pointer-events:none;z-index:999}.selection-overlay button{position:absolute;pointer-events:auto;background:#fff;border:3px solid #4938ed;border-radius:4px;padding:0!important;margin:0;cursor:grab;width:25px;height:25px;touch-action:none}.selection-overlay button:active{cursor:grabbing}.selection-overlay .move-handle{width:88px;height:25px;left:calc(50% - 44px);top:0;background:#4938ed;color:white;font:bold 19px Arial;border-radius:4px;line-height:18px;letter-spacing:3px}.selection-overlay .handle-nw{left:0;top:0;cursor:nwse-resize}.selection-overlay .handle-ne{right:0;top:0;cursor:nesw-resize}.selection-overlay .handle-sw{left:0;bottom:0;cursor:nesw-resize}.selection-overlay .handle-se{right:0;bottom:0;cursor:nwse-resize}
.editor-empty{display:flex;flex-direction:column;align-items:flex-start;gap:9px;color:var(--editor-muted);padding:20px 0}.editor-empty span{height:34px;width:34px;display:grid;place-items:center;border-radius:9px;background:#f1efff;color:var(--editor-accent)}.editor-empty strong{color:var(--editor-ink);font-size:14px}.editor-empty p,.editor-text-controls p,.editor-inspector-footer p{font-size:13px;color:var(--editor-muted);line-height:1.5}.editor-empty[hidden],.editor-text-controls[hidden],#font-size-label[hidden]{display:none!important}
.image-controls,.layer-controls{display:none}.image-controls.visible,.layer-controls.visible{display:flex;flex-direction:column;gap:16px}.inspector-preview{height:148px;background:#f0f1f4;border:1px solid var(--editor-line);border-radius:10px;display:grid;place-items:center;overflow:hidden;padding:12px;color:var(--editor-muted)}.inspector-preview img{max-width:100%;max-height:100%;object-fit:contain}.editor-replace{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;border:1px solid var(--editor-accent);border-radius:8px;padding:10px;color:var(--editor-accent);font-weight:600;background:white}.editor-replace:hover{background:#f4f3ff}.editor-file-input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}.editor-segment{display:flex;border:1px solid #d8d9e0;border-radius:9px;padding:3px;gap:3px}.editor-shell .editor-segment button{flex:1;background:transparent;border:none;padding:9px 6px;border-radius:6px}.editor-shell .editor-segment button[aria-pressed=true]{background:#e6e2ff;color:#3325c5;font-weight:600}
.editor-field{display:flex;flex-direction:column;gap:7px;font-size:13px;color:#50525d}.editor-field input{border:1px solid #d9dae1;background:#fff;color:var(--editor-ink);border-radius:7px;min-width:0;width:100%;padding:9px 10px;font-size:13px;line-height:1.2}.layer-controls.visible{border-top:1px solid var(--editor-line);padding-top:18px}.editor-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 12px}.editor-measure{position:relative}.editor-measure input{padding-right:28px;font-variant-numeric:tabular-nums}.editor-measure span{position:absolute;right:9px;top:9px;color:#898b97;font-size:12px;pointer-events:none}.editor-measure input::-webkit-inner-spin-button{appearance:none}.editor-inspector-footer{margin-top:auto;border-top:1px solid var(--editor-line);padding-top:15px;display:grid;gap:9px}.editor-inspector-footer button{width:100%}
.editor-footer{position:fixed;z-index:103;bottom:0;left:0;right:0;height:var(--editor-bottom);background:white;border-top:1px solid var(--editor-line);display:flex;align-items:center;gap:17px;padding:0 20px;color:var(--editor-muted);font-size:13px}.editor-zoom{display:flex;align-items:center;flex:none;border:1px solid #dfe0e6;border-radius:8px;overflow:hidden}.editor-shell .editor-zoom button{border:0;border-radius:0;padding:7px 9px;font-size:13px}.editor-zoom button+button{border-left:1px solid #eee}.editor-footer #edit-status{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;flex:1}.editor-footer #editor-save-state{white-space:nowrap;font-size:12px;border-left:1px solid var(--editor-line);padding-left:13px}
@media(max-width:1050px){body.editing{--editor-left:172px;--editor-right:250px}.editor-header{padding:0 12px;gap:8px}.editor-brand{gap:8px}.editor-brand strong{font-size:17px}.editor-title{font-size:13px}.editor-inspector{padding:16px}.editor-slides{padding:16px 8px}.editor-actions{gap:6px}.editor-navigation{gap:6px}.editing #deck-pages{padding:20px}}
@media(max-width:720px){body.editing{--editor-left:0px;--editor-right:0px;--editor-top:54px;--editor-bottom:46px}.editor-header{grid-template-columns:minmax(0,1fr) auto;gap:6px}.editor-brand strong{font-size:15px}.editor-divider,.editor-title,.editor-navigation{display:none}.editor-actions button{padding:7px 9px;font-size:12px}.editor-slides{top:var(--editor-top);left:0;right:0;width:auto;height:104px;bottom:auto;padding:6px 10px;overflow-x:auto;overflow-y:hidden;border-bottom:1px solid var(--editor-line)}.editor-slides h2{display:none}#slide-thumbnails{display:flex;gap:6px}.editor-shell .slide-thumb{min-width:128px;width:128px;flex:none;grid-template-columns:15px 1fr}.editor-inspector{top:auto;bottom:var(--editor-bottom);width:100%;height:220px;padding:12px 16px;border:0;border-top:1px solid var(--editor-line);gap:10px}.editor-inspector h2{font-size:16px}.inspector-preview{display:none}.image-controls.visible,.layer-controls.visible{gap:8px}.editor-inspector-footer{margin-top:0}.editing #deck-pages{top:calc(var(--editor-top) + 104px);bottom:calc(var(--editor-bottom) + 220px);padding:12px}.editor-footer{padding:0 10px;gap:8px}.editor-footer #editor-save-state{display:none}}
@media print{html:has(body.editing),body.editing{overflow:visible!important}.editor-shell,.presentation-controls,.selection-overlay{display:none!important}.editing #deck-pages{position:static!important;display:block!important;padding:0!important;overflow:visible!important;background:white!important}.editing #deck-pages>.page{display:block!important}.editing #deck-pages .slide{box-shadow:none!important;outline:none!important;overflow:hidden!important;zoom:1!important}.editing #deck-pages [data-field],.editing #deck-pages [data-edit-image],.editing #deck-pages .selected-layer{outline:none!important}}
`;

// Serialized function runs in the generated offline HTML; all dependencies
// are passed explicitly. User text is always stored as text, never HTML.
export function bootPresentationEditor(overflowCheck,width,height){
  const $=id=>document.getElementById(id);
  const deck=$("deck-pages"),pages=[...deck.querySelectorAll(".page")],note=document.querySelector(".presenter-note");
  const sourcePlan=JSON.parse($("source-plan").textContent);
  const fields=[...deck.querySelectorAll("[data-field]")],status=$("edit-status");
  const thumbnails=$("slide-thumbnails"),layerControls=$("layer-controls"),imageControls=$("image-controls");
  const fileInput=$("replace-image"),altInput=$("image-alt"),preview=$("image-preview");
  const layerKeys=["x","y","w","h","fontSize"];
  let reveals=false,step=0,active=-1,notes=false,editing=false,dirty=false,editorIndex=0,zoom=1,selectedImage=null,selectedLayer=null,selectionOverlay=null;
  let thumbTimer;
  function current(){if(editing)return editorIndex;return pages.reduce((best,page,i)=>Math.abs(page.getBoundingClientRect().top)<Math.abs(pages[best].getBoundingClientRect().top)?i:best,0);}
  function size(){
    let scale=Math.min(innerWidth/width,innerHeight/height);
    if(editing){
      const style=getComputedStyle(deck);
      const availableWidth=deck.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      const availableHeight=deck.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
      scale=Math.max(.06,Math.min(availableWidth/width,availableHeight/height))*zoom;
      $("zoom-reset").textContent=zoom===1?"Fit":Math.round(zoom*100)+"%";
    }
    document.documentElement.style.setProperty("--scale",scale);
    if(editing){for(const btn of thumbnails.children){const f=btn.querySelector(".thumb-frame"),s=f?.firstElementChild;if(s)s.style.zoom=f.clientWidth/width;}thumbnails.children[editorIndex]?.scrollIntoView({block:"nearest",inline:"nearest"});}
  }
  function setStatus(message,changed=false){status.textContent=message;if(changed)dirty=true;$("editor-save-state").textContent=dirty?"Unsaved changes":"Local deck";}
  function removeEditingMarks(root){
    for(const el of root.querySelectorAll(".selection-overlay"))el.remove();
    for(const el of root.querySelectorAll(".selected-layer,.selected-image,.reveal-pending"))el.classList.remove("selected-layer","selected-image","reveal-pending");
    for(const el of root.querySelectorAll("[data-field]")){el.removeAttribute("contenteditable");el.removeAttribute("aria-invalid");}
  }
  function makeThumbnail(index){
    const original=pages[index].querySelector(".slide"),button=thumbnails.children[index];
    if(!button)return;
    const frame=button.querySelector(".thumb-frame"),clone=original.cloneNode(true);
    removeEditingMarks(clone);
    for(const el of clone.querySelectorAll("[data-field],[data-edit-image],[data-layer],[data-reveal]")){
      el.removeAttribute("data-field");el.removeAttribute("data-edit-image");el.removeAttribute("data-layer");el.removeAttribute("data-reveal");
    }
    clone.classList.remove("slide");clone.classList.add("slide","thumbnail-slide");clone.setAttribute("aria-hidden","true");clone.style.zoom=frame.clientWidth/width;frame.replaceChildren(clone);
  }
  function buildThumbs(){
    thumbnails.replaceChildren();
    for(const [i,slide] of sourcePlan.slides.entries()){
      const b=document.createElement("button");b.className="slide-thumb";b.type="button";b.setAttribute("aria-label",`Slide ${i+1}: ${slide.title}`);
      const num=document.createElement("span");num.className="thumb-no";num.textContent=String(i+1);
      const frame=document.createElement("div");frame.className="thumb-frame";frame.setAttribute("aria-hidden","true");b.append(num,frame);
      b.addEventListener("click",()=>goTo(i));thumbnails.append(b);makeThumbnail(i);
    }
  }
  function refreshThumb(index=editorIndex){if(!editing)return;clearTimeout(thumbTimer);thumbTimer=setTimeout(()=>{if(editing)makeThumbnail(index);},70);}
  function clearSelection(){
    selectedLayer?.element.classList.remove("selected-layer");selectedImage?.figure.classList.remove("selected-image");
    selectionOverlay?.remove();selectionOverlay=null;selectedLayer=null;selectedImage=null;
    layerControls.classList.remove("visible");imageControls.classList.remove("visible");$("text-controls").hidden=true;$("inspector-empty").hidden=false;$("inspector-title").textContent="Properties";
    preview.replaceChildren();
  }
  function goTo(index){
    if(!editing){pages[index].scrollIntoView();update();return;}
    document.activeElement?.blur();clearSelection();editorIndex=Math.max(0,Math.min(pages.length-1,index));
    for(const [i,page] of pages.entries())page.classList.toggle("editor-active",i===editorIndex);
    for(const [i,thumb] of [...thumbnails.children].entries())thumb.setAttribute("aria-current",String(i===editorIndex));
    $("editor-slide-count").textContent=`${editorIndex+1} of ${pages.length}`;
    $("prev-edit").disabled=editorIndex===0;$("next-edit").disabled=editorIndex===pages.length-1;
    size();deck.scrollTop=0;deck.scrollLeft=0;
    thumbnails.children[editorIndex]?.scrollIntoView({block:"nearest",inline:"nearest"});
    setStatus("Select text or an image to edit.");
  }
  function toggleEdit(){
    const i=current();editing=!editing;document.body.classList.toggle("editing",editing);
    for(const el of fields)el.contentEditable=editing?"plaintext-only":"false";
    if(editing){
      notes=false;reveals=false;note.classList.remove("visible");for(const el of deck.querySelectorAll(".reveal-pending"))el.classList.remove("reveal-pending");
      editorIndex=i;zoom=1;buildThumbs();goTo(i);
    }else{
      clearSelection();clearTimeout(thumbTimer);thumbnails.replaceChildren();for(const page of pages)page.classList.remove("editor-active");size();pages[i].scrollIntoView();update();
    }
  }
  function fieldPath(slide,path){return path.split(".").reduce((obj,key)=>obj[key],slide);}
  function setField(el){
    const page=el.closest(".page"),index=pages.indexOf(page),keys=el.dataset.field.split(".");
    let obj=sourcePlan.slides[index];for(const key of keys.slice(0,-1))obj=obj[key];
    const value=el.innerText.trim();el.setAttribute("aria-invalid",String(!value));
    if(!value){setStatus("Text cannot be empty. Restore it before saving.",true);return;}
    obj[keys.at(-1)]=value;
    const overflow=overflowCheck([page.querySelector(".slide")]).length;
    setStatus(overflow?"Text overflows. Shorten it or save the source for re-layout.":"Text updated.",true);refreshThumb(index);
  }
  for(const el of fields){
    el.addEventListener("input",()=>setField(el));
    el.addEventListener("blur",()=>{if(el.getAttribute("aria-invalid")==="true")return;el.textContent=el.innerText.trim();});
    el.addEventListener("focus",()=>{if(!editing)return;const layer=el.closest(".canvas-layer");if(layer)selectLayer(layer);else{clearSelection();$("inspector-title").textContent="Text";$("inspector-empty").hidden=true;$("text-controls").hidden=false;}});
  }
  function download(name,bytes,type){const url=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function exportPlan(){
    if(fields.some(el=>el.getAttribute("aria-invalid")==="true")){setStatus("Restore empty fields before saving.");return null;}
    const plan=JSON.parse(JSON.stringify(sourcePlan));let total=0;
    for(const [i,slide] of plan.slides.entries())for(const figure of pages[i].querySelectorAll("[data-edit-image]")){
      const img=figure.querySelector("img");if(!img)continue;const image=fieldPath(slide,figure.dataset.editImage);
      image.data=img.getAttribute("src");delete image.src;delete image.prompt;total+=Math.ceil(image.data.length*3/4);
    }
    if(total>80*1024*1024){setStatus("Images exceed 80 MB. Replace with smaller images.");return null;}return plan;
  }
  function validateAll(){
    // Hidden slides have zero-sized boxes. Temporarily render each on screen
    // in the same geometry, without changing the editor's selected slide.
    const bad=[];
    for(const [i,page] of pages.entries()){
      const was=page.classList.contains("editor-active");if(editing&&!was)page.classList.add("editor-active");
      if(overflowCheck([page.querySelector(".slide")]).length)bad.push(i+1);
      if(editing&&!was)page.classList.remove("editor-active");
    }
    return bad;
  }
  $("download-plan").addEventListener("click",()=>{
    const plan=exportPlan();if(!plan)return;download("PRESENTATION-edited.json",JSON.stringify(plan,null,2)+"\n","application/json");dirty=false;setStatus("Saved source JSON. Re-render with LaunchClip for PDF, PNG or video.");
  });
  $("download-html").addEventListener("click",()=>{
    const plan=exportPlan();if(!plan)return;
    const bad=validateAll();if(bad.length){setStatus("Overflow on slides "+bad.join(", ")+". Adjust the layout or save source JSON.");return;}
    const clone=document.documentElement.cloneNode(true);clone.querySelector("#source-plan").textContent=JSON.stringify(plan).replace(/</g,"\\u003c");
    clone.querySelector("body").classList.remove("editing");clone.querySelector("#slide-thumbnails").replaceChildren();clone.querySelector("#image-preview").replaceChildren(document.createTextNode("No image yet"));clone.querySelector("#editor-save-state").textContent="Local deck";
    clone.querySelector(".image-controls").classList.remove("visible");clone.querySelector(".layer-controls").classList.remove("visible");clone.querySelector(".presenter-note").classList.remove("visible");
    for(const page of clone.querySelectorAll(".editor-active"))page.classList.remove("editor-active");removeEditingMarks(clone);
    download("presentation-edited.html","<!doctype html>"+clone.outerHTML,"text/html");dirty=false;setStatus("Saved edited HTML.");
  });
  function syncLayerInputs(){if(!selectedLayer)return;for(const key of layerKeys)$("layer-"+key).value=selectedLayer.data[key]??"";}
  function checkSelection(){if(!selectedLayer)return;const {element}=selectedLayer;setStatus(overflowCheck([element.closest(".slide")]).length?"Content overlaps or overflows. Adjust the selected layer.":"Layer updated.",true);refreshThumb();}
  function applyGeometry(next){
    if(!selectedLayer)return;const {element,data}=selectedLayer;
    Object.assign(data,next);for(const [key,property] of Object.entries({x:"left",y:"top",w:"width",h:"height",fontSize:"fontSize"}))if(next[key]!=null)element.style[property]=next[key]+"px";
    syncLayerInputs();checkSelection();
  }
  function updateLayer(key,value){
    if(!selectedLayer||!Number.isFinite(value))return;const {data}=selectedLayer;
    const max={x:width-data.w,y:height-data.h,w:width-data.x,h:height-data.y,fontSize:220},min={x:0,y:0,w:1,h:1,fontSize:22};
    if(value<min[key]||value>max[key]){setStatus("Layer must remain within the slide.");syncLayerInputs();return;}applyGeometry({[key]:value});
  }
  for(const key of layerKeys)$("layer-"+key).addEventListener("change",event=>updateLayer(key,Number(event.target.value)));
  function dragLayer(event,handle,mode){
    if(!selectedLayer||!editing)return;event.preventDefault();event.stopPropagation();const {data,element}=selectedLayer;
    const scale=element.closest(".slide").getBoundingClientRect().width/width;
    const start={x:data.x,y:data.y,w:data.w,h:data.h,clientX:event.clientX,clientY:event.clientY};handle.setPointerCapture(event.pointerId);
    const move=e=>{
      if(!selectedLayer||selectedLayer.element!==element)return;
      const dx=Math.round((e.clientX-start.clientX)/scale),dy=Math.round((e.clientY-start.clientY)/scale);
      let {x,y,w,h}=start;
      if(mode==="move"){x=Math.max(0,Math.min(width-w,x+dx));y=Math.max(0,Math.min(height-h,y+dy));}
      else{if(mode.includes("w")){const newX=Math.max(0,Math.min(x+w-1,x+dx));w+=x-newX;x=newX;}else w=Math.max(1,Math.min(width-x,w+dx));
        if(mode.includes("n")){const newY=Math.max(0,Math.min(y+h-1,y+dy));h+=y-newY;y=newY;}else h=Math.max(1,Math.min(height-y,h+dy));}
      applyGeometry({x,y,w,h});
    };
    const end=()=>{handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",end);handle.removeEventListener("pointercancel",end);};
    handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",end);handle.addEventListener("pointercancel",end);
  }
  function addHandles(element){
    selectionOverlay=document.createElement("div");selectionOverlay.className="selection-overlay";
    for(const mode of ["move","nw","ne","sw","se"]){
      const b=document.createElement("button");b.type="button";b.className=mode==="move"?"move-handle":"handle-"+mode;b.setAttribute("aria-label",mode==="move"?"Drag to move layer":"Drag to resize "+mode);b.title=mode==="move"?"Drag to move":"Drag to resize";if(mode==="move")b.textContent="···";
      b.addEventListener("pointerdown",event=>dragLayer(event,b,mode));b.addEventListener("click",event=>event.stopPropagation());selectionOverlay.append(b);
    }
    element.append(selectionOverlay);
  }
  function selectLayer(element){
    if(!editing||!element||!element.matches(".layer-text,.layer-image,.layer-chart,.layer-table"))return;
    if(selectedLayer?.element===element)return;
    clearSelection();const index=pages.indexOf(element.closest(".page")),i=Number(element.dataset.layer),data=sourcePlan.slides[index].elements[i];
    selectedLayer={element,index,i,data};element.classList.add("selected-layer");layerControls.classList.add("visible");$("font-size-label").hidden=data.type!=="text";$("inspector-empty").hidden=true;
    $("inspector-title").textContent={text:"Text",image:"Image",chart:"Chart",table:"Table"}[data.type];$("text-controls").hidden=data.type==="image";syncLayerInputs();addHandles(element);
    if(data.type==="image")inspectImage(element.querySelector("[data-edit-image]"));else setStatus("Edit text in place. Drag handles to move or resize.");
  }
  for(const layer of deck.querySelectorAll(".canvas-layer:not(.layer-shape)")){
    layer.addEventListener("click",()=>selectLayer(layer));
    layer.addEventListener("pointerdown",event=>{if(!editing||!event.altKey||event.target.closest(".selection-overlay"))return;selectLayer(layer);dragLayer(event,layer,"move");});
  }
  function updatePreview(figure){
    const img=figure.querySelector("img");preview.replaceChildren();
    if(img){const copy=new Image();copy.src=img.getAttribute("src");copy.alt=img.alt;preview.append(copy);}else preview.append(document.createTextNode("No image yet"));
  }
  function setFitButtons(fit){for(const b of $("image-fit").querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.fit===fit));}
  function inspectImage(figure){
    const index=pages.indexOf(figure.closest(".page")),path=figure.dataset.editImage;selectedImage={figure,index,path};
    const image=fieldPath(sourcePlan.slides[index],path);altInput.value=image.alt;fileInput.value="";setFitButtons(image.fit||"contain");imageControls.classList.add("visible");$("inspector-empty").hidden=true;$("inspector-title").textContent="Image";updatePreview(figure);setStatus("Replace the image or drag its handles to change the layout.");
  }
  for(const figure of deck.querySelectorAll("[data-edit-image]"))figure.addEventListener("click",()=>{
    if(!editing)return;const layer=figure.closest(".canvas-layer");if(layer){selectLayer(layer);}else{clearSelection();figure.classList.add("selected-image");inspectImage(figure);}
  });
  for(const button of $("image-fit").querySelectorAll("button"))button.addEventListener("click",()=>{
    if(!selectedImage)return;const {figure,index,path}=selectedImage,fit=button.dataset.fit;
    figure.classList.remove("contain","cover");figure.classList.add(fit);fieldPath(sourcePlan.slides[index],path).fit=fit;setFitButtons(fit);setStatus("Image fit updated.",true);refreshThumb(index);
  });
  altInput.addEventListener("change",()=>{
    if(!selectedImage)return;const {figure,index,path}=selectedImage,image=fieldPath(sourcePlan.slides[index],path),alt=altInput.value.trim();
    if(!alt){altInput.value=image.alt;return;}image.alt=alt;const img=figure.querySelector("img");if(img)img.alt=alt;setStatus("Alt text updated.",true);
  });
  document.querySelector(".editor-replace").addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();fileInput.click();}});
  fileInput.addEventListener("change",async()=>{
    const file=fileInput.files[0],target=selectedImage;if(!file||!target)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>12*1024*1024){setStatus("Choose PNG, JPEG or WebP under 12 MB.");return;}
    try{
      const bytes=new Uint8Array(await file.arrayBuffer());
      const kind=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?"image/png":bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"image/jpeg":String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"?"image/webp":"";
      if(kind!==file.type)throw Error("invalid image");
      const reader=new FileReader(),data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
      const img=new Image();img.src=data;await img.decode();const image=fieldPath(sourcePlan.slides[target.index],target.path);img.alt=image.alt;target.figure.replaceChildren(img);image.data=data;delete image.src;delete image.prompt;
      if(selectedImage===target)updatePreview(target.figure);setStatus("Image replaced.",true);refreshThumb(target.index);
    }catch{setStatus("Couldn't decode that image. Choose a valid raster image.");}
  });
  $("exit-edit").addEventListener("click",toggleEdit);$("start-edit").addEventListener("click",toggleEdit);
  $("toggle-notes").addEventListener("click",()=>{notes=!notes;update();});$("toggle-reveals").addEventListener("click",()=>{reveals=!reveals;step=0;update();});
  $("fullscreen").addEventListener("click",()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.();});
  $("prev-edit").addEventListener("click",()=>goTo(editorIndex-1));$("next-edit").addEventListener("click",()=>goTo(editorIndex+1));
  for(const [id,delta] of [["zoom-out",-.15],["zoom-in",.15]])$(id).addEventListener("click",()=>{zoom=Math.max(.4,Math.min(2,Math.round((zoom+delta)*100)/100));size();});
  $("zoom-reset").addEventListener("click",()=>{zoom=1;size();});
  deck.addEventListener("click",event=>{if(editing&&!event.target.closest("[data-field],[data-edit-image],.canvas-layer"))clearSelection();});
  addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});
  function update(){
    if(editing)return;const i=current();if(i!==active){active=i;step=0;}const slide=pages[i].querySelector(".slide");note.textContent=slide.dataset.notes||"No speaker notes for this slide.";note.classList.toggle("visible",notes);
    for(const page of pages)for(const el of page.querySelectorAll("[data-reveal]"))el.classList.toggle("reveal-pending",reveals&&page===pages[i]&&Number(el.dataset.reveal)>step);
  }
  addEventListener("scroll",update,{passive:true});addEventListener("resize",size);size();update();
  addEventListener("keydown",event=>{
    if(editing&&(event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="s"){event.preventDefault();document.activeElement?.blur();$("download-html").click();return;}
    if(editing&&event.key==="Escape"){document.activeElement?.blur();clearSelection();return;}
    if(event.target.isContentEditable||["INPUT","SELECT","TEXTAREA"].includes(event.target.tagName)||(event.target.tagName==="BUTTON"&&event.key===" "))return;
    if(event.key.toLowerCase()==="e"){toggleEdit();return;}
    if(editing){if(event.key==="Escape")clearSelection();return;}
    if(event.key.toLowerCase()==="n"){notes=!notes;update();return;}if(event.key.toLowerCase()==="p"){reveals=!reveals;step=0;update();return;}
    const delta={ArrowRight:1,ArrowDown:1,PageDown:1," ":1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1}[event.key];
    if(delta){event.preventDefault();const i=current(),stages=[...pages[i].querySelectorAll("[data-reveal]")].map(el=>Number(el.dataset.reveal)),next=stages.filter(n=>n>step).sort((a,b)=>a-b)[0];if(reveals&&delta>0&&next!=null){step=next;update();return;}goTo(Math.max(0,Math.min(pages.length-1,i+delta)));}
    else if(event.key==="Home"||event.key==="End"){event.preventDefault();goTo(event.key==="Home"?0:pages.length-1);}
  });
}
