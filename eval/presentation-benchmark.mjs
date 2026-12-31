#!/usr/bin/env node
// Each brief has an offline authored reference plan. This tests the renderer
// and supplies a design target, NOT evidence of headless model quality.
// For matched-brief model/agent comparisons, put separately generated plans
// in a named directory and run --plans-dir; this never calls a provider.
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseArgs } from "node:util";

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLI=path.join(root,"bin/launchclip.js");
export const briefFile=path.join(root,"eval/presentations/briefs.json");
export const dimensions=["narrative","contentFidelity","artDirection","layoutRhythm","readability","visualMeaning"];
const normalize=v=>String(v).normalize("NFKC").toLowerCase().replace(/[\u2010-\u2015]/g,"-").replace(/\s+/g," ").trim();
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const json=async(file)=>JSON.parse(await readFile(file,"utf8"));
const writeJson=(file,data)=>writeFile(file,JSON.stringify(data,null,2)+"\n");
export function validateBriefs(briefs){
 if(!Array.isArray(briefs)||!briefs.length)throw Error("benchmark needs briefs");
 const seen=new Set();
 for(const b of briefs){
  if(typeof b.id!=="string"||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(b.id)||seen.has(b.id))throw Error("invalid or duplicate benchmark id");
  seen.add(b.id);
  if(!["prompt","audience","kind"].every(k=>typeof b[k]==="string"&&b[k].trim())||!Number.isInteger(b.slides)||b.slides<1||b.slides>40||!Array.isArray(b.checks)||!b.checks.every(s=>typeof s==="string"&&s.trim()))throw Error("invalid benchmark brief: "+b.id);
 }
 return briefs;
}
export function visibleText(plan){
 const out=[];
 const add=v=>{if(typeof v==="string"||typeof v==="number")out.push(String(v));else if(Array.isArray(v))v.forEach(add);};
 const pairs=(items,a,b)=>{for(const i of items??[]){add(i[a]);add(i[b]);}};
 for(const s of plan?.slides??[]){
  if(s.layout==="canvas"){
   for(const e of s.elements??[]){
    if(e.type==="text")add(e.text);
    if(e.type==="connector")add(e.label?.text);
    if(e.type==="chart"){pairs(e.bars,"label","value");add(e.unit);}
    if(e.type==="table"){add(e.headers);add(e.rows);}
   }
   continue; // Canvas title/notes and image alt are not visible slide copy.
  }
  add(s.title);add(s.body);add(s.eyebrow);add(s.source);add(s.items);
  pairs(s.columns,"heading","items");pairs(s.metrics,"value","label");
  for(const m of s.metrics??[])add(m.detail);
  add(s.headers);add(s.rows);pairs(s.bars,"label","value");add(s.unit);
  for(const b of s.blocks??[]){
   add(b.text);add(b.heading);add(b.items);add(b.value);add(b.label);add(b.detail);add(b.attribution);
   pairs(b.steps,"label","detail");pairs(b.bars,"label","value");add(b.unit);
  }
 }
 return out;
}
export function contentProbes(brief,plan){
 const visible=visibleText(plan).map(normalize).join("\n");
 const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
 const missing=brief.checks.filter(s=>!new RegExp("(?<![\\p{L}\\p{N}])"+escape(normalize(s))+"(?![\\p{L}\\p{N}])","u").test(visible));
 return {expected:brief.checks.length,missing,slide_count_correct:plan?.slides?.length===brief.slides};
}
function child(args){
 return new Promise((resolve,reject)=>{
  const proc=spawn(process.execPath,[CLI,...args],{cwd:root,stdio:["ignore","pipe","pipe"]});
  let stderr="",stdout="";
  proc.stderr.on("data",d=>{stderr+=d;});proc.stdout.on("data",d=>{stdout+=d;});
  proc.on("error",reject);proc.on("close",code=>resolve({code,stderr,stdout}));
 });
}
async function nonempty(file){try{return (await stat(file)).size>0;}catch{return false;}}
async function is1080p(file){
 try{const b=await readFile(file);return b.length>24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(16)===1920&&b.readUInt32BE(20)===1080;}catch{return false;}
}
export async function assessArtifacts(project,receipt){
 const plan=await json(path.join(project,"PRESENTATION.json")).catch(()=>null);
 const expected=plan?.slides?.length??0;
 const files=receipt?.presentation?.files??{};
 const stills=files.stills??[];
 const artifacts={
  html:await nonempty(path.join(project,"presentation.html")),pdf:await nonempty(path.join(project,"presentation.pdf")),
  contact_sheet:await nonempty(path.join(project,"contact-sheet.png")),
  pngs:stills.length,all_pngs_1080p:stills.length===expected&&expected>0&&(await Promise.all(stills.map(s=>is1080p(path.join(project,s))))).every(Boolean)
 };
 return {plan,artifacts,rendered:receipt?.status==="ready-for-review"&&receipt?.presentation?.checked===true&&artifacts.html&&artifacts.pdf&&artifacts.contact_sheet&&artifacts.all_pngs_1080p};
}
export function reviewTemplate(briefs){
 return {reviewer:"",method:"blind or disclosed review; see rubric.md",cases:Object.fromEntries(briefs.map(b=>[b.id,{scores:Object.fromEntries(dimensions.map(d=>[d,null])),evidence:[],criticalFailures:[]}]))};
}
export function assessReview(briefs,review){
 if(!review||typeof review.reviewer!=="string"||!review.reviewer.trim())throw Error("review requires identified reviewer (human/assistant, blinded or not)");
 const known=new Set(briefs.map(b=>b.id));
 for(const [id,entry] of Object.entries(review.cases??{})){
  if(!known.has(id))throw Error("unknown reviewed case "+id);
  if(!entry?.scores||!Array.isArray(entry.evidence)||!Array.isArray(entry.criticalFailures))throw Error("invalid review "+id);
  for(const key of dimensions){
   const n=entry.scores[key];if(n!=null&&(!Number.isInteger(n)||n<1||n>5))throw Error(id+" invalid score "+key);
  }
  if(Object.keys(entry.scores).some(k=>!dimensions.includes(k)))throw Error(id+" unknown dimension");
  if(Object.values(entry.scores).some(n=>n!=null)&&!entry.evidence.some(s=>typeof s==="string"&&s.trim()))throw Error(id+" scored review needs slide-specific evidence");
 }
 return {
  reviewer:review.reviewer,method:review.method??null,
  complete_cases:briefs.filter(b=>dimensions.every(d=>review.cases?.[b.id]?.scores?.[d]!=null)).length,
  means:Object.fromEntries(dimensions.map(d=>{const a=briefs.map(b=>review.cases?.[b.id]?.scores?.[d]).filter(n=>n!=null);return [d,a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length*100)/100:null];})),
  scored_cases:Object.fromEntries(dimensions.map(d=>[d,briefs.filter(b=>review.cases?.[b.id]?.scores?.[d]!=null).length])),
  critical_failure_cases:briefs.filter(b=>review.cases?.[b.id]?.criticalFailures?.length).map(b=>b.id)
 };
}
export async function runBenchmark({briefs,out,plansDir=null,label=null}){
 if(plansDir&&(typeof label!=="string"||!label.trim()))throw Error("External plans need a --label identifying the claimed author/model.");
 const {authoredPlans}=plansDir?{}:await import("./presentations/plans.mjs");
 // Refuse reuse: a stale successful receipt must not hide a failed new run.
 await mkdir(path.dirname(out),{recursive:true});await mkdir(out);
 const entries=[];
 await writeJson(path.join(out,"briefs.json"),briefs);
 await writeJson(path.join(out,"review-template.json"),reviewTemplate(briefs));
 for(const b of briefs){
  const project=path.join(out,b.id);
  await mkdir(project);await writeFile(path.join(project,"brief.txt"),b.prompt+"\n");
  let authored;
  try{authored=plansDir?await json(path.join(plansDir,b.id+".json")):authoredPlans[b.id];if(!authored)throw Error("missing plan");}
  catch(error){entries.push({id:b.id,rendered:false,error:error.message,probes:null});continue;}
  const input=path.join(project,"input-plan.json");
  await writeJson(input,authored);const inputSha=hash(await readFile(input));
  const assetDir=path.join(root,b.assets??"examples/presentations");
  const started=Date.now(),result=await child(["make",b.prompt,"--format","presentation","--slide-plan",input,"--assets",assetDir,"--out",project,"--json"]);
  await writeFile(path.join(project,"cli.log"),result.stdout+"\n"+result.stderr);
  const receipt=await json(path.join(project,"MAKE.json")).catch(()=>null);
  const a=await assessArtifacts(project,receipt);
  const probes=contentProbes(b,a.plan??authored);
  entries.push({id:b.id,input_sha256:inputSha,elapsed_ms:Date.now()-started,exit_code:result.code,rendered:result.code===0&&a.rendered,artifacts:a.artifacts,probes,error:result.code!==0?(receipt?.stages?.["presentation-export"]?.error??result.stderr.trim().slice(-800)):null});
  console.log(b.id+": "+(entries.at(-1).rendered?"rendered":"failed")+(probes.missing.length?" (missing probes: "+probes.missing.join(", ")+")":""));
 }
 const report={schema_version:"launchclip.presentation-benchmark.v1",mode:plansDir?"external-supplied-plans":"authored-reference",label:label??"hand-authored local reference",scope:"Offline renderer baseline; no provider calls, no competitor generation. Content probes are visible plan strings, not visual review or factual verification.",briefs_sha256:hash(JSON.stringify(briefs)),cases:entries,summary:{planned:briefs.length,rendered:entries.filter(e=>e.rendered).length,all_probes_and_count:entries.filter(e=>e.rendered&&e.probes?.missing.length===0&&e.probes?.slide_count_correct).length},visual_review:"required"};
 await writeJson(path.join(out,"report.json"),report);
 return report;
}
async function main(){
 const {values}=parseArgs({options:{run:{type:"boolean"},only:{type:"string"},"plans-dir":{type:"string"},label:{type:"string"},out:{type:"string"},review:{type:"string"},help:{type:"boolean"}}});
 if(values.help){console.log("node eval/presentation-benchmark.mjs [--run --out NEW_DIR] [--only ID,ID] [--plans-dir DIR --label LABEL] [--review REVIEW_JSON]\nLists briefs by default. --run renders authored or supplied plans only. --review summarizes a review without rendering.");return;}
 let briefs=validateBriefs(await json(briefFile));
 if(values.only){const ids=values.only.split(",");if(ids.some(id=>!briefs.some(b=>b.id===id)))throw Error("unknown --only case");briefs=briefs.filter(b=>ids.includes(b.id));}
 if(values.review){if(values.run)throw Error("--review is separate from --run");console.log(JSON.stringify(assessReview(briefs,await json(values.review)),null,2));return;}
 if(!values.run){console.log(JSON.stringify(briefs,null,2));return;}
 if(!values.out)throw Error("--run requires a new --out directory");
 const report=await runBenchmark({briefs,out:path.resolve(values.out),plansDir:values["plans-dir"]?path.resolve(values["plans-dir"]):null,label:values.label??null});
 console.log(JSON.stringify(report.summary,null,2));
 if(report.summary.rendered!==briefs.length||report.summary.all_probes_and_count!==briefs.length)process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
