import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mediaSkip } from "./helpers/media.js";
import { runPresentation, validatePresentation } from "../src/make/presentation.js";
import { recorderAvailability } from "../src/demo/record.js";

const pixel=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDbcAAAAASUVORK5CYII=","base64");
const text=(text,x=100,y=100,w=1200,h=130)=>({type:"text",x,y,w,h,fontSize:72,text});
const canvas=(title,elements)=>({layout:"canvas",title,elements});
const original={title:"Editor regression",slides:[
  {layout:"title",title:"Introduction",body:"A clean template"},
  canvas("Results",[
    {type:"shape",x:80,y:80,w:1750,h:920,shape:"rect",fill:"#e8edf6"},
    text("Original title"),
    {type:"chart",x:100,y:300,w:1200,h:450,bars:[{label:"Alpha",value:30},{label:"Beta",value:15}],unit:"kg",fontSize:34},
    {type:"image",x:1400,y:350,w:400,h:400,image:{src:"photos/dawn-ridge.jpg",alt:"Mountain",fit:"contain"}}
  ]),
  {layout:"columns",title:"Conclusion",columns:[{heading:"Next",items:["Review"]},{heading:"Owner",items:["Team"]}]}
]};
async function setup(t,plan=original){
  const {chromium,executablePath,reasons}=await recorderAvailability();
  if(!chromium||!executablePath){t.skip(reasons.join("; "));return;}
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-editor-cap-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  const input=path.join(cwd,"plan.json");await writeFile(input,JSON.stringify(plan));
  const report=await runPresentation("Editor",{cwd,slidePlan:input,assets:path.resolve("examples/story/cinematic-16x9/assets"),planOnly:true});
  const browser=await chromium.launch({executablePath,headless:true});t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1568,height:1003},acceptDownloads:true});page.setDefaultTimeout(12000);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
  await page.locator("#start-edit").click();
  return {page,cwd,errors,active:page.locator("#deck-pages .editor-active")};
}
async function download(page,cwd,button,name){
  const [file]=await Promise.all([page.waitForEvent("download"),page.locator(button).click()]);
  const target=path.join(cwd,name);await file.saveAs(target);return target;
}
async function readPlan(page,cwd){return JSON.parse(await readFile(await download(page,cwd,"#download-plan","edited.json"),"utf8"));}
async function select(page,index){await page.locator("#slide-thumbnails .slide-thumb").nth(index).click();}
async function fill(page,selector,value){await page.locator(selector).fill(String(value));await page.locator(selector).blur();}
const undo=page=>page.locator("#undo-edit").click(),redo=page=>page.locator("#redo-edit").click();

test("editor undo/redo is semantic across text, geometry, image crop and replacement; saved checkpoints stay clean",{skip:mediaSkip()},async t=>{
  const s=await setup(t);if(!s)return;const {page,cwd,errors,active}=s;
  await select(page,1);
  await active.locator('[data-field="elements.1.text"]').fill("Revised title");
  await active.locator('[data-field="elements.1.text"]').blur();
  assert.equal(await active.locator('[data-field="elements.1.text"]').innerText(),"Revised title");
  await undo(page);assert.equal(await active.locator('[data-field="elements.1.text"]').innerText(),"Original title");
  await page.keyboard.press("Control+Shift+Z");assert.equal(await active.locator('[data-field="elements.1.text"]').innerText(),"Revised title");
  await page.getByRole("button",{name:"Select layer 2: text"}).click();await fill(page,"#layer-y",160);
  await undo(page);assert.equal(await active.locator('[data-layer="1"]').evaluate(el=>el.style.top),"100px");
  await redo(page);assert.equal(await active.locator('[data-layer="1"]').evaluate(el=>el.style.top),"160px");
  await active.locator("[data-edit-image]").click();await page.locator("#fit-cover").click();
  await page.locator("#replace-image").setInputFiles({name:"new.png",mimeType:"image/png",buffer:pixel});
  await active.locator("img[src^='data:image/png']").waitFor();
  await undo(page);assert.match(await active.locator("[data-edit-image] img").getAttribute("src"),/^data:image\/jpeg/);
  await undo(page);assert.equal(await active.locator("[data-edit-image]").evaluate(el=>el.classList.contains("contain")),true);
  await redo(page);await redo(page);assert.match(await active.locator("[data-edit-image] img").getAttribute("src"),/^data:image\/png/);
  const plan=validatePresentation(await readPlan(page,cwd));assert.equal(plan.slides[1].elements[1].text,"Revised title");assert.equal(plan.slides[1].elements[1].y,160);
  assert.match(plan.slides[1].elements[3].image.data,/^data:image\/png/);assert.equal(await page.locator("#editor-save-state").innerText(),"Local deck");
  await undo(page);assert.equal(await page.locator("#editor-save-state").innerText(),"Unsaved changes");
  await redo(page);assert.equal(await page.locator("#editor-save-state").innerText(),"Local deck");
  await undo(page);await active.locator('[data-field="elements.1.text"]').fill("A different branch");await active.locator('[data-field="elements.1.text"]').blur();
  assert.equal(await page.locator("#redo-edit").isDisabled(),true);
  assert.deepEqual(errors,[]);
});

test("slide operations preserve images, metadata, template pagination and clean HTML/JSON playback",{skip:mediaSkip()},async t=>{
  const s=await setup(t);if(!s)return;const {page,cwd,errors,active}=s;
  await select(page,1);await page.locator("#duplicate-slide").click();
  assert.equal(await page.locator(".slide-thumb").count(),4);
  await active.locator('[data-field="elements.1.text"]').fill("Duplicate only");await active.locator('[data-field="elements.1.text"]').blur();
  await page.locator("#move-slide-up").click();
  assert.equal(await page.locator("#editor-slide-count").innerText(),"2 of 4");
  await select(page,3);await page.locator("#add-slide").click();
  assert.equal(await active.locator('[data-field="elements.0.text"]').innerText(),"New slide");
  await active.locator('[data-field="elements.0.text"]').fill("Appendix");await active.locator('[data-field="elements.0.text"]').blur();
  await page.locator("#move-slide-up").click();assert.equal(await page.locator("#editor-slide-count").innerText(),"4 of 5");
  await select(page,4);await page.locator("#delete-slide").click();assert.equal(await page.locator(".slide-thumb").count(),4);
  await undo(page);assert.equal(await page.locator(".slide-thumb").count(),5);
  await redo(page);
  const plan=validatePresentation(await readPlan(page,cwd));assert.deepEqual(plan.slides.map(slide=>slide.title),["Introduction","Results","Results","New slide"]);
  assert.equal(plan.slides[1].elements[1].text,"Duplicate only");assert.equal(plan.slides[2].elements[1].text,"Original title");
  assert.equal(plan.slides[1].elements[3].image.data,plan.slides[2].elements[3].image.data);
  assert.equal(await page.locator("#deck-pages .page").first().locator("footer span").last().innerText(),"01 / 04");
  const saved=await download(page,cwd,"#download-html","edited.html");
  const rebuilt=await runPresentation("Roundtrip",{cwd,slidePlan:path.join(cwd,"edited.json"),out:"roundtrip"});
  assert.equal(rebuilt.presentation.checked,true);assert.equal(rebuilt.presentation.slides,4);assert.equal(rebuilt.presentation.images,2);
  await page.goto(pathToFileURL(saved).href);assert.equal(await page.locator("#deck-pages .page").count(),4);assert.equal(await page.locator(".editor-header").isVisible(),false);assert.equal(await page.locator(".selection-overlay").count(),0);
  await page.locator("#start-edit").click();await select(page,1);assert.equal(await active.locator('[data-field="elements.1.text"]').innerText(),"Duplicate only");
  await select(page,0);assert.equal(await page.locator("#move-slide-up").isDisabled(),true);
  await page.setViewportSize({width:390,height:844});assert.equal(await page.locator("#add-slide").isVisible(),true);assert.deepEqual(errors,[]);
});

test("layer operations keep data paths synchronized; chart values, units and live bar scaling survive roundtrip",{skip:mediaSkip()},async t=>{
  const s=await setup(t);if(!s)return;const {page,cwd,errors,active}=s;
  await select(page,1);
  await page.getByRole("button",{name:"Select layer 3: chart"}).click();
  await page.getByRole("spinbutton",{name:"Value for Beta"}).fill("60");await page.getByRole("spinbutton",{name:"Value for Beta"}).blur();
  let bars=active.locator(".canvas-chart-row");assert.equal(await bars.nth(0).locator(".canvas-track > div").evaluate(el=>el.style.width),"50%");
  assert.equal(await bars.nth(1).locator(".canvas-track > div").evaluate(el=>el.style.width),"100%");
  await fill(page,"#chart-unit","m");assert.equal(await bars.nth(1).locator("strong").innerText(),"60 m");
  await undo(page);assert.equal(await bars.nth(1).locator("strong").innerText(),"60 kg");await redo(page);
  await page.getByRole("button",{name:"Select layer 3: chart"}).click();
  await page.locator("#layer-forward").click();
  assert.equal(await active.locator('[data-layer="3"]').evaluate(el=>el.classList.contains("layer-chart")),true);
  await active.locator('[data-field="elements.3.bars.1.label"]').fill("Verified Beta");await active.locator('[data-field="elements.3.bars.1.label"]').blur();
  await page.getByRole("button",{name:"Select layer 1: shape"}).click();
  await fill(page,"#shape-color","#f1e3dd");assert.equal(await active.locator('[data-layer="0"]').evaluate(el=>el.style.backgroundColor),"rgb(241, 227, 221)");
  await page.locator("#duplicate-layer").click();
  assert.equal(await active.locator(".layer-shape").count(),2);await page.locator("#delete-layer").click();assert.equal(await active.locator(".layer-shape").count(),1);
  await page.locator("#add-layer").selectOption("text");
  assert.equal(await active.locator(".layer-text").count(),2);await page.locator("#delete-layer").click();
  await page.locator("#add-layer").selectOption("chart");
  assert.equal(await active.locator(".layer-chart").count(),2);await page.locator("#delete-layer").click();
  await page.getByRole("button",{name:"Select layer 4: chart"}).click();await page.locator("#chart-add-bar").click();
  await page.getByRole("spinbutton",{name:"Value for New category"}).fill("12");await page.getByRole("spinbutton",{name:"Value for New category"}).blur();
  assert.equal(await active.locator(".canvas-chart-row").count(),3);await page.getByRole("button",{name:"Remove New category"}).click();assert.equal(await active.locator(".canvas-chart-row").count(),2);
  await page.locator("#new-image-file").setInputFiles({name:"added.png",mimeType:"image/png",buffer:pixel});
  await active.locator(".layer-image").nth(1).waitFor();assert.equal(await active.locator(".layer-image").count(),2);
  await undo(page);assert.equal(await active.locator(".layer-image").count(),1);
  await redo(page);assert.equal(await active.locator(".layer-image").count(),2);
  await page.getByRole("button",{name:"Select layer 5: image"}).click();await page.locator("#delete-layer").click();
  const plan=validatePresentation(await readPlan(page,cwd)),elements=plan.slides[1].elements;
  assert.deepEqual(elements.map(el=>el.type),["shape","text","image","chart"]);assert.equal(elements[3].bars[1].label,"Verified Beta");
  assert.equal(elements[3].bars[1].value,60);assert.equal(elements[3].unit,"m");assert.equal(elements[0].fill,"#f1e3dd");
  assert.match(elements[2].image.data,/^data:image\/jpeg/);
  const report=await runPresentation("Layer roundtrip",{cwd,slidePlan:path.join(cwd,"edited.json"),out:"layer-roundtrip"});
  assert.equal(report.presentation.checked,true);
  assert.deepEqual(errors,[]);
});

test("numeric data editor also updates preset bars and prevents deleting the final slide or layer",{skip:mediaSkip()},async t=>{
  const s=await setup(t,{title:"One chart",slides:[{layout:"bars",title:"Chart",bars:[{label:"Alpha",value:10},{label:"Beta",value:20}],unit:"kg"}]});if(!s)return;
  const {page,cwd,errors,active}=s;
  assert.equal(await page.locator("#delete-slide").isDisabled(),true);
  await active.locator(".bar strong").first().click();await page.getByRole("spinbutton",{name:"Value for Alpha"}).fill("40");await page.getByRole("spinbutton",{name:"Value for Alpha"}).blur();
  assert.equal(await active.locator(".track > div").first().evaluate(el=>el.style.width),"100%");
  assert.equal(await active.locator(".track > div").last().evaluate(el=>el.style.width),"50%");
  await page.locator("#chart-add-bar").click();assert.equal(await active.locator(".bar").count(),3);await page.getByRole("button",{name:"Remove New category"}).click();assert.equal(await active.locator(".bar").count(),2);
  const data=await readPlan(page,cwd);assert.equal(data.slides[0].bars[0].value,40);
  await page.locator("#add-slide").click();await page.getByRole("button",{name:"Select layer 1: text"}).click();assert.equal(await page.locator("#delete-layer").isDisabled(),true);assert.deepEqual(errors,[]);
});

test("Create with AI hands off the actual portable source and scoped insertion request without changing the deck",{skip:mediaSkip()},async t=>{
  const s=await setup(t);if(!s)return;const {page,cwd,errors}=s;
  await select(page,1);await page.locator("#ai-add-slide").click();
  assert.equal(await page.locator("#ai-slide-dialog").isVisible(),true);
  assert.match(await page.locator("#ai-placement").innerText(),/after slide 2: Results/);
  await page.locator("#ai-count").selectOption("2");
  await page.locator("#ai-brief").fill("Explain implementation milestones <carefully>");
  const instruction=await page.locator("#ai-instruction").inputValue();
  assert.match(instruction,/--insert-after 2 --count 2/);assert.match(instruction,/implementation milestones <carefully>/);
  const source=await download(page,cwd,"#ai-download","handoff.json");const plan=validatePresentation(JSON.parse(await readFile(source,"utf8")));
  assert.equal(plan.slides.length,3);assert.match(plan.slides[1].elements[3].image.data,/^data:image\/jpeg/);
  await page.locator("#ai-copy").click();await page.waitForFunction(()=>/Copied|selected/.test(document.querySelector("#ai-status").textContent));
  await page.locator("#close-ai-dialog").click();assert.equal(await page.locator(".slide-thumb").count(),3);
  assert.deepEqual(errors,[]);
});

test("history is bounded and coalesces a continuous drag into one reversible edit",{skip:mediaSkip()},async t=>{
  const s=await setup(t,{title:"History",slides:[canvas("One",[text("Title")])]});if(!s)return;const {page,active,errors}=s;
  await page.getByRole("button",{name:"Select layer 1: text"}).click();
  const handle=await active.locator(".selection-overlay .move-handle").boundingBox();
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(handle.x+handle.width/2+40,handle.y+handle.height/2+30,{steps:14});await page.mouse.up();
  assert.notEqual(await active.locator(".layer-text").evaluate(el=>el.style.left),"100px");
  await undo(page);assert.equal(await active.locator(".layer-text").evaluate(el=>el.style.left),"100px");assert.equal(await page.locator("#undo-edit").isDisabled(),true);
  await redo(page);await page.getByRole("button",{name:"Select layer 1: text"}).click();
  for(let i=0;i<35;i++)await fill(page,"#layer-y",200+i);
  let count=0;while(!(await page.locator("#undo-edit").isDisabled())){await undo(page);count++;assert.ok(count<=30);}
  assert.equal(count,30);assert.equal(await active.locator(".layer-text").evaluate(el=>el.style.top),"204px");
  assert.deepEqual(errors,[]);
});

test("desktop thumbnail drag reorders real slides, undo restores order and a composition chart can edit categories",{skip:mediaSkip()},async t=>{
  const fixture={title:"Composition",slides:[{layout:"title",title:"Cover"},{layout:"composition",title:"Data",blocks:[{type:"chart",x:1,y:1,w:12,h:6,bars:[{label:"A",value:5},{label:"B",value:10}]}]},{layout:"title",title:"Close"}]};
  const s=await setup(t,fixture);if(!s)return;const {page,active,cwd,errors}=s;
  await page.locator(".slide-thumb").nth(2).dragTo(page.locator(".slide-thumb").nth(0));
  assert.match(await page.locator(".slide-thumb").nth(0).getAttribute("aria-label"),/Close/);
  await undo(page);assert.match(await page.locator(".slide-thumb").nth(0).getAttribute("aria-label"),/Cover/);
  await select(page,1);await active.locator(".block-chart strong").first().click();
  await page.getByRole("spinbutton",{name:"Value for A"}).fill("20");await page.getByRole("spinbutton",{name:"Value for A"}).blur();
  await page.locator("#chart-add-bar").click();assert.equal(await active.locator(".block-chart > div").count(),3);
  await page.getByRole("button",{name:"Remove New category"}).click();
  const plan=validatePresentation(await readPlan(page,cwd));assert.equal(plan.slides[1].blocks[0].bars[0].value,20);assert.equal(plan.slides[1].blocks[0].bars.length,2);
  assert.deepEqual(errors,[]);
});

test("canvas command bar inserts, styles, scales and duplicates selected text without opening the inspector",{skip:mediaSkip()},async t=>{
  const plan={title:"Canvas tools",slides:[canvas("Canvas",[text("Existing",100,90,1200,120)]),{layout:"title",title:"Legacy slide"}]};
  const s=await setup(t,plan);if(!s)return;const {page,cwd,active,errors}=s;
  const bar=page.getByRole("toolbar",{name:"Canvas tools"});
  assert.equal(await bar.isVisible(),true);
  await bar.getByRole("button",{name:"＋ Text"}).click();
  const added=active.locator('[data-layer="1"]'),field=added.locator("[data-field]");
  assert.equal(await field.innerText(),"New text");
  assert.equal(await field.evaluate(el=>document.activeElement===el),true);
  await field.fill("Freshly styled");await field.blur();
  await bar.getByLabel("Text font").selectOption("display");
  await fill(page,"#canvas-font-size",44);
  await bar.getByRole("button",{name:"Bold"}).click();
  await bar.getByLabel("Text alignment").selectOption("center");
  await fill(page,"#canvas-text-color","#8c3450");
  assert.deepEqual(await added.evaluate(el=>[el.style.fontSize,el.style.fontWeight,el.style.textAlign,el.style.color]),["44px","700","center","rgb(140, 52, 80)"]);
  assert.equal(await page.locator("#layer-fontSize").inputValue(),"44");
  const handle=await added.locator(".handle-se").boundingBox();
  await page.keyboard.down("Shift");await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(handle.x+handle.width/2+40,handle.y+handle.height/2+10,{steps:5});await page.mouse.up();await page.keyboard.up("Shift");
  assert.ok(Number(await page.locator("#canvas-font-size").inputValue())>44);
  await undo(page);assert.equal(await added.evaluate(el=>el.style.fontSize),"44px");
  await field.click();await bar.getByRole("button",{name:"Duplicate"}).click();
  const copied=active.locator('[data-layer="2"]');
  assert.equal(await copied.locator("[data-field]").innerText(),"Freshly styled");
  assert.equal(await copied.evaluate(el=>el.style.color),"rgb(140, 52, 80)");
  await bar.getByRole("button",{name:"Delete"}).click();
  assert.equal(await active.locator(".layer-text").count(),2);
  await select(page,1);assert.equal(await bar.isVisible(),false);
  await select(page,0);assert.equal(await bar.isVisible(),true);
  const savedPlan=validatePresentation(await readPlan(page,cwd));
  assert.deepEqual(Object.fromEntries(["font","fontSize","weight","align","color"].map(k=>[k,savedPlan.slides[0].elements[1][k]])),{font:"display",fontSize:44,weight:700,align:"center",color:"#8c3450"});
  const saved=await download(page,cwd,"#download-html","toolbar-edited.html");
  const serialized=await readFile(saved,"utf8");assert.doesNotMatch(serialized,/<div id="canvas-tools"/);assert.doesNotMatch(serialized,/<style id="canvas-tool-styles"/);
  await page.goto(pathToFileURL(saved).href);assert.equal(await bar.isVisible(),false);await page.locator("#start-edit").click();
  await active.locator('[data-field="elements.1.text"]').click();
  assert.equal(await page.locator("#canvas-text-color").inputValue(),"#8c3450");assert.equal(await page.locator("#canvas-font-size").inputValue(),"44");
  assert.equal(await page.locator("#canvas-tools").count(),1);
  await page.setViewportSize({width:390,height:844});assert.equal(await bar.isVisible(),true);
  assert.deepEqual(errors,[]);
});
