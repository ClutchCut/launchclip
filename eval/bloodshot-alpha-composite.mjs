// Integration smoke for a genuine native 320x180 transparent PNG still.
// Use the pinned adapter's checked PNG. Does not run native code or an API.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdir, copyFile, readFile, writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {getRenderer} from "../src/renderers/index.js";
import {readProjectStory} from "../src/story_loader.js";
import {preflightBloodshotComposite} from "./bloodshot-preflight.mjs";
const [source,dest,mode]=process.argv.slice(2);
assert(mode===undefined||mode==="--prepare-only","optional mode is --prepare-only");
assert(source&&dest,"usage: node eval/bloodshot-alpha-composite.mjs <checked-transparent.png> <new-output-dir>");
const sha=x=>createHash("sha256").update(x).digest("hex");
const ff=args=>execFileSync("ffmpeg",["-v","error","-nostdin",...args],{maxBuffer:8*1024*1024});
const input=path.resolve(source);
const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",input],{encoding:"utf8"})).streams[0];
assert.deepEqual([probe.codec_name,probe.width,probe.height,probe.pix_fmt],["png",320,180,"rgba"]);
const rgba=ff(["-i",input,"-frames:v","1","-pix_fmt","rgba","-f","rawvideo","-"]);
assert.equal(rgba.length,320*180*4);
let clear=0,opaque=0,partial=0;
for(let i=3;i<rgba.length;i+=4){const v=rgba[i];if(v===0)clear++;else if(v===255)opaque++;else partial++;}
assert(clear>0&&opaque>0,"genuine decoded alpha needed");
const project=path.resolve(dest),assets=path.join(project,"assets");
await mkdir(project);await mkdir(assets);
await copyFile(input,path.join(assets,"native.png"));
ff(["-f","lavfi","-i","color=c=0x173b7c:s=640x360","-frames:v","1","-threads","1",path.join(assets,"base.png")]);
const story={schema:"launchclip.story.v1",title:"Verified native alpha on a separate HTML layer",lane:"motion",format:{width:640,height:360,fps:24,duration:2,platform:"youtube"},brand:{colors:{bg:"#173b7c",primary:"#e5ad77",accent:"#dcbf9b",ink:"#101318",paper:"#fff5e8"},fonts:{display:"space-grotesk",body:"inter",meta:"jetbrains-mono"}},audio:{words:"NARRATION.json"},ambient:{background:false},scenes:[
  {id:"base",module:"clip",start:0,end:2,params:{media:"assets/base.png",fit:"contain",move:"none"}},
  {id:"cutout",module:"clip",track:1,start:0,end:2,params:{media:"assets/native.png",fit:"contain",alpha:true,move:"none",enter:"cut",exit:"cut"}}
],overlays:[],ending:{loop_to:null,final:"exit"}};
await writeFile(path.join(project,"storyboard.json"),JSON.stringify(story,null,2)+"\n");
await writeFile(path.join(project,"NARRATION.json"),'{"words":[]}\n');
const loaded=await readProjectStory(project);
const models=await preflightBloodshotComposite(loaded.resolved);
assert.equal(models.length,2);
assert.equal(models.find(model=>model.id==="cutout").content.alpha,true);
if(mode==="--prepare-only"){console.log(JSON.stringify({status:"prepared",models:models.length,frames:48,project}));process.exit(0);}
const output=path.join(project,"Native-Alpha-Composite.mp4");
await getRenderer("remotion").render(project,output,{quality:"draft",concurrency:2});
const rgb=ff(["-i",output,"-vf","select=eq(n\\,24)","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"]);
assert.equal(rgb.length,640*360*3);
const pixel=(a,x,y,w,stride)=>Array.from(a.subarray((y*w+x)*stride,(y*w+x)*stride+3));
const match=(want,have)=>want.every((v,i)=>Math.abs(v-have[i])<25);
let clearChecks=0,opaqueChecks=0;
for(let y=4;y<176;y+=8)for(let x=4;x<316;x+=8){
  const alpha=rgba[(y*320+x)*4+3];
  if(alpha!==0&&alpha!==255)continue;
  let uniform=true;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if(rgba[((y+dy)*320+x+dx)*4+3]!==alpha)uniform=false;
  if(!uniform)continue;
  const have=pixel(rgb,x*2+1,y*2+1,640,3);
  const want=alpha===0?[23,59,124]:pixel(rgba,x,y,320,4);
  assert(match(want,have),`alpha composite ${x},${y}: expected ${want}, got ${have}`);
  if(alpha===0)clearChecks++;else opaqueChecks++;
}
assert(clearChecks>20&&opaqueChecks>5,"both clear-background and native-object regions must be visible");
const still=path.join(project,"Native-Alpha-Composite.png");
ff(["-i",output,"-vf","select=eq(n\\,24)","-frames:v","1","-threads","1",still]);
const receipt={status:"checked",scope:"genuine native 2D transparent PNG still over separate base, not 3D alpha/video",inputSha256:sha(await readFile(input)),alpha:{clear,opaque,partial},clearChecks,opaqueChecks,outputSha256:sha(await readFile(output))};
await writeFile(path.join(project,"alpha-composite-receipt.json"),JSON.stringify(receipt,null,2)+"\n");
console.log(JSON.stringify(receipt,null,2));
