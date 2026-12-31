import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runCli } from "../src/cli.js";
import { reviewPresentation } from "../src/make/presentation_review.js";
import { mediaSkip } from "./helpers/media.js";

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const summary = slide => ({ slide, visual: [], fidelity: [] });
const plan = { title: "Operational facts", slides: [
  { layout:"title", title:"Operational facts", body:"Actual results, not targets" },
  { layout:"table", title:"Weekly totals", headers:["Site","Actual"], rows:[["North","$3,800"],["West","89.0%"]], source:"Unadjusted figures; excludes returns" },
  ...[3,4,5].map(n => ({layout:"content",title:`Detail ${n}`,items:[`Measure ${n}: ${n} kg`]}))
] };

async function fixture(t) {
  const project = await mkdtemp(path.join(os.tmpdir(),"presentation-review-"));
  t.after(() => rm(project,{recursive:true,force:true}));
  const files = { plan:"PRESENTATION.json", contact_sheet:"contact-sheet.png", stills:plan.slides.map((_,i)=>`slides/slide-${i+1}.png`) };
  await mkdir(path.join(project,"slides"));
  await writeFile(path.join(project,files.plan),JSON.stringify(plan));
  for (const file of [files.contact_sheet,...files.stills]) await writeFile(path.join(project,file),file);
  return {project,files,plan,prompt:"Preserve all numbers, units and caveats"};
}
const model = runStructured => ({provider:"openai",model:"gpt-5.6-luna",vision:true,client:{runStructured}});
const priced = {input_tokens:400,output_tokens:200};
test("review packet is offline unless explicit and matches exact source and image evidence",async t=>{
  const args=await fixture(t);
  const before=await readFile(path.join(args.project,args.files.plan));
  const receipt=await reviewPresentation({...args,adapters:{criticClient:model(()=>assert.fail("implicit paid critic"))}});
  assert.equal(receipt.status,"pending-human-review");
  assert.equal(receipt.calls,0);
  assert.equal(receipt.source.sha256,digest(before));
  assert.equal(receipt.contact_sheet.sha256,digest(Buffer.from(args.files.contact_sheet)));
  assert.deepEqual(receipt.slides.map(s=>s.status),Array(5).fill("pending"));
  assert.deepEqual(await readFile(path.join(args.project,args.files.plan)),before);
});
test("explicit review sends the actual pixels in bounded batches, separates findings, never edits source",async t=>{
  const args=await fixture(t);
  const before=await readFile(path.join(args.project,args.files.plan));
  const calls=[];
  const receipt=await reviewPresentation({...args,options:{critic:true,maxCostUsd:2},adapters:{criticClient:model(async request=>{
    calls.push(request);
    const slides=calls.length===1?[1,2,3,4]:[5];
    return {usage:priced,value:{slides:slides.map(slide=>slide===2?{
      slide,visual:[{category:"typography",severity:"major",observation:"Small table",repair:"Increase usable table width"}],
      fidelity:[{category:"legibility",severity:"blocking",observation:"Caveat too small",repair:"Enlarge caveat without editing it"}]
    }:summary(slide))}};
  })}});
  assert.equal(receipt.status,"model-reviewed-human-confirmation-required");
  assert.equal(receipt.reviewed,5);
  assert.equal(calls.length,2);
  assert.deepEqual(calls.map(c=>c.images.length),[5,1]);
  assert.equal(calls[0].images[0].url,`data:image/png;base64,${Buffer.from(args.files.contact_sheet).toString("base64")}`);
  assert.match(calls[0].input,/89\.0%/);
  assert.match(calls[0].input,/excludes returns/);
  assert.equal(receipt.slides[1].visual[0].severity,"major");
  assert.equal(receipt.slides[1].fidelity[0].severity,"blocking");
  assert.deepEqual(await readFile(path.join(args.project,args.files.plan)),before);
});
test("malformed review cannot claim completed coverage; unaffordable and unpriced requests stop",async t=>{
  const args=await fixture(t);
  const invalid=await reviewPresentation({...args,options:{critic:true,maxCostUsd:2},adapters:{criticClient:model(async()=>({usage:priced,value:{slides:[summary(1),summary(2),summary(3),summary(100)]}}))}});
  assert.equal(invalid.status,"model-review-unavailable");
  assert.equal(invalid.reviewed,0);
  const partial=await reviewPresentation({...args,options:{critic:true,maxCostUsd:0.000001},adapters:{criticClient:model(async()=>({usage:priced,value:{slides:[1,2,3,4].map(summary)}}))}});
  assert.equal(partial.status,"partial-model-review");
  assert.equal(partial.calls,1);
  assert.equal(partial.reviewed,4);
  assert.equal(partial.slides[4].status,"pending");
  const unpriced=await reviewPresentation({...args,options:{critic:true,maxCostUsd:2},adapters:{criticClient:model(async()=>({value:{slides:[1,2,3,4].map(summary)}}))}});
  assert.equal(unpriced.status,"partial-model-review");
  assert.equal(unpriced.calls,1);
  assert.equal(unpriced.budget.pricing_complete,false);
  for (const maxCostUsd of [undefined,0,true]) {
    const missing=await reviewPresentation({...args,options:{critic:true,maxCostUsd},adapters:{env:{},criticClient:model(()=>assert.fail("critic without explicit positive budget"))}});
    assert.equal(missing.calls,0);
    assert.equal(missing.status,"model-review-unavailable");
  }
  const configured=await reviewPresentation({...args,options:{critic:true},adapters:{env:{LAUNCHCLIP_MAX_COST_USD:"2"},criticClient:model(async request=>({usage:priced,value:{slides:(request.images.length===5?[1,2,3,4]:[5]).map(summary)}}))}});
  assert.equal(configured.reviewed,5);
  const denied=await reviewPresentation({...args,options:{critic:true,maxCostUsd:"none"},adapters:{criticClient:model(()=>assert.fail("unbounded critic"))}});
  assert.equal(denied.calls,0);
  assert.equal(denied.status,"model-review-unavailable");
});
test("actual make CLI reviewed PNGs are delivery size and a blocking geometry error never invokes critic",{skip:mediaSkip()},async t=>{
  const args=await fixture(t);
  const project=path.join(args.project,"checked");
  const calls=[];
  let stdout="";
  const io={stdout:{write:x=>stdout+=x},stderr:{write(){}},productionAdapters:{make:{criticClient:model(async request=>{
    calls.push(request);
    for (const image of request.images) {
      const bytes=Buffer.from(image.url.split(",")[1],"base64");
      assert.ok([1500,1920].includes(bytes.readUInt32BE(16)));
      if (bytes.readUInt32BE(16)===1920) assert.equal(bytes.readUInt32BE(20),1080);
    }
    return {usage:priced,value:{slides:(calls.length===1?[1,2,3,4]:[5]).map(summary)}};
  })}}};
  await runCli(["make","Operational facts","--format","presentation","--slide-plan",path.join(args.project,args.files.plan),"--out",project,"--critic","--max-cost-usd","2","--json"],io);
  const report=JSON.parse(stdout), receipt=JSON.parse(await readFile(path.join(project,"presentation-review.json"),"utf8"));
  assert.equal(report.presentation.checked,true);
  assert.equal(receipt.status,"model-reviewed-human-confirmation-required");
  assert.equal(receipt.reviewed,5);
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(await readFile(path.join(project,"PRESENTATION.json"),"utf8")).slides,plan.slides);
  for (const evidence of [receipt.contact_sheet,...receipt.slides]) assert.equal(evidence.sha256,digest(await readFile(path.join(project,evidence.file))));
  const bad={title:"Overlap",slides:[{layout:"canvas",title:"Overlap",elements:[{type:"text",text:"Exact fact: 89.0%",x:50,y:50,w:500,h:200,fontSize:55},{type:"text",text:"Exact caveat",x:60,y:60,w:500,h:200,fontSize:55}]}]};
  const badFile=path.join(args.project,"bad.json");
  await writeFile(badFile,JSON.stringify(bad));
  await assert.rejects(runCli(["make","Overlap","--format","presentation","--slide-plan",badFile,"--out",path.join(args.project,"bad"),"--critic","--json"],io),/overflow/);
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(await readFile(path.join(args.project,"bad","PRESENTATION.json"),"utf8")).slides,bad.slides);
});
