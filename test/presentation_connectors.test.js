import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { validatePresentation, renderPresentationHtml, runPresentation } from "../src/make/presentation.js";
import { connectorArtwork } from "../src/make/presentation_connector.js";
import { visibleText } from "../eval/presentation-benchmark.mjs";
import { mediaSkip } from "./helpers/media.js";

const connector={type:"connector",x:150,y:400,w:880,h:220,points:[{x:5,y:55},{x:55,y:55},{x:55,y:80},{x:95,y:80}],arrow:"end",color:"@primary",strokeWidth:5,dash:"dashed",label:{text:"Response via service",x:50,y:20,fontSize:28}};
const plan={title:"Route proof",slides:[{layout:"canvas",title:"Route proof",elements:[{type:"text",x:100,y:100,w:1600,h:150,text:"The client sends a request",fontSize:70},connector]}]};
const altered=patch=>{const next=structuredClone(plan);Object.assign(next.slides[0].elements[1],patch);return next;};

test("ordered directions yield correct arrowhead tips and preserve palette and editable labels",()=>{
  const html=connectorArtwork(connector);
  assert.match(html,/points="44,121 484,121 484,176 836,176"/);
  assert.match(html,/connector-arrow" points="836,176 817,184.25 817,167.75"/);
  assert.match(html,/stroke="var\(--design-primary\)"/);
  assert.match(html,/stroke-dasharray="15 10"/);
  const reverse=connectorArtwork({...connector,points:[...connector.points].reverse()});
  assert.match(reverse,/connector-arrow" points="44,121 /);
  assert.equal((connectorArtwork({...connector,arrow:"both"}).match(/class="connector-arrow"/g)||[]).length,2);
  assert.doesNotMatch(connectorArtwork({...connector,arrow:"none"}),/class="connector-arrow"/);
  assert.match(renderPresentationHtml(validatePresentation(plan)),/Response via service/);
  assert.ok(visibleText(plan).includes("Response via service"));
  assert.match(connectorArtwork({...connector,label:{...connector.label,text:"<script>alert(1)</script>"}}),/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test("connector rejects invalid routes, bounds, degenerate arrowheads, style injection and malformed labels",()=>{
  for(const patch of [
    {points:[{x:5,y:50}]},{points:[{x:5,y:50},{x:101,y:50}]},
    {points:[{x:5,y:50},{x:5,y:50}]},{points:[{x:5,y:50},{x:6,y:50}]},
    {points:[{x:0,y:50},{x:95,y:50}]},{arrow:"down"},{dash:"broken"},
    {color:"red;display:none"},{strokeWidth:50},{label:{text:"",x:50,y:25}},
    {label:{text:"One\nTwo",x:50,y:25}},{label:{text:"Text",x:50,y:1}},
    {label:{text:"Text",x:50,y:25,color:"url(https://bad.invalid)"}},{w:10}
  ])assert.throws(()=>validatePresentation(altered(patch)),/connector/);
});

test("browser edits direction, route geometry, style and label; exported source round-trips", {skip:mediaSkip()},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();
  if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"lc-connector-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  await writeFile(path.join(cwd,"plan.json"),JSON.stringify(plan));
  const report=await runPresentation("Route proof",{cwd,slidePlan:"plan.json",out:"original"});
  assert.equal(report.presentation.checked,true);
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:1100},acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    await page.locator("#start-edit").click();
    await page.getByRole("button",{name:"Select layer 2: connector"}).click();
    const active=page.locator("#deck-pages .editor-active");
    const arrow=active.locator(".connector-arrow");
    assert.match(await arrow.getAttribute("points"),/^836,176 /);
    await page.locator("#connector-reverse").click();
    assert.match(await arrow.getAttribute("points"),/^44,121 /);
    await page.locator("#connector-arrow").selectOption("both");
    assert.equal(await arrow.count(),2);
    await page.locator("#connector-add-point").click();
    assert.equal(await page.locator("#connector-points .connector-point").count(),5);
    const set=async(selector,value)=>{const el=page.locator(selector);await el.fill(String(value));await el.blur();};
    await page.getByRole("spinbutton",{name:"Point 1 X"}).fill("101");
    await page.getByRole("spinbutton",{name:"Point 1 X"}).blur();
    assert.equal(await page.getByRole("spinbutton",{name:"Point 1 X"}).inputValue(),"95");
    await set("#connector-label","Validated return");
    await set("#connector-color","@accent");
    await page.locator("#connector-dash").selectOption("solid");
    await set("#layer-w",900);
    assert.match(await active.locator(".canvas-connector").getAttribute("viewBox"),/900 220$/);
    assert.equal(await active.locator(".connector-label").textContent(),"Validated return");
    assert.equal(await active.locator(".connector-path").getAttribute("stroke"),"var(--design-accent)");
    await page.locator("#undo-edit").click();
    assert.match(await active.locator(".canvas-connector").getAttribute("viewBox"),/880 220$/);
    await page.locator("#redo-edit").click();
    assert.match(await active.locator(".canvas-connector").getAttribute("viewBox"),/900 220$/);
    const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#download-plan").click()]);
    await download.saveAs(path.join(cwd,"edited.json"));
    const output=validatePresentation(JSON.parse(await readFile(path.join(cwd,"edited.json"),"utf8")));
    const [original,edited]=output.slides[0].elements;
    assert.equal(original.text,plan.slides[0].elements[0].text);
    assert.equal(edited.label.text,"Validated return");assert.equal(edited.arrow,"both");assert.equal(edited.points.length,5);assert.equal(edited.color,"@accent");assert.equal(edited.w,900);
    const result=await runPresentation("Edited",{cwd,slidePlan:"edited.json",out:"edited"});
    assert.equal(result.presentation.checked,true);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
