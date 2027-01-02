// Portable, local-first live presentation soundtracks.
export const MAX_TRACK_BYTES=24*1024*1024;
export const MAX_SOUNDTRACK_BYTES=64*1024*1024;
export const AUDIO_EXTENSION=/\.(mp3|wav|ogg|m4a)$/i;
export function audioMime(kind) {return {mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",m4a:"audio/mp4"}[kind]??null;}
export function audioKind(bytes) {
  const ascii=(start,end)=>String.fromCharCode(...bytes.slice(start,end));
  if(bytes.length>=12&&ascii(0,4)==="RIFF"&&ascii(8,12)==="WAVE")return "wav";
  if(bytes.length>=4&&ascii(0,4)==="OggS")return "ogg";
  if(bytes.length>=12&&ascii(4,8)==="ftyp")return "m4a";
  if(bytes.length>=3&&(ascii(0,3)==="ID3"||(bytes[0]===255&&(bytes[1]&0xe0)===0xe0)))return "mp3";
  return null;
}
export function localAudioPath(src) {
  return typeof src==="string"&&AUDIO_EXTENSION.test(src)&&!/[\\:\x00-\x1f]/.test(src)&&src.split("/").every(part=>part&&part!=="."&&part!=="..");
}
export function validateSoundtracks(tracks,slideCount,maxTrackBytes=MAX_TRACK_BYTES,pathCheck=localAudioPath) {
  if(tracks==null)return;
  if(!Array.isArray(tracks)||tracks.length>12)throw Error("soundtracks must contain at most 12 tracks");
  let global=false;const used=new Set();
  for(const [i,track] of tracks.entries()){
    const fail=msg=>{throw Error("soundtrack "+(i+1)+" "+msg);};
    if(!track||typeof track!=="object"||Array.isArray(track)||Object.keys(track).some(k=>!["src","data","generate","title","slides","volume","loop","startSeconds"].includes(k)))fail("must be an object with src, data or generate, title, optional slides, volume, loop and startSeconds");
    if(typeof track.title!=="string"||!track.title.trim()||track.title.length>200)fail("needs a title of 1–200 characters");
    if([track.src,track.data,track.generate].filter(v=>v!=null).length!==1)fail("needs exactly one local src, embedded data, or explicit generate request");
    if(track.src!=null&&!pathCheck(track.src))fail("src must be a relative MP3, WAV, Ogg or M4A");
    if(track.data!=null&&(typeof track.data!=="string"||track.data.length>Math.ceil(maxTrackBytes/3)*4+100||!/^data:audio\/(mpeg|wav|ogg|mp4);base64,[A-Za-z0-9+/]+={0,2}$/.test(track.data)))fail("invalid embedded audio");
    if(track.generate!=null){
      const g=track.generate;
      if(!g||typeof g!=="object"||Array.isArray(g)||Object.keys(g).some(k=>!["provider","prompt","lyrics","seconds"].includes(k))||g.provider!=="elevenlabs"||typeof g.prompt!=="string"||!g.prompt.trim()||!Number.isFinite(g.seconds)||g.seconds<3||g.seconds>600||g.lyrics!=null&&(typeof g.lyrics!=="string"||!g.lyrics.trim())||g.prompt.length+(g.lyrics?.length??0)>3900)fail("generate needs provider elevenlabs, brief, seconds (3–600), optional original lyrics (combined maximum 3900 characters)");
    }
    if(track.volume!=null&&(!Number.isFinite(track.volume)||track.volume<0||track.volume>1))fail("volume must be between 0 and 1");
    if(track.startSeconds!=null&&(!Number.isFinite(track.startSeconds)||track.startSeconds<0))fail("startSeconds must be a finite nonnegative number of seconds");
    if(track.loop!=null&&typeof track.loop!=="boolean")fail("loop must be boolean");
    if(track.slides==null){if(global)fail("only one deck-wide soundtrack is allowed");global=true;continue;}
    if(!Array.isArray(track.slides)||!track.slides.length)fail("slides must be a nonempty array of 1-based slide numbers; omit for entire deck");
    for(const n of track.slides){if(!Number.isInteger(n)||n<1||n>slideCount||used.has(n))fail("slides must be unique in-range numbers; scoped soundtracks cannot overlap");used.add(n);}
  }
}
export function remapSoundtracks(tracks,map,duplicate) {
  return (tracks??[]).flatMap(t=>{
    if(!t.slides)return [t];
    const slides=t.slides.flatMap(n=>{const next=map(n);return next==null?[]:duplicate?.from===n?[next,duplicate.to]:[next];}).sort((a,b)=>a-b);
    return slides.length?[{...t,slides}]:[];
  });
}
