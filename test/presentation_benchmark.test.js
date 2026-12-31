import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { validatePresentation } from "../src/make/presentation.js";
import { validateBriefs, briefFile, contentProbes, visibleText, reviewTemplate, assessReview, runBenchmark } from "../eval/presentation-benchmark.mjs";
import { authoredPlans } from "../eval/presentations/plans.mjs";

const briefs=validateBriefs(JSON.parse(await readFile(briefFile,"utf8")));
test("twenty fixed diverse briefs have schema-valid offline references and exact visible fact probes",()=>{
 assert.equal(briefs.length,20);
 assert.equal(new Set(briefs.map(b=>b.kind)).size,20);
 assert.deepEqual(Object.keys(authoredPlans).sort(),briefs.map(b=>b.id).sort());
 for(const b of briefs){
  const plan=validatePresentation(authoredPlans[b.id]);
  assert.ok(plan.direction.artDirection);
  assert.deepEqual(contentProbes(b,plan),{expected:b.checks.length,missing:[],slide_count_correct:true},b.id);
 }
});
test("probes do not count hidden notes, canvas metadata, or image alt text as visible content",()=>{
 const b={id:"probe",checks:["Hidden","alt only","100","20"],slides:1};
 const p={slides:[{layout:"canvas",title:"Hidden",notes:"Hidden",elements:[{type:"image",image:{alt:"alt only"}},{type:"text",text:"1000"},{type:"chart",bars:[{value:20,label:"Count"}]}]}]};
 assert.deepEqual(visibleText(p),["1000","Count","20"]);
 assert.deepEqual(contentProbes(b,p),{expected:4,missing:["Hidden","alt only","100"],slide_count_correct:true});
});
test("visible probes include native chart labels and units, composition blocks and table cells",()=>{
 const b={checks:["AUD","5.2","3/4","Two","2027","42%"],slides:3};
 const p={slides:[{layout:"composition",title:"Details",blocks:[{type:"metric",value:"5.2",label:"AUD"},{type:"flow",steps:[{label:"One"},{label:"Two"}]}]},{layout:"table",title:"Period",headers:["Year","Fraction"],rows:[["2027","3/4"]]},{layout:"canvas",title:"Chart",elements:[{type:"text",text:"42% actual"}]}]};
 assert.equal(contentProbes(b,p).missing.length,0);
 assert.equal(contentProbes({...b,slides:4},p).slide_count_correct,false);
});
test("review template never implies an unscored deck is a perfect score",()=>{
 const r=reviewTemplate(briefs);assert.equal(r.cases[briefs[0].id].scores.artDirection,null);
 r.reviewer="non-blind reviewer";const summary=assessReview(briefs,r);
 assert.equal(summary.complete_cases,0);assert.equal(summary.means.artDirection,null);
 r.cases[briefs[0].id].scores.artDirection=4;
 assert.throws(()=>assessReview(briefs,r),/slide-specific evidence/);
 r.cases[briefs[0].id].evidence=["Slide 1: legible opening."];
 assert.equal(assessReview(briefs,r).means.artDirection,4);
 r.cases[briefs[0].id].scores.artDirection=6;
 assert.throws(()=>assessReview(briefs,r),/invalid score/);
});
test("external mode labels provenance, refuses missing plans and never reuses a stale output directory",async t=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),"presentation-benchmark-test-"));t.after(()=>rm(temp,{recursive:true,force:true}));
 const options={briefs:briefs.slice(0,1),plansDir:path.join(temp,"missing"),out:path.join(temp,"out")};
 await assert.rejects(runBenchmark(options),/label/);
 const r=await runBenchmark({...options,label:"Example independent model"});
 assert.equal(r.mode,"external-supplied-plans");assert.equal(r.summary.rendered,0);assert.equal(r.cases[0].rendered,false);
 await assert.rejects(runBenchmark({...options,label:"Example independent model"}),/EEXIST/);
});
