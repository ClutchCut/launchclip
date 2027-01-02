// Local media only. The editor and CLI share file signatures and size limits.
export const MAX_VIDEO_BYTES = 64 * 1024 * 1024;
export const MAX_DECK_VIDEO_BYTES = 128 * 1024 * 1024;
export const VIDEO_EXTENSION = /\.(mp4|webm)$/i;

export function videoKind(bytes) {
  if(bytes.length>=12 && bytes[4]===102 && bytes[5]===116 && bytes[6]===121 && bytes[7]===112)return "mp4";
  if(bytes.length>=4 && bytes[0]===0x1a && bytes[1]===0x45 && bytes[2]===0xdf && bytes[3]===0xa3)return "webm";
  return null;
}
export function localVideoPath(src) {
  return typeof src==="string"&&VIDEO_EXTENSION.test(src)&&!/[\\:\x00-\x1f]/.test(src)&&src.split("/").every(part=>part&&part!=="."&&part!=="..");
}
export function validateVideo(video,label,imageValidator) {
  const fail=message=>{throw Error(label+" video "+message);};
  if(!video||typeof video!=="object"||Array.isArray(video)||Object.keys(video).some(k=>!["src","data","alt","fit","poster"].includes(k)))fail("must contain src or data, alt, optional fit and poster");
  const {src,data,alt,fit,poster}=video;
  if([src,data].filter(x=>x!=null).length!==1)fail("needs exactly one src or embedded data");
  if(src!=null&&!localVideoPath(src)&&!(typeof src==="string"&&(src.startsWith("new:")&&localVideoPath(src.slice(4))||/^embedded:slide-\d+-layer-\d+-video$/.test(src))))fail("src must be a relative MP4 or WebM");
  if(data!=null&&(typeof data!=="string"||data.length>Math.ceil(MAX_VIDEO_BYTES/3)*4+100||!/^data:video\/(mp4|webm);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)))fail("invalid embedded video");
  if(typeof alt!=="string"||!alt.trim())fail("needs descriptive alt text");
  if(fit!=null&&!["contain","cover"].includes(fit))fail("invalid fit");
  if(poster!=null){imageValidator(poster,label+" video poster");if(poster.prompt||poster.position||poster.size)fail("poster must be a supplied raster or embedded image");}
}
export function presentationVideoSlots(plan) {
  return plan.slides.flatMap((slide,index)=>(slide.elements??[]).flatMap((element,i)=>element.type==="video"?[{video:element.video,index,key:`${index}:${i}:video`,name:`slide-${String(index+1).padStart(2,"0")}-layer-${i+1}-video`}]:[]));
}
