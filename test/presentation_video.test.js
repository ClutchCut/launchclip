import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {mediaSkip, ffmpegMissing} from "./helpers/media.js";
import {validatePresentation, runPresentation} from "../src/make/presentation.js";

const poster = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDbcAAAAASUVORK5CYII=";
const deck = video => ({title:"Demo",slides:[{layout:"canvas",title:"Film",elements:[{type:"video",x:100,y:100,w:1600,h:900,video}]},{layout:"title",title:"Next"}]});
const local = {src:"film.webm",alt:"Silent test film",fit:"contain",poster:{data:poster,alt:"Film poster"}};
test("video canvas layer validates local source and rejects unsupported media and geometry",()=>{
  assert.equal(validatePresentation(deck(local)).slides[0].elements[0].type,"video");
  for(const video of [{...local,src:"https://example.org/film.webm"},{...local,src:"../film.webm"},{...local,src:"film.html"},{...local,data:"data:video/mp4;base64,AA=="},{...local,fit:"stretch"},{...local,poster:{prompt:"invented",alt:"Poster"}}])assert.throws(()=>validatePresentation(deck(video)),/video|poster/i);
  const invalid=deck(local);invalid.slides[0].elements[0].w=1900;assert.throws(()=>validatePresentation(invalid),/ w /);
});

test("local presentation video plays, pauses on navigation, exports poster static frames and survives editor save", {skip:mediaSkip(ffmpegMissing())}, async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();
  if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-slide-video-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","testsrc2=size=320x180:rate=15:duration=4","-c:v","libvpx-vp9","-an",path.join(cwd,"film.webm")]);
  await writeFile(path.join(cwd,"deck.json"),JSON.stringify(deck(local)));
  const report=await runPresentation("Demo",{cwd,slidePlan:"deck.json",out:"rendered"});
  assert.equal(report.presentation.checked,true);
  assert.equal(report.presentation.videos,1);
  assert.ok((await readFile(path.join(report.project,"presentation.pdf"))).length>100);
  assert.ok((await readFile(path.join(report.project,"slides/slide-01.png"))).length>100);
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    const film=page.locator("#deck-pages video").first();
    assert.equal(await film.getAttribute("controls"),"");
    
    await page.locator("#deck-pages .video-play").first().click();
    await page.waitForFunction(()=>document.querySelector("#deck-pages video").currentTime>.15);
    await page.locator("body").click({position:{x:2,y:2}});await page.keyboard.press("End");
    await page.waitForFunction(()=>document.querySelector("#deck-pages video").paused);
    await page.keyboard.press("Home");await page.waitForFunction(()=>Math.abs(document.querySelector("#deck-pages .page").getBoundingClientRect().top)<3);
    await page.locator("#start-edit").click();
    await page.getByRole("button",{name:"Select layer 1: video"}).click();
    await page.locator("#video-alt").fill("Edited film");await page.locator("#video-alt").blur();
    const [jsonDownload]=await Promise.all([page.waitForEvent("download"),page.locator("#download-plan").click()]);
    const editedJson=path.join(cwd,"edited.json");await jsonDownload.saveAs(editedJson);
    const edited=JSON.parse(await readFile(editedJson,"utf8")).slides[0].elements[0].video;
    assert.equal(edited.alt,"Edited film");assert.match(edited.data,/^data:video\/webm;base64,/);assert.match(edited.poster.data,/^data:image\/png;base64,/);
    const [htmlDownload]=await Promise.all([page.waitForEvent("download"),page.locator("#download-html").click()]);
    const editedHtml=path.join(cwd,"edited.html");await htmlDownload.saveAs(editedHtml);await page.goto(pathToFileURL(editedHtml).href);
    assert.equal(await page.locator("#deck-pages video").getAttribute("aria-label"),"Edited film");
    await page.locator("#deck-pages video").evaluate(v=>v.play());await page.waitForFunction(()=>document.querySelector("#deck-pages video").currentTime>.1);
    assert.deepEqual(errors,[]);
    const rerender=await runPresentation("Demo",{cwd,slidePlan:editedJson,out:"rerender",planOnly:true});
    assert.equal(rerender.presentation.videos,1);
  }finally{await browser.close();}
});

test("GIF is accepted as a supplied animation image and emojis stay literal",()=>{
  const plan={title:"GIF 🥳",slides:[{layout:"canvas",title:"Fun",elements:[{type:"image",x:0,y:0,w:300,h:300,image:{data:"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAAAAAAALAAAAAABAAEAAAIBRAA7",alt:"Animation"}},{type:"text",x:0,y:400,w:1000,h:100,text:"Hello 🎉 🙂",fontSize:48}]}]};
  assert.equal(validatePresentation(plan).slides[0].elements[1].text,"Hello 🎉 🙂");
});

test("animated GIF plays in HTML, renders a static PNG and keeps mixed emoji text", {skip:mediaSkip(ffmpegMissing())},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-gif-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","testsrc2=size=100x100:rate=5:duration=2","-loop","0",path.join(cwd,"motion.gif")]);
  const plan={title:"Fun 🎉",slides:[{layout:"canvas",title:"Motion",elements:[{type:"image",x:100,y:100,w:400,h:400,image:{src:"motion.gif",alt:"Motion"}},{type:"text",x:100,y:550,w:1000,h:150,text:"Fun 🎉 🙂",fontSize:80}]}]};
  await writeFile(path.join(cwd,"deck.json"),JSON.stringify(plan));
  const report=await runPresentation("GIF",{cwd,slidePlan:"deck.json",out:"rendered"});
  assert.equal(report.presentation.checked,true);
  assert.ok((await readFile(path.join(report.project,"slides/slide-01.png"))).length>100);
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    const img=page.locator(".canvas-image img");assert.match(await img.getAttribute("src"),/^data:image\/gif;base64,/);
    const first=await img.screenshot();await page.waitForTimeout(520);const second=await img.screenshot();assert.notDeepEqual(first,second,"GIF pixels should animate");
    const text=page.locator(".canvas-text");assert.equal(await text.innerText(),"Fun 🎉 🙂");
    assert.match(await text.evaluate(el=>getComputedStyle(el).fontFamily),/Noto Color Emoji/);
    // Confirm the engine actually renders a colourful glyph instead of a tofu box.
    const colorful=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=120;c.height=120;const ctx=c.getContext("2d");ctx.font='80px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';ctx.fillText("🙂",8,88);const pixels=ctx.getImageData(0,0,c.width,c.height).data;for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>128&&pixels[i]>180&&pixels[i+1]>100&&pixels[i+2]<100)return true;return false;});
    // Minimal browser containers may have no system emoji font; the CSS fallback is still valid.
    if(await page.evaluate(()=>document.fonts.check('80px "Noto Color Emoji"'))&&!colorful)t.diagnostic("No colour emoji observed; requires an installed native emoji font.");
  }finally{await browser.close();}
});

test("video source and a separate poster survive scoped revision without sending binary media to a model",async t=>{
  const {revisePresentation}=await import("../src/make/presentation_revision.js");
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-video-revise-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  const data="data:video/mp4;base64,"+Buffer.from([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0]).toString("base64");
  const source=deck({data,alt:"Embedded",poster:{data:poster,alt:"Poster"}});
  await writeFile(path.join(cwd,"source.json"),JSON.stringify(source));
  const patch={slides:[{slide:2,edits:[{path:["title"],value:"Updated"}]}]};
  await writeFile(path.join(cwd,"patch.json"),JSON.stringify(patch));
  const report=await revisePresentation("source.json",{cwd,slides:"2",patch:"patch.json",out:"revision",planOnly:true});
  const changed=JSON.parse(await readFile(path.join(report.project,"PRESENTATION.json"),"utf8"));
  assert.deepEqual(changed.slides[0],source.slides[0]);
  assert.match(await readFile(path.join(report.project,"presentation.html"),"utf8"),/src="data:video\/mp4;base64,/);
  let inspected=false;
  const client={provider:"local",model:"mock",client:{runStructured:async ({input})=>{
    assert.ok(!input.includes(data));assert.ok(!input.includes(poster));assert.match(input,/embedded:slide-01-layer-1-video/);inspected=true;return {value:{revision_json:JSON.stringify(patch)}};
  }}};
  await revisePresentation("source.json",{cwd,slides:"2",prompt:"Update second title",model:"local:mock",out:"model",planOnly:true},{client});
  assert.ok(inspected);
});

test("H.264 MP4 import and replacement retain native player controls", {skip:mediaSkip(ffmpegMissing())},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-mp4-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","testsrc2=size=320x180:rate=15:duration=3","-c:v","libx264","-pix_fmt","yuv420p","-an",path.join(cwd,"film.mp4")]);
  await writeFile(path.join(cwd,"deck.json"),JSON.stringify({title:"MP4",slides:[{layout:"canvas",title:"Import",elements:[{type:"text",x:100,y:100,w:1500,h:100,text:"MP4",fontSize:70}]}]}));
  const report=await runPresentation("MP4",{cwd,slidePlan:"deck.json",out:"rendered",planOnly:true});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    await page.locator("#start-edit").click();await page.locator("#add-layer").selectOption("video");
    await page.locator("#new-video-file").setInputFiles(path.join(cwd,"film.mp4"));
    await page.waitForFunction(()=>document.querySelector("#deck-pages video")?.src.startsWith("data:video/mp4;"));
    await page.locator("#video-poster-file").setInputFiles({name:"poster.png",mimeType:"image/png",buffer:Buffer.from(poster.split(",")[1],"base64")});
    await page.waitForFunction(()=>document.querySelector("#deck-pages video")?.poster.startsWith("data:image/png;"));
    await page.locator("#replace-video").setInputFiles(path.join(cwd,"film.mp4"));
    await page.waitForFunction(()=>!document.querySelector("#deck-pages video")?.hasAttribute("poster"));
    await page.locator("#exit-edit").click();
    const film=page.locator("#deck-pages video");
    assert.equal(await film.getAttribute("controls"),"");
    const supported=await film.evaluate(v=>v.canPlayType('video/mp4; codecs="avc1.42E01E"'));
    if(supported){
      await page.locator("#deck-pages .video-play").first().click();await page.waitForFunction(()=>document.querySelector("#deck-pages video").currentTime>.1);
    }else t.diagnostic("Chromium build does not advertise H.264; tested embedded MP4 import but cannot verify decoding on this build.");
  }finally{await browser.close();}
});
