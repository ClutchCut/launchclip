// Image-only adapters for OpenAI's Images API and OpenRouter's unified Image
// API. Both are opt-in via --generate-image. Prices depend on model/quality;
// use the existing unpriced-call cap rather than inventing a USD quote.
// https://platform.openai.com/docs/guides/image-generation
// https://openrouter.ai/docs/guides/overview/multimodal/image-generation
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const MAX_BYTES=12*1024*1024;
const API={
  openai:{url:"https://api.openai.com/v1/images/generations",key:"OPENAI_API_KEY",terms:"https://openai.com/policies/terms-of-use/"},
  openrouter:{url:"https://openrouter.ai/api/v1/images",key:"OPENROUTER_API_KEY",terms:"https://openrouter.ai/terms"}
};
const aspect=(w,h)=>Number(w)>Number(h)*1.2?"landscape":Number(h)>Number(w)*1.2?"portrait":"square";
export function openAIImageSize(w,h){return {landscape:"1536x1024",portrait:"1024x1536",square:"1024x1024"}[aspect(w,h)];}
function raster(b64){
  if(typeof b64!=="string"||b64.length>Math.ceil(MAX_BYTES*4/3)+4||!/^([A-Za-z0-9+/]+)={0,2}$/.test(b64))throw Error("image provider did not return bounded inline image bytes");
  const bytes=Buffer.from(b64,"base64");
  const ext=bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))?"png":
    bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"jpg":
    bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP"?"webp":null;
  if(!ext||bytes.length>MAX_BYTES)throw Error("image provider returned unsupported or oversized raster bytes");
  return {bytes,ext};
}
export function createImageApiProvider(provider,{imageModel,videoModel,draftVideoModel,env=process.env,fetch:doFetch=globalThis.fetch}={}){
  if(!Object.hasOwn(API,provider))throw Error("unknown image API provider");
  if(videoModel||draftVideoModel)throw Error(`${provider} is an image-only provider`);
  const config=API[provider],key=env[config.key];
  if(!key)throw Error(`${provider}: ${config.key} is not set`);
  const model=imageModel??(provider==="openai"?"gpt-image-1":null);
  if(!model||typeof model!=="string"||!model.trim())throw Error(`${provider}: choose an image model explicitly`);
  return {
    id:provider,steps:["image"],
    // No reliable price estimate before a request for all supported models.
    // The generator requires --max-generations for unpriced providers.
    async quote(_brief,step){if(step!=="image")throw Error("image-only provider");return {amount:null,unit:"usd"};},
    async submit(brief,step,_tier,{signal}={}){
      signal?.throwIfAborted();
      if(step!=="image")throw Error("image-only provider");
      if(brief.image?.references?.length)throw Error(`${provider}: reference-image editing is not supported by this generation adapter; supply approved pre-generated images instead`);
      const {prompt,width,height}=brief.image;
      const oriented=`${prompt}\nIntended asset aspect: ${aspect(width,height)}; artwork only.`;
      const body=provider==="openai"
        ?{model,prompt:oriented,size:openAIImageSize(width,height),quality:"medium",n:1}
        :{model,prompt:oriented,response_format:"b64_json",n:1};
      // Only fixed first-party host, no server-returned URLs, no secrets in
      // errors or saved jobs. Use HTTPS and abort an abandoned request.
      const response=await doFetch(config.url,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify(body),signal});
      if(!response.ok)throw Error(`${provider}: image generation failed (HTTP ${response.status})`);
      const data=await response.json(),asset=raster(data?.data?.[0]?.b64_json);
      const usd=data?.usage?.cost;
      const job={provider,model,step,...(Number.isFinite(usd)&&usd>=0?{cost:{amount:usd,unit:"usd"}}:{})};
      Object.defineProperty(job,"asset",{value:asset,enumerable:false});
      return job;
    },
    async poll(){return {state:"done"};},
    async fetch(job,outDir){
      await mkdir(outDir,{recursive:true});
      const file=path.join(outDir,`image.${job.asset.ext}`);
      await writeFile(file,job.asset.bytes);
      return {file,model:job.model,licence:`see provider terms: ${config.terms}`,...(job.cost?{cost:job.cost}:{})};
    }
  };
}
