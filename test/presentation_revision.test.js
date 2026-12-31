import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, symlink, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyPresentationRevision, applyPresentationInsertion, parseInsertion, parseRevisionSlides, revisePresentation } from "../src/make/presentation_revision.js";
import { runPresentation } from "../src/make/presentation.js";
import { mediaSkip } from "./helpers/media.js";

const embedded = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDbcAAAAASUVORK5CYII=";
const photo=path.resolve("examples/story/cinematic-16x9/assets/photos/dawn-ridge.jpg");
const head={title:"Quarterly review",theme:"professional",style:"minimal-tech",brand:{colors:{bg:"#f6f7fa",ink:"#14213c",primary:"#253c6b",accent:"#0a4775"},fonts:{display:"Space Grotesk",body:"Inter",meta:"DM Sans"}},direction:{audience:"Leadership",objective:"Review decisions",response:"Agree priorities",thesis:"Focus on delivery",narrative:"Evidence and decision",artDirection:"Clean editorial and warm photos"}};
const deck={...head,slides:[
  {layout:"title",title:"Quarterly review",body:"Review the plan",seconds:1,notes:"Open with priorities"},
  {layout:"title",title:"Our view",image:{src:"media/original.jpg",alt:"Mountain at sunrise",position:"right",size:"half",fit:"cover"},seconds:1},
  {layout:"content",title:"Decision",items:["Ship the pilot","Keep support staffed"],image:{data:embedded,alt:"A small pixel",fit:"contain",position:"right"},seconds:1,source:"Internal notes"}
]};
const edit=(slide, field, value)=>({slide,edits:[{path:[field],value}]});
const digest=value=>createHash("sha256").update(value).digest("hex");
const readJson=async p=>JSON.parse(await readFile(p,"utf8"));
const pretty=object=>JSON.stringify(object,null,2)+"\n";
async function workspace(t){
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-revision-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  const source=path.join(cwd,"original");await mkdir(path.join(source,"media"),{recursive:true});
  await writeFile(path.join(source,"PRESENTATION.json"),pretty(deck));
  const bytes=await readFile(photo);await writeFile(path.join(source,"media/original.jpg"),bytes);
  await writeFile(path.join(source,"presentation.html"),"original must not be touched");
  const assetRoot=path.join(cwd,"new");await mkdir(path.join(assetRoot,"team"),{recursive:true});
  await writeFile(path.join(assetRoot,"team/pixel.png"),Buffer.from(embedded.split(",")[1],"base64"));
  return {cwd,source,bytes,assetRoot,patch:path.join(cwd,"patch.json")};
}

// Strict target selection and existing-field edits are independent of the model.
test("revision target parser, insertion cap and exact patch scope reject ambiguity",()=>{
  assert.deepEqual(parseRevisionSlides("3, 1",3),[1,3]);
  for(const bad of [undefined,"","0","4","1,1","2-3","1,","1.5","01","1,a"]){assert.throws(()=>parseRevisionSlides(bad,3));}
  assert.deepEqual(parseInsertion("0",undefined,3),{after:0,count:1});
  assert.deepEqual(parseInsertion("3","2",3),{after:3,count:2});
  for(const [after,count] of [["4","1"],["-1","1"],["1","0"],["1","38"],["1","1.5"]])assert.throws(()=>parseInsertion(after,count,3));
  const patch={slides:[{slide:3,edits:[{path:["items",0],value:"Revised pilot"}]}]};
  const changed=applyPresentationRevision(deck,[3],patch);assert.equal(changed.slides[2].items[0],"Revised pilot");
  assert.deepEqual(changed.slides.slice(0,2),deck.slides.slice(0,2));assert.deepEqual(deck.slides[2].items,["Ship the pilot","Keep support staffed"]);
  for(const bad of [
    {slides:[edit(1,"title","bad")]}, {slides:[edit(3,"title","good"),edit(2,"title","bad")]}, {slides:[edit(3,"title","good")],theme:"dark"},
    {slides:[{slide:3,replace:deck.slides[2],edits:[{path:["title"],value:"bad"}]}]},
    {slides:[{slide:3,edits:[{path:["items","0"],value:"bad"}]}]},
    {slides:[{slide:3,edits:[{path:["items",5],value:"bad"}]}]},
    {slides:[{slide:3,edits:[{path:["missingField"],value:"bad"}]}]},
    {slides:[{slide:3,edits:[{path:["__proto__"],value:{bad:true}}]}]},
    {slides:[{slide:3,replace:{layout:"canvas",title:"bad",elements:[{type:"text",x:1900,y:0,w:500,h:100,text:"bad",fontSize:30}]}}]}
  ])assert.throws(()=>applyPresentationRevision(deck,[3],bad));
  const inserted=applyPresentationInsertion(deck,{after:1,count:1},{insert:[{layout:"title",title:"Inserted"}]});
  assert.deepEqual(inserted.slides.filter((_,i)=>i!==1),deck.slides);
  assert.throws(()=>applyPresentationInsertion(deck,{after:1,count:1},{insert:[{layout:"title",title:"new"}],slides:[edit(1,"title","bad")]}));
  assert.throws(()=>applyPresentationInsertion(deck,{after:1,count:2},{insert:[{layout:"title",title:"new"}]}));
});

test("authored photo and copy changes preserve other slides, deck metadata, original bytes and receipt",async t=>{
  const {source,cwd,bytes,assetRoot,patch}=await workspace(t);
  const original=await readFile(path.join(source,"PRESENTATION.json"));
  await writeFile(patch,pretty({slides:[edit(2,"image",{src:"new:team/pixel.png",alt:"New image",fit:"contain"}),edit(3,"title","A decisive next step")]}));
  const report=await revisePresentation(source,{cwd,slides:"2,3",patch,assets:assetRoot,out:"photo-revision",planOnly:true},{client:{client:{runStructured(){assert.fail("authored patch called a model");}}}});
  assert.equal(report.operation,"revise");assert.equal(report.mode,"authored");assert.equal(report.checked,false);
  assert.deepEqual(report.changed,[2,3]);assert.deepEqual(report.unchanged,[1]);assert.deepEqual(report.target_previews,[]);
  assert.equal(report.source_sha256,digest(original));
  const changed=await readJson(path.join(report.project,report.files.plan));
  assert.deepEqual({...changed,slides:undefined},{...deck,slides:undefined});assert.deepEqual(changed.slides[0],deck.slides[0]);
  assert.equal(changed.slides[2].title,"A decisive next step");assert.deepEqual({...changed.slides[2],title:"Decision"},deck.slides[2]);
  assert.match(changed.slides[1].image.src,/^revision-assets\/[a-f0-9]{64}\.png$/);
  assert.equal(digest(await readFile(path.join(report.project,changed.slides[1].image.src))),report.assets[0].sha256);
  assert.equal(report.slides[0].before_sha256,report.slides[0].after_sha256);
  assert.equal(await readFile(path.join(source,"presentation.html"),"utf8"),"original must not be touched");assert.deepEqual(await readFile(path.join(source,"PRESENTATION.json")),original);assert.deepEqual(await readFile(path.join(source,"media/original.jpg")),bytes);
  assert.match(await readFile(path.join(report.project,report.files.html),"utf8"),/A decisive next step/);
  assert.equal((await readJson(path.join(report.project,"MAKE.json"))).presentation.checked,false);
  // A second revision can target the first without requiring the original asset folder.
  await writeFile(patch,pretty({slides:[edit(1,"title","Next revision")]}));
  const v2=await revisePresentation(report.project,{cwd,slides:"1",patch,out:"second",planOnly:true});
  const second=await readJson(path.join(v2.project,"PRESENTATION.json"));assert.deepEqual(second.slides.slice(1),changed.slides.slice(1));
  assert.deepEqual(await readFile(path.join(v2.project,second.slides[1].image.src)),await readFile(path.join(report.project,changed.slides[1].image.src)));
});

test("insert scoped authored slides and retain shifted original source image paths",async t=>{
  const {source,cwd,bytes,patch}=await workspace(t);
  const added={layout:"content",title:"New point",items:["A specific benefit"],seconds:1};
  await writeFile(patch,pretty({insert:[added]}));
  const report=await revisePresentation(source,{cwd,insertAfter:"1",patch,out:"inserted",planOnly:true});
  assert.equal(report.operation,"insert");assert.equal(report.insert_after,1);assert.deepEqual(report.inserted,[2]);
  assert.deepEqual(report.changed,[2]);assert.deepEqual(report.unchanged,[1,3,4]);assert.deepEqual(report.slides.map(s=>s.source_slide),[1,null,2,3]);
  const result=await readJson(path.join(report.project,"PRESENTATION.json"));assert.deepEqual(result.slides,[deck.slides[0],added,...deck.slides.slice(1)]);
  assert.deepEqual(await readFile(path.join(report.project,"media/original.jpg")),bytes);
  assert.equal(report.slides[2].before_sha256,report.slides[2].after_sha256);
  assert.deepEqual(await readJson(path.join(source,"PRESENTATION.json")),deck);
});

test("refuses existing/in-source outputs, out-of-scope patches, unsafe and unknown assets, no-op and implicit paid calls",async t=>{
  const {cwd,source,patch,assetRoot}=await workspace(t);
  await writeFile(patch,pretty({slides:[edit(2,"title","New title")]}));
  const opts={cwd,slides:"2",patch,planOnly:true,out:"refused"};
  await assert.rejects(revisePresentation(source,{...opts,out:source}),/outside the original/);
  await assert.rejects(revisePresentation(source,{...opts,out:path.join(source,"new")}),/outside the original/);
  await mkdir(path.join(cwd,"existing"));await writeFile(path.join(cwd,"existing/sentinel.txt"),"keep");
  await assert.rejects(revisePresentation(source,{...opts,out:"existing"}),/already exists/);
  assert.equal(await readFile(path.join(cwd,"existing/sentinel.txt"),"utf8"),"keep");
  await assert.rejects(revisePresentation(source,{...opts,insertAfter:"1"}),/exactly one of --slides/);
  await assert.rejects(revisePresentation(source,{...opts,prompt:"change"}),/exactly one of --patch/);
  await assert.rejects(revisePresentation(source,{...opts,patch:undefined,prompt:"change"}),/explicit opt-in/);
  let calls=0;
  const adapters={client:{client:{runStructured:async()=>{calls++;return {value:{revision_json:JSON.stringify({slides:[edit(1,"title","attempt to change wrong slide")]})}};}}}};
  await assert.rejects(revisePresentation(source,{...opts,patch:undefined,prompt:"change",model:"ollama:mock"},adapters),/not a unique selected slide/);assert.equal(calls,1);
  await writeFile(patch,pretty({slides:[edit(2,"title",deck.slides[1].title)]}));await assert.rejects(revisePresentation(source,opts),/did not change/);
  for(const src of ["../outside.jpg","http://example.com/pic.png","media/other.jpg","new:../outside.png","new:slides/slide-01.png","new:missing.png"]){
    await writeFile(patch,pretty({slides:[edit(2,"image",{src,alt:"New image"})]}));await assert.rejects(revisePresentation(source,{...opts,assets:assetRoot}));
  }
  await symlink(path.join(source,"media/original.jpg"),path.join(assetRoot,"outside.jpg"));
  await writeFile(patch,pretty({slides:[edit(2,"image",{src:"new:outside.jpg",alt:"outside"})]}));await assert.rejects(revisePresentation(source,{...opts,assets:assetRoot}),/inside the supplied assets directory/);
  await assert.rejects(stat(path.join(cwd,"refused")),/ENOENT/);
  assert.deepEqual(await readdir(source),["PRESENTATION.json","media","presentation.html"]);
});

test("mock headless revision and insertion receive only context and approved image aliases, no encoded image bytes",async t=>{
  const {cwd,source,assetRoot}=await workspace(t);
  const requests=[];
  const adapters={client:{provider:"test",model:"fake",client:{runStructured:async request=>{
    requests.push(request);const input=JSON.parse(request.input);assert.equal(input.input,undefined);assert.equal(input.deck.slides,undefined);assert.ok(!request.input.includes(embedded));assert.ok(input.existingImages.includes("media/original.jpg"));assert.ok(input.newImages.includes("new:team/pixel.png"));
    if(input.insertion){assert.equal(input.insertion.after,2);assert.equal(input.insertion.count,1);assert.equal(input.targets.length,0);return {value:{revision_json:JSON.stringify({insert:[{layout:"title",title:"Added concept"}]})}};}
    assert.deepEqual(input.targets.map(s=>s.slide),[3]);assert.match(input.targets[0].original.image.src,/^embedded:/);
    return {value:{revision_json:JSON.stringify({slides:[edit(3,"title","Model revised")]})}};
  }}}};
  const report=await revisePresentation(source,{cwd,slides:"3",prompt:"Change the title",model:"ollama:mock",assets:assetRoot,out:"model",planOnly:true},adapters);
  assert.equal(report.mode,"model");assert.deepEqual(report.changed,[3]);const plan=await readJson(path.join(report.project,"PRESENTATION.json"));assert.deepEqual(plan.slides[2].image,deck.slides[2].image);
  const inserted=await revisePresentation(source,{cwd,insertAfter:"2",prompt:"New slide",model:"ollama:mock",assets:assetRoot,out:"model-insert",planOnly:true},adapters);
  const newPlan=await readJson(path.join(inserted.project,"PRESENTATION.json"));assert.deepEqual(newPlan.slides[3],deck.slides[2]);assert.equal(newPlan.slides[2].title,"Added concept");assert.equal(requests.length,2);
});

test("real CLI authored patch and insertion are discoverable and return machine receipts",async t=>{
  const {cwd,source,patch}=await workspace(t);await writeFile(patch,pretty({slides:[edit(1,"title","CLI headline")]}));
  const {runCli}=await import("../src/cli.js");let stdout="";
  const io={stdout:{write:c=>{stdout+=c;}},stderr:{write(){}},productionAdapters:{presentationRevision:{client:{client:{runStructured(){assert.fail("model not allowed");}}}}}};
  await runCli(["revise-presentation",source,"--slides","1","--patch",patch,"--out",path.join(cwd,"cli"),"--plan-only","--json"],io);
  const receipt=JSON.parse(stdout);assert.deepEqual(receipt.changed,[1]);assert.equal(receipt.checked,false);assert.ok(receipt.api_costs);assert.deepEqual(await readJson(path.join(receipt.project,"REVISION.json")),receipt);
  stdout="";await writeFile(patch,pretty({insert:[{layout:"title",title:"CLI added"}]}));
  await runCli(["revise-presentation",source,"--insert-after","0","--patch",patch,"--out",path.join(cwd,"cli-insert"),"--plan-only","--json"],io);
  assert.deepEqual(JSON.parse(stdout).inserted,[1]);
  stdout="";await runCli(["revise-presentation","--help"],io);assert.match(stdout,/--insert-after/);assert.match(stdout,/--slides/);
});

test("real renderer preserves unchanged slide pixels, checks revised PDF/PNGs/video, and reports overflow without touching source",{skip:mediaSkip()},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");const availability=await recorderAvailability();if(!availability.chromium||!availability.executablePath||!availability.ffmpeg)return t.skip(availability.reasons.join("; "));
  const {cwd,source,patch}=await workspace(t);
  const original=await runPresentation("Baseline",{cwd,slidePlan:path.join(source,"PRESENTATION.json"),out:"baseline"});
  const beforePlan=await readFile(path.join(original.project,"PRESENTATION.json"));
  const beforePngs=await Promise.all(original.presentation.files.stills.map(file=>readFile(path.join(original.project,file))));
  await writeFile(patch,pretty({slides:[edit(1,"title","Revised title")]}));
  const revised=await revisePresentation(original.project,{cwd,slides:"1",patch,out:"real-revised",withVideo:true});
  assert.equal(revised.checked,true);assert.deepEqual(revised.target_previews,[revised.files.stills[0]]);assert.equal(revised.files.video,"presentation.mp4");
  assert.equal((await readFile(path.join(revised.project,revised.files.pdf))).subarray(0,4).toString(),"%PDF");
  assert.notEqual(digest(await readFile(path.join(revised.project,revised.files.stills[0]))),digest(beforePngs[0]));
  for(const i of [1,2])assert.deepEqual(await readFile(path.join(revised.project,revised.files.stills[i])),beforePngs[i]);
  const {runCommand}=await import("../src/renderers/command.js");const probe=await runCommand("ffprobe",["-v","error","-show_entries","stream=width,height,codec_type,duration","-of","json",path.join(revised.project,revised.files.video)]);assert.equal(JSON.parse(probe.stdout).streams[0].width,1920);
  assert.deepEqual(await readFile(path.join(original.project,"PRESENTATION.json")),beforePlan);
  await writeFile(patch,pretty({insert:[{layout:"title",title:"Inserted decision",seconds:1}]}));
  const added=await revisePresentation(original.project,{cwd,insertAfter:"1",patch,out:"real-inserted"});
  assert.equal(added.checked,true);assert.equal(added.files.stills.length,4);assert.deepEqual(added.target_previews,[added.files.stills[1]]);assert.deepEqual(added.slides.map(s=>s.source_slide),[1,null,2,3]);
  const addedPlan=await readJson(path.join(added.project,"PRESENTATION.json"));assert.deepEqual(addedPlan.slides.filter((_,i)=>i!==1),JSON.parse(beforePlan).slides);
  await writeFile(patch,pretty({slides:[edit(1,"title","An overlong headline ".repeat(100))]}));
  await assert.rejects(revisePresentation(original.project,{cwd,slides:"1",patch,out:"overflow"}),/overflow/);
  const failed=await readJson(path.join(cwd,"overflow","REVISION.json"));assert.equal(failed.status,"failed");assert.equal(failed.checked,false);assert.ok(!failed.files.pdf);assert.deepEqual(await readFile(path.join(original.project,"PRESENTATION.json")),beforePlan);
});
