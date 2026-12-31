import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mediaSkip } from "./helpers/media.js";
import { contrastRatio } from "@launchclip/core/catalog-b-base.mjs";
import { registeredFamily } from "@launchclip/core/fonts.mjs";
import { DESIGN_WORLD_NAMES, PRESENTATION_WORLDS, resolvePalette, paletteRole, worldBrand } from "../src/make/presentation_theme.js";
import { presentationStyle, presentationAssetBrief } from "../src/make/presentation_assets.js";
import { renderPresentationHtml, runPresentation, validatePresentation } from "../src/make/presentation.js";
const plan={title:"Tides",designWorld:"tidepool",slides:[
 {layout:"canvas",title:"Tides",background:"@bg",elements:[
  {type:"shape",shape:"rect",x:0,y:0,w:640,h:1080,fill:"@primary"},
  {type:"text",text:"Ocean tides",font:"display",fontSize:84,x:65,y:160,w:520,h:300,color:"@on-primary"},
  {type:"text",text:"Moon gravity → ocean tides",font:"body",fontSize:47,x:700,y:150,w:1100,h:250,color:"@ink"},
  {type:"shape",shape:"rect",x:700,y:660,w:500,h:180,fill:"#ABCDEF"}]},
 {layout:"title",title:"Our ocean",body:"A new perspective"}]};
const fixture=async t=>{
 const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-brand-"));
 t.after(()=>rm(cwd,{recursive:true,force:true}));
 const file=path.join(cwd,"plan.json");await writeFile(file,JSON.stringify(plan));return {cwd,file};
};
test("all original design worlds have valid registered fonts and readable semantic pairs",()=>{
 assert.equal(DESIGN_WORLD_NAMES.length,10);
 for(const [name,world] of Object.entries(PRESENTATION_WORLDS)){
  for(const font of Object.values(world.fonts))assert.ok(registeredFamily(font),name);
  const p=resolvePalette(world.colors);
  for(const [surface,ink] of [["bg","ink"],["paper","on-paper"],["panel","on-panel"],["primary","on-primary"],["secondary","on-secondary"],["accent","on-accent"],["cover","on-cover"],["bg","muted"],["bg","accent-text"],["panel","accent-text"]])
   assert.ok(contrastRatio(p[surface],p[ink])>=4.5,name+" "+surface+"/"+ink);
 }
 const custom=resolvePalette({bg:"#888888",ink:"#999999",primary:"#00ff00",accent:"#ffbb00"});
 assert.ok(contrastRatio(custom.bg,custom.ink)>=4.5);
 assert.ok(!paletteRole("@x;background:red"));
});
test("semantic colours compile safely and legacy hex/gradients remain accepted",async()=>{
 const style=await presentationStyle(plan,{},process.cwd());
 assert.deepEqual(style.brand,worldBrand("tidepool"));
 assert.match(style.css,/--design-primary:#176B73/);
 assert.match(style.css,/STIX Two Math/);
 const html=renderPresentationHtml(validatePresentation(plan),{styleCss:style.css});
 assert.match(html,/background:var\(--design-primary\)/);
 assert.match(html,/color:var\(--design-on-primary\)/);
 const copy=structuredClone(plan);copy.slides[0].background={from:"@bg",to:"@secondary",angle:90};
 assert.match(renderPresentationHtml(validatePresentation(copy)),/linear-gradient\(90deg,var\(--design-bg\),var\(--design-secondary\)\)/);
 copy.slides[0].elements[1].color="@not-a-role";
 assert.throws(()=>validatePresentation(copy),/known palette role/);
 assert.throws(()=>validatePresentation({...plan,designWorld:"unknown"}),/unknown designWorld/);
 const custom=await presentationStyle({...plan,brand:{colors:{bg:"#101010",ink:"#FFFFFF",primary:"#28BB8A"},fonts:{display:"Inter",body:"DM Sans",meta:"Inter"}}},{},process.cwd());
 assert.equal(custom.brand.colors.primary,"#28BB8A");
 assert.match(custom.css,/--design-primary:#28BB8A/);
});
test("actual make plan-only freezes a design world, embedded fonts, and linked colour roles without a model call",async t=>{
 const {cwd,file}=await fixture(t);
 const report=await runPresentation("Tides",{cwd,slidePlan:file,out:"output",planOnly:true},{env:{},client:{client:{runStructured:()=>assert.fail("authored deck is offline")}}});
 assert.equal(report.presentation.design_world,"tidepool");
 const out=JSON.parse(await readFile(path.join(report.project,"PRESENTATION.json"),"utf8"));
 assert.deepEqual(out.brand,worldBrand("tidepool"));
 assert.equal(out.slides[0].elements[0].fill,"@primary");
});
test("visual assets are directed to the placement and palette instead of generic photographic footage",()=>{
 const b=presentationAssetBrief({id:"slide-1",image:{prompt:"Gouache Earth and Moon, no labels"},width:800,height:1000,plan:{...plan,direction:{artDirection:"Book illustration"}},brand:worldBrand("tidepool")});
 assert.equal(b.kind,"presentation");assert.equal(b.video,null);assert.deepEqual(b.steps,["image"]);
 assert.match(b.image.prompt,/gouache/i);assert.match(b.image.prompt,/#F8F2DF/);assert.match(b.image.prompt,/800×1000/);
 assert.doesNotMatch(b.image.prompt,/lower third|photographic, naturally lit shot/);
 assert.notEqual(b.brief_hash,presentationAssetBrief({id:"slide-1",image:{prompt:"Gouache landscape"},width:800,height:1000,plan,brand:worldBrand("tidepool")}).brief_hash);
});
test("headless creative route locks the selected design world across plan generation",async t=>{
 const {cwd}=await fixture(t);const requests=[];
 const report=await runPresentation("Explain tides",{cwd,out:"headless",planOnly:true},{env:{},client:{provider:"test",model:"mock",client:{async runStructured(q){requests.push(q);return q.schemaName==="launchclip_presentation_direction"
  ?{value:{direction_json:JSON.stringify({designWorld:"tidepool",direction:{audience:"Year 6",objective:"Teach",response:"Curiosity",thesis:"Tides",narrative:"Teaching",artDirection:"Painted atlas"},outline:[{claim:"Tides",intent:"Teach",visual:"Illustrated earth"}]})}}
  :{value:{presentation_json:JSON.stringify({...plan,designWorld:"electric-press"})}};}}}});
 assert.equal(report.presentation.design_world,"tidepool");
 assert.match(requests[0].instructions,/tidepool/);
 assert.match(requests[1].input,/tidepool/);
});
test("brand editor live colour changes retain overrides, history and checked source re-export",{skip:mediaSkip()},async t=>{
 const {recorderAvailability}=await import("../src/demo/record.js");
 const {chromium,executablePath,reasons}=await recorderAvailability();
 if(!chromium||!executablePath)return t.skip(reasons.join("; "));
 const {cwd,file}=await fixture(t);
 const res=await runPresentation("Tides",{cwd,slidePlan:file,out:"source",planOnly:true});
 const browser=await chromium.launch({executablePath,headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1580,height:1000},acceptDownloads:true});page.setDefaultTimeout(15000);const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.join(res.project,"presentation.html")).href);
 await page.locator("#start-edit").click();
 const first=page.locator("#deck-pages .editor-active [data-layer='0']");
 const rgb=el=>el.evaluate(n=>getComputedStyle(n).backgroundColor);
 const original=await rgb(first);
 const input=page.getByLabel("Brand primary colour");
 await input.fill("#A52F69");
 assert.equal(await rgb(first),"rgb(165, 47, 105)");
 assert.equal(await rgb(page.locator("#deck-pages .editor-active [data-layer='3']")),"rgb(171, 205, 239)");
 await page.locator("#undo-edit").click();assert.equal(await rgb(first),original);
 await page.locator("#redo-edit").click();assert.equal(await rgb(first),"rgb(165, 47, 105)");
 const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#download-plan").click()]);
 const dest=path.join(cwd,"edited.json");await download.saveAs(dest);
 const saved=JSON.parse(await readFile(dest,"utf8"));assert.equal(saved.brand.colors.primary,"#a52f69");assert.equal(saved.slides[0].elements[0].fill,"@primary");
 const checked=await runPresentation("Tides",{cwd,slidePlan:dest,out:"reexport"});
 assert.equal(checked.presentation.checked,true);
 assert.deepEqual(errors,[]);
});
test("checked export identifies a specific overflowing canvas layer with measured repair details",{skip:mediaSkip()},async t=>{
 const {recorderAvailability}=await import("../src/demo/record.js");
 const {chromium,executablePath,reasons}=await recorderAvailability();
 if(!chromium||!executablePath)return t.skip(reasons.join("; "));
 const {cwd}=await fixture(t);
 const invalid=structuredClone(plan);invalid.slides[0].elements[1].text="A very long heading".repeat(20);
 const file=path.join(cwd,"overflow.json");await writeFile(file,JSON.stringify(invalid));
 await assert.rejects(runPresentation("Overflow",{cwd,slidePlan:file,out:"bad"}),/slide 1 layer 2: Rendered text/);
 const issues=JSON.parse(await readFile(path.join(cwd,"bad","presentation-layout-issues.json"),"utf8"));
 const issue=issues.issues.find(i=>i.slide===1&&i.layer===2&&i.kind==="text-overflow");
 assert.ok(issue?.actual.h>issue?.box.h);
});
