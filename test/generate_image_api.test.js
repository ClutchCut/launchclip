import assert from "node:assert/strict";
import test from "node:test";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createImageApiProvider,openAIImageSize } from "../src/generate/providers/image-api.js";
import { generateSpecs,createProviders,createGenerator } from "../src/generate/generator.js";
const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDbcAAAAASUVORK5CYII=";
const brief={id:"image",kind:"presentation",steps:["image"],image:{prompt:"Hand-painted Earth",width:1000,height:700,references:[]},video:null,brief_hash:"sha256:mock"};
test("image-only providers can be selected explicitly without a video provider",()=>{
 assert.deepEqual(generateSpecs({generate:"openai:gpt-image-1"}),{image:{provider:"openai",model:"gpt-image-1"},video:null,draftVideo:null});
 assert.equal(generateSpecs({image:"openrouter:model"}).image.provider,"openrouter");
 assert.throws(()=>generateSpecs({image:"fal:foo",video:"openai:model"}),/image-only/);
 assert.equal(openAIImageSize(1000,700),"1536x1024");assert.equal(openAIImageSize(700,1000),"1024x1536");assert.equal(openAIImageSize(1000,1000),"1024x1024");
});
test("provider requests fixed URLs, raster bytes, safe errors and optional recorded usage",async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),"image-api-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const [provider,env,endpoint] of [
 ["openai",{OPENAI_API_KEY:"sk-test-openai"},"https://api.openai.com/v1/images/generations"],
 ["openrouter",{OPENROUTER_API_KEY:"sk-test-openrouter"},"https://openrouter.ai/api/v1/images"]]){
  let request;const {image}=await createProviders(generateSpecs({image:provider+":model"}),{env,fetch:async(url,opts)=>{request={url,opts};return Response.json({data:[{b64_json:png}],usage:{cost:.06}});}});
  assert.deepEqual(await image.quote(brief,"image","final"),{amount:null,unit:"usd"});
  const job=await image.submit(brief,"image","final");
  assert.equal(request.url,endpoint);assert.match(request.opts.headers.Authorization,/Bearer sk-test-/);
  assert.match(JSON.parse(request.opts.body).prompt,/landscape/);assert.ok(!JSON.stringify(job).includes("sk-test-"));
  assert.deepEqual(await image.poll(job),{state:"done"});
  const asset=await image.fetch(job,path.join(dir,provider));
  assert.deepEqual(await readFile(asset.file),Buffer.from(png,"base64"));assert.deepEqual(asset.cost,{amount:.06,unit:"usd"});
 }
 assert.throws(()=>createImageApiProvider("openai",{env:{}}),/OPENAI_API_KEY/);
 assert.throws(()=>createImageApiProvider("openrouter",{env:{OPENROUTER_API_KEY:"test"}}),/explicitly/);
 const bad=createImageApiProvider("openai",{env:{OPENAI_API_KEY:"secret"},fetch:async()=>new Response("secret",{status:401})});
 await assert.rejects(bad.submit(brief,"image","final"),/^Error: openai: image generation failed \(HTTP 401\)$/);
 const malformed=createImageApiProvider("openai",{env:{OPENAI_API_KEY:"secret"},fetch:async()=>Response.json({data:[{url:"https://example.com/untrusted"}]})});
 await assert.rejects(malformed.submit(brief,"image","final"),/inline image bytes/);
});
test("unpriced API image calls are refused without an explicit generation cap",async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),"image-cap-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 let count=0;const image=createImageApiProvider("openai",{env:{OPENAI_API_KEY:"mock"},fetch:async()=>{count++;return Response.json({data:[{b64_json:png}]});}});
 const call={id:brief.id,storyBrief:brief,keyframeOnly:true};
 const no=createGenerator({project:dir,image,pollMs:{image:0}});assert.equal(await no.findShot(call),null);await no.close();assert.equal(count,0);
 const yes=createGenerator({project:dir,image,maxCalls:1,pollMs:{image:0}});assert.ok(await yes.findShot(call));await yes.close();assert.equal(count,1);
});
