import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, symlink, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { loadBloodshotManifest, renderBloodshotScene, bloodshotDoctor, createBloodshotAssetProvider, runBloodshotProcess, bloodshotCatalogue } from "../src/bloodshot.js";

const sha = (buffer) => createHash("sha256").update(buffer).digest("hex");

async function fixture(t) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "launchclip-bloodshot-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, "output");
  await mkdir(path.join(root, "target"));
  await mkdir(project);
  const source = Buffer.from("original test fixture");
  const binary = Buffer.from([0x7f,0x45,0x4c,0x46,1,2,3]);
  await writeFile(path.join(root, "cup.blood"), source);
  await writeFile(path.join(root, "target", "cup"), binary, { mode: 0o700 });
  const doc = { schemaVersion: "launchclip.bloodshot.v1", bloodshotVersion: "0.1.1", bloodVersion: "0.0.23", scenes: [{
    id:"cup", description:"Stylized rotating ceramic cup", source:"cup.blood", sourceSha256:sha(source),
    binary:"target/cup", binarySha256:sha(binary), width:64,height:64,fps:24,from:0,to:72,stillFrame:24,
    parameters:{ turn:0.5 }, license:"original"
  }] };
  const file = path.join(root, "approved.json");
  const save = () => writeFile(file, JSON.stringify(doc));
  await save();
  return { root, project, doc, file, save };
}

function mocked({ invalid = false, fail = false } = {}) {
  const calls = [];
  let image = false;
  const run = async (file,args,options) => {
    calls.push({file,args,options});
    if (file.endsWith("/target/cup")) {
      if (fail) throw new Error("simulated failure");
      image = args[0] === "--still";
      await writeFile(args[1], "test native plate bytes");
    }
    if (file === "ffprobe" && args[0] !== "-version") return {stdout:JSON.stringify({
      streams:[{codec_type:"video",codec_name:image?"png":"h264",width:invalid?65:64,height:64,avg_frame_rate:"24/1",duration:"3.0",nb_frames:"72"}],
      format:{format_name:"mov,mp4,m4a,3gp,3g2,mj2",duration:"3.0"}
    })};
    return {stdout:"ok",stderr:""};
  };
  return {run,calls};
}

test("approved scene renders fixed native argv and a checked provenance receipt", async (t) => {
  const f = await fixture(t), config = await loadBloodshotManifest(f.file);
  const m = mocked();
  const result = await renderBloodshotScene(config,"cup","video",{project:f.project,run:m.run,env:{PATH:"/usr/bin",OPENAI_API_KEY:"not-forwarded",LD_PRELOAD:"not-forwarded",BLOODSHOT_SPP:"128"}});
  assert.equal(result.duration,3);
  assert.equal(result.source.provider,"bloodshot");
  assert.equal(result.source.synthetic,true);
  assert.deepEqual(m.calls[0].args,["-o",result.file,"--preset","master","--from","f0","--to","f72","--size","64x64","--fps","24","--scale","1","--shutter-samples","1","--set","turn=0.5"]);
  assert.deepEqual(m.calls[0].options.env,{PATH:"/usr/bin",BLOODSHOT_SPP:"8"});
  assert.equal(m.calls[2].file,"ffmpeg");
  const receipt = JSON.parse(await readFile(path.join(f.project,result.source.receipt)));
  assert.equal(receipt.status,"checked");
  assert.equal(receipt.output_sha256,sha(await readFile(result.file)));
  assert.equal(receipt.compile_included,false);
  assert.equal(receipt.media.fps,24);
  assert.equal(receipt.cost_usd,0);
  const again = await renderBloodshotScene(config,"cup","image",{project:f.project,run:m.run});
  assert.notEqual(result.file,again.file);
  assert.deepEqual(m.calls[3].args.slice(0,4),["--still",again.file,"--at","f24"]);
  assert.equal(again.receipt.media.codec,"png");
  await readFile(result.file);
});

test("doctor checks versions and tool presence without invoking a native scene", async(t)=>{
  const f = await fixture(t), m = mocked();
  const result = await bloodshotDoctor(f.file,{run:m.run});
  assert.equal(result.native_render_verified,false);
  assert.equal(result.declared_bloodshot_version,"0.1.1");
  assert.deepEqual(m.calls.map(c=>c.file),["ffmpeg","ffprobe"]);
  assert.match(bloodshotCatalogue(await loadBloodshotManifest(f.file)),/bloodshot:cup/);
});

test("manifest rejects traversal, unsupported parameters, unpinned and changed inputs, scripts, oversized ranges and symlinks",async(t)=>{
  const f=await fixture(t);
  const s=f.doc.scenes[0];
  s.source="../cup.blood"; await f.save(); await assert.rejects(loadBloodshotManifest(f.file),/traversal/);
  s.source="cup.blood"; s.parameters={"--shell":"bad"}; await f.save(); await assert.rejects(loadBloodshotManifest(f.file),/numeric/);
  s.parameters={}; s.to=400; await f.save(); await assert.rejects(loadBloodshotManifest(f.file),/15 seconds/);
  s.to=72; s.sourceSha256="0".repeat(64); await f.save(); await assert.rejects(loadBloodshotManifest(f.file),/changed since approval/);
  s.sourceSha256=sha(await readFile(path.join(f.root,"cup.blood")));
  const orig=await readFile(path.join(f.root,"target","cup"));
  const script=Buffer.from("#!/bin/sh\n"); await writeFile(path.join(f.root,"target","cup"),script);
  s.binarySha256=sha(script); await f.save(); await assert.rejects(loadBloodshotManifest(f.file),/not a script/);
  await writeFile(path.join(f.root,"target","cup"),orig); s.binarySha256=sha(orig);
  await symlink("cup.blood",path.join(f.root,"alias.blood")); s.source="alias.blood"; await f.save(); await assert.rejects(loadBloodshotManifest(f.file),/symlinks/);
  s.source="cup.blood"; await f.save();
  const config=await loadBloodshotManifest(f.file);
  await writeFile(path.join(f.root,"target","cup"),"mutated");
  const m=mocked();
  await assert.rejects(renderBloodshotScene(config,"cup","video",{project:f.project,run:m.run}),/native film|changed since approval/);
  assert.equal(m.calls.length,0);
});

test("provider selects exact catalogue IDs, rejects background or short video, caches and falls back on failure",async(t)=>{
  const f=await fixture(t), config=await loadBloodshotManifest(f.file), m=mocked(), notice=[];
  const provider=createBloodshotAssetProvider(config,{project:f.project,run:m.run,notice:m=>notice.push(m)});
  assert.equal(await provider.findShot({shows:"bloodshot:cup; touch evil",type:"video"}),null);
  assert.equal(await provider.findShot({shows:"bloodshot:cup",type:"video",duration:4}),null);
  assert.equal(await provider.findShot({shows:"bloodshot:cup",type:"image",role:"background"}),null);
  const [a,b]=await Promise.all([provider.findShot({shows:"bloodshot:cup",type:"video",duration:3}),provider.findShot({shows:"bloodshot:cup",type:"video",duration:3})]);
  assert.equal(a.file,b.file);
  assert.equal(m.calls.length,3);
  await provider.close();
  assert.equal(await provider.findShot({shows:"bloodshot:cup",type:"video"}),null);
  const failed=createBloodshotAssetProvider(config,{project:f.project,run:mocked({fail:true}).run,notice:m=>notice.push(m)});
  assert.equal(await failed.findShot({shows:"bloodshot:cup",type:"video"}),null);
  assert.match(notice.at(-1),/fallback/);
  await failed.close();
});

test("failed validation removes only the fresh output and preserves earlier assets",async(t)=>{
  const f=await fixture(t), config=await loadBloodshotManifest(f.file);
  const prior=await renderBloodshotScene(config,"cup","video",{project:f.project,run:mocked().run});
  await assert.rejects(renderBloodshotScene(config,"cup","video",{project:f.project,run:mocked({invalid:true}).run}),/wrong dimensions/);
  assert.equal((await readdir(f.project)).length,1);
  await readFile(prior.file);
});

test("real subprocess cancellation and timeout are bounded", {skip:!["darwin","linux"].includes(process.platform)}, async()=>{
  await assert.rejects(runBloodshotProcess(process.execPath,["-e","setTimeout(()=>{},10000)"],{timeoutMs:100}),/exceeded/);
  const controller=new AbortController();
  const job=runBloodshotProcess(process.execPath,["-e","setTimeout(()=>{},10000)"],{timeoutMs:5000,signal:controller.signal});
  controller.abort(); await assert.rejects(job,/cancelled/);
});

test("native test double produces actual decodable MP4 and PNG for real ffprobe/ffmpeg checks", {skip:spawnSync("ffmpeg",["-version"]).status!==0 || spawnSync("ffprobe",["-version"]).status!==0}, async(t)=>{
  const f=await fixture(t), config=await loadBloodshotManifest(f.file);
  const run = async (file,args,options)=>{
    if(file.endsWith("/target/cup")) {
      const image=args[0]==="--still";
      return runBloodshotProcess("ffmpeg",["-v","error","-f","lavfi","-i","color=c=navy:s=64x64:r=24","-frames:v",image?"1":"72",...(image?["-threads","1"]:["-c:v","libx264","-pix_fmt","yuv420p"]),args[1]],options);
    }
    return runBloodshotProcess(file,args,options);
  };
  const video=await renderBloodshotScene(config,"cup","video",{project:f.project,run});
  assert.equal(video.duration,3);
  assert.equal(video.receipt.media.audio,false);
  const still=await renderBloodshotScene(config,"cup","image",{project:f.project,run});
  assert.equal(still.receipt.media.codec,"png");
});

test("headless make plans with approved catalogue ID, places shot bytes, preserves receipt and records declared manifest", async(t)=>{
  const {runMake}=await import("../src/make/index.js");
  const {makeOptionsFromFlags,validateMakeOptions}=await import("../src/make/options.js");
  const {PROMPT, assetsDir, fakeFinish, fakeInventory, fakeModel}=await import("./helpers/make_fakes.js");
  const f=await fixture(t), assets=await assetsDir(), m=mocked();
  t.after(()=>rm(assets,{recursive:true,force:true}));
  const {model}=fakeModel();
  const inner=model.client.runStructured.bind(model.client);
  model.client.runStructured=async(request)=>{
    const result=await inner(request);
    if(request.schemaName!=="launchclip_storyboard")return result;
    assert.match(JSON.stringify(request),/bloodshot:cup/);
    const board=JSON.parse(result.value.storyboard_json);
    board.scenes[0].params.media={kind:"shot",shows:"bloodshot:cup",type:"image"};
    return {...result,value:{storyboard_json:JSON.stringify(board)}};
  };
  const options={...makeOptionsFromFlags({"asset-provider":"bloodshot","bloodshot-manifest":f.file}),assets,voice:"test",music:"none",sfx:"off",cwd:f.root,out:f.project};
  const report=await runMake(PROMPT,options,{env:{},client:model,inventory:fakeInventory,finish:fakeFinish([]),notice:()=>{},bloodshotRun:m.run});
  assert.equal(report.status,"ready-for-review",JSON.stringify(report.stages));
  assert.equal(report.shots.length,1);
  assert.equal(report.shots[0].source.provider,"bloodshot");
  assert.match(report.shots[0].src,/^assets\/shots\//);
  assert.equal(await readFile(path.join(report.project,report.shots[0].src),"utf8"),"test native plate bytes");
  assert.equal(report.bloodshot.manifest_sha256,report.shots[0].source.manifest_sha256);
  const receipt=JSON.parse(await readFile(path.join(report.project,report.shots[0].source.receipt)));
  assert.equal(receipt.status,"checked");
  assert.throws(()=>validateMakeOptions({...options,speed:"draft"}),/standard planner/);
  assert.throws(()=>validateMakeOptions({...options,cardBackdrops:"footage"}),/automatic card backdrops/);
  assert.throws(()=>validateMakeOptions({...options,assetProviderCmd:"something"}),/not both/);
});

test("native alpha test double uses real PNG decode; proves clear and visible pixels and refuses opaque RGBA", {skip:spawnSync("ffmpeg",["-version"]).status!==0||spawnSync("ffprobe",["-version"]).status!==0},async(t)=>{
  const f=await fixture(t);
  f.doc.scenes[0].transparent=true;await f.save();
  const config=await loadBloodshotManifest(f.file);
  let opaqueOnly=false;
  const run=async(file,args,options)=>{
    if(!file.endsWith("/target/cup"))return runBloodshotProcess(file,args,options);
    assert.ok(args.includes("--transparent"));
    const bytes=Buffer.alloc(64*64*4);
    for(let i=0;i<64*64;i++){ bytes[i*4]=245;bytes[i*4+1]=87;bytes[i*4+2]=30;bytes[i*4+3]=opaqueOnly?255:i<2048?0:i<2056?128:255; }
    const raw=path.join(f.root,"rgba.raw");await writeFile(raw,bytes);
    return runBloodshotProcess("ffmpeg",["-v","error","-f","rawvideo","-pixel_format","rgba","-video_size","64x64","-i",raw,"-frames:v","1","-threads","1","-pix_fmt","rgba",args[1]],options);
  };
  const still=await renderBloodshotScene(config,"cup","image",{project:f.project,run});
  assert.equal(still.source.alpha,"verified-png");
  assert.deepEqual(still.receipt.media.alpha,{verified:true,min:0,max:255,transparent:2048,opaque:2040,partial:8});
  assert.equal(still.receipt.settings.transparent,true);
  assert.equal((await readdir(path.dirname(still.file))).includes("alpha.raw"),false);
  await assert.rejects(renderBloodshotScene(config,"cup","video",{project:f.project,run}),/PN[Gg] stills only/);
  opaqueOnly=true;
  await assert.rejects(renderBloodshotScene(config,"cup","image",{project:f.project,run}),/clear and visible pixels/);
  assert.equal((await readdir(f.project)).length,1);
});

test("optional genuine native Bloodshot PNG pair is decoded by the alpha gate (no fake alpha claim)", {skip:!process.env.BLOODSHOT_ALPHA_POSITIVE||!process.env.BLOODSHOT_ALPHA_NEGATIVE},async(t)=>{
  const f=await fixture(t);
  Object.assign(f.doc.scenes[0],{transparent:true,width:320,height:180});
  await f.save(); const config=await loadBloodshotManifest(f.file);
  let input=process.env.BLOODSHOT_ALPHA_POSITIVE;
  // Replay already-native-rendered bytes instead of pretending to run a
  // native executable on this host; everything after capture is real.
  const run=async(file,args,options)=>{
    if(!file.endsWith("/target/cup"))return runBloodshotProcess(file,args,options);
    await writeFile(args[1],await readFile(input)); return {stdout:"",stderr:""};
  };
  const still=await renderBloodshotScene(config,"cup","image",{project:f.project,run});
  assert.deepEqual(still.receipt.media.alpha,{verified:true,min:0,max:255,transparent:50754,opaque:6646,partial:200});
  input=process.env.BLOODSHOT_ALPHA_NEGATIVE;
  await assert.rejects(renderBloodshotScene(config,"cup","image",{project:f.project,run}),/clear and visible pixels/);
});
