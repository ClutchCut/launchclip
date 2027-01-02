import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import path from "node:path";
import os from "node:os";
import {pathToFileURL} from "node:url";
import {validatePresentation,runPresentation} from "../src/make/presentation.js";
import {readPresentationAudio,preparePresentationAudio} from "../src/make/presentation_assets.js";
import {applyPresentationInsertion,revisePresentation} from "../src/make/presentation_revision.js";
import {buildMusicRequest} from "../src/music/prompt.js";
import {mediaSkip,ffmpegMissing} from "./helpers/media.js";
const slides=Array.from({length:4},(_,i)=>({layout:"title",title:"Slide "+(i+1)}));
function wav(seconds=4){
  const size=8000*seconds*2,b=Buffer.alloc(44+size);
  b.write("RIFF",0);b.writeUInt32LE(size+36,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(size,40);return b;
}
const data=()=>`data:audio/wav;base64,${wav().toString("base64")}`;
const deck=tracks=>({title:"Presentation soundtrack",slides:structuredClone(slides),soundtracks:tracks});

test("soundtracks validate deck fallback, unique scoped membership, local URLs, and explicit generation requests",async()=>{
  const plan=deck([{title:"Global",data:data()},{title:"Scoped",data:data(),slides:[2,3],volume:.5,loop:false,startSeconds:1.25}]);
  validatePresentation(plan);
  for(const bad of [
    [{title:"Bad",src:"../music.mp3"}],[{title:"Bad",src:"https://example.com/music.mp3"}],
    [{title:"One",data:data()},{title:"Two",data:data()}],
    [{title:"One",data:data(),slides:[2]},{title:"Two",data:data(),slides:[2]}],
    [{title:"Bad",data:data(),slides:[5]}],[{title:"Bad",data:data(),volume:2}],
    ...[-1,NaN,Infinity,"1"].map(startSeconds=>[{title:"Bad",data:data(),startSeconds}]),
    [{title:"Bad",generate:{provider:"other",seconds:10,prompt:"original"}}]
  ])assert.throws(()=>validatePresentation(deck(bad)),/soundtrack/);
  await assert.rejects(()=>readPresentationAudio({data:"data:audio/mpeg;base64,"+wav().toString("base64")},process.cwd()),/type/);
  const inserted=applyPresentationInsertion(plan,{after:1,count:1},{insert:[{layout:"title",title:"New"}]});
  assert.deepEqual(inserted.soundtracks[1].slides,[3,4]);
  assert.equal(inserted.soundtracks[1].startSeconds,1.25);
});

test("generation requires explicit opt-in, budget, and authored plan; lyrics branch is opt-in",async t=>{
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-music-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  const request={provider:"elevenlabs",prompt:"Original gentle celebration song",seconds:30,lyrics:"A new beginning"};
  const plan=deck([{title:"Song",slides:[2,3],generate:request}]);await writeFile(path.join(cwd,"deck.json"),JSON.stringify(plan));
  await assert.rejects(()=>runPresentation("Test",{cwd,slidePlan:"deck.json",out:"no-opt"}),/explicit --music elevenlabs/);
  await assert.rejects(()=>runPresentation("Test",{cwd,slidePlan:"deck.json",out:"plan",music:"elevenlabs",maxCostUsd:1,planOnly:true}),/omit --plan-only/);
  const provider={cacheStatus:()=>({cached:false,cost_usd_estimate:2}),generate:()=>{throw Error("must not be called");}};
  await assert.rejects(()=>runPresentation("Test",{cwd,slidePlan:"deck.json",out:"no-budget",music:"elevenlabs",maxCostUsd:1},{presentationMusicProvider:provider}),/exceed/);
  const payload=buildMusicRequest({}, {seconds:request.seconds,prompt:request.prompt,presentationPrompt:true,presentationLyrics:request.lyrics});
  assert.equal(payload.body.force_instrumental,false);assert.match(payload.body.prompt,/A new beginning/);
  assert.equal(buildMusicRequest({}, {seconds:10,prompt:"Original instrumental",presentationPrompt:true}).body.force_instrumental,true);
  assert.equal(buildMusicRequest({}, {seconds:10,prompt:"Ordinary video"}).body.force_instrumental,true);
  const safeFake={cacheStatus:()=>({cached:false,cost_usd_estimate:.08}),generate:async(_,params,{outFile})=>{
    assert.equal(params.presentationLyrics,request.lyrics);assert.equal(params.presentationPrompt,true);
    await writeFile(outFile,Buffer.from("ID3fixture"));
    return {model:"mock",cost_usd:.08,cached:false,generated_seconds:30};
  }};
  const approved=structuredClone(plan);
  const result=await preparePresentationAudio(approved,{project:path.join(cwd,"generated"),root:cwd,options:{slidePlan:"deck.json",music:"elevenlabs",maxCostUsd:1},adapters:{presentationMusicProvider:safeFake}});
  assert.equal(approved.soundtracks[0].src,"presentation-assets/soundtrack-1.mp3");assert.ok(!approved.soundtracks[0].generate);assert.deepEqual(approved.soundtracks[0].slides,[2,3]);
  assert.equal(result.receipts[0].cost_usd,.08);assert.match(result.audio.get(0),/^data:audio\/mpeg;base64,/);
});

test("make and scoped revision preserve portable supplied tracks; model receives no embedded audio",async t=>{
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-soundtrack-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  await writeFile(path.join(cwd,"track.wav"),wav());await writeFile(path.join(cwd,"deck.json"),JSON.stringify(deck([{title:"Bed",src:"track.wav"}])));
  const report=await runPresentation("Deck",{cwd,slidePlan:"deck.json",out:"made",planOnly:true});
  assert.equal(report.presentation.soundtracks,1);
  assert.deepEqual(await readFile(path.join(report.project,"presentation-assets/soundtrack-1.wav")),wav());
  const html=await readFile(path.join(report.project,"presentation.html"),"utf8");assert.match(html,/data:audio\/wav;base64,/);
  let checked=false;
  const client={provider:"local",model:"mock",client:{runStructured:async({input})=>{assert.doesNotMatch(input,/data:audio/);checked=true;return {value:{revision_json:JSON.stringify({slides:[{slide:1,edits:[{path:["title"],value:"Updated"}]}]})}};}}};
  await writeFile(path.join(cwd,"embedded.json"),JSON.stringify(deck([{title:"Bed",data:data(),slides:[1,3]}])));
  const revised=await revisePresentation("embedded.json",{cwd,slides:"1",prompt:"Update title",model:"local:mock",out:"revision",planOnly:true},{client});
  assert.ok(checked);assert.match(await readFile(path.join(revised.project,"presentation.html"),"utf8"),/data:audio\/wav;base64,/);
});

test("live soundtrack allows a user click, continues across slides, pauses under video, and survives editor save", {skip:mediaSkip(ffmpegMissing())},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-audio-browser-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  await writeFile(path.join(cwd,"a.wav"),wav(8));await writeFile(path.join(cwd,"b.wav"),wav(8));
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=c=red:s=320x180:r=15:d=3","-f","lavfi","-i","anullsrc=r=44100:cl=stereo","-t","3","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac",path.join(cwd,"film.mp4")]);
  const plan=deck([{title:"Bed",src:"a.wav"},{title:"Section",src:"b.wav",slides:[3,4],volume:.5,startSeconds:2}]);
  plan.slides[2]={layout:"canvas",title:"Film",elements:[{type:"video",x:100,y:100,w:900,h:506,video:{src:"film.mp4",alt:"Red panel"}}]};
  await writeFile(path.join(cwd,"deck.json"),JSON.stringify(plan));
  const report=await runPresentation("Audio test",{cwd,slidePlan:"deck.json",out:"rendered",planOnly:true});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(String(e)));
    await page.addInitScript(()=>{const Native=window.Audio;window.players=[];window.Audio=function(...args){const p=new Native(...args);window.players.push(p);return p;};});
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    assert.equal(await page.evaluate(()=>players.every(a=>a.paused)),true);
    await page.locator("#soundtrack-toggle").click();
    await page.waitForFunction(()=>!players[0].paused&&players[0].currentTime>.1);
    const before=await page.evaluate(()=>players[0].currentTime);
    await page.keyboard.press("ArrowRight");await page.waitForFunction(b=>players[0].currentTime>b+.1,before);
    await page.keyboard.press("ArrowRight");await page.waitForFunction(()=>players[0].paused&&!players[1].paused&&players[1].currentTime>2.1);
    const cueBeforeVideo=await page.evaluate(()=>players[1].currentTime);
    await page.locator(".video-play").click();await page.waitForFunction(()=>!document.querySelector("video").paused&&players[1].paused);
    await page.keyboard.press("PageDown");await page.waitForFunction(b=>document.querySelector("video").paused&&!players[1].paused&&players[1].currentTime>b,cueBeforeVideo);
    // Force a natural end on the current scoped track and verify looping returns to its cue.
    await page.evaluate(()=>players[1].currentTime=players[1].duration-.15);
    await page.waitForFunction(()=>players[1].currentTime>=2&&players[1].currentTime<3&&!players[1].paused);
    await page.locator("#start-edit").click();await page.waitForFunction(()=>players.every(a=>a.paused));
    await page.locator("#slide-thumbnails button").nth(1).click();
    await page.locator("#soundtrack-add").setInputFiles(path.join(cwd,"b.wav"));
    await page.waitForFunction(()=>document.querySelectorAll(".soundtrack-row").length===3);
    await page.locator(".soundtrack-row").nth(2).getByLabel("Track title").fill("Imported");
    await page.locator(".soundtrack-row").nth(2).getByLabel("Track title").press("Tab");
    const cue=page.locator(".soundtrack-row").nth(2).getByLabel("Start time (seconds)");
    await cue.fill("3.5");await cue.press("Tab");
    assert.equal(await cue.inputValue(),"3.5");
    await page.locator("#duplicate-slide").click();
    assert.equal(await page.locator(".soundtrack-row").nth(2).getByLabel("Slides (blank = entire deck)").inputValue(),"2, 3");
    await page.locator("#undo-edit").click();
    assert.equal(await page.locator(".soundtrack-row").nth(2).getByLabel("Slides (blank = entire deck)").inputValue(),"2");
    const download=page.waitForEvent("download");await page.locator("#download-html").click();
    const file=path.join(cwd,"edited.html");await (await download).saveAs(file);
    await page.goto(pathToFileURL(file).href);assert.equal(await page.evaluate(()=>players.length),3);
    assert.equal(await page.evaluate(()=>players.every(a=>a.paused)),true);
    await page.locator("#soundtrack-toggle").click();await page.waitForFunction(()=>!players[0].paused);
    await page.keyboard.press("ArrowRight");await page.waitForFunction(()=>!players[2].paused&&players[2].currentTime>3.5);
    await page.locator("#start-edit").click();assert.equal(await page.locator(".soundtrack-row").nth(2).getByLabel("Start time (seconds)").inputValue(),"3.5");
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
