// Burned-in captions for a presenter recording, in the look of a creator's own
// phone edit: a few words at a time, bold white with a dark outline, the word
// being spoken lifted in a highlight colour, in the lower third (above where
// TikTok, Reels and Shorts put their own buttons and text).
//
//   const {file, chunks} = await burnCaptions(workspace, {style?, font?});
//   → presenter/captioned.mp4 from presenter/recording.mp4 and presenter/words.json
//
// Captions come from the voice's own word timings (lipsync) or the transcript
// (native), so they match what is said. ffmpeg's ass filter (libass) draws them.
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const CAPTION_STYLES = Object.freeze({
  // White words, the spoken one in warm yellow: the common creator look.
  clean: { primary: "FFFFFF", active: "FFE14D", outline: "000000", outlineWidth: 7, shadow: 2, upper: false },
  // The same, upper case: louder, for a hook-led edit.
  bold: { primary: "FFFFFF", active: "FFE14D", outline: "000000", outlineWidth: 8, shadow: 2, upper: true },
  // No highlight: quieter, closest to a plain phone caption.
  plain: { primary: "FFFFFF", active: "FFFFFF", outline: "000000", outlineWidth: 6, shadow: 1, upper: false }
});

const LEADING = new Set(["a", "an", "the", "to", "of", "and", "or", "but", "in", "on", "at", "for", "with", "your", "my", "our", "their", "his", "her", "its", "this", "that", "is", "are", "so", "if", "it's", "i", "you", "we", "be"]);

const WIDTH = 1080;
const HEIGHT = 1920;

/**
 * Group words into caption chunks: at most maxWords words or maxChars characters, and a chunk ends at
 * the end of a sentence, after a comma once it has two words, or at a pause.
 * words: [{word, start, end}] → [{words: [...], start, end}]
 */
export function captionChunks(words, { maxWords = 3, maxChars = 18, pause = 0.35 } = {}) {
  const chunks = [];
  let current = [];
  const close = () => { if (current.length) chunks.push({ words: current, start: current[0].start, end: current.at(-1).end }); current = []; };
  for (const [index, word] of words.entries()) {
    const text = String(word.word ?? word.text ?? "").trim();
    if (!text) continue;
    const next = words[index + 1];
    const length = current.reduce((sum, entry) => sum + entry.word.length + 1, 0) + text.length;
    if (current.length && (current.length >= maxWords || length > maxChars)) {
      // Never end a chunk on a small word ("Sit facing a / window"): carry it into the next.
      const carry = current.length > 1 && LEADING.has(current.at(-1).word.toLowerCase()) ? current.pop() : null;
      close();
      if (carry) current.push(carry);
    }
    current.push({ word: text, start: Number(word.start), end: Number(word.end) });
    const sentenceEnd = /[.!?]["')\]]*$/.test(text);
    const comma = /[,;:]$/.test(text) && current.length >= 2;
    const gap = next ? Number(next.start) - Number(word.end) : 0;
    if (sentenceEnd || comma || gap > pause) close();
  }
  close();
  return chunks;
}

/** The .ass document: one event per spoken word, showing its chunk with that word highlighted. */
export function captionsAss(chunks, { style = "clean", font = "Inter Display", fontSize = 82, marginV = 560 } = {}) {
  const look = CAPTION_STYLES[style];
  if (!look) throw new Error(`caption style is one of ${Object.keys(CAPTION_STYLES).join(", ")}`);
  // CAPTION_STYLES colours are RGB; ASS writes them as &H00BBGGRR.
  const colour = (hex) => `&H00${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`.toUpperCase();
  const lines = [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${WIDTH}`, `PlayResY: ${HEIGHT}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Caption,${font},${fontSize},${colour(look.primary)},${colour(look.primary)},${colour(look.outline)},&H80000000,-1,0,0,0,100,100,0,0,1,${look.outlineWidth},${look.shadow},2,90,90,${marginV},1`,
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
  ];
  const say = (text) => (look.upper ? text.toUpperCase() : text).replace(/[{}\\]/g, "");
  for (const [chunkIndex, chunk] of chunks.entries()) {
    const nextStart = chunks[chunkIndex + 1]?.start ?? chunk.end + 0.4;
    chunk.words.forEach((word, index) => {
      const start = index === 0 ? chunk.start : word.start;
      // The chunk stays up through short pauses, until the next one starts (at most 0.6 s after its last word).
      const end = index < chunk.words.length - 1 ? chunk.words[index + 1].start : Math.min(nextStart, chunk.end + 0.6);
      const text = chunk.words.map((entry, at) => (at === index && look.active !== look.primary ? `{\\c${colour(look.active)}}${say(entry.word)}{\\c${colour(look.primary)}}` : say(entry.word))).join(" ");
      // A small pop as each chunk appears.
      const pop = index === 0 ? "{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}" : "";
      lines.push(`Dialogue: 0,${stamp(start)},${stamp(Math.max(end, start + 0.05))},Caption,,0,0,0,,${pop}${text}`);
    });
  }
  return `${lines.join("\n")}\n`;
}

/** Burn captions into presenter/recording.mp4 → presenter/captioned.mp4. */
export async function burnCaptions(workspace, { style = "clean", font = "Inter Display", input = null, output = null } = {}) {
  const dir = path.join(workspace, "presenter");
  const words = JSON.parse(await readFile(path.join(dir, "words.json"), "utf8").catch(() => { throw new Error(`no presenter/words.json in ${workspace}: run launchclip presenter make (or join) first`); }));
  const chunks = captionChunks(Array.isArray(words) ? words : words.words ?? []);
  const assFile = path.join(dir, "captions.ass");
  await writeFile(assFile, captionsAss(chunks, { style, font }));
  const source = input ?? path.join(dir, "recording.mp4");
  const file = output ?? path.join(dir, "captioned.mp4");
  // The ass filter reads its file name through the filter-graph parser: escape what it treats specially.
  const escaped = assFile.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  await new Promise((resolve, reject) => execFile("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", source, "-vf", `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,ass='${escaped}'`, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", file], { maxBuffer: 1024 * 1024 * 16 }, (error, _out, stderr) => (error ? reject(new Error(`ffmpeg captions: ${stderr || error.message}`)) : resolve())));
  return { file, ass: assFile, chunks: chunks.length, style };
}

function stamp(seconds) {
  const total = Math.max(0, seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const cs = Math.round((total - Math.floor(total)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(Math.min(cs, 99)).padStart(2, "0")}`;
}
