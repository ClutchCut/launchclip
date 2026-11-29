// How a recording sits in the shape its video is made in. A camera held
// sideways for a tall video keeps a third of its picture; when the person's
// head then fills the frame there is no room for anything beside it, and the
// video is better made in a layout that keeps the whole recording: stacked,
// with the footage contained in its window (checked on a real clip; the
// stacked layout alone still fills the window and crops closer).

// A head wider than this share of the cropped frame leaves no room beside it for a card.
export const TIGHT_HEAD = 0.5;
const RATIO = Object.freeze({ "9:16": 9 / 16, "16:9": 16 / 9, "1:1": 1 });

/** The size a recording is shown at, from ffprobe's report: a phone writes upright video turned, with a rotation tag. */
export function shownSize(probe) {
  const video = probe?.streams?.find((stream) => stream.codec_type === "video" && stream.disposition?.attached_pic !== 1);
  if (!video?.width || !video?.height) return null;
  const turned = Math.abs(Number(video.side_data_list?.find((entry) => entry.rotation !== undefined)?.rotation ?? video.tags?.rotate ?? 0)) % 180 === 90;
  return turned ? { width: video.height, height: video.width } : { width: video.width, height: video.height };
}

const round = (value) => Math.round(value * 100) / 100;

/**
 * frame: {width, height} of the recording as shown; aspect: "9:16" | "16:9" |
 * "1:1"; head: the presenter's head as shares of the frame ({x, y} its
 * centre, {w, h} its size), or null when it is not known.
 * → {held: "upright"|"sideways"|"square", fits (the recording has the video's
 *    shape, near enough), kept (the share of the picture a crop keeps),
 *    head_share (the head's width as a share of the cropped frame) | null,
 *    tight (the crop leaves no room beside the head), focus ({x, y}: where
 *    to centre the crop) | null}
 */
export function cropFit(frame, aspect, head = null) {
  const target = RATIO[aspect], source = frame.width / frame.height;
  const held = source > 1.1 ? "sideways" : source < 0.9 ? "upright" : "square";
  const fits = Math.abs(source - target) / target < 0.08;
  // A crop keeps the full height of a wider recording, the full width of a taller one.
  const cropWidth = source > target ? frame.height * target : frame.width;
  const kept = round(source > target ? cropWidth / frame.width : (frame.width / target) / frame.height);
  const headShare = head && head.w > 0 ? round((head.w * frame.width) / cropWidth) : null;
  // The crop is centred on the head, kept inside the picture.
  const half = cropWidth / frame.width / 2;
  const focus = head ? { x: round(Math.min(1 - half, Math.max(half, head.x))), y: round(head.y) } : null;
  return { held, fits, kept, head_share: headShare, tight: !fits && headShare !== null && headShare > TIGHT_HEAD, focus };
}

/** What to say about a recording that does not have its video's shape; null when it fits. */
export function framingNote(name, frame, aspect, fit) {
  if (fit.fits) return null;
  const size = `${frame.width}×${frame.height}`;
  const loss = `a ${aspect} crop keeps ${Math.round(fit.kept * 100)}% of the picture`;
  if (fit.tight) return `${name} was filmed ${fit.held} (${size}) for a ${aspect} video: ${loss}, and the head would fill ${Math.round(fit.head_share * 100)}% of its width, with no room for anything beside it. Keep the whole recording in view instead of cropping into the face: the stacked layout with the footage contained (sections with "layout": "stacked", and "fit": "contain" on the base). launchclip make always fills its presenter window, so it cannot do this yet: film upright, or build this video in its project by hand.`;
  return `${name} was filmed ${fit.held} (${size}) for a ${aspect} video: ${loss}${fit.focus ? `; centre the crop on the head, at x ${fit.focus.x}, y ${fit.focus.y} (base.focus)` : ""}.`;
}
