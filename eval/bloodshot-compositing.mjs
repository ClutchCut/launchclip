// Offline native plate + editable HTML integration smoke. Run against three
// original, checked native clips: node eval/bloodshot-compositing.mjs
// <source-dir (aurum.mp4,optica.mp4,orbit.mp4)> <new-output-directory>.
// No provider calls, no native compilation, no downloads or soundtrack.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { getRenderer } from "../src/renderers/index.js";
import { readProjectStory } from "../src/story_loader.js";
import { preflightBloodshotComposite } from "./bloodshot-preflight.mjs";

const shots = [
  ["aurum", "AURUM", "Texture becomes character.", "01 / MATERIAL"],
  ["optica", "OPTICA", "Light becomes language.", "02 / OPTICS"],
  ["orbit", "ORBIT", "Motion becomes form.", "03 / MOTION"]
];
const [source, dest, mode] = process.argv.slice(2);
assert(mode === undefined || mode === "--prepare-only", "optional mode is --prepare-only");
assert(source && dest, "usage: node eval/bloodshot-compositing.mjs <source-dir> <new-output-directory>");
const project = path.resolve(dest);
const assets = path.join(project, "assets");
const ff = (args) => execFileSync("ffmpeg", ["-v", "error", "-nostdin", ...args], { maxBuffer: 8 * 1024 * 1024 });
const probe = (file) => JSON.parse(execFileSync("ffprobe", ["-v","error","-show_streams","-of","json",file], { encoding:"utf8" })).streams;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const inputs = [];
await mkdir(project); // a new directory, never overwrite earlier outputs
await mkdir(assets);
for (const [id] of shots) {
  const input = path.resolve(source, id+".mp4");
  const tracks = probe(input);
  assert.equal(tracks.length, 1, "source must be a silent picture plate");
  const v=tracks[0];
  assert.deepEqual([v.codec_name, v.width, v.height, v.avg_frame_rate, Number(v.nb_frames)], ["h264",1280,720,"24/1",72]);
  const to=path.join(assets,id+".mp4");
  await copyFile(input,to);
  inputs.push({id, file:path.relative(project,to), sha256:sha(await readFile(to)), fps:24, frames:72,width:1280,height:720});
}
const scenes=shots.flatMap(([id,text,caption,kicker],i)=>{
  const start=i*2.5,end=start+2.5;
  return [
    {id:"shot-"+id,module:"clip",start,end,energy:1,params:{media:{src:"assets/"+id+".mp4",sourceStart:0.25,sourceEnd:2.75},fit:"contain",move:"none",enter:"cut",exit:"cut",title:text}},
    {id:"title-"+id,module:"motion-title",track:1,start,end,energy:1,params:{text,kicker,sub:caption,align:"left",tone:"accent",rect:{x:60,y:187,width:550,height:273}}}
  ];
});
const story={schema:"launchclip.story.v1",title:"Material / Light / Motion",lane:"motion",format:{width:720,height:1280,fps:24,duration:7.5,platform:"youtube-shorts"},brand:{colors:{bg:"#000000",primary:"#e5ad77",accent:"#dcbf9b",ink:"#101318",paper:"#fff5e8"},fonts:{display:"space-grotesk",body:"inter",meta:"jetbrains-mono"}},audio:{words:"NARRATION.json"},ambient:{background:false},scenes,overlays:[],ending:{loop_to:null,final:"exit"}};
await writeFile(path.join(project,"storyboard.json"),JSON.stringify(story,null,2)+"\n");
await writeFile(path.join(project,"NARRATION.json"),'{"words":[]}\n');
const loaded=await readProjectStory(project);
assert.equal(loaded.resolved.resolved.frames,180);
const models=await preflightBloodshotComposite(loaded.resolved);
assert.equal(models.length,6);
for(const model of models){
  assert.equal(model.duration,2.5,`expected exact 60-frame model: ${model.id}`);
  if(model.module==="motion-title")assert(model.rect.y+model.rect.height<=460,"editable title must stay above sampled native pixels");
  else assert.equal(model.content.fit,"contain");
}
if(mode==="--prepare-only"){console.log(JSON.stringify({status:"prepared",models:models.length,frames:180,project}));process.exit(0);}
const output=path.join(project,"Native-3D-HTML-Composite.mp4");
const start=performance.now();
await getRenderer("remotion").render(project,output,{quality:"draft",concurrency:2});
const renderMs=Math.round(performance.now()-start);
const tracks=probe(output),video=tracks.find(t=>t.codec_type==="video");
assert.deepEqual([video.width,video.height,video.avg_frame_rate,Number(video.nb_frames)],[720,1280,"24/1",180]);
// Verify the source picture still occupies the full width in the middle of
// the portrait render, comparing the actual decoded interior, not a DOM
// screenshot. Resize both to tiny equal arrays to tolerate codec/color noise.
// These are source-alignment checks, not an exact proof of every frame: native
// adjacent frames can look alike. The frame windows are exact integer cuts.
const pixels=(file,frame,filter)=>ff(["-i",file,"-vf",`select=eq(n\\,${frame}),${filter},scale=64:36,format=rgb24`,"-frames:v","1","-f","rawvideo","-"]);
const mae=(a,b)=>{assert.equal(a.length,64*36*3);assert.equal(b.length,a.length);return a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length};
const checks=[];
for(let i=0;i<shots.length;i++){
  const [id]=shots[i],input=path.join(assets,id+".mp4");
  for(const off of [0,30,59]){
    // Native clip 1280x720 stretched into 720x405 with one fractional pixel
    // of centering. Check an inset region without touching text or edges.
    const a=pixels(input,6+off,"crop=1120:640:80:40");
    const b=pixels(output,i*60+off,"crop=630:360:45:460");
    const error=mae(a,b);
    assert.ok(error<22,`source alignment ${id} frame ${6+off}: MAE ${error}`);
    checks.push({id,sourceFrame:6+off,outputFrame:i*60+off,meanAbsoluteRgbError:Number(error.toFixed(3))});
  }
  const frame=i*60+30,still=path.join(project,id+"-composite.png");
  ff(["-i",output,"-vf",`select=eq(n\\,${frame})`,"-frames:v","1","-threads","1",still]);
  // The letterbox above the native plate contains non-black HTML title pixels.
  const title=pixels(output,frame,"crop=620:300:50:100");
  assert.ok(title.some(v=>v>180),"editable title not visible above native footage");
}
const receipt={schema:"launchclip.bloodshot-composite-eval.v1",status:"checked",renderer:"remotion",inputs,sourceWindows:{fps:24,fromFileFrame:6,toFileFrameExclusive:66},output:{file:path.basename(output),sha256:sha(await readFile(output)),width:720,height:1280,fps:24,frames:180,duration:7.5},renderMs,checks,limitations:["Opaque H.264 source plates only; no transparency claim.","RGB comparisons check visual source alignment, not exact equality or every frame.","No audio was added."]};
await writeFile(path.join(project,"composite-receipt.json"),JSON.stringify(receipt,null,2)+"\n");
console.log(JSON.stringify(receipt,null,2));
