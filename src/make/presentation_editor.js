// The local editor is deliberately a self-contained HTML workspace, with no
// browser server or framework dependency and no editor chrome in exports.
const icons = {
  logo:'<path d="M5 4l14 8-14 8V4z" fill="currentColor" stroke="none"/><path d="m5 4 5 8-5 8" stroke="white"/>',
  prev:'<path d="m15 18-6-6 6-6"/>', next:'<path d="m9 18 6-6-6-6"/>',
  play:'<path d="m8 5 12 7-12 7Z"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',
  select:'<path d="m5 3 14 10-7 1-4 7Z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  undo:'<path d="M9 7 4 12l5 5M4 12h9a5 5 0 0 1 5 5"/>',redo:'<path d="m15 7 5 5-5 5m5-5h-9a5 5 0 0 0-5 5"/>',
  duplicate:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/>',
  minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14M12 5v14"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
export function editorMarkup(title,esc){
  return `<div class="presentation-controls"><button id="start-edit">${icon("select")} Edit deck</button><button id="toggle-notes">Notes</button><button id="toggle-reveals">Reveal mode</button><button id="fullscreen">Fullscreen</button><span id="soundtrack-live" hidden><button id="soundtrack-toggle" aria-pressed="false">Play music</button><label>Music volume <input id="soundtrack-volume" type="range" min="0" max="1" value="1" step=".05"></label></span></div>
  <aside class="presenter-note" aria-live="polite"></aside>
  <div class="editor-shell" aria-label="Presentation editor">
    <header class="editor-header">
      <div class="editor-brand"><span class="editor-logo">${icon("logo")}</span><strong>LaunchClip</strong><span class="editor-divider"></span><span class="editor-title" title="${esc(title)}">${esc(title)}</span></div>
      <nav class="editor-navigation" aria-label="Slide navigation"><button id="prev-edit">${icon("prev")} <span>Previous</span></button><span id="editor-slide-count" aria-live="polite"></span><button id="next-edit"><span>Next</span> ${icon("next")}</button></nav>
      <div class="editor-actions"><div class="editor-history" aria-label="Edit history"><button id="undo-edit" aria-label="Undo" title="Undo (Ctrl/⌘ Z)">${icon("undo")}</button><button id="redo-edit" aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)">${icon("redo")}</button></div><button id="exit-edit">${icon("play")} <span>Present</span></button><button id="download-html" class="editor-primary">Save HTML</button></div>
    </header>
    <aside class="editor-slides" aria-label="Slides"><div class="editor-slide-heading"><h2>Slides</h2></div><div id="slide-thumbnails"></div><div class="editor-slide-controls"><div class="slide-actions" aria-label="Manage selected slide"><button id="add-slide" aria-label="Add slide" title="Add slide">${icon("plus")}</button><button id="move-slide-up" aria-label="Move slide earlier" title="Move earlier">↑</button><button id="move-slide-down" aria-label="Move slide later" title="Move later">↓</button><button id="duplicate-slide" aria-label="Duplicate slide" title="Duplicate slide">${icon("duplicate")}</button><button id="delete-slide" aria-label="Delete slide" title="Delete slide">${icon("trash")}</button></div><button id="ai-add-slide" class="editor-ai-button" title="Create slides with your AI agent">✦ Create with AI</button></div></aside>
    <aside class="editor-inspector" aria-label="Selection inspector">
      <h2 id="inspector-title">Properties</h2>
      <div id="inspector-empty" class="editor-empty"><span>${icon("select")}</span><strong>Select an object</strong><p>Choose text, an image or a video on the slide to edit its properties.</p></div>
      <div id="text-controls" class="editor-text-controls" hidden><p>Edit text directly on the slide. Use the handles to move or resize the selected layer.</p></div>
      <div id="image-controls" class="image-controls">
        <div class="inspector-preview" id="image-preview"><span>No image yet</span></div>
        <label class="editor-replace" for="replace-image" tabindex="0" role="button">${icon("image")} Replace image</label><input id="replace-image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="editor-file-input">
        <div id="image-fit" class="editor-segment" role="group" aria-label="Image fit"><button id="fit-contain" data-fit="contain">Contain</button><button id="fit-cover" data-fit="cover">Crop</button></div>
        <label class="editor-field">Alt text<input type="text" id="image-alt"></label>
      </div>
      <div id="video-controls" class="chart-controls" hidden>
        <h3>Video</h3><p>Play or pause in Present mode. Static exports show the poster or descriptive placeholder.</p>
        <label class="editor-replace" for="replace-video">Replace video</label><input id="replace-video" type="file" accept="video/mp4,video/webm,.mp4,.webm" class="editor-file-input">
        <label class="editor-replace" for="video-poster-file">Choose poster</label><input id="video-poster-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="editor-file-input">
        <label class="editor-field">Fit<select id="video-fit"><option value="contain">Contain</option><option value="cover">Crop</option></select></label>
        <label class="editor-field">Description<input id="video-alt" type="text"></label>
      </div>
      <div id="chart-controls" class="chart-controls" hidden><h3>Chart data</h3><p>Values update every bar using a common zero baseline.</p><div id="chart-values"></div><button id="chart-add-bar">+ Add category</button><label class="editor-field">Unit<input id="chart-unit" type="text" placeholder="e.g. USD"></label><div id="canvas-chart-controls" hidden><label class="editor-field">Fixed axis maximum<input id="chart-axis-max" type="number" min="0" step="any" placeholder="Automatic"></label><label class="editor-field">Target value<input id="chart-target-value" type="number" min="0" step="any" placeholder="No target"></label><label class="editor-field">Target label<input id="chart-target-label" type="text" placeholder="Target"></label><p>Clear the target before returning to automatic scale.</p></div></div>
      <div id="table-controls" class="chart-controls" hidden><h3>Emphasize rows</h3><p>Mark important exceptions without changing their data.</p><div id="table-rows"></div><label class="editor-field">Emphasis colour<select id="table-emphasis-color"><option value="@accent">Accent</option><option value="@primary">Primary</option><option value="@secondary">Secondary</option></select></label></div>
      <div id="connector-controls" class="chart-controls" hidden><h3>Connector</h3><p>Route from the first point to the last. Coordinates are percentages of this layer.</p><div id="connector-points"></div><button id="connector-add-point">+ Insert waypoint</button><button id="connector-reverse">Reverse route</button><label class="editor-field">Arrowheads<select id="connector-arrow"><option value="end">End →</option><option value="start">Start ←</option><option value="both">Both ↔</option><option value="none">None</option></select></label><label class="editor-field">Line style<select id="connector-dash"><option value="solid">Solid</option><option value="dashed">Dashed</option></select></label><label class="editor-field">Stroke colour<input id="connector-color" type="text" placeholder="@ink or #123456"></label><label class="editor-field">Stroke width<input id="connector-stroke" type="number" min="2" max="16" step="1"></label><label class="editor-field">Label<input id="connector-label" maxlength="120" type="text" placeholder="No label"></label><div class="editor-grid"><label class="editor-field">Label X %<input id="connector-label-x" type="number" min="0" max="100" step="any"></label><label class="editor-field">Label Y %<input id="connector-label-y" type="number" min="0" max="100" step="any"></label></div><label class="editor-field">Label size<input id="connector-label-size" type="number" min="22" max="56" step="1"></label></div><div id="shape-controls" class="chart-controls" hidden><label class="editor-field" id="shape-color-label">Fill colour<input type="color" id="shape-color"></label></div><div id="layer-controls" class="layer-controls"><h3>Position &amp; size</h3><div class="editor-grid">
        <label class="editor-field">X<div class="editor-measure"><input id="layer-x" type="number" min="0" max="1919" step="1"><span>px</span></div></label>
        <label class="editor-field">Y<div class="editor-measure"><input id="layer-y" type="number" min="0" max="1079" step="1"><span>px</span></div></label>
        <label class="editor-field">W<div class="editor-measure"><input id="layer-w" type="number" min="1" max="1920" step="1"><span>px</span></div></label>
        <label class="editor-field">H<div class="editor-measure"><input id="layer-h" type="number" min="1" max="1080" step="1"><span>px</span></div></label>
        </div><label class="editor-field" id="font-size-label">Text size<div class="editor-measure"><input id="layer-fontSize" type="number" min="22" max="220"><span>px</span></div></label>
      </div>
      <section id="layer-list-panel" class="layer-list-panel" hidden aria-label="Layer order"><div class="layer-list-header"><h3>Layers</h3><select id="add-layer" aria-label="Add layer"><option value="">+ Add</option><option value="text">Text</option><option value="shape">Shape</option><option value="chart">Chart</option><option value="connector">Connector</option><option value="image">Image…</option><option value="video">Video…</option></select><input id="new-video-file" type="file" accept="video/mp4,video/webm,.mp4,.webm" class="editor-file-input"><input id="new-image-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="editor-file-input"></div><div id="layer-list"></div><div class="layer-actions"><button id="layer-forward" aria-label="Bring layer forward" title="Bring forward">↑</button><button id="layer-backward" aria-label="Send layer backward" title="Send backward">↓</button><button id="duplicate-layer" aria-label="Duplicate layer" title="Duplicate layer">${icon("duplicate")}</button><button id="delete-layer" aria-label="Delete layer" title="Delete layer">${icon("trash")}</button></div></section>
      <section id="brand-controls" class="brand-controls" hidden><div class="brand-heading"><h3>Brand colours</h3><span id="brand-world"></span></div><div id="brand-swatches" class="brand-swatches"></div><p>Linked colours update across all slides. Hand-picked overrides and images stay unchanged.</p></section>
      <section class="chart-controls" id="soundtrack-editor"><h3>Soundtracks</h3><p>Music starts only when the presenter clicks Play music. Scope tracks to selected slides; a deck-wide track fills gaps. Start time is in seconds (e.g. 75 = 1:15).</p><div id="soundtrack-list"></div><label for="soundtrack-add" class="editor-replace">+ Add soundtrack</label><input id="soundtrack-add" class="editor-file-input" type="file" accept=".mp3,.wav,.ogg,.m4a,audio/*"></section><div class="editor-inspector-footer"><button id="download-plan">${icon("download")} Save source JSON</button><p>Use the source to regenerate PDF, PNG or video with LaunchClip.</p></div>
    </aside>
    <dialog id="ai-slide-dialog" class="editor-ai-dialog"><header><div><h2>Create slides with AI</h2><p id="ai-placement"></p></div><button id="close-ai-dialog" aria-label="Close">×</button></header><p>Use your chat agent or LaunchClip's revision command. This offline editor never sends your deck or stores provider credentials.</p><label class="editor-field">What should the new slide say?<textarea id="ai-brief" rows="4" placeholder="Describe the content, audience and visual direction…"></textarea></label><label class="editor-field">Number of slides<select id="ai-count"><option>1</option><option>2</option><option>3</option></select></label><div class="ai-steps"><button id="ai-download" class="editor-primary">1. Save source JSON</button><button id="ai-copy">2. Copy instruction</button></div><textarea id="ai-instruction" aria-label="AI agent instruction" rows="5" readonly></textarea><p id="ai-status" role="status">Give the saved JSON and instruction to your agent. Open the new output HTML to continue editing.</p></dialog>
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
 .editor-history{display:flex;gap:3px}.editor-history button{padding:8px}.editor-history svg,.slide-actions svg,.layer-actions svg{width:16px;height:16px}
.editor-slide-heading{display:flex;align-items:center;justify-content:space-between;margin:0 4px 14px}.editor-slide-heading h2{margin:0;padding:0}.editor-slide-heading button{padding:5px}.slide-actions,.layer-actions{display:flex;gap:5px;padding-top:9px}.slide-actions button,.layer-actions button{flex:1;min-width:0;padding:7px 4px}.editor-slides{display:flex;flex-direction:column;overflow:hidden}.editor-slide-heading,.editor-slide-controls{flex:none}#slide-thumbnails{min-height:0;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain;flex:1}.slide-actions{position:static;background:#fff;border-top:1px solid var(--editor-line);padding-bottom:7px;margin-top:8px}.slide-thumb.drag-target{outline:2px solid var(--editor-accent);outline-offset:2px}
.layer-list-panel,.chart-controls{border-top:1px solid var(--editor-line);padding-top:14px;display:grid;gap:10px}.layer-list-panel[hidden],.chart-controls[hidden]{display:none!important}.layer-list-header{display:flex;align-items:center;justify-content:space-between;gap:5px}.layer-list-header select{font-family:inherit;font-size:12px;background:#fff;border:1px solid #dedfe5;border-radius:6px;padding:5px 7px;max-width:98px}.layer-list-panel #layer-list{display:grid;gap:3px;max-height:197px;overflow:auto;scrollbar-width:thin}.editor-shell .layer-row{display:flex;justify-content:flex-start;padding:7px;border:1px solid transparent;border-radius:6px;min-width:0;font-size:12px;text-align:left;overflow:hidden}.layer-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.editor-shell .layer-row[aria-current=true]{background:#f0edff;border-color:#d7d0ff;color:#3828c5}.layer-row small{font-size:10px;color:var(--editor-muted);text-transform:uppercase;letter-spacing:.3px;min-width:37px}.layer-actions{padding-top:0}.chart-controls p{font-size:12px;color:var(--editor-muted)}#chart-values{display:grid;gap:6px}.chart-value-row{display:grid;grid-template-columns:minmax(0,1fr) 76px 26px;gap:7px;align-items:center}.chart-value-row span{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.chart-value-row input{min-width:0;width:100%;border:1px solid #d9dae1;border-radius:6px;padding:7px;color:var(--editor-ink)}.chart-value-row input:invalid{border-color:#d92d43}.editor-shell .chart-value-row button{font-size:15px;padding:4px;min-width:0}.chart-highlight{grid-column:1/-1;min-width:0;margin-bottom:5px}.chart-highlight select,#table-emphasis-color{font:inherit;border:1px solid #d9dae1;border-radius:6px;max-width:100%;padding:6px;background:white}.chart-highlight{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px}.table-row-choice{display:flex;align-items:center;gap:8px;min-width:0;margin:6px 0}.table-row-choice span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#canvas-chart-controls{display:grid;gap:8px}#canvas-chart-controls[hidden]{display:none}.editor-shell #chart-add-bar{font-size:12px;padding:7px;border-style:dashed}.editor-field input[type=color]{height:36px;padding:3px;cursor:pointer}.editing #deck-pages .layer-shape.selected-layer{pointer-events:auto}.editing #deck-pages .selected-layer.layer-shape .selection-overlay{pointer-events:none}
@media(max-width:1050px){.editor-history button{padding:6px}.editor-navigation button span{display:none}}
@media(max-width:720px){.editor-history{gap:2px}.editor-history button{padding:5px}.editor-history svg{width:14px;height:14px}.editor-brand strong{display:none}.editor-slides{height:135px}.editor-slide-heading{display:none}.slide-actions{position:static;max-width:180px;padding:3px 0;margin-top:2px;border:0}.slide-actions button{padding:3px}.slide-actions #move-slide-up,.slide-actions #move-slide-down{font-size:12px}.editing #deck-pages{top:calc(var(--editor-top) + 135px)}}
.brand-controls{border-top:1px solid var(--editor-line);padding-top:14px;display:grid;gap:9px}.brand-controls[hidden]{display:none}.brand-heading{display:flex;align-items:center;justify-content:space-between;gap:6px}.brand-heading span{font-size:11px;color:var(--editor-muted)}.brand-swatches{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.brand-swatch{display:grid;gap:4px;font-size:11px;color:var(--editor-muted)}.brand-swatch input{width:100%;height:30px;border:1px solid #d9dae1;border-radius:6px;padding:2px;background:#fff;cursor:pointer}.brand-controls p{font-size:11px;color:var(--editor-muted)}
.editor-shell .editor-ai-button{width:100%;color:var(--editor-accent);border-color:#d7d0ff;background:#f7f5ff;font-size:12px;font-weight:600;margin:4px 0 8px}.editor-ai-dialog{width:min(540px,calc(100vw - 28px));max-height:calc(100vh - 24px);overflow:auto;border:1px solid #d9dae4;border-radius:14px;padding:24px;background:white;color:#161722;box-shadow:0 24px 68px #12152b38}.editor-ai-dialog::backdrop{background:#1e20336b}.editor-ai-dialog[open]{display:grid;gap:14px}.editor-ai-dialog header{display:flex;justify-content:space-between;align-items:start;gap:12px}.editor-ai-dialog header button{padding:4px 10px;font-size:19px}.editor-ai-dialog p{font-size:13px;color:var(--editor-muted)}.editor-ai-dialog textarea,.editor-ai-dialog select{font-size:13px;line-height:1.45;font-family:inherit;color:var(--editor-ink);background:#fff;border:1px solid #d9dae1;border-radius:8px;padding:10px;width:100%;resize:vertical}.editor-ai-dialog #ai-instruction{font-size:12px;color:#515568;background:#f7f8fb}.ai-steps{display:flex;gap:8px}.ai-steps button{flex:1}.editor-ai-dialog #ai-status{font-size:12px}
@media(max-width:720px){.editor-slides{height:135px;display:flex;flex-direction:column;overflow:hidden}#slide-thumbnails{flex:1;overflow-x:auto;overflow-y:hidden;max-width:100%;padding-bottom:3px}.editor-slide-controls{display:flex;align-items:center;gap:5px;flex-wrap:nowrap}.slide-actions{display:flex;flex:1;max-width:180px;margin:0;padding:3px 0;border:0}.editor-shell .editor-ai-button{width:auto;margin:2px 0 0;padding:4px 8px}.editing #deck-pages{top:calc(var(--editor-top) + 135px)}.ai-steps{flex-direction:column}}
.connector-point{display:grid;grid-template-columns:40px minmax(0,1fr) minmax(0,1fr) 24px;gap:5px;align-items:center;margin:6px 0;font-size:12px}.connector-point input{min-width:0;width:100%;padding:6px;border:1px solid #d9dae1;border-radius:6px}.connector-point button{padding:2px!important;min-width:0!important}.editor-shell #connector-add-point,.editor-shell #connector-reverse{font-size:12px;padding:7px}
#soundtrack-live{display:inline-flex;align-items:center;gap:8px;color:white}#soundtrack-live[hidden]{display:none}#soundtrack-live label{display:flex;align-items:center;gap:5px;font-size:11px}#soundtrack-volume{width:64px}#soundtrack-list{display:grid;gap:9px}.soundtrack-row{border:1px solid #d9dae1;border-radius:8px;padding:8px;display:grid;gap:6px}.soundtrack-row label{font-size:12px;display:grid;gap:3px}.soundtrack-row input[type=text],.soundtrack-row input[type=number]{min-width:0;width:100%;font:inherit;border:1px solid #d9dae1;padding:5px;border-radius:4px}.soundtrack-row .loop-label{display:flex;align-items:center;gap:4px}.static-media #soundtrack-live{display:none!important}
@media print{html:has(body.editing),body.editing{overflow:visible!important}.editor-shell,.presentation-controls,.selection-overlay{display:none!important}.editing #deck-pages{position:static!important;display:block!important;padding:0!important;overflow:visible!important;background:white!important}.editing #deck-pages>.page{display:block!important}.editing #deck-pages .slide{box-shadow:none!important;outline:none!important;overflow:hidden!important;zoom:1!important}.editing #deck-pages [data-field],.editing #deck-pages [data-edit-image],.editing #deck-pages .selected-layer{outline:none!important}}
`;

// Serialized function runs in the generated offline HTML; all dependencies
// are passed explicitly. User text is always stored as text, never HTML.
export function bootPresentationEditor(overflowCheck,width,height,resolvePalette,connectorArtwork,videoKind,maxVideoBytes,maxDeckVideoBytes,audioKind,audioMime,validateSoundtracks,remapSoundtracks,MAX_TRACK_BYTES,MAX_SOUNDTRACK_BYTES){
  const $=id=>document.getElementById(id);
  const deck=$("deck-pages"),note=document.querySelector(".presenter-note");
  let pages=[...deck.querySelectorAll(".page")];
  const sourcePlan=JSON.parse($("source-plan").textContent);
  const fields=()=>[...deck.querySelectorAll("[data-field]")],status=$("edit-status");
  const thumbnails=$("slide-thumbnails"),layerControls=$("layer-controls"),imageControls=$("image-controls");
  const fileInput=$("replace-image"),altInput=$("image-alt"),preview=$("image-preview");
  const layerKeys=["x","y","w","h","fontSize"];
  let reveals=false,step=0,active=-1,notes=false,editing=false,dirty=false,editorIndex=0,zoom=1,selectedImage=null,selectedLayer=null,selectionOverlay=null;
  let thumbTimer,historyTimer,selectedChart=null;const pendingThumbs=new Set();
  const undoStack=[],redoStack=[],assets=new Map(),assetIds=new Map();
  let checkpoint=null,savedId=0,nextId=1,nextAsset=1,restoring=false;
  const MAX_HISTORY=30,EXTRA_IMAGE_BYTES=48*1024*1024;
  const canvasTools=document.createElement("div");canvasTools.id="canvas-tools";canvasTools.hidden=true;canvasTools.setAttribute("role","toolbar");canvasTools.setAttribute("aria-label","Canvas tools");
  canvasTools.innerHTML=`<button type="button" id="canvas-add-text" title="Insert a new text box">＋ Text</button><div id="canvas-text-tools" hidden>
    <select id="canvas-font" aria-label="Text font" title="Theme font"><option value="display">Heading</option><option value="body">Body</option><option value="meta">Caption</option></select>
    <div class="canvas-size-control"><input id="canvas-font-size" aria-label="Font size" title="Font size (pixels)" type="number" min="22" max="220" step="1"><span>px</span></div>
    <button type="button" id="canvas-bold" aria-label="Bold" title="Bold" aria-pressed="false"><b>B</b></button>
    <select id="canvas-align" aria-label="Text alignment" title="Text alignment"><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></select>
    <input id="canvas-text-color" type="color" aria-label="Text colour" title="Text colour">
  </div><div id="canvas-layer-tools" hidden><button type="button" id="canvas-duplicate" title="Duplicate selected box">Duplicate</button><button type="button" id="canvas-delete" title="Delete selected box">Delete</button></div>`;
  document.querySelector(".editor-shell").append(canvasTools);
  const canvasToolStyles=document.createElement("style");canvasToolStyles.id="canvas-tool-styles";canvasToolStyles.textContent=`
    #canvas-tools{display:none}
    .editing #canvas-tools:not([hidden]){position:fixed;z-index:104;top:var(--editor-top);left:var(--editor-left);right:var(--editor-right);height:52px;display:flex;gap:8px;align-items:center;overflow:auto;scrollbar-width:thin;padding:7px 12px;background:white;border-bottom:1px solid var(--editor-line);box-shadow:0 3px 8px #252a3b0c}
    #canvas-tools button,#canvas-tools select,#canvas-tools input{font:inherit;flex:none;min-width:0;height:34px;border:1px solid #dedfe5;background:white;border-radius:6px;padding:5px 9px;white-space:nowrap}
    #canvas-tools button[aria-pressed=true]{background:#e6e2ff;color:#3325c5;border-color:#c8c0ff}
    #canvas-tools #canvas-add-text{font-weight:650;color:#4938ed}
    #canvas-tools #canvas-text-tools,#canvas-tools #canvas-layer-tools{display:flex;align-items:center;gap:6px;flex:none;border-left:1px solid var(--editor-line);padding-left:8px}
    #canvas-tools [hidden]{display:none!important}
    #canvas-tools .canvas-size-control{position:relative;flex:none}
    #canvas-tools #canvas-font-size{width:76px;padding-right:22px}
    #canvas-tools .canvas-size-control span{position:absolute;right:6px;top:8px;pointer-events:none;font-size:11px;color:#656875}
    #canvas-tools input[type=color]{width:34px;padding:3px;cursor:pointer}
    #canvas-tools input[type=number]::-webkit-inner-spin-button{appearance:none}
    body.editing.canvas-tools-active #deck-pages{top:calc(var(--editor-top) + 52px)}
    @media(max-width:720px){.editing #canvas-tools:not([hidden]){top:calc(var(--editor-top) + 135px)}body.editing.canvas-tools-active #deck-pages{top:calc(var(--editor-top) + 135px + 52px)}}
  `;document.head.append(canvasToolStyles);
  function textColor(value){return value?.startsWith("@")?"var(--design-"+value.slice(1)+")":value??"var(--ink)";}
  function applyTextAppearance(element,data){
    Object.assign(element.style,{fontFamily:"var(--"+(data.font??"body")+"-font,Arial),var(--symbols-font,Arial),var(--emoji-font),sans-serif",fontSize:data.fontSize+"px",color:textColor(data.color),fontWeight:String(data.weight??400),textAlign:data.align??"left",justifyContent:{top:"flex-start",center:"center",bottom:"flex-end"}[data.valign??"top"],lineHeight:String(data.leading??1.15),letterSpacing:(data.tracking??0)+"px"});
  }
  function syncCanvasTools(){
    const slide=sourcePlan.slides[editorIndex],canvas=editing&&slide?.layout==="canvas",text=canvas&&selectedLayer?.data.type==="text";
    canvasTools.hidden=!canvas;const was=document.body.classList.contains("canvas-tools-active");document.body.classList.toggle("canvas-tools-active",canvas);
    $("canvas-text-tools").hidden=!text;$("canvas-layer-tools").hidden=!canvas||!selectedLayer;
    $("canvas-add-text").disabled=!canvas||slide.elements.length>=36;
    $("canvas-duplicate").disabled=!selectedLayer||slide.elements?.length>=36;$("canvas-delete").disabled=!selectedLayer||slide.elements?.length<=1;
    if(text){
      const d=selectedLayer.data;$("canvas-font").value=d.font??"body";$("canvas-font-size").value=d.fontSize;$("canvas-bold").setAttribute("aria-pressed",String((d.weight??400)>=700));$("canvas-align").value=d.align??"left";
      const rgb=getComputedStyle(selectedLayer.element).color.match(/\d+/g);
      if(rgb?.length>=3)$("canvas-text-color").value="#"+rgb.slice(0,3).map(v=>Number(v).toString(16).padStart(2,"0")).join("");
    }
    if(was!==canvas&&editing)size();
  }
  function changeTextAppearance(next){
    if(!editing||selectedLayer?.data.type!=="text")return;
    if(historyTimer)record();Object.assign(selectedLayer.data,next);applyTextAppearance(selectedLayer.element,selectedLayer.data);syncCanvasTools();checkSelection();record();
  }
  $("canvas-add-text").addEventListener("click",()=>{
    if(!editing)return;addLayer("text");const field=selectedLayer?.element.querySelector("[data-field]");if(!field)return;
    field.focus();const range=document.createRange();range.selectNodeContents(field);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
  });
  $("canvas-duplicate").addEventListener("click",duplicateLayer);$("canvas-delete").addEventListener("click",deleteLayer);
  $("canvas-font").addEventListener("change",e=>changeTextAppearance({font:e.target.value}));
  $("canvas-font-size").addEventListener("change",e=>{if(selectedLayer?.data.type==="text")updateLayer("fontSize",Number(e.target.value));syncCanvasTools();});
  $("canvas-bold").addEventListener("click",()=>{if(selectedLayer?.data.type==="text")changeTextAppearance({weight:(selectedLayer.data.weight??400)>=700?400:700});});
  $("canvas-align").addEventListener("change",e=>changeTextAppearance({align:e.target.value}));
  $("canvas-text-color").addEventListener("change",e=>changeTextAppearance({color:e.target.value}));

  function assetKey(src){
    if(assetIds.has(src))return assetIds.get(src);
    const id=String(nextAsset++);assets.set(id,src);assetIds.set(src,id);return id;
  }
  function capture(){
    const keys=new Set(),clone=deck.cloneNode(true);
    removeEditingMarks(clone,true);
    for(const page of clone.querySelectorAll(".editor-active"))page.classList.remove("editor-active");
    for(const [i,page] of [...clone.querySelectorAll(".page")].entries())for(const el of page.querySelectorAll("[data-field]")){
      // Normalize temporary contenteditable markup (including multiline
      // browser-generated div/br nodes) to its semantic string in the plan.
      if(el.getAttribute("aria-invalid")==="true"){el.textContent="";continue;}
      el.removeAttribute("aria-invalid");const value=fieldPath(sourcePlan.slides[i],el.dataset.field);if(typeof value==="string")el.textContent=value;
    }
    for(const media of clone.querySelectorAll("img[src],video[src]")){
      const src=media.getAttribute("src");if(!/^data:(image|video)\//.test(src))continue;
      const id=assetKey(src);keys.add(id);media.removeAttribute("src");media.dataset.historyAsset=id;
      const poster=media.getAttribute("poster");if(poster?.startsWith("data:image/")){const posterId=assetKey(poster);keys.add(posterId);media.removeAttribute("poster");media.dataset.historyPoster=posterId;}
    }
    const plan=JSON.stringify({slides:sourcePlan.slides,soundtracks:sourcePlan.soundtracks},(key,value)=>{
      if(key==="data"&&typeof value==="string"&&/^data:(image|video|audio)\//.test(value)){const id=assetKey(value);keys.add(id);return {historyImage:id};}
      return value;
    });
    return {id:nextId++,plan,brand:JSON.stringify(sourcePlan.brand??null),html:clone.innerHTML,keys,index:editorIndex};
  }
  function pruneHistory(){
    while(undoStack.length+redoStack.length>MAX_HISTORY){(undoStack.length?undoStack:redoStack).shift();}
    const currentKeys=checkpoint?.keys??new Set();
    const referenced=()=>new Set([checkpoint,...undoStack,...redoStack].filter(Boolean).flatMap(x=>[...x.keys]));
    let keys=referenced();
    const extraBytes=()=>[...keys].reduce((total,k)=>total+(currentKeys.has(k)?0:(assets.get(k)?.length??0)),0);
    while(extraBytes()>EXTRA_IMAGE_BYTES&&undoStack.length+redoStack.length>1){
      (undoStack.length?undoStack:redoStack).shift();keys=referenced();
    }
    for(const [key,value] of assets)if(!keys.has(key)){assets.delete(key);assetIds.delete(value);}
  }
  function updateHistoryUI(){
    $("undo-edit").disabled=!undoStack.length&&!historyTimer;
    $("redo-edit").disabled=!redoStack.length;
    $("editor-save-state").textContent=dirty?"Unsaved changes":"Local deck";
  }
  function record(){
    if(restoring)return;clearTimeout(historyTimer);historyTimer=null;
    const next=capture();
    if(checkpoint&&checkpoint.plan===next.plan&&checkpoint.brand===next.brand&&checkpoint.html===next.html){dirty=checkpoint.id!==savedId;updateHistoryUI();return;}
    if(checkpoint)undoStack.push(checkpoint);checkpoint=next;redoStack.length=0;dirty=checkpoint.id!==savedId;pruneHistory();updateHistoryUI();
  }
  function queueRecord(){clearTimeout(historyTimer);historyTimer=setTimeout(record,350);dirty=true;updateHistoryUI();}
  function restore(state){
    restoring=true;clearTimeout(thumbTimer);clearTimeout(historyTimer);historyTimer=null;
    document.activeElement?.blur();clearSelection();
    const restored=JSON.parse(state.plan,(key,value)=>key==="data"&&value?.historyImage?assets.get(value.historyImage):value);sourcePlan.slides=restored.slides;if(restored.soundtracks)sourcePlan.soundtracks=restored.soundtracks;else delete sourcePlan.soundtracks;rebuildSoundtracks();renderSoundtrackEditor();
    const brand=JSON.parse(state.brand);if(brand)sourcePlan.brand=brand;else delete sourcePlan.brand;applyBrand();renderBrandControls();
    // Snapshot strings originate exclusively from this editor's own DOM and
    // escaped, validated rendering; image payloads use bounded internal refs.
    deck.innerHTML=state.html;
    for(const media of deck.querySelectorAll("[data-history-asset]")){
      media.src=assets.get(media.dataset.historyAsset);delete media.dataset.historyAsset;
      if(media.dataset.historyPoster){media.poster=assets.get(media.dataset.historyPoster);delete media.dataset.historyPoster;}
    }
    pages=[...deck.querySelectorAll(".page")];bindPages();renumberSlides();checkpoint=state;dirty=checkpoint.id!==savedId;
    buildThumbs();goTo(Math.min(state.index,pages.length-1));restoring=false;updateHistoryUI();
  }
  function undo(){
    document.activeElement?.blur();record();if(!undoStack.length)return;
    redoStack.push(checkpoint);restore(undoStack.pop());pruneHistory();setStatus("Undid last edit.");
  }
  function redo(){
    document.activeElement?.blur();if(historyTimer)record();if(!redoStack.length)return;
    undoStack.push(checkpoint);restore(redoStack.pop());pruneHistory();setStatus("Redid last edit.");
  }
  function markSaved(){record();savedId=checkpoint.id;dirty=false;updateHistoryUI();}
  $("undo-edit").addEventListener("click",undo);$("redo-edit").addEventListener("click",redo);

  const brandRoles=["bg","paper","ink","primary","secondary","accent"];
  function applyBrand(){
    if(!sourcePlan.brand?.colors||typeof resolvePalette!=="function")return;
    const roles=resolvePalette(sourcePlan.brand.colors),style=document.body.style;
    for(const [role,value] of Object.entries(roles))style.setProperty("--design-"+role,value);
    for(const [name,role] of Object.entries({bg:"bg",ink:"ink",muted:"muted",accent:"accent-text",panel:"panel",line:"line",cover:"cover","cover-ink":"on-cover","cover-accent":"on-cover","cover-muted":"on-cover"}))style.setProperty("--"+name,roles[role]);
  }
  function renderBrandControls(){
    const panel=$("brand-controls"),container=$("brand-swatches");
    panel.hidden=!sourcePlan.brand?.colors||typeof resolvePalette!=="function";container.replaceChildren();if(panel.hidden)return;
    $("brand-world").textContent=(sourcePlan.designWorld??"Custom").replaceAll("-"," ");
    const roles=resolvePalette(sourcePlan.brand.colors);
    for(const role of brandRoles){
      const label=document.createElement("label");label.className="brand-swatch";label.textContent=role;
      const input=document.createElement("input");input.type="color";input.value=roles[role].toLowerCase();input.setAttribute("aria-label","Brand "+role+" colour");
      input.addEventListener("change",()=>{
        if(!/^#[0-9a-f]{6}$/i.test(input.value))return;
        sourcePlan.brand.colors[role]=input.value;
        applyBrand();renderBrandControls();buildThumbs();goTo(editorIndex);
        record();setStatus("Brand colours updated across linked layers.");
      });
      label.append(input);container.append(label);
    }
  }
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
  function setStatus(message,changed=false){status.textContent=message;if(changed)dirty=true;updateHistoryUI();}
  function removeEditingMarks(root,preserveInvalid=false){
    for(const el of root.querySelectorAll(".selection-overlay"))el.remove();
    for(const el of root.querySelectorAll(".selected-layer,.selected-image,.reveal-pending,.video-started"))el.classList.remove("selected-layer","selected-image","reveal-pending","video-started");
    for(const el of root.querySelectorAll("[data-field]")){el.removeAttribute("contenteditable");if(!preserveInvalid)el.removeAttribute("aria-invalid");}
  }
  function makeThumbnail(index){
    const original=pages[index]?.querySelector(".slide"),button=thumbnails.children[index];
    if(!button||!original)return;
    button.setAttribute("aria-label",`Slide ${index+1}: ${sourcePlan.slides[index].title}`);
    const frame=button.querySelector(".thumb-frame"),clone=original.cloneNode(true);
    removeEditingMarks(clone);
    for(const media of clone.querySelectorAll("video,.video-play"))media.remove();
    for(const el of clone.querySelectorAll("[data-field],[data-edit-image],[data-layer],[data-reveal]")){
      el.removeAttribute("data-field");el.removeAttribute("data-edit-image");el.removeAttribute("data-layer");el.removeAttribute("data-reveal");
    }
    clone.classList.remove("slide");clone.classList.add("slide","thumbnail-slide");clone.setAttribute("aria-hidden","true");clone.style.zoom=frame.clientWidth/width;frame.replaceChildren(clone);
  }
  function buildThumbs(){
    clearTimeout(thumbTimer);pendingThumbs.clear();thumbnails.replaceChildren();
    for(const [i,slide] of sourcePlan.slides.entries()){
      const b=document.createElement("button");b.className="slide-thumb";b.type="button";b.setAttribute("aria-label",`Slide ${i+1}: ${slide.title}`);
      const num=document.createElement("span");num.className="thumb-no";num.textContent=String(i+1);
      const frame=document.createElement("div");frame.className="thumb-frame";frame.setAttribute("aria-hidden","true");b.append(num,frame);
      b.draggable=true;b.addEventListener("dragstart",event=>{event.dataTransfer.setData("text/launchclip-slide",String(i));event.dataTransfer.effectAllowed="move";});
      b.addEventListener("dragover",event=>{if(event.dataTransfer.types.includes("text/launchclip-slide")){event.preventDefault();b.classList.add("drag-target");}});
      b.addEventListener("dragleave",()=>b.classList.remove("drag-target"));
      b.addEventListener("drop",event=>{if(!event.dataTransfer.types.includes("text/launchclip-slide"))return;event.preventDefault();b.classList.remove("drag-target");const from=Number(event.dataTransfer.getData("text/launchclip-slide"));moveSlide(from,i);});
      b.addEventListener("click",()=>goTo(i));thumbnails.append(b);makeThumbnail(i);
    }
  }
  function refreshThumb(index=editorIndex){if(!editing)return;pendingThumbs.add(index);clearTimeout(thumbTimer);thumbTimer=setTimeout(()=>{if(editing)for(const i of pendingThumbs)makeThumbnail(i);pendingThumbs.clear();},70);}
  function clearSelection(){
    selectedLayer?.element.classList.remove("selected-layer");selectedImage?.figure.classList.remove("selected-image");
    selectionOverlay?.remove();selectionOverlay=null;selectedLayer=null;selectedImage=null;
    layerControls.classList.remove("visible");imageControls.classList.remove("visible");selectedChart=null;$("chart-controls").hidden=true;$("table-controls").hidden=true;$("shape-controls").hidden=true;$("connector-controls").hidden=true;$("video-controls").hidden=true;$("text-controls").hidden=true;$("inspector-empty").hidden=false;$("inspector-title").textContent="Properties";
    preview.replaceChildren();refreshLayers();
  }
  function goTo(index,remember=true){
    if(!editing){pages[index].scrollIntoView({behavior:"instant"});update();return;}
    document.activeElement?.blur();clearSelection();editorIndex=Math.max(0,Math.min(pages.length-1,index));
    if(remember&&!restoring&&checkpoint)checkpoint.index=editorIndex;
    for(const [i,page] of pages.entries())page.classList.toggle("editor-active",i===editorIndex);
    for(const [i,thumb] of [...thumbnails.children].entries())thumb.setAttribute("aria-current",String(i===editorIndex));
    $("editor-slide-count").textContent=`${editorIndex+1} of ${pages.length}`;
    $("prev-edit").disabled=editorIndex===0;$("next-edit").disabled=editorIndex===pages.length-1;
    size();deck.scrollTop=0;deck.scrollLeft=0;
    thumbnails.children[editorIndex]?.scrollIntoView({block:"nearest",inline:"nearest"});
    refreshLayers();updateSlideActions();setStatus("Select text, an image or a layer to edit.");
  }
  function toggleEdit(){
    for(const video of deck.querySelectorAll("video"))video.pause();
    stopSoundtrack();
    const i=current();if(editing){document.activeElement?.blur();record();}editing=!editing;document.body.classList.toggle("editing",editing);
    for(const el of fields())el.contentEditable=editing?"plaintext-only":"false";
    if(editing){
      notes=false;reveals=false;note.classList.remove("visible");for(const el of deck.querySelectorAll(".reveal-pending"))el.classList.remove("reveal-pending");
      editorIndex=i;zoom=1;buildThumbs();renderBrandControls();goTo(i);
    }else{
      clearSelection();clearTimeout(thumbTimer);thumbnails.replaceChildren();for(const page of pages)page.classList.remove("editor-active");size();pages[i].scrollIntoView();update();
    }
  }
  function fieldPath(slide,path){return path.split(".").reduce((obj,key)=>obj?.[key],slide);}
  function setField(el){
    const page=el.closest(".page"),index=pages.indexOf(page),keys=el.dataset.field.split(".");
    let obj=sourcePlan.slides[index];for(const key of keys.slice(0,-1))obj=obj[key];
    const value=el.innerText.trim();el.setAttribute("aria-invalid",String(!value));
    if(!value){setStatus("Text cannot be empty. Restore it before saving.",true);queueRecord();return;}
    obj[keys.at(-1)]=value;
    if(el.closest(".layer-text"))updateLayerName(Number(el.closest(".layer-text").dataset.layer));
    if(selectedChart&&el.closest(".canvas-chart,.bars,.block-chart")===selectedChart.chart){const rows=$("chart-values").querySelectorAll(".chart-value-row"),index=Number(keys.at(-2));if(rows[index]){rows[index].querySelector("span").textContent=value;const highlight=rows[index].querySelector("select");if(highlight)highlight.setAttribute("aria-label","Highlight "+value);rows[index].querySelector("input").setAttribute("aria-label","Value for "+value);rows[index].querySelector("button").setAttribute("aria-label","Remove "+value);}}
    if(selectedLayer?.data.type==="table"&&keys.at(-3)==="rows"&&keys.at(-1)==="0"){const label=$("table-rows").querySelectorAll(".table-row-choice span")[Number(keys.at(-2))];if(label)label.textContent=value;}
    const overflow=overflowCheck([page.querySelector(".slide")]).length;
    setStatus(overflow?"Text overflows. Shorten it or save the source for re-layout.":"Text updated.",true);refreshThumb(index);queueRecord();
  }
  function bindFields(){for(const el of fields()){
    if(el._launchclipBound)continue;el._launchclipBound=true;el.contentEditable=editing?"plaintext-only":"false";el.addEventListener("input",()=>setField(el));
    el.addEventListener("blur",()=>{if(el.getAttribute("aria-invalid")!=="true")el.textContent=el.innerText.trim();if(historyTimer)record();});
    el.addEventListener("focus",()=>{if(!editing)return;const layer=el.closest(".canvas-layer");if(layer)selectLayer(layer);else{clearSelection();const chart=el.closest(".bars,.block-chart");if(chart){inspectChart(chart);return;}$("inspector-title").textContent="Text";$("inspector-empty").hidden=true;$("text-controls").hidden=false;}});
  }}
  function bindPages(){bindFields();bindLayers();bindImages();}
  function renumberSlides(){
    for(const [i,page] of pages.entries()){
      const slide=page.querySelector(".slide"),data=sourcePlan.slides[i];
      slide.setAttribute("aria-label",data.layout==="canvas"?`Slide ${i+1}: ${data.title}`:`Slide ${i+1}`);
      const footer=slide.querySelector(":scope > footer > span:last-child");
      if(footer)footer.textContent=`${String(i+1).padStart(2,"0")} / ${String(pages.length).padStart(2,"0")}`;
    }
  }
  function updateSlideActions(){
    $("add-slide").disabled=$("duplicate-slide").disabled=$("ai-add-slide").disabled=pages.length>=40;
    $("delete-slide").disabled=pages.length<=1;
    $("move-slide-up").disabled=editorIndex===0;$("move-slide-down").disabled=editorIndex===pages.length-1;
  }
  function createLayer(data,index,imageNode){
    const layer=document.createElement("div");layer.className="canvas-layer layer-"+data.type;layer.dataset.layer=String(index);
    const b=layer.style;Object.assign(b,{left:data.x+"px",top:data.y+"px",width:data.w+"px",height:data.h+"px",opacity:String(data.opacity??1)});
    if(data.type==="connector"){layer.innerHTML=connectorArtwork(data);return layer;}
    if(data.type==="shape"){b.background=data.fill;b.borderRadius=(data.radius??0)+"px";return layer;}
    if(data.type==="text"){
      applyTextAppearance(layer,data);
      const text=document.createElement("div");text.className="canvas-text";
      const field=document.createElement("span");field.dataset.field=`elements.${index}.text`;field.textContent=data.text;text.append(field);layer.append(text);return layer;
    }
    if(data.type==="video"){b.borderRadius=(data.radius??0)+"px";layer.append(makeVideoFigure(data.video,index));return layer;}
    if(data.type==="image"){
      b.borderRadius=(data.radius??0)+"px";const figure=document.createElement("figure");figure.className="canvas-image "+(data.image.fit??"contain");figure.dataset.editImage=`elements.${index}.image`;
      imageNode.alt=data.image.alt;figure.append(imageNode);layer.append(figure);return layer;
    }
    b.fontSize=(data.fontSize??34)+"px";b.setProperty("--chart-accent",data.color??"var(--accent)");b.color=data.ink??"var(--ink)";
    const chart=document.createElement("div");chart.className="canvas-chart";
    for(const [j,bar] of data.bars.entries()){
      const row=document.createElement("div");row.className="canvas-chart-row";
      const label=document.createElement("span"),field=document.createElement("span");field.dataset.field=`elements.${index}.bars.${j}.label`;field.textContent=bar.label;label.append(field);
      const track=document.createElement("div");track.className="canvas-track";track.append(document.createElement("div"));
      row.append(label,track,document.createElement("strong"));chart.append(row);
    }
    layer.append(chart);drawChart(chart,data);return layer;
  }
  function finalizeStructure(index,message){
    clearTimeout(thumbTimer);pages=[...deck.querySelectorAll(".page")];bindPages();renumberSlides();
    buildThumbs();goTo(index,false);rebuildSoundtracks();renderSoundtrackEditor();record();setStatus(message);
  }
  function prepareMutation(){document.activeElement?.blur();if(historyTimer)record();clearSelection();}
  function addSlide(){
    if(pages.length>=40)return;prepareMutation();const i=editorIndex+1;
    const data={layout:"canvas",title:"New slide",elements:[{type:"text",x:100,y:100,w:1720,h:180,text:"New slide",fontSize:80,font:"body"}]};
    const page=document.createElement("div"),slide=document.createElement("section"),surface=document.createElement("div");
    page.className="page";slide.className="slide canvas";slide.dataset.notes="";surface.className="canvas-surface";surface.style.background="var(--bg)";surface.append(createLayer(data.elements[0],0));slide.append(surface);page.append(slide);
    remapTracks(n=>n>i?n+1:n);sourcePlan.slides.splice(i,0,data);deck.insertBefore(page,pages[i]??null);finalizeStructure(i,"Added a blank canvas slide.");
  }
  function duplicateSlide(){
    if(pages.length>=40)return;prepareMutation();const i=editorIndex+1,data=structuredClone(sourcePlan.slides[editorIndex]),page=pages[editorIndex].cloneNode(true);
    removeEditingMarks(page,true);page.classList.remove("editor-active");
    remapTracks(n=>n>i?n+1:n,{from:i,to:i+1});sourcePlan.slides.splice(i,0,data);deck.insertBefore(page,pages[i]??null);finalizeStructure(i,"Duplicated slide.");
  }
  function deleteSlide(){
    if(pages.length<=1)return;prepareMutation();const i=editorIndex;
    remapTracks(n=>n===i+1?null:n>i+1?n-1:n);sourcePlan.slides.splice(i,1);pages[i].remove();finalizeStructure(Math.min(i,sourcePlan.slides.length-1),"Deleted slide. Undo restores it.");
  }
  function moveSlide(from,to){
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||from>=pages.length||to<0||to>=pages.length||from===to)return;
    prepareMutation();remapTracks(n=>n===from+1?to+1:from<to&&n>from+1&&n<=to+1?n-1:from>to&&n>=to+1&&n<from+1?n+1:n);const page=pages[from];const [data]=sourcePlan.slides.splice(from,1);sourcePlan.slides.splice(to,0,data);
    page.remove();deck.insertBefore(page,[...deck.querySelectorAll(".page")][to]??null);finalizeStructure(to,"Slide reordered.");
  }
  $("add-slide").addEventListener("click",addSlide);$("duplicate-slide").addEventListener("click",duplicateSlide);$("delete-slide").addEventListener("click",deleteSlide);
  $("move-slide-up").addEventListener("click",()=>moveSlide(editorIndex,editorIndex-1));$("move-slide-down").addEventListener("click",()=>moveSlide(editorIndex,editorIndex+1));
  function layerName(element){return element.text??element.image?.alt??element.video?.alt??element.shape??(element.type==="connector"?(element.label?.text??"Connector"):element.type==="chart"?"Bar chart":"Table");}
  function updateLayerName(index){
    const button=$("layer-list").querySelector(`[data-layer-index="${index}"]`),data=sourcePlan.slides[editorIndex].elements?.[index];
    if(button&&data){const name=layerName(data);button.querySelector("span").textContent=name;button.title=name;}
  }
  function refreshLayers(){
    const panel=$("layer-list-panel"),list=$("layer-list");
    const data=sourcePlan.slides[editorIndex];panel.hidden=!editing||data?.layout!=="canvas";list.replaceChildren();syncCanvasTools();
    if(panel.hidden)return;
    for(let i=data.elements.length-1;i>=0;i--){
      const element=data.elements[i],button=document.createElement("button"),type=document.createElement("small"),name=document.createElement("span");
      button.type="button";button.className="layer-row";button.setAttribute("aria-current",String(selectedLayer?.i===i));button.setAttribute("aria-label",`Select layer ${i+1}: ${element.type}`);type.textContent=element.type;
      name.textContent=layerName(element);button.dataset.layerIndex=String(i);
      button.title=name.textContent;button.append(type,name);button.addEventListener("click",()=>selectLayer(pages[editorIndex].querySelector(`[data-layer="${i}"]`)));list.append(button);
    }
    const current=selectedLayer?.i,len=data.elements.length;$("layer-forward").disabled=current==null||current>=len-1;$("layer-backward").disabled=current==null||current<=0;
    $("duplicate-layer").disabled=current==null||len>=36;$("delete-layer").disabled=current==null||len<=1;$("add-layer").disabled=len>=36;
  }
  function reindexLayers(){
    const surface=pages[editorIndex].querySelector(".canvas-surface");
    for(const [i,layer] of [...surface.children].entries()){
      layer.dataset.layer=String(i);
      for(const field of layer.querySelectorAll("[data-field]"))field.dataset.field=field.dataset.field.replace(/^elements\.\d+\./,`elements.${i}.`);
      for(const figure of layer.querySelectorAll("[data-edit-image]"))figure.dataset.editImage=figure.dataset.editImage.replace(/^elements\.\d+\./,`elements.${i}.`);
      for(const figure of layer.querySelectorAll("[data-edit-video]"))figure.dataset.editVideo=figure.dataset.editVideo.replace(/^elements\.\d+\./,`elements.${i}.`);
    }
    bindPages();
  }
  function finishLayers(i,message){
    reindexLayers();if(i!=null){selectLayer(pages[editorIndex].querySelector(`[data-layer="${i}"]`));}
    refreshLayers();refreshThumb();record();setStatus(message);
  }
  function moveLayer(delta){
    if(!selectedLayer)return;const from=selectedLayer.i,to=from+delta,data=sourcePlan.slides[editorIndex],layer=selectedLayer.element;
    if(to<0||to>=data.elements.length)return;prepareMutation();const [value]=data.elements.splice(from,1);data.elements.splice(to,0,value);
    const surface=layer.parentElement;layer.remove();surface.insertBefore(layer,surface.children[to]??null);finishLayers(to,"Layer order updated.");
  }
  function duplicateLayer(){
    if(!selectedLayer)return;const data=sourcePlan.slides[editorIndex],i=selectedLayer.i+1;if(data.elements.length>=36)return;
    const value=structuredClone(selectedLayer.data),layer=selectedLayer.element.cloneNode(true);prepareMutation();removeEditingMarks(layer,true);
    value.x=Math.min(width-value.w,value.x+24);value.y=Math.min(height-value.h,value.y+24);layer.style.left=value.x+"px";layer.style.top=value.y+"px";
    data.elements.splice(i,0,value);const surface=pages[editorIndex].querySelector(".canvas-surface");surface.insertBefore(layer,surface.children[i]??null);finishLayers(i,"Layer duplicated. Reposition to avoid accidental overlaps.");
  }
  function deleteLayer(){
    if(!selectedLayer)return;const data=sourcePlan.slides[editorIndex],i=selectedLayer.i,layer=selectedLayer.element;
    if(data.elements.length<=1)return;prepareMutation();data.elements.splice(i,1);layer.remove();finishLayers(null,"Layer deleted. Undo restores it.");
  }
  function addLayer(type){
    const slide=sourcePlan.slides[editorIndex];if(!["text","shape","chart","connector"].includes(type)||slide.layout!=="canvas"||slide.elements.length>=36)return;
    prepareMutation();const i=slide.elements.length;
    const data=type==="text"?{type,x:120,y:280,w:1000,h:150,text:"New text",fontSize:52,font:"body"}:type==="shape"?{type,x:120,y:280,w:400,h:240,shape:"rect",fill:"#dce2f3",radius:16}:type==="connector"?{type,x:120,y:280,w:600,h:180,points:[{x:5,y:50},{x:95,y:50}],arrow:"end",color:"@ink",strokeWidth:5}:{type,x:120,y:280,w:1200,h:400,bars:[{label:"Category A",value:0},{label:"Category B",value:0}],fontSize:34};
    slide.elements.push(data);pages[editorIndex].querySelector(".canvas-surface").append(createLayer(data,i));finishLayers(i,"Added "+type+" layer. Edit its content and position.");
  }
  $("layer-forward").addEventListener("click",()=>moveLayer(1));$("layer-backward").addEventListener("click",()=>moveLayer(-1));$("delete-layer").addEventListener("click",deleteLayer);$("duplicate-layer").addEventListener("click",duplicateLayer);
  $("add-layer").addEventListener("change",event=>{const value=event.target.value;event.target.value="";if(value==="image"){$("new-image-file").value="";$("new-image-file").click();}else if(value==="video"){$("new-video-file").value="";$("new-video-file").click();}else addLayer(value);});
  $("new-image-file").addEventListener("change",async event=>{
    const file=event.target.files[0];if(!file)return;const targetPage=pages[editorIndex];
    try{
      const {data,img}=await readRaster(file);if(pages[editorIndex]!==targetPage||!targetPage.isConnected)return;
      const slide=sourcePlan.slides[editorIndex];if(slide.layout!=="canvas"||slide.elements.length>=36)return;
      prepareMutation();const i=slide.elements.length,ratio=img.naturalWidth/img.naturalHeight,iw=Math.min(900,Math.round(500*ratio)),ih=Math.min(500,Math.round(900/ratio));
      const value={type:"image",x:120,y:280,w:Math.max(1,iw),h:Math.max(1,ih),image:{data,alt:file.name||"Imported image",fit:"contain"}};
      slide.elements.push(value);targetPage.querySelector(".canvas-surface").append(createLayer(value,i,img));finishLayers(i,"Added image layer. Reposition or crop it as needed.");
    }catch{setStatus("Choose a valid PNG, JPEG, WebP or GIF under 12 MB.");}
  });
  function palettePaint(role){return "var(--design-"+role.slice(1)+")";}
  function drawChart(chart,data){
    const canvas=chart.matches(".canvas-chart"),max=canvas&&data.axisMax!==undefined?data.axisMax:Math.max(1,...data.bars.map(bar=>bar.value));
    const rows=canvas?chart.querySelectorAll(":scope > .canvas-chart-row"):chart.children;
    for(const [i,row] of [...rows].entries()){
      const bar=data.bars[i];if(!bar)continue;
      const fill=row.querySelector(".canvas-track > div,.track > div");
      fill.style.width=bar.value/max*100+"%";
      if(canvas){
        fill.style.background=bar.highlight?palettePaint(bar.highlight):"";
        fill.parentElement.querySelector(".canvas-target")?.remove();
        if(data.target){const marker=document.createElement("i");marker.className="canvas-target";marker.style.left=data.target.value/max*100+"%";marker.setAttribute("aria-hidden","true");fill.parentElement.append(marker);}
      }
      row.querySelector("strong").textContent=String(bar.value)+(data.unit?" "+data.unit:"");
    }
    if(canvas){
      chart.querySelector(".canvas-chart-axis")?.remove();
      if(data.axisMax!==undefined){
        const axis=document.createElement("div"),legend=document.createElement("span"),endpoints=document.createElement("div"),lo=document.createElement("span"),hi=document.createElement("span"),unit=data.unit?" "+data.unit:"";
        axis.className="canvas-chart-axis";endpoints.className="axis-endpoints";
        if(data.target){legend.className="canvas-target-legend";const key=document.createElement("i");key.className="target-key";key.setAttribute("aria-hidden","true");legend.append(key,document.createTextNode(" "+data.target.label+": "+data.target.value+unit));}
        else legend.textContent="Scale";
        lo.textContent="0"+unit;hi.textContent=String(data.axisMax)+unit;endpoints.append(lo,hi);axis.append(legend,endpoints,document.createElement("span"));chart.append(axis);
      }
    }
  }
  function syncChartScale(data,canvas){
    $("canvas-chart-controls").hidden=!canvas;
    if(!canvas)return;
    $("chart-axis-max").value=data.axisMax??"";
    $("chart-target-value").disabled=data.axisMax===undefined;$("chart-target-value").value=data.target?.value??"";
    $("chart-target-value").max=data.axisMax??"";
    $("chart-target-label").disabled=!data.target;$("chart-target-label").value=data.target?.label??"";
  }
  function chartChange(message){if(!selectedChart)return;const {chart,data,index}=selectedChart;drawChart(chart,data);syncChartScale(data,chart.matches(".canvas-chart"));setStatus(overflowCheck([pages[index].querySelector(".slide")]).length?"Chart overflows. Enlarge its layer.":message,true);refreshThumb(index);record();}
  function inspectChart(chart,provided){
    if(!chart)return;
    const index=pages.indexOf(chart.closest(".page"));
    const data=provided??(chart.matches(".bars")?sourcePlan.slides[index]:sourcePlan.slides[index].blocks?.[Number(chart.querySelector("[data-field]")?.dataset.field.split(".")[1])]);
    if(!Array.isArray(data?.bars))return;
    selectedChart={chart,data,index};setStatus("Edit values to update chart bars.");$("inspector-empty").hidden=true;$("inspector-title").textContent="Chart";$("chart-controls").hidden=false;
    const canvas=chart.matches(".canvas-chart");syncChartScale(data,canvas);const rows=$("chart-values");rows.replaceChildren();$("chart-unit").value=data.unit??"";$("chart-add-bar").disabled=data.bars.length>=(chart.matches(".canvas-chart")?8:6);
    for(const [i,bar] of data.bars.entries()){
      const row=document.createElement("div"),label=document.createElement("span"),input=document.createElement("input");
      row.className="chart-value-row";label.textContent=bar.label;label.title=bar.label;input.type="number";input.min="0";if(canvas&&data.axisMax!==undefined)input.max=String(data.axisMax);input.step="any";input.value=String(bar.value);input.setAttribute("aria-label",`Value for ${bar.label}`);
      input.addEventListener("change",()=>{if(selectedChart?.data!==data)return;const value=input.valueAsNumber;if(!Number.isFinite(value)||value<0||canvas&&data.axisMax!==undefined&&value>data.axisMax){input.value=String(bar.value);setStatus(canvas&&data.axisMax!==undefined?"Enter a value from 0 to "+data.axisMax+".":"Enter a nonnegative number.");return;}bar.value=value;drawChart(chart,data);setStatus("Chart data updated.",true);refreshThumb(index);record();});
      const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.title="Remove category";remove.setAttribute("aria-label","Remove "+bar.label);remove.disabled=data.bars.length<=2;
      remove.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();changeChartCategories(i);});
      row.append(label,input,remove);
      if(canvas){const field=document.createElement("label"),select=document.createElement("select");field.className="chart-highlight";field.append(document.createTextNode("Bar emphasis"),select);select.setAttribute("aria-label","Highlight "+bar.label);
        for(const [value,name] of [["","Default"],["@accent","Accent"],["@primary","Primary"],["@secondary","Secondary"]]){const option=document.createElement("option");option.value=value;option.textContent=name;select.append(option);}select.value=bar.highlight??"";
        select.addEventListener("change",()=>{if(selectedChart?.data!==data)return;if(select.value)bar.highlight=select.value;else delete bar.highlight;chartChange("Bar emphasis updated.");});row.append(field);}
      rows.append(row);
    }
  }
  function changeChartCategories(removeIndex=null){
    if(!selectedChart)return;const {chart,data,index}=selectedChart,max=chart.matches(".canvas-chart")?8:6;
    if(removeIndex==null&&data.bars.length>=max||removeIndex!=null&&data.bars.length<=2)return;
    document.activeElement?.blur();if(historyTimer)record();
    const prefix=chart.querySelector("[data-field]").dataset.field.replace(/\.\d+\.label$/,""),canvas=chart.matches(".canvas-chart"),preset=chart.matches(".bars");
    if(removeIndex==null)data.bars.push({label:"New category",value:0});else data.bars.splice(removeIndex,1);
    chart.replaceChildren();
    for(const [i,bar] of data.bars.entries()){
      const row=document.createElement("div"),label=document.createElement("span"),field=document.createElement("span"),track=document.createElement("div");
      if(canvas)row.className="canvas-chart-row";else if(preset)row.className="bar";
      field.dataset.field=`${prefix}.${i}.label`;field.textContent=bar.label;label.append(field);track.className=canvas?"canvas-track":"track";track.append(document.createElement("div"));
      row.append(label,track,document.createElement("strong"));chart.append(row);
    }
    bindFields();drawChart(chart,data);inspectChart(chart,data);
    const overflow=overflowCheck([pages[index].querySelector(".slide")]).length;setStatus(overflow?"Chart overflows. Resize or reduce categories.":"Chart categories updated.",true);refreshThumb(index);record();
  }
  $("chart-axis-max").addEventListener("change",event=>{
    if(!selectedChart?.chart.matches(".canvas-chart"))return;const data=selectedChart.data,field=event.target,value=field.valueAsNumber;
    if(!field.value&&!field.validity.badInput&&!data.target){delete data.axisMax;}else if(!Number.isFinite(value)||value<=0||data.bars.some(bar=>bar.value>value)||data.target&&data.target.value>value){field.value=data.axisMax??"";setStatus("Axis maximum must be positive and contain every value and target. Clear target first for automatic scale.");return;}else data.axisMax=value;
    chartChange("Chart scale updated.");inspectChart(selectedChart.chart,data);
  });
  $("chart-target-value").addEventListener("change",event=>{
    if(!selectedChart?.chart.matches(".canvas-chart"))return;const data=selectedChart.data,field=event.target,value=field.valueAsNumber;
    if(!field.value&&!field.validity.badInput){delete data.target;}else if(data.axisMax===undefined||!Number.isFinite(value)||value<0||value>data.axisMax){field.value=data.target?.value??"";setStatus("Target must be within the fixed axis.");return;}else data.target={value,label:data.target?.label??"Target"};
    chartChange("Chart target updated.");
  });
  $("chart-target-label").addEventListener("change",event=>{
    if(!selectedChart?.data.target)return;const data=selectedChart.data,label=event.target.value.trim();if(!label){event.target.value=data.target.label;setStatus("Target label cannot be empty.");return;}data.target.label=label;chartChange("Target label updated.");
  });
  function inspectTable(element,data){
    const panel=$("table-controls"),rows=$("table-rows");panel.hidden=false;rows.replaceChildren();$("table-emphasis-color").value=data.emphasisColor??"@accent";
    for(const [i,row] of data.rows.entries()){
      const label=document.createElement("label"),input=document.createElement("input"),text=document.createElement("span");label.className="table-row-choice";input.type="checkbox";input.checked=data.emphasisRows?.includes(i+1)??false;input.setAttribute("aria-label","Emphasize row "+(i+1));text.textContent=row[0];label.append(input,text);rows.append(label);
      input.addEventListener("change",()=>{if(selectedLayer?.data!==data)return;const selected=new Set(data.emphasisRows??[]);if(input.checked)selected.add(i+1);else selected.delete(i+1);if(selected.size)data.emphasisRows=[...selected].sort((a,b)=>a-b);else delete data.emphasisRows;element.querySelectorAll("tbody tr")[i].classList.toggle("emphasized-row",input.checked);checkSelection();record();});
    }
  }
  $("table-emphasis-color").addEventListener("change",event=>{
    if(selectedLayer?.data.type!=="table")return;const {element,data}=selectedLayer;data.emphasisColor=event.target.value;element.style.setProperty("--table-emphasis",palettePaint(data.emphasisColor));checkSelection();record();
  });
  $("chart-add-bar").addEventListener("click",()=>changeChartCategories());
  $("chart-unit").addEventListener("change",()=>{if(!selectedChart)return;const {chart,data,index}=selectedChart;const unit=$("chart-unit").value.trim();if(unit)data.unit=unit;else delete data.unit;drawChart(chart,data);setStatus("Chart unit updated.",true);refreshThumb(index);record();});
  deck.addEventListener("click",event=>{
    if(!editing||event.target.closest(".canvas-layer"))return;
    const chart=event.target.closest(".bars,.block-chart");if(chart){clearSelection();inspectChart(chart);}
  });
  function download(name,bytes,type){const url=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function exportPlan(){
    if(fields().some(el=>el.getAttribute("aria-invalid")==="true")){setStatus("Restore empty fields before saving.");return null;}
    const plan=JSON.parse(JSON.stringify(sourcePlan));let total=0;
    try{validateSoundtracks(plan.soundtracks,plan.slides.length,MAX_TRACK_BYTES,()=>false);if(audioBytes(plan.soundtracks)>MAX_SOUNDTRACK_BYTES)throw Error("Soundtracks exceed 64 MB.");}catch(error){setStatus(error.message);return null;}
    for(const [i,slide] of plan.slides.entries())for(const figure of pages[i].querySelectorAll("[data-edit-image]")){
      const img=figure.querySelector("img");if(!img)continue;const image=fieldPath(slide,figure.dataset.editImage);
      image.data=img.getAttribute("src");delete image.src;delete image.prompt;total+=Math.ceil(image.data.length*3/4);
    }
    let videoTotal=0;
    for(const [i,slide] of plan.slides.entries())for(const figure of pages[i].querySelectorAll("[data-edit-video]")){
      const player=figure.querySelector("video");if(!player)continue;const video=fieldPath(slide,figure.dataset.editVideo);
      video.data=player.getAttribute("src");delete video.src;videoTotal+=Math.floor(video.data.split(",")[1].length*3/4);
      const poster=figure.querySelector("img.video-poster");if(poster){video.poster={data:poster.getAttribute("src"),alt:poster.alt};total+=Math.floor(video.poster.data.split(",")[1].length*3/4);}
    }
    if(total>80*1024*1024){setStatus("Images exceed 80 MB. Replace with smaller images.");return null;}
    if(videoTotal>maxDeckVideoBytes){setStatus("Videos exceed 128 MB. Replace with smaller videos.");return null;}return plan;
  }
  let aiAfter=0;
  const aiDialog=$("ai-slide-dialog");
  function updateAiInstruction(){
    const count=Number($("ai-count").value),brief=$("ai-brief").value.trim();
    $("ai-copy").disabled=!brief;
    $("ai-instruction").value=brief?`Create ${count} new slide(s) after slide ${aiAfter} in the attached PRESENTATION-edited.json. Preserve all existing slides, theme, visual direction, timing and assets. Use LaunchClip's presentation skill and revise-presentation command: --insert-after ${aiAfter} --count ${count} (with the authored insertion patch or a configured --prompt/--model). Write the revised deck to a NEW output directory, check geometry and return the new presentation.html for editing. Brief: ${brief}`:"Enter a brief to generate the scoped instruction.";
  }
  $("ai-add-slide").addEventListener("click",()=>{
    if(pages.length>=40)return;document.activeElement?.blur();aiAfter=editorIndex+1;
    $("ai-placement").textContent=`Insert after slide ${aiAfter}: ${sourcePlan.slides[editorIndex].title}`;
    for(const opt of $("ai-count").options)opt.disabled=Number(opt.value)>40-pages.length;
    if($("ai-count").selectedOptions[0]?.disabled)$("ai-count").value="1";
    $("ai-status").textContent="Give the saved JSON and instruction to your agent. Open the new output HTML to continue editing.";updateAiInstruction();aiDialog.showModal();$("ai-brief").focus();
  });
  $("close-ai-dialog").addEventListener("click",()=>aiDialog.close());
  $("ai-brief").addEventListener("input",updateAiInstruction);$("ai-count").addEventListener("change",updateAiInstruction);
  $("ai-download").addEventListener("click",()=>{
    const plan=exportPlan();if(!plan){$("ai-status").textContent="Restore empty fields or reduce image sizes before saving the source.";return;}
    download("PRESENTATION-edited.json",JSON.stringify(plan,null,2)+"\n","application/json");markSaved();
    $("ai-status").textContent="Source JSON saved. Copy the instruction, then give both to your chat agent.";
  });
  $("ai-copy").addEventListener("click",async()=>{
    const input=$("ai-instruction");if(!$("ai-brief").value.trim())return;
    try{await navigator.clipboard.writeText(input.value);$("ai-status").textContent="Copied instruction. Paste it into your agent with the downloaded source JSON.";}
    catch{input.focus();input.select();$("ai-status").textContent="Instruction selected. Press Ctrl/⌘ C to copy it, then give it to your agent with the saved JSON.";}
  });
  function validateAll(){
    // Validate every page at its true 1920×1080 geometry, not the fit/zoom
    // viewport size. Hidden slides temporarily participate in layout; editor
    // selection handles never affect clipping or overflow checks.
    const bad=[],overlay=selectionOverlay,previousDisplay=overlay?.style.display;
    if(overlay)overlay.style.display="none";
    try{
      for(const [i,page] of pages.entries()){
        const was=page.classList.contains("editor-active"),slide=page.querySelector(".slide"),previousZoom=slide.style.zoom;
        if(editing&&!was)page.classList.add("editor-active");slide.style.zoom="1";
        try{if(overflowCheck([slide]).length)bad.push(i+1);}
        finally{slide.style.zoom=previousZoom;if(editing&&!was)page.classList.remove("editor-active");}
      }
    }finally{if(overlay)overlay.style.display=previousDisplay;}
    return bad;
  }
  $("download-plan").addEventListener("click",()=>{
    const plan=exportPlan();if(!plan)return;download("PRESENTATION-edited.json",JSON.stringify(plan,null,2)+"\n","application/json");markSaved();setStatus("Saved source JSON. Re-render with LaunchClip for PDF, PNG or video.");
  });
  $("download-html").addEventListener("click",()=>{
    const plan=exportPlan();if(!plan)return;
    const bad=validateAll();if(bad.length){setStatus("Overflow on slides "+bad.join(", ")+". Adjust the layout or save source JSON.");return;}
    const clone=document.documentElement.cloneNode(true);clone.querySelector("#source-plan").textContent=JSON.stringify(plan).replace(/</g,"\\u003c");
    clone.querySelector("body").classList.remove("editing","canvas-tools-active");clone.querySelector("#canvas-tools")?.remove();clone.querySelector("#canvas-tool-styles")?.remove();clone.querySelector("#soundtrack-list").replaceChildren();clone.querySelector("#soundtrack-toggle").textContent="Play music";clone.querySelector("#soundtrack-toggle").setAttribute("aria-pressed","false");clone.querySelector("#soundtrack-live").hidden=true;clone.querySelector("#slide-thumbnails").replaceChildren();clone.querySelector("#image-preview").replaceChildren(document.createTextNode("No image yet"));clone.querySelector("#layer-list").replaceChildren();clone.querySelector("#chart-values").replaceChildren();clone.querySelector("#brand-swatches").replaceChildren();clone.querySelector("#brand-controls").hidden=true;clone.querySelector("#layer-list-panel").hidden=true;clone.querySelector("#chart-controls").hidden=true;clone.querySelector("#table-controls").hidden=true;clone.querySelector("#table-rows").replaceChildren();clone.querySelector("#shape-controls").hidden=true;clone.querySelector("#connector-controls").hidden=true;clone.querySelector("#video-controls").hidden=true;clone.querySelector("#connector-points").replaceChildren();clone.querySelector("#ai-slide-dialog").removeAttribute("open");clone.querySelector("#ai-brief").textContent="";clone.querySelector("#ai-instruction").textContent="";clone.querySelector("#editor-save-state").textContent="Local deck";
    clone.querySelector(".image-controls").classList.remove("visible");clone.querySelector(".layer-controls").classList.remove("visible");clone.querySelector(".presenter-note").classList.remove("visible");
    for(const page of clone.querySelectorAll(".editor-active"))page.classList.remove("editor-active");removeEditingMarks(clone);
    download("presentation-edited.html","<!doctype html>"+clone.outerHTML,"text/html");markSaved();setStatus("Saved edited HTML.");
  });
  function syncLayerInputs(){if(!selectedLayer)return;for(const key of layerKeys)$("layer-"+key).value=selectedLayer.data[key]??"";}
  function checkSelection(){if(!selectedLayer)return;const {element}=selectedLayer;setStatus(overflowCheck([element.closest(".slide")]).length?"Content overlaps or overflows. Adjust the selected layer.":"Layer updated.",true);refreshThumb();}
  function applyGeometry(next){
    if(!selectedLayer)return;const {element,data}=selectedLayer;
    if(data.type==="connector"){
      try{const html=connectorArtwork({...data,...next});element.querySelector(".canvas-connector").outerHTML=html;}
      catch(error){setStatus(error.message);syncLayerInputs();return;}
    }
    Object.assign(data,next);for(const [key,property] of Object.entries({x:"left",y:"top",w:"width",h:"height",fontSize:"fontSize"}))if(next[key]!=null)element.style[property]=next[key]+"px";
    syncLayerInputs();syncCanvasTools();checkSelection();
  }
  function updateLayer(key,value){
    if(!selectedLayer||!Number.isFinite(value))return;const {data}=selectedLayer;
    const max={x:width-data.w,y:height-data.h,w:width-data.x,h:height-data.y,fontSize:220},min={x:0,y:0,w:1,h:1,fontSize:22};
    if(value<min[key]||value>max[key]){setStatus("Layer must remain within the slide.");syncLayerInputs();return;}applyGeometry({[key]:value});record();
  }
  for(const key of layerKeys)$("layer-"+key).addEventListener("change",event=>updateLayer(key,Number(event.target.value)));
  function dragLayer(event,handle,mode){
    if(!selectedLayer||!editing)return;event.preventDefault();event.stopPropagation();const {data,element}=selectedLayer;
    const scale=element.closest(".slide").getBoundingClientRect().width/width;
    const start={x:data.x,y:data.y,w:data.w,h:data.h,fontSize:data.fontSize,clientX:event.clientX,clientY:event.clientY};handle.setPointerCapture(event.pointerId);
    const move=e=>{
      if(!selectedLayer||selectedLayer.element!==element)return;
      const dx=Math.round((e.clientX-start.clientX)/scale),dy=Math.round((e.clientY-start.clientY)/scale);
      let {x,y,w,h}=start;
      if(mode==="move"){x=Math.max(0,Math.min(width-w,x+dx));y=Math.max(0,Math.min(height-h,y+dy));}
      else if(e.shiftKey&&data.type==="text"){
        const west=mode.includes("w"),north=mode.includes("n"),maxW=west?x+w:width-x,maxH=north?y+h:height-y;
        const ratio=1+((west?-dx:dx)*w+(north?-dy:dy)*h)/(w*w+h*h);
        const factor=Math.max(Math.max(1/w,1/h,22/start.fontSize),Math.min(maxW/w,maxH/h,220/start.fontSize,ratio));
        const nw=Math.round(w*factor),nh=Math.round(h*factor);
        applyGeometry({x:west?x+w-nw:x,y:north?y+h-nh:y,w:nw,h:nh,fontSize:Math.round(start.fontSize*factor)});return;
      }
      else{if(mode.includes("w")){const newX=Math.max(0,Math.min(x+w-1,x+dx));w+=x-newX;x=newX;}else w=Math.max(1,Math.min(width-x,w+dx));
        if(mode.includes("n")){const newY=Math.max(0,Math.min(y+h-1,y+dy));h+=y-newY;y=newY;}else h=Math.max(1,Math.min(height-y,h+dy));}
      applyGeometry({x,y,w,h});
    };
    const end=()=>{handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",end);handle.removeEventListener("pointercancel",end);record();};
    handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",end);handle.addEventListener("pointercancel",end);
  }
  function addHandles(element){
    selectionOverlay=document.createElement("div");selectionOverlay.className="selection-overlay";
    for(const mode of ["move","nw","ne","sw","se"]){
      const b=document.createElement("button");b.type="button";b.className=mode==="move"?"move-handle":"handle-"+mode;b.setAttribute("aria-label",mode==="move"?"Drag to move layer":"Drag to resize "+mode);b.title=mode==="move"?"Drag to move":selectedLayer?.data.type==="text"?"Drag to resize box; Shift + drag scales text":"Drag to resize";if(mode==="move")b.textContent="···";
      b.addEventListener("pointerdown",event=>dragLayer(event,b,mode));b.addEventListener("click",event=>event.stopPropagation());selectionOverlay.append(b);
    }
    element.append(selectionOverlay);
  }
  function selectLayer(element){
    if(!editing||!element||!element.matches(".canvas-layer"))return;
    if(selectedLayer?.element===element)return;
    clearSelection();const index=pages.indexOf(element.closest(".page")),i=Number(element.dataset.layer),data=sourcePlan.slides[index].elements[i];
    selectedLayer={element,index,i,data};element.classList.add("selected-layer");layerControls.classList.add("visible");$("font-size-label").hidden=data.type!=="text";$("inspector-empty").hidden=true;
    $("inspector-title").textContent={text:"Text",image:"Image",video:"Video",chart:"Chart",table:"Table",shape:"Shape",connector:"Connector"}[data.type];$("text-controls").hidden=!["text","table"].includes(data.type);syncLayerInputs();addHandles(element);
    if(data.type==="video")inspectVideo(data.video);else if(data.type==="image")inspectImage(element.querySelector("[data-edit-image]"));else if(data.type==="shape"){const field=$("shape-color"),color=data.shape==="ring"?(data.stroke??data.fill):data.fill;const raw=typeof color==="string"?color:color.from;const resolved=raw?.startsWith("@")?getComputedStyle(element).getPropertyValue("--design-"+raw.slice(1)).trim():raw;field.value=/^#[0-9a-f]{6}$/i.test(resolved)?resolved:"#000000";$("shape-controls").hidden=false;$("shape-color-label").firstChild.textContent=data.shape==="ring"?"Ring colour":typeof data.fill==="object"?"Solid fill colour":"Fill colour";}else if(data.type==="chart")inspectChart(element.querySelector(".canvas-chart"),data);else if(data.type==="table")inspectTable(element,data);else if(data.type==="connector")inspectConnector(data);else setStatus("Drag handles to move or resize the selected layer.");refreshLayers();
  }
  function inspectConnector(data){
    $("connector-controls").hidden=false;
    $("connector-arrow").value=data.arrow??"end";$("connector-dash").value=data.dash??"solid";$("connector-color").value=data.color??"@ink";$("connector-stroke").value=data.strokeWidth??5;
    $("connector-label").value=data.label?.text??"";
    for(const [key,value] of [["x",data.label?.x??50],["y",data.label?.y??25],["size",data.label?.fontSize??28]]){
      const field=$("connector-label-"+key);field.value=value;field.disabled=!data.label;
    }
    const rows=$("connector-points");rows.replaceChildren();
    for(const [i,point] of data.points.entries()){
      const row=document.createElement("div"),tag=document.createElement("span");row.className="connector-point";tag.textContent=i===0?"Start":i===data.points.length-1?"End":String(i+1);row.append(tag);
      for(const key of ["x","y"]){
        const field=document.createElement("input");field.type="number";field.min=0;field.max=100;field.step="any";field.value=point[key];field.setAttribute("aria-label","Point "+(i+1)+" "+key.toUpperCase());
        field.addEventListener("change",()=>{const points=structuredClone(data.points);points[i][key]=field.valueAsNumber;changeConnector({points});});row.append(field);
      }
      const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.disabled=i===0||i===data.points.length-1;remove.setAttribute("aria-label","Remove waypoint "+(i+1));
      remove.addEventListener("click",()=>changeConnector({points:data.points.filter((_,j)=>j!==i)}));row.append(remove);rows.append(row);
    }
    $("connector-add-point").disabled=data.points.length>=8;
  }
  function changeConnector(patch){
    if(selectedLayer?.data.type!=="connector")return;
    const {data,element}=selectedLayer,next={...data,...patch};
    if(next.label===undefined)delete next.label;
    try{const html=connectorArtwork(next);element.querySelector(".canvas-connector").outerHTML=html;}
    catch(error){inspectConnector(data);setStatus(error.message);return;}
    Object.assign(data,next);if(next.label===undefined)delete data.label;
    inspectConnector(data);updateLayerName(selectedLayer.i);checkSelection();record();
  }
  for(const [id,key] of [["arrow","arrow"],["dash","dash"],["color","color"],["stroke","strokeWidth"]])$("connector-"+id).addEventListener("change",event=>changeConnector({[key]:id==="stroke"?event.target.valueAsNumber:event.target.value}));
  $("connector-label").addEventListener("change",event=>{
    if(selectedLayer?.data.type!=="connector")return;const data=selectedLayer.data,text=event.target.value.trim();
    changeConnector({label:text?{...(data.label??{x:50,y:25,fontSize:28}),text}:undefined});
  });
  for(const [id,key] of [["x","x"],["y","y"],["size","fontSize"]])$("connector-label-"+id).addEventListener("change",event=>{
    if(selectedLayer?.data.type!=="connector"||!selectedLayer.data.label)return;
    changeConnector({label:{...selectedLayer.data.label,[key]:event.target.valueAsNumber}});
  });
  $("connector-reverse").addEventListener("click",()=>{if(selectedLayer?.data.type==="connector")changeConnector({points:[...selectedLayer.data.points].reverse()});});
  $("connector-add-point").addEventListener("click",()=>{
    if(selectedLayer?.data.type!=="connector")return;const data=selectedLayer.data,points=structuredClone(data.points);
    if(points.length>=8)return;
    // Insert at the midpoint of the longest segment, preserving the route.
    let index=0,longest=-1;
    for(let i=0;i<points.length-1;i++){const a=points[i],b=points[i+1],d=Math.hypot((b.x-a.x)*data.w,(b.y-a.y)*data.h);if(d>longest){longest=d;index=i;}}
    const a=points[index],b=points[index+1];points.splice(index+1,0,{x:(a.x+b.x)/2,y:(a.y+b.y)/2});changeConnector({points});
  });
  $("shape-color").addEventListener("change",event=>{
    if(selectedLayer?.data.type!=="shape")return;const {data,element}=selectedLayer,color=event.target.value;
    if(!/^#[0-9a-f]{6}$/i.test(color))return;
    if(data.shape==="ring"){data.stroke=color;element.style.borderColor=color;}else{data.fill=color;element.style.background=color;}
    setStatus("Shape colour updated.",true);refreshThumb();record();
  });
  function bindLayers(){for(const layer of deck.querySelectorAll(".canvas-layer")){
    if(layer._launchclipBound)continue;layer._launchclipBound=true;
    layer.addEventListener("click",()=>selectLayer(layer));
    layer.addEventListener("pointerdown",event=>{if(!editing||!event.altKey||event.target.closest(".selection-overlay"))return;selectLayer(layer);dragLayer(event,layer,"move");});
  }}
  function updatePreview(figure){
    const img=figure.querySelector("img");preview.replaceChildren();
    if(img){const copy=new Image();copy.src=img.getAttribute("src");copy.alt=img.alt;preview.append(copy);}else preview.append(document.createTextNode("No image yet"));
  }
  function setFitButtons(fit){for(const b of $("image-fit").querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.fit===fit));}
  function inspectImage(figure){
    const index=pages.indexOf(figure.closest(".page")),path=figure.dataset.editImage;selectedImage={figure,index,path};
    const image=fieldPath(sourcePlan.slides[index],path);altInput.value=image.alt;fileInput.value="";setFitButtons(image.fit||"contain");imageControls.classList.add("visible");$("inspector-empty").hidden=true;$("inspector-title").textContent="Image";updatePreview(figure);setStatus("Replace the image or drag its handles to change the layout.");
  }
  function bindImages(){for(const figure of deck.querySelectorAll("[data-edit-image]")){if(figure._launchclipBound)continue;figure._launchclipBound=true;figure.addEventListener("click",()=>{
    if(!editing)return;const layer=figure.closest(".canvas-layer");if(layer){selectLayer(layer);}else{clearSelection();figure.classList.add("selected-image");inspectImage(figure);}
  });}}
  for(const button of $("image-fit").querySelectorAll("button"))button.addEventListener("click",()=>{
    if(!selectedImage)return;const {figure,index,path}=selectedImage,fit=button.dataset.fit;
    figure.classList.remove("contain","cover");figure.classList.add(fit);fieldPath(sourcePlan.slides[index],path).fit=fit;setFitButtons(fit);setStatus("Image fit updated.",true);refreshThumb(index);record();
  });
  altInput.addEventListener("change",()=>{
    if(!selectedImage)return;const {figure,index,path}=selectedImage,image=fieldPath(sourcePlan.slides[index],path),alt=altInput.value.trim();
    if(!alt){altInput.value=image.alt;return;}image.alt=alt;const img=figure.querySelector("img");if(img)img.alt=alt;if(selectedLayer)updateLayerName(selectedLayer.i);setStatus("Alt text updated.",true);record();
  });
  document.querySelector(".editor-replace").addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();fileInput.click();}});
  async function readRaster(file){
    if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type)||file.size>12*1024*1024)throw Error("invalid raster");
    const bytes=new Uint8Array(await file.arrayBuffer());
    const kind=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?"image/png":bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"image/jpeg":String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"?"image/webp":/^(GIF87a|GIF89a)$/.test(String.fromCharCode(...bytes.slice(0,6)))?"image/gif":"";
    if(kind!==file.type)throw Error("invalid raster");
    const reader=new FileReader(),data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
    const img=new Image();img.src=data;await img.decode();return {data,img};
  }
  fileInput.addEventListener("change",async()=>{
    const file=fileInput.files[0],target=selectedImage;if(!file||!target)return;
    try{
      const {data,img}=await readRaster(file);const index=pages.indexOf(target.figure.closest(".page"));if(index<0||!target.figure.isConnected)return;
      const image=fieldPath(sourcePlan.slides[index],target.figure.dataset.editImage);img.alt=image.alt;target.figure.replaceChildren(img);image.data=data;delete image.src;delete image.prompt;
      if(selectedImage===target)updatePreview(target.figure);setStatus("Image replaced.",true);refreshThumb(index);record();
    }catch{setStatus("Choose a valid PNG, JPEG, WebP or GIF under 12 MB.");}
  });
  function makeVideoFigure(data,index){
    const figure=document.createElement("figure");figure.className="canvas-video "+(data.fit??"contain");figure.dataset.editVideo=`elements.${index}.video`;
    const player=document.createElement("video");player.controls=true;player.playsInline=true;player.preload="none";player.src=data.data;player.setAttribute("aria-label",data.alt);
    let poster;if(data.poster?.data){poster=new Image();poster.src=player.poster=data.poster.data;poster.alt=data.poster.alt;poster.className="video-poster";}else{poster=document.createElement("div");poster.className="video-poster placeholder";poster.textContent="Video: "+data.alt;}
    const play=document.createElement("button");play.type="button";play.className="video-play";play.textContent="▶ Play video";play.setAttribute("aria-label","Play video: "+data.alt);figure.append(player,poster,play);return figure;
  }
  function inspectVideo(data){$("video-controls").hidden=false;$("video-alt").value=data.alt;$("video-fit").value=data.fit??"contain";$("replace-video").value="";$("video-poster-file").value="";setStatus("Video plays in Present mode. Replace or resize the layer here.");}
  function refreshVideo(){refreshThumb();record();setStatus("Video layer updated.",true);}
  $("video-alt").addEventListener("change",()=>{
    if(selectedLayer?.data.type!=="video")return;
    const {data,element,i}=selectedLayer,alt=$("video-alt").value.trim();
    if(!alt){$("video-alt").value=data.video.alt;return;}
    data.video.alt=alt;element.querySelector("video")?.setAttribute("aria-label",alt);element.querySelector(".video-play")?.setAttribute("aria-label","Play video: "+alt);
    const placeholder=element.querySelector(".video-poster.placeholder");if(placeholder)placeholder.textContent="Video: "+alt;
    updateLayerName(i);refreshVideo();
  });
  $("video-fit").addEventListener("change",()=>{
    if(selectedLayer?.data.type!=="video")return;const {data,element}=selectedLayer,fit=$("video-fit").value;
    data.video.fit=fit;const figure=element.querySelector(".canvas-video");figure.classList.remove("contain","cover");figure.classList.add(fit);refreshVideo();
  });
  async function readVideo(file){
    if(file.size>maxVideoBytes)throw Error("video too large");
    const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer()),kind=videoKind(bytes);
    if(!kind||!file.name.toLowerCase().endsWith("."+kind))throw Error("invalid video");
    const reader=new FileReader(),data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(new Blob([file],{type:"video/"+kind}));});
    return data;
  }
  $("new-video-file").addEventListener("change",async event=>{
    const file=event.target.files[0],target=pages[editorIndex];if(!file)return;
    try{
      const data=await readVideo(file);if(pages[editorIndex]!==target||!target.isConnected)return;
      const slide=sourcePlan.slides[editorIndex];if(slide.layout!=="canvas"||slide.elements.length>=36)return;
      prepareMutation();const i=slide.elements.length,value={type:"video",x:120,y:280,w:900,h:506,video:{data,alt:file.name,fit:"contain"}};
      slide.elements.push(value);target.querySelector(".canvas-surface").append(createLayer(value,i));finishLayers(i,"Added video. Play it in Present mode.");
    }catch{setStatus("Choose a valid MP4 or WebM at most 64 MB.");}
  });
  $("replace-video").addEventListener("change",async event=>{
    const file=event.target.files[0],target=selectedLayer;if(!file||target?.data.type!=="video")return;
    try{
      const data=await readVideo(file);if(selectedLayer!==target||!target.element.isConnected)return;
      const video=target.data.video;video.data=data;delete video.src;delete video.poster;
      target.element.querySelector(".canvas-video").replaceWith(makeVideoFigure(video,target.i));inspectVideo(video);refreshVideo();
    }catch{setStatus("Choose a valid MP4 or WebM at most 64 MB.");}
  });
  $("video-poster-file").addEventListener("change",async event=>{
    const file=event.target.files[0],target=selectedLayer;if(!file||target?.data.type!=="video")return;
    try{
      const {data,img}=await readRaster(file);if(selectedLayer!==target||!target.element.isConnected)return;
      target.data.video.poster={data,alt:target.data.video.alt};const figure=target.element.querySelector(".canvas-video");
      img.alt=target.data.video.alt;img.className="video-poster";figure.querySelector(".video-poster").replaceWith(img);figure.querySelector("video").poster=data;refreshVideo();
    }catch{setStatus("Choose a valid PNG, JPEG, WebP or GIF at most 12 MB.");}
  });
  $("exit-edit").addEventListener("click",toggleEdit);$("start-edit").addEventListener("click",toggleEdit);
  $("toggle-notes").addEventListener("click",()=>{notes=!notes;update();});$("toggle-reveals").addEventListener("click",()=>{reveals=!reveals;step=0;update();});
  $("fullscreen").addEventListener("click",()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.();});

  // Detached audio elements have no visible stage footprint and never appear
  // in PDF/PNG or held-still video exports. The sole audio bytes are embedded
  // in sourcePlan, not duplicated in an audio DOM attribute or history HTML.
  let audioPlayers=[],soundtrackEnabled=false,masterVolume=1,activeTrack=-1;
  function audioBytes(tracks){return (tracks??[]).reduce((sum,t)=>sum+(t.data?Math.ceil(t.data.split(",")[1].length*3/4):0),0);}
  function remapTracks(map,duplicate){if(sourcePlan.soundtracks)sourcePlan.soundtracks=remapSoundtracks(sourcePlan.soundtracks,map,duplicate);}
  function stopSoundtrack(){
    soundtrackEnabled=false;activeTrack=-1;audioPlayers.forEach(a=>a.pause());updateSoundtrackButton();
  }
  function updateSoundtrackButton(){
    const title=activeTrack>=0?sourcePlan.soundtracks[activeTrack]?.title:null;
    $("soundtrack-live").hidden=!(sourcePlan.soundtracks??[]).some(t=>t.data);
    $("soundtrack-toggle").textContent=soundtrackEnabled?"Pause music":"Play music";
    $("soundtrack-toggle").setAttribute("aria-pressed",String(soundtrackEnabled));
    $("soundtrack-toggle").title=title??"Enable music for this presentation";
  }
  function invalidCue(a,t){
    return Number.isFinite(a.duration)&&(t.startSeconds??0)>0&&t.startSeconds>=a.duration;
  }
  function showCueError(){
    stopSoundtrack();$("soundtrack-toggle").textContent="Start time past track end";
    $("soundtrack-toggle").title="Edit the soundtrack start time to be earlier than the end of the track.";
  }
  function rebuildSoundtracks(){
    stopSoundtrack();audioPlayers.forEach(a=>{a.removeAttribute("src");a.load();});audioPlayers=(sourcePlan.soundtracks??[]).map((t,i)=>{
      const a=new Audio(),start=t.startSeconds??0;a.preload="none";if(t.data)a.src=t.data;
      // Setting currentTime before metadata sets the default playback position
      // and preserves the user's click gesture for starting playback.
      if(start>0&&t.data)a.currentTime=start;
      a.loop=t.loop!==false&&start===0;
      a.addEventListener("loadedmetadata",()=>{
        if(audioPlayers[i]===a&&invalidCue(a,t)&&soundtrackEnabled&&activeTrack===i)showCueError();
      });
      if(start>0&&t.loop!==false)a.addEventListener("ended",()=>{
        if(audioPlayers[i]!==a||!soundtrackEnabled||activeTrack!==i||invalidCue(a,t))return;
        a.currentTime=start;syncSoundtrack(current());
      });
      a.volume=(t.volume??.35)*masterVolume;return a;
    });updateSoundtrackButton();
  }
  function syncSoundtrack(index){
    if(!soundtrackEnabled||editing||document.hidden||document.body.classList.contains("static-media")){audioPlayers.forEach(a=>a.pause());return;}
    const tracks=sourcePlan.soundtracks??[],scoped=tracks.findIndex(t=>t.slides?.includes(index+1)&&t.data),next=scoped>=0?scoped:tracks.findIndex(t=>!t.slides&&t.data);
    const videoPlays=[...pages[index].querySelectorAll("video")].some(v=>!v.paused&&!v.ended&&!v.muted&&v.volume>0);
    activeTrack=next;
    audioPlayers.forEach((a,i)=>{
      a.volume=(tracks[i]?.volume??.35)*masterVolume;
      if(i!==next||videoPlays){if(!a.paused)a.pause();return;}
      if(invalidCue(a,tracks[i])){showCueError();return;}
      if(a.paused&&!a.ended)a.play().catch(()=>{if(soundtrackEnabled&&activeTrack===i){stopSoundtrack();$("soundtrack-toggle").textContent="Play music (retry)";}});
    });if(soundtrackEnabled)updateSoundtrackButton();
  }
  $("soundtrack-toggle").addEventListener("click",()=>{
    if(soundtrackEnabled){stopSoundtrack();return;}
    soundtrackEnabled=true;
    for(const [i,a] of audioPlayers.entries())if(a.ended&&!invalidCue(a,sourcePlan.soundtracks[i]))a.currentTime=sourcePlan.soundtracks[i].startSeconds??0;
    syncSoundtrack(current());
  });
  $("soundtrack-volume").addEventListener("input",e=>{masterVolume=Number(e.target.value);syncSoundtrack(current());});
  for(const event of ["play","playing","pause","ended","volumechange"])deck.addEventListener(event,e=>{if(e.target.tagName==="VIDEO")syncSoundtrack(current());},true);
  function parseTrackScope(raw){
    if(!raw.trim())return undefined;
    const nums=new Set();for(const part of raw.split(",")){
      const m=/^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
      if(!m)throw Error("Use slide numbers or ranges, e.g. 2-4, 7; blank means entire deck.");
      const from=Number(m[1]),to=Number(m[2]??m[1]);if(from<1||to<from||to>sourcePlan.slides.length)throw Error("Soundtrack scope is outside the deck.");
      for(let n=from;n<=to;n++)nums.add(n);
    }return [...nums].sort((a,b)=>a-b);
  }
  function changeTracks(tracks){
    try{validateSoundtracks(tracks,sourcePlan.slides.length,MAX_TRACK_BYTES,()=>false);if(audioBytes(tracks)>MAX_SOUNDTRACK_BYTES)throw Error("Soundtracks exceed 64 MB.");}
    catch(error){setStatus(error.message);renderSoundtrackEditor();return false;}
    if(historyTimer)record();sourcePlan.soundtracks=tracks;rebuildSoundtracks();renderSoundtrackEditor();record();setStatus("Soundtracks updated.");return true;
  }
  function renderSoundtrackEditor(){
    const list=$("soundtrack-list");list.replaceChildren();
    for(const [i,t] of (sourcePlan.soundtracks??[]).entries()){
      const row=document.createElement("div");row.className="soundtrack-row";
      function field(label,type,value,apply,numeric={}){
        const l=document.createElement("label"),input=document.createElement("input");l.textContent=label;input.type=type;
        if(type==="checkbox"){l.className="loop-label";input.checked=value;}else input.value=value;
        if(type==="number"){input.min="0";input.step=numeric.step??".05";if(numeric.max!=null)input.max=numeric.max;}
        l.append(input);row.append(l);
        input.addEventListener("change",()=>{try{
          const tracks=sourcePlan.soundtracks.slice(),next={...tracks[i]};apply(next,input);tracks[i]=next;changeTracks(tracks);
        }catch(error){setStatus(error.message);renderSoundtrackEditor();}});
      }
      field("Track title","text",t.title,(next,input)=>next.title=input.value.trim());
      field("Slides (blank = entire deck)","text",t.slides?.join(", ")??"",(next,input)=>{const scope=parseTrackScope(input.value);if(scope)next.slides=scope;else delete next.slides;});
      field("Track volume","number",t.volume??.35,(next,input)=>next.volume=Number(input.value),{max:1});
      field("Start time (seconds)","number",t.startSeconds??0,(next,input)=>next.startSeconds=Number(input.value),{step:".1"});
      field("Loop track","checkbox",t.loop!==false,(next,input)=>next.loop=input.checked);
      const remove=document.createElement("button");remove.type="button";remove.textContent="Remove soundtrack";remove.addEventListener("click",()=>changeTracks(sourcePlan.soundtracks.filter((_,n)=>n!==i)));row.append(remove);list.append(row);
    }
  }
  $("soundtrack-add").addEventListener("change",async e=>{
    const file=e.target.files[0];e.target.value="";if(!file||!editing)return;
    try{
      if(file.size>MAX_TRACK_BYTES)throw Error("Soundtrack exceeds 24 MB.");
      const kind=audioKind(new Uint8Array(await file.slice(0,16).arrayBuffer())),mime=audioMime(kind);
      if(!kind||!file.name.toLowerCase().endsWith("."+kind))throw Error("Choose an MP3, WAV, Ogg or M4A audio file.");
      const reader=new FileReader(),data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(new Blob([file],{type:mime}));});
      if(!editing)return;
      const tracks=sourcePlan.soundtracks??[],taken=new Set(tracks.flatMap(t=>t.slides??[]));
      const scope=tracks.some(t=>!t.slides)?[editorIndex+1]:undefined;
      if(scope&&taken.has(scope[0]))throw Error("This slide already has a scoped soundtrack; change its scope or remove it first.");
      changeTracks([...tracks,{title:file.name,data,volume:.35,loop:true,...(scope?{slides:scope}:{})}]);
    }catch(error){setStatus(error.message);}
  });
  rebuildSoundtracks();renderSoundtrackEditor();
  $("prev-edit").addEventListener("click",()=>goTo(editorIndex-1));$("next-edit").addEventListener("click",()=>goTo(editorIndex+1));
  for(const [id,delta] of [["zoom-out",-.15],["zoom-in",.15]])$(id).addEventListener("click",()=>{zoom=Math.max(.4,Math.min(2,Math.round((zoom+delta)*100)/100));size();});
  $("zoom-reset").addEventListener("click",()=>{zoom=1;size();});
  deck.addEventListener("click",event=>{
    const button=event.target.closest(".video-play");
    if(!button||editing)return;
    const video=button.closest(".canvas-video").querySelector("video");
    if(video)video.play().catch(()=>{button.textContent="Unable to play — try the player controls";});
  });
  deck.addEventListener("play",event=>{if(event.target.tagName==="VIDEO")event.target.closest(".canvas-video")?.classList.add("video-started");},true);
  for(const type of ["pause","ended"])deck.addEventListener(type,event=>{if(event.target.tagName==="VIDEO")event.target.closest(".canvas-video")?.classList.remove("video-started");},true);
  deck.addEventListener("click",event=>{if(editing&&!event.target.closest("[data-field],[data-edit-image],.canvas-layer,.bars,.block-chart"))clearSelection();});
  addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});
  function update(){
    if(editing)return;const i=current();if(i!==active){active=i;step=0;}const slide=pages[i].querySelector(".slide");note.textContent=slide.dataset.notes||"No speaker notes for this slide.";note.classList.toggle("visible",notes);
    for(const page of pages){
      for(const el of page.querySelectorAll("[data-reveal]"))el.classList.toggle("reveal-pending",reveals&&page===pages[i]&&Number(el.dataset.reveal)>step);
      for(const video of page.querySelectorAll("video"))if((page!==pages[i]||video.closest(".reveal-pending"))&&!video.paused)video.pause();
    }
    syncSoundtrack(i);
  }
  bindPages();renderBrandControls();checkpoint=capture();savedId=checkpoint.id;updateHistoryUI();
  document.addEventListener("visibilitychange",()=>{if(document.hidden){for(const video of deck.querySelectorAll("video"))video.pause();stopSoundtrack();}});
  addEventListener("scroll",update,{passive:true});addEventListener("resize",size);size();update();
  addEventListener("keydown",event=>{
    if(aiDialog.open)return;
    if(editing&&(event.metaKey||event.ctrlKey)&&["z","y"].includes(event.key.toLowerCase())){event.preventDefault();if(event.shiftKey||event.key.toLowerCase()==="y")redo();else undo();return;}
    if(editing&&(event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="s"){event.preventDefault();document.activeElement?.blur();$("download-html").click();return;}
    if(editing&&event.key==="Escape"){document.activeElement?.blur();clearSelection();return;}
    if(event.target.isContentEditable||["INPUT","SELECT","TEXTAREA"].includes(event.target.tagName)||(event.target.tagName==="VIDEO"&&[" ","ArrowRight","ArrowLeft","ArrowUp","ArrowDown"].includes(event.key))||(event.target.tagName==="BUTTON"&&event.key===" "))return;
    if(event.key.toLowerCase()==="e"){toggleEdit();return;}
    if(editing){if(event.key==="Escape")clearSelection();return;}
    if(event.key.toLowerCase()==="n"){notes=!notes;update();return;}if(event.key.toLowerCase()==="p"){reveals=!reveals;step=0;update();return;}
    const delta={ArrowRight:1,ArrowDown:1,PageDown:1," ":1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1}[event.key];
    if(delta){event.preventDefault();const i=current(),stages=[...pages[i].querySelectorAll("[data-reveal]")].map(el=>Number(el.dataset.reveal)),next=stages.filter(n=>n>step).sort((a,b)=>a-b)[0];if(reveals&&delta>0&&next!=null){step=next;update();return;}goTo(Math.max(0,Math.min(pages.length-1,i+delta)));}
    else if(event.key==="Home"||event.key==="End"){event.preventDefault();goTo(event.key==="Home"?0:pages.length-1);}
  });
}
