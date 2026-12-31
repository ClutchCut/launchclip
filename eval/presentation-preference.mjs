#!/usr/bin/env node
// Compare actual rendered slides, not provider-specific source plans.
// No model call or composite quality score: audience preference is distinct
// from factual correctness, export completion, and authoring/editability.
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import path from "node:path";

export const criteria = ["wouldPresent","imagery","palette","typography","composition","audienceFit"];
const statuses = ["export","diagnostic","missing"];
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const nonempty = x => typeof x === "string" && !!x.trim();
const safeId = x => typeof x === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const json = async file => JSON.parse(await readFile(file,"utf8"));
const save = (file,data) => writeFile(file,JSON.stringify(data,null,2)+"\n");

export function validateManifest(m){
 if(!m || !["first","final"].includes(m.stage) ||
    !Array.isArray(m.systems) || m.systems.length!==2 ||
    m.systems.some(s=>!nonempty(s)) || new Set(m.systems).size!==2 ||
    !Array.isArray(m.cases) || !m.cases.length) throw Error("manifest needs two distinct systems, a stage and cases");
 const seen=new Set();
 for(const c of m.cases){
  if(!safeId(c.id)||seen.has(c.id)||!nonempty(c.brief)||!nonempty(c.audience)||
     !Number.isInteger(c.expectedSlides)||c.expectedSlides<1||c.expectedSlides>40||
     !Array.isArray(c.factChecks)||!c.factChecks.length||c.factChecks.some(f=>!nonempty(f))||
     !Array.isArray(c.submissions)||c.submissions.length!==2)throw Error("invalid comparison case");
  seen.add(c.id);
  if(c.submissions.some((s,i)=>s.system!==m.systems[i]||!statuses.includes(s.status)||
     !nonempty(s.settings)||!nonempty(s.imageMode)||
     !Number.isInteger(s.interventions)||s.interventions<0||
     !Array.isArray(s.images)||s.images.some(p=>!nonempty(p))||
     (s.status==="missing"?s.images.length!==0:s.images.length<1)||
     (m.stage==="first"&&s.interventions!==0)))throw Error("invalid submission or first-pass intervention: "+c.id);
 }
 return m;
}
function pngDimensions(bytes) {
 if(bytes.length<24||bytes.subarray(0,8).compare(Buffer.from([137,80,78,71,13,10,26,10]))!==0||
    bytes.toString("ascii",12,16)!=="IHDR")throw Error("use actual 1920x1080 PNG slide renders");
 return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
}
export function reviewOrder(id, seed, reviewerIndex) {
 const first=parseInt(sha(seed+"\n"+id).slice(0,2),16)%2;
 const left=(first+reviewerIndex)%2;
 return [left,1-left];
}
const entryTemplate=()=>({identityVisible:null,choices:Object.fromEntries(criteria.map(c=>[c,null])),evidence:""});
export async function prepareComparison({manifest,manifestDir,out,seed="presentation-v2",reviewers=2}){
 validateManifest(manifest);
 if(!Number.isInteger(reviewers)||reviewers<2||reviewers%2!==0||reviewers>20)throw Error("use an even number of reviewers (2–20) to balance left/right");
 if(!nonempty(seed))throw Error("seed must be nonempty");
 await mkdir(path.dirname(out),{recursive:true});await mkdir(out);
 const entries=[];
 for(const c of manifest.cases){
  const images=[];
  for(const s of c.submissions){
   const files=[];
   for(const file of s.images){
    const src=path.resolve(manifestDir,file);
    const bytes=await readFile(src);
    if(pngDimensions(bytes).join("x")!=="1920x1080")throw Error(c.id+": render both decks at 1920x1080");
    files.push({src,sha256:sha(bytes)});
   }
   images.push(files);
  }
  // Unequal slide counts, failed/missing exports and diagnostic previews
  // remain explicit, never substituted for a finished competitive artifact.
  const countsMatch=images.every(f=>f.length===c.expectedSlides);
  const comparable=countsMatch&&c.submissions.every(s=>s.status==="export");
  const diagnostic=countsMatch&&!comparable&&images.every(f=>f.length>0);
  entries.push({id:c.id,brief:c.brief,audience:c.audience,expectedSlides:c.expectedSlides,
   status:comparable?"matched-exports":diagnostic?"diagnostic-only":"unavailable",factChecks:c.factChecks,
   submissions:c.submissions.map((s,i)=>({...s,images:images[i].map(f=>f.sha256)})),files:images});
 }
 const runId=sha(JSON.stringify({seed,stage:manifest.stage,systems:manifest.systems,cases:entries.map(({files,...e})=>e),reviewers}));
 const key={schema:"launchclip.preference.v2",runId,stage:manifest.stage,systems:manifest.systems,seed,
  cases:entries.map(({files,...e})=>e),packets:{}};
 for(let r=0;r<reviewers;r++){
  const packetId="reviewer-"+String(r+1).padStart(2,"0");
  const dir=path.join(out,packetId);await mkdir(dir);
  const ballot={schema:key.schema,runId,packetId,reviewer:"",reviewerKind:null,independent:null,cases:{}};
  const publicCases=[];
  key.packets[packetId]={};
  // Each pair of packets has reversed positions; case order is also seeded.
  const ordered=[...entries].sort((a,b)=>sha(seed+packetId+a.id).localeCompare(sha(seed+packetId+b.id)));
  for(const c of ordered){
   if(c.status==="unavailable")continue;
   const order=reviewOrder(c.id,seed,r);
   key.packets[packetId][c.id]=order;
   ballot.cases[c.id]=entryTemplate();
   const sides={};
   for(const [i,side] of ["left","right"].entries()){
    const d=path.join(dir,c.id,side);await mkdir(d,{recursive:true});
    sides[side]=[];
    for(const [j,f] of c.files[order[i]].entries()){
     const filename="slide-"+String(j+1).padStart(2,"0")+".png";
     await copyFile(f.src,path.join(d,filename));
     sides[side].push(c.id+"/"+side+"/"+filename);
    }
   }
   publicCases.push({id:c.id,brief:c.brief,audience:c.audience,slides:c.expectedSlides,sides});
  }
  await save(path.join(dir,"briefs.json"),publicCases);
  await save(path.join(dir,"ballot.json"),ballot);
  await writeFile(path.join(dir,"README.txt"),[
   "Independent visual preference review. Inspect actual pixels at full size and as a sequence. Never inspect the private key, sources or other ballots.",
   "For each case, imagine presenting to the specified audience. Choose left, right, tie, or null (unscorable) for each criterion.",
   "wouldPresent: Which deck would you WANT to present based on its visual experience? Do not use factual correctness, export status, editability or provider identity.",
   "imagery: specificity, quality, coherence, relevance and craft; not number of pictures. Accurate native diagrams and intentional typographic spreads can win.",
   "palette: harmonious colours, brand identity, deliberate contrast; typography: character, hierarchy and legibility.",
   "composition: focal point, spacing, scale, variation; audienceFit: emotional appeal and appropriateness.",
   "Mark identityVisible=true if a logo, watermark or distinctive brand explicitly identifies either system. Do not remove branding or alter images.",
   "Record evidence with particular slide numbers. Set reviewerKind to human or ai and independent to true only if you did not author either deck or see another ballot.",
   "A separate fact audit and technical log will record correctness, export and editing. No averaging these into this preference vote."
  ].join("\n")+"\n");
 }
 await save(path.join(out,"PRIVATE-key.json"),key);
 await save(path.join(out,"fact-audit-template.json"),{schema:key.schema,runId,auditor:"",
  cases:Object.fromEntries(entries.map(c=>[c.id,{checks:c.factChecks,submissions:c.submissions.map(s=>({
    system:s.system,results:c.factChecks.map(()=>({result:null,evidence:""})),unsupportedClaims:[],criticalVisualMisrepresentations:[]
  }))}]))});
 return key;
}

function tally(entries,systems,dimension){
 const totals={leftSystem:0,rightSystem:0,tie:0,unscored:0};
 for(const e of entries){
  const choice=e.ballot.choices[dimension];
  if(choice===null){totals.unscored++;continue;}
  if(choice==="tie"){totals.tie++;continue;}
  const system=e.order[choice==="left"?0:1];
  totals[system===0?"leftSystem":"rightSystem"]++;
 }
 return {votes:{[systems[0]]:totals.leftSystem,[systems[1]]:totals.rightSystem},ties:totals.tie,unscored:totals.unscored,
  verdict:totals.leftSystem>totals.rightSystem&&totals.leftSystem>(entries.length/2)?systems[0]:
   totals.rightSystem>totals.leftSystem&&totals.rightSystem>(entries.length/2)?systems[1]:
   entries.length&&totals.tie>entries.length/2?"tie":"no-consensus"};
}
export function scoreComparison(key,ballots){
 if(key?.schema!=="launchclip.preference.v2"||!Array.isArray(ballots))throw Error("invalid key or ballots");
 const packets=new Set(),people=new Set(),entries=[];
 for(const b of ballots){
  if(b.schema!==key.schema||b.runId!==key.runId||!Object.hasOwn(key.packets,b.packetId)||
     packets.has(b.packetId)||!nonempty(b.reviewer)||people.has(b.reviewer.trim().toLowerCase())||
     !["human","ai"].includes(b.reviewerKind)||typeof b.independent!=="boolean")throw Error("invalid, duplicate or mismatched ballot");
  packets.add(b.packetId);people.add(b.reviewer.trim().toLowerCase());
  for(const [id,e] of Object.entries(b.cases??{})){
   if(!Object.hasOwn(key.packets[b.packetId],id)||!e||typeof e.identityVisible!=="boolean"||
      !e.choices||Object.keys(e.choices).length!==criteria.length||
      criteria.some(c=>!Object.hasOwn(e.choices,c)||![null,"left","right","tie"].includes(e.choices[c]))||
      !nonempty(e.evidence))throw Error("invalid vote/evidence: "+id);
   entries.push({id,kind:b.reviewerKind,independent:b.independent,order:key.packets[b.packetId][id],ballot:e});
  }
 }
 return {schema:key.schema,runId:key.runId,stage:key.stage,systems:key.systems,
  scope:"Aesthetic preference only; no overall winner. Diagnostic and identified output never count as blinded matched exports.",
  exportCompletion:Object.fromEntries(key.systems.map((s,i)=>[s,{exported:key.cases.filter(c=>c.submissions[i].status==="export").length,fullSlideCountExports:key.cases.filter(c=>c.submissions[i].status==="export"&&c.submissions[i].images.length===c.expectedSlides).length,total:key.cases.length}])),
  cases:key.cases.map(c=>{
   const groups={};
   for(const kind of ["human","ai"]){
    const votes=entries.filter(e=>e.id===c.id&&e.kind===kind&&e.independent);
    const blind=votes.filter(e=>!e.ballot.identityVisible);
    const eligible=c.status==="matched-exports"?blind:[];
    const balanced=eligible.some(e=>e.order[0]===0)&&eligible.some(e=>e.order[0]===1);
    groups[kind]={independentReviews:votes.length,identifiedReviews:votes.length-blind.length,
     blindMatchedReviews:eligible.length,balanced,
     preference:balanced?Object.fromEntries(criteria.map(d=>[d,tally(eligible,key.systems,d)])):null,
     descriptive:votes.length?Object.fromEntries(criteria.map(d=>[d,tally(votes,key.systems,d)])):null};
   }
   return {id:c.id,status:c.status,groups};
  })};
}
export function scoreFactAudit(key,audit){
 if(audit?.schema!==key.schema||audit.runId!==key.runId||!nonempty(audit.auditor))throw Error("invalid or mismatched fact audit");
 return {schema:key.schema,runId:key.runId,auditor:audit.auditor,scope:"Factual fidelity, separate from visual preference.",
  cases:key.cases.map(c=>{
   const a=audit.cases?.[c.id];
   if(!a)return {id:c.id,submissions:null};
   if(!Array.isArray(a.checks)||JSON.stringify(a.checks)!==JSON.stringify(c.factChecks)||!Array.isArray(a.submissions)||a.submissions.length!==2)throw Error("mismatched fact checklist: "+c.id);
   return {id:c.id,submissions:a.submissions.map((s,i)=>{
    if(s.system!==key.systems[i]||!Array.isArray(s.results)||s.results.length!==c.factChecks.length||
       s.results.some(r=>!r||!["pass","fail","not-assessable"].includes(r.result)||!nonempty(r.evidence))||
       !Array.isArray(s.unsupportedClaims)||!Array.isArray(s.criticalVisualMisrepresentations)||
       [...s.unsupportedClaims,...s.criticalVisualMisrepresentations].some(v=>!nonempty(v)))throw Error("invalid or incomplete fact audit: "+c.id);
    return {system:s.system,passed:s.results.filter(r=>r.result==="pass").length,failed:s.results.filter(r=>r.result==="fail").length,
      unassessable:s.results.filter(r=>r.result==="not-assessable").length,unsupportedClaims:s.unsupportedClaims,
      criticalVisualMisrepresentations:s.criticalVisualMisrepresentations};
   })};
  })};
}
async function main(){
 const {values}=parseArgs({options:{prepare:{type:"string"},out:{type:"string"},seed:{type:"string"},reviewers:{type:"string"},score:{type:"string"},ballots:{type:"string",multiple:true},audit:{type:"string"},help:{type:"boolean"}}});
 if(values.help||(!values.prepare&&!values.score)){
  console.log("node eval/presentation-preference.mjs --prepare manifest.json --out NEW_DIR [--seed TEXT --reviewers 2]\nnode eval/presentation-preference.mjs --score PRIVATE-key.json --ballots filled1.json --ballots filled2.json [--audit fact-audit.json]");return;
 }
 if(values.prepare&&values.score)throw Error("prepare or score separately");
 if(values.prepare){
  if(!values.out)throw Error("--prepare needs --out");
  const manifest=await json(values.prepare);
  const key=await prepareComparison({manifest,manifestDir:path.dirname(path.resolve(values.prepare)),out:path.resolve(values.out),seed:values.seed??"presentation-v2",reviewers:Number(values.reviewers??2)});
  console.log(JSON.stringify({runId:key.runId,stage:key.stage,cases:key.cases.map(c=>({id:c.id,status:c.status}))},null,2));
 }else{
  if(!values.ballots?.length)throw Error("--score needs --ballots");
  const key=await json(values.score);
  const report=scoreComparison(key,await Promise.all(values.ballots.map(json)));
  if(values.audit)report.factAudit=scoreFactAudit(key,await json(values.audit));
  console.log(JSON.stringify(report,null,2));
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
