import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderPresentationHtml, validatePresentation, runPresentation } from "../src/make/presentation.js";
import { mediaSkip } from "./helpers/media.js";

const chart = {type:"chart",x:100,y:220,w:780,h:420,fontSize:28,axisMax:100,unit:"%",color:"@primary",target:{value:95,label:"Service target"},bars:[{label:"North",value:98},{label:"West",value:89,highlight:"@secondary"},{label:"South",value:93}]};
const table = {type:"table",x:950,y:220,w:860,h:420,fontSize:30,headers:["Site","Service"],rows:[["North","98%"],["West","89%"],["South","93%"]],emphasisRows:[2],emphasisColor:"@accent"};
const plan = {title:"Service review",designWorld:"operating-room",slides:[{layout:"canvas",title:"Service review",elements:[
  {type:"text",x:100,y:80,w:1400,h:110,fontSize:72,text:"Service review"},chart,table,
  {type:"text",x:100,y:760,w:1500,h:120,fontSize:34,text:"Target is 95%; values exclude returns."}
]}]};
const data = (field, value, layer=1) => {
  const sample=structuredClone(plan);
  if(value===undefined)delete sample.slides[0].elements[layer][field];else sample.slides[0].elements[layer][field]=value;
  return sample;
};

test("empty optional speaker notes are harmless without weakening required text",()=>{
  for(const notes of ["","   "])assert.doesNotThrow(()=>validatePresentation({title:"Deck",slides:[{layout:"title",title:"Title",notes}]}));
  assert.throws(()=>validatePresentation({title:"Deck",slides:[{layout:"title",title:"Title",notes:5}]}),/notes must be text/);
  assert.throws(()=>validatePresentation({title:"Deck",slides:[{layout:"title",title:"",notes:""}]}),/title/);
  assert.throws(()=>validatePresentation({title:"Deck",slides:[{layout:"visual",title:"Title",image:{src:"photo.png",alt:""},notes:""}]}),/image alt/);
});
test("fixed axes and target are validated; highlight roles and row indices cannot inject CSS or exceed domain",()=>{
  assert.deepEqual(validatePresentation(plan),plan);
  for(const axisMax of [0,-1,97,null,"100",Infinity])assert.throws(()=>validatePresentation(data("axisMax",axisMax)),/axisMax/);
  assert.throws(()=>validatePresentation(data("axisMax",undefined)),/target requires axisMax/);
  for(const target of [{value:101,label:"Target"},{value:-1,label:"Target"},{value:95,label:""},{value:95},null])assert.throws(()=>validatePresentation(data("target",target)),/target requires/);
  assert.throws(()=>validatePresentation(data("bars",[{label:"West",value:101},{label:"Other",value:99}])),/axisMax/);
  assert.throws(()=>validatePresentation(data("bars",[{label:"West",value:89,highlight:"red;display:none"},{label:"Other",value:99}])),/highlight/);
  for(const rows of [[0],[4],[2,2],["2"],null])assert.throws(()=>validatePresentation(data("emphasisRows",rows,2)),/emphasisRows/);
  assert.throws(()=>validatePresentation(data("emphasisColor","@ink",2)),/emphasisColor/);
});

test("fixed axis renders original values, target and risk-row emphasis, legacy scale remains automatic",()=>{
  const html=renderPresentationHtml(validatePresentation(plan));
  assert.match(html,/width:89%;background:var\(--design-secondary\)/);
  assert.match(html,/canvas-target" style="left:95%"/);
  assert.match(html,/Service target: 95 %/);
  assert.match(html,/>100 %<\/span>/);
  assert.match(html,/class="emphasized-row"/);
  const legacy=structuredClone(plan);
  delete legacy.slides[0].elements[1].axisMax;
  delete legacy.slides[0].elements[1].target;
  delete legacy.slides[0].elements[1].bars[1].highlight;
  delete legacy.slides[0].elements[2].emphasisRows;
  const old=renderPresentationHtml(validatePresentation(legacy));
  assert.match(old,/style="width:100%"/);
  assert.doesNotMatch(old,/class="canvas-target"/);
  assert.doesNotMatch(old,/class="emphasized-row"/);
});

test("actual browser edits scale, target, values and emphasis, rejects bad input, and exports identical facts",{skip:mediaSkip()},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();
  if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"lc-data-proof-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  await writeFile(path.join(cwd,"input.json"),JSON.stringify(plan));
  const report=await runPresentation("Service review",{cwd,slidePlan:"input.json",out:"original"});
  assert.equal(report.presentation.checked,true);
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:1100},acceptDownloads:true});
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    const active=page.locator("#deck-pages .editor-active");
    await page.locator("#start-edit").click();
    await page.getByRole("button",{name:"Select layer 2: chart"}).click();
    const set=async(name,value)=>{const el=page.locator(name);await el.fill(String(value));await el.blur();};
    const bar=active.locator(".canvas-chart-row").nth(1).locator(".canvas-track > div");
    assert.equal(await bar.evaluate(e=>e.style.width),"89%");
    const ratios=await active.locator(".canvas-chart-row").nth(1).evaluate(row=>{
      const track=row.querySelector(".canvas-track").getBoundingClientRect(),fill=row.querySelector(".canvas-track > div").getBoundingClientRect(),target=row.querySelector(".canvas-target").getBoundingClientRect();
      return [fill.width/track.width,(target.left+target.width/2-track.left)/track.width];
    });
    assert.ok(Math.abs(ratios[0]-.89)<.005);assert.ok(Math.abs(ratios[1]-.95)<.005);
    await page.getByRole("spinbutton",{name:"Value for West"}).fill("101");
    await page.getByRole("spinbutton",{name:"Value for West"}).blur();
    assert.equal(await page.getByRole("spinbutton",{name:"Value for West"}).inputValue(),"89");
    await set("#chart-axis-max",90);
    assert.equal(await page.locator("#chart-axis-max").inputValue(),"100");
    await set("#chart-target-value",110);
    assert.equal(await page.locator("#chart-target-value").inputValue(),"95");
    await set("#chart-axis-max",120);
    await set("#chart-target-value",96);
    await set("#chart-target-label","Revised target");
    await page.getByRole("spinbutton",{name:"Value for West"}).fill("90");
    await page.getByRole("spinbutton",{name:"Value for West"}).blur();
    assert.equal(await bar.evaluate(e=>e.style.width),"75%");
    assert.equal(await active.locator(".canvas-target").nth(1).evaluate(e=>e.style.left),"80%");
    assert.match(await active.locator(".canvas-chart-axis").innerText(),/Revised target: 96 %/);
    await page.getByRole("combobox",{name:"Highlight West"}).selectOption("@accent");
    assert.equal(await bar.evaluate(e=>e.style.background),"var(--design-accent)");
    await page.locator("#chart-add-bar").click();
    assert.equal(await active.locator(".canvas-chart-row").count(),4);
    assert.equal(await active.locator(".canvas-target").count(),4);
    await page.getByRole("button",{name:"Remove New category"}).click();
    assert.equal(await active.locator(".canvas-target").count(),3);
    await page.getByRole("button",{name:"Select layer 3: table"}).click();
    await page.getByRole("checkbox",{name:"Emphasize row 2"}).uncheck();
    await page.getByRole("checkbox",{name:"Emphasize row 3"}).check();
    await page.locator("#table-emphasis-color").selectOption("@secondary");
    assert.equal(await active.locator(".canvas-table .emphasized-row").innerText(),"South\t93%");
    const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#download-plan").click()]);
    const edited=path.join(cwd,"edited.json");await download.saveAs(edited);
    const result=validatePresentation(JSON.parse(await readFile(edited,"utf8")));
    const [title,c,tb,caveat]=result.slides[0].elements;
    assert.equal(title.text,plan.slides[0].elements[0].text);assert.equal(caveat.text,plan.slides[0].elements[3].text);
    assert.deepEqual(c.target,{value:96,label:"Revised target"});assert.equal(c.axisMax,120);assert.equal(c.bars[1].value,90);assert.equal(c.bars[1].highlight,"@accent");
    assert.deepEqual(tb.rows,table.rows);assert.deepEqual(tb.emphasisRows,[3]);assert.equal(tb.emphasisColor,"@secondary");
    const exported=await runPresentation("Edited",{cwd,slidePlan:"edited.json",out:"edited"});
    assert.equal(exported.presentation.checked,true);
    assert.equal((await readFile(path.join(exported.project,"slides/slide-01.png"))).readUInt32BE(16),1920);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
