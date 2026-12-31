import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { deflateSync } from "node:zlib";
import os from "node:os";
import path from "node:path";
import { criteria, prepareComparison, scoreComparison, scoreFactAudit, validateManifest, reviewOrder } from "../eval/presentation-preference.mjs";
const png=(w=1920,h=1080)=>{
 const chunk=(name,data)=>{
  const body=Buffer.concat([Buffer.from(name),data]);
  let crc=0xffffffff;
  for(const n of body){crc^=n;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  const frame=Buffer.alloc(8);frame.writeUInt32BE(data.length,0);frame.writeUInt32BE((crc^0xffffffff)>>>0,4);
  return Buffer.concat([frame.subarray(0,4),body,frame.subarray(4)]);
 };
 const header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(Buffer.alloc((w*3+1)*h))),chunk("IEND",Buffer.alloc(0))]);
};
const manifest=()=>({stage:"first",systems:["system-X","system-Y"],cases:[
 {id:"lesson",brief:"Teach tides accurately with an inviting illustration.",audience:"Year 6",expectedSlides:1,
  factChecks:["Two opposite tidal bulges"],submissions:["system-X","system-Y"].map((system,i)=>({system,status:"export",settings:"version 1",imageMode:i?"generated":"native",interventions:0,images:[i?"y.png":"x.png"]}))},
 {id:"report",brief:"Report accurately.",audience:"Director",expectedSlides:1,factChecks:["Target 95%"],
  submissions:["system-X","system-Y"].map((system,i)=>({system,status:i?"export":"diagnostic",settings:"version 1",imageMode:"native",interventions:0,images:[i?"y.png":"x.png"]}))}
]});
const readJson=async f=>JSON.parse(await readFile(f,"utf8"));
const fixture=async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),"presentation-pair-test-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 const image=png();await writeFile(path.join(dir,"x.png"),image);await writeFile(path.join(dir,"y.png"),image);
 const m=manifest(),out=path.join(dir,"packets");
 await writeFile(path.join(dir,"manifest.json"),JSON.stringify(m));
 const proc=spawnSync(process.execPath,["eval/presentation-preference.mjs","--prepare",path.join(dir,"manifest.json"),"--out",out],{encoding:"utf8"});
 assert.equal(proc.status,0,proc.stderr);
 const key=await readJson(path.join(out,"PRIVATE-key.json"));
 const ballots=await Promise.all(Object.keys(key.packets).map(id=>readJson(path.join(out,id,"ballot.json"))));
 return {dir,out,key,ballots};
};
function fill(key,ballot,reviewerKind="human",winner=1,identityVisible=false){
 ballot.reviewer=ballot.packetId;ballot.reviewerKind=reviewerKind;ballot.independent=true;
 for(const [id,e] of Object.entries(ballot.cases)){
  e.choices=Object.fromEntries(criteria.map(c=>[c,key.packets[ballot.packetId][id][0]===winner?"left":"right"]));
  e.identityVisible=identityVisible;e.evidence="Slide 1: more inviting illustration.";
 }
 return ballot;
}
test("packets separate identity and swap positions; only actual equal-size exports count competitively",async t=>{
 const {out,key,ballots}=await fixture(t);
 assert.deepEqual(key.packets["reviewer-01"].lesson,[...key.packets["reviewer-02"].lesson].reverse());
 assert.deepEqual(reviewOrder("lesson","seed",2),reviewOrder("lesson","seed",0));
 const visible=await readFile(path.join(out,"reviewer-01","briefs.json"),"utf8");
 assert.ok(!visible.includes("system-X"));assert.ok(!visible.includes("system-Y"));assert.ok(!visible.includes("diagnostic"));
 assert.equal(key.cases[0].status,"matched-exports");assert.equal(key.cases[1].status,"diagnostic-only");
 const report=scoreComparison(key,ballots.map(b=>fill(key,b)));
 assert.equal(report.cases[0].groups.human.preference.wouldPresent.verdict,"system-Y");
 assert.equal(report.cases[0].groups.ai.preference,null);
 assert.equal(report.cases[1].groups.human.preference,null);
 assert.equal(report.cases[1].groups.human.descriptive.wouldPresent.verdict,"system-Y");
 assert.equal(report.exportCompletion["system-X"].exported,1);
 assert.equal(report.exportCompletion["system-Y"].exported,2);
});
test("identified and self-authored votes cannot win blinded comparison; mixed reviewer kinds remain separate",async t=>{
 const {key,ballots}=await fixture(t);
 const [first,second]=ballots.map(b=>fill(key,b));
 second.cases.lesson.identityVisible=true;
 assert.equal(scoreComparison(key,[first,second]).cases[0].groups.human.preference,null);
 second.cases.lesson.identityVisible=false;second.reviewerKind="ai";
 assert.equal(scoreComparison(key,[first,second]).cases[0].groups.human.preference,null);
 assert.equal(scoreComparison(key,[first,second]).cases[0].groups.ai.preference,null);
 second.reviewerKind="human";second.independent=false;
 assert.equal(scoreComparison(key,[first,second]).cases[0].groups.human.preference,null);
 assert.throws(()=>scoreComparison(key,[first,first]),/duplicate/);
});
test("ties, position bias, missing evidence and unknown choices do not create a winner",async t=>{
 const {key,ballots}=await fixture(t);
 const [a,b]=ballots.map(v=>fill(key,v));
 // Both vote for left on swapped packets: no consensus.
 a.cases.lesson.choices.wouldPresent="left";b.cases.lesson.choices.wouldPresent="left";
 assert.equal(scoreComparison(key,[a,b]).cases[0].groups.human.preference.wouldPresent.verdict,"no-consensus");
 a.cases.lesson.choices.wouldPresent="tie";b.cases.lesson.choices.wouldPresent="tie";
 assert.equal(scoreComparison(key,[a,b]).cases[0].groups.human.preference.wouldPresent.verdict,"tie");
 b.cases.lesson.evidence="";assert.throws(()=>scoreComparison(key,[a,b]),/evidence/);
});
test("fact gate is separate from visual preference and requires slide-specific evidence",async t=>{
 const {key,out,ballots}=await fixture(t);
 const audit=await readJson(path.join(out,"fact-audit-template.json"));
 audit.auditor="Independent fact checker";
 for(const c of Object.values(audit.cases))for(const s of c.submissions){
  s.results.forEach(r=>{r.result="pass";r.evidence="Slide 1 exact claim.";});
 }
 audit.cases.lesson.submissions[1].results[0]={result:"fail",evidence:"Slide 1 bulges shown on one side."};
 audit.cases.lesson.submissions[1].criticalVisualMisrepresentations=["Incorrect bulge geometry"];
 const result=scoreFactAudit(key,audit);
 const auditsFile=path.join(out,"complete-audit.json");await writeFile(auditsFile,JSON.stringify(audit));
 const ballotFiles=[];
 for(const b of ballots.map(b=>fill(key,b))){
  const file=path.join(out,b.packetId+"-voted.json");
  await writeFile(file,JSON.stringify(b));ballotFiles.push(file);
 }
 const proc=spawnSync(process.execPath,["eval/presentation-preference.mjs","--score",path.join(out,"PRIVATE-key.json"),
  ...ballotFiles.flatMap(file=>["--ballots",file]),"--audit",auditsFile],{encoding:"utf8"});
 assert.equal(proc.status,0,proc.stderr);
 const cli=JSON.parse(proc.stdout);
 assert.equal(cli.cases[0].groups.human.preference.wouldPresent.verdict,"system-Y");
 assert.equal(cli.factAudit.cases[0].submissions[1].failed,1);
 assert.equal(result.cases[0].submissions[1].failed,1);
 assert.equal(scoreComparison(key,ballots.map(b=>fill(key,b))).cases[0].groups.human.preference.wouldPresent.verdict,"system-Y");
 audit.cases.lesson.submissions[1].results[0].evidence="";
 assert.throws(()=>scoreFactAudit(key,audit),/incomplete/);
});
test("first-pass intervention, incorrect pixel size and incomplete decks are not silently accepted",async t=>{
 const {dir}=await fixture(t);
 const m=manifest();m.cases[0].submissions[0].interventions=1;assert.throws(()=>validateManifest(m),/intervention/);
 m.cases[0].submissions[0].interventions=0;m.cases[0].expectedSlides=2;
 const key=await prepareComparison({manifest:m,manifestDir:dir,out:path.join(dir,"missing-slide")});
 assert.equal(key.cases[0].status,"unavailable");
 await writeFile(path.join(dir,"x.png"),png(8,8));
 await assert.rejects(prepareComparison({manifest:m,manifestDir:dir,out:path.join(dir,"wrong-size")}),/1920x1080/);
});
