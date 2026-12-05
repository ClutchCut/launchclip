// Object explainers (the object-explainer style): the planner's rules for a video
// of real things on plain black, and one complete example on an everyday topic.
// Shown when a story uses the style (planning-prompt.mjs).

import { STORY_SCHEMA } from './story.mjs';

export const OBJECT_EXPLAINER = 'object-explainer';

export function objectExplainerLines() {
  return [
    'These rules win over the interface-scene rules wherever they differ: plain black around the objects is right here, so no collage, arranged stack, window chrome, host mascot or bloom. Bands in 1080×1920: captions at the top (y 250–480), objects y 540–1300, the presenter from y 1344.',
    'Follow the wrong-guess script: two things, the obvious pick loses, a promise to return to them, one everyday picture that holds every term, the parts decoded one by one, a quick test, a short rule, when it fails, back to the two things. About 200 words a minute from the first frame. Never invent a figure: with no source, race something countable and mark it illustrative.',
    'Show the thing, then the word. The first object is on frame 0, low in its band (at: 0, enter: "cut"), and one move at 0.03 lands it in 0.27 s; every other one enters on the word that names it (enter: "toss"). An element may shoot out of the one it belongs to (from: "<id>").',
    'Draw the real subject. prop {name | image} is one thing standing free (a crown, an illustration, an icon or an asset); post is a phone with a video playing on it; laptop is a computer running a count; cutout (edge: 0) draws any other object from a few solid shapes. Never put a picture in a card.',
    'Keep something running. In the hook both things carry a count (post and laptop: value, to, duration, suffix; under any other object, a headline line with count) and the expected winner is visibly losing before the voice says so. A crown prop sits on the expected winner and flies to the real one on the word "wrong", with a move.',
    'Move things, do not swap them: moves: [{at, rect?, tilt?, dim?, duration?, ease?}] takes a top-level element to a new place, where it stays. A main object never just disappears: at its out it becomes another (becomes: "<id>", an element that enters at that moment; one source each). Across a scene boundary, declare the object again in the next scene with the same rect, at: 0 and enter: "cut", and the cut does not show.',
    'Decode with a token: parts [{text, tone, label?}] is the full name or label on one line, left to right. One beat a part, {at: "word:…", set: {focus: <index>}}, lights it, dims the rest and hangs its label; focus: null lets go. Move the token up once it is read and build the everyday picture under it; a leader {text, target} names a piece of that picture.',
    'The presenter is a story overlay, not a scene: {"type": "presenter", "character": "theo", "from": <when the picture starts>}. Leave it out of the hook. Give it an until and add another presenter overlay with a later from, and it leaves and comes back: quiet and full-screen moments have none. Without cues it moves calmly between gestures, each held 2-4 s; add cues [{at, pose, expression?, holds?, turn?}] only for a gesture the line needs, about as far apart. Poses tired, doubt, curious, realise and ease are feelings it settles into slowly. turn: true spins it to the pose: once in a video at most.',
    'Something changes every 0.9 s or sooner: an object, a focus, a move, a count. Two or three long scenes are enough; the changes inside them carry the pace.'
  ];
}

const shape = (kind, rest) => ({ shape: kind, stroke: 'none', ...rest });
const rect = (x, y, width, height, r, fill, rest) => shape('rect', { x, y, width, height, r, fill, ...rest });
const path = (d, fill, rest) => shape('path', { d, fill, ...rest });
const text = (value, x, y, size, fill) => shape('text', { text: value, x, y, size, fill });
const box = (x, y, width, height) => ({ x, y, width, height });

const tube = (number, body, dark, pluses) => ({
  view: [300, 500], edge: 0,
  parts: [
    path('M18 14 L282 14 L256 396 L44 396 Z', body), path('M212 14 L282 14 L256 396 L204 396 Z', dark), rect(14, 0, 272, 28, 6, dark), rect(58, 396, 184, 100, 14, '#e9edf5'), rect(194, 396, 48, 100, 14, '#c3cad8'),
    text('SPF', 146, 130, 44, '#ffffff'), text(number, 146, 246, 124, '#ffffff'), ...(pluses ? [text(`PA${pluses}`, 146, 330, 44, '#ffffff')] : [])
  ]
});
const FIFTY = ['50', '#ee7d2b', '#b9540f'];
const THIRTY = ['30', '#3f7be8', '#2450ad'];
const counted = (value, tone) => ({ lines: [{ text: `${value}%`, size: 100, tone, count: { from: 0, dur: 3 } }] });

// A house seen from the front: the roof (SPF) and the curtains (PA) take their colour on their words.
const house = (colours = {}) => ({
  view: [560, 520], edge: 0,
  parts: [
    rect(70, 220, 420, 290, 8, '#d9dee8'), rect(400, 220, 90, 290, 8, '#b4bccb'), path('M20 230 L280 30 L540 230 Z', '#5d6678'),
    path('M20 230 L280 30 L540 230 Z', '#ffc83d', { at: colours.roof }), rect(170, 280, 220, 170, 6, '#20283a'), rect(180, 290, 200, 150, 4, '#8fb6ff'),
    rect(180, 290, 96, 150, 4, '#b78bff', { at: colours.curtain }), rect(284, 290, 96, 150, 4, '#b78bff', { at: colours.curtain }), ...(colours.folds ?? []).flatMap((at, i) => [196, 232, 300, 336].map((x) => rect(x + i * 12, 290, 7, 150, 2, '#7a4fd0', { at }))), rect(160, 450, 240, 14, 4, '#ffffff')
  ]
});
const rays = (fill) => ({ view: [300, 160], edge: 0, parts: [0, 1, 2].map((i) => path(`M${i * 90} 0 L${i * 90 + 14} 0 L${i * 90 + 104} 120 L${i * 90 + 116} 110 L${i * 90 + 112} 158 L${i * 90 + 74} 136 L${i * 90 + 90} 130 Z`, fill)) });
const PARTS = [{ text: 'SPF', tone: '#ffc83d', label: 'the roof' }, { text: ' 30 ', tone: '#ffc83d', label: 'burning rays stopped' }, { text: 'PA', tone: '#b78bff', label: 'the curtain' }, { text: '++++', tone: '#b78bff', label: 'how thick it is' }];

// kit/styles/object-explainer.json's brand.
const BRAND = { colors: { bg: '#000000', paper: '#ffffff', ink: '#000000', primary: '#6ea8ff', accent: '#ffc83d' }, fonts: { display: 'manrope', body: 'manrope', meta: 'jetbrains-mono' } };

const NARRATION = [
  'This sunscreen is SPF fifty, and this one is only thirty. Most people grab the fifty. Wrong, if you worry about wrinkles, and one line on the label tells you why, so we will come back to these two.',
  'Picture your skin as a house, where burning rays hit the roof but ageing rays come in through the window. SPF is the roof, so it only counts burning rays: thirty stops ninety-seven percent and fifty stops ninety-eight. PA is the curtain, where each plus means thicker cloth and four is the top grade.',
  'Quick test: you sit behind glass all day, so roof or curtain? Curtain, because glass stops most burning rays but lets ageing rays through.',
  'So count the pluses first, then read the number, unless you spread it thin, because then both get weaker. Back to our bottles: the fifty has one plus but the thirty has four, so take the thirty.'
].join(' ');

/** A complete valid object explainer: how to read a sunscreen label. */
export function objectExplainerExample({ format, brand } = {}) {
  const line = box(190, 540, 700, 190), home = box(250, 770, 570, 530), aside = box(70, 800, 520, 480);
  return {
    schema: STORY_SCHEMA,
    title: 'SPF 50 or SPF 30? Read the other half of the label',
    lane: 'motion',
    format: { width: 1080, height: 1920, fps: 30, platform: 'youtube-shorts', ...(format ?? {}), duration: 48 },
    style: OBJECT_EXPLAINER,
    editing_style: OBJECT_EXPLAINER,
    brand: brand ?? BRAND,
    audio: { narration: { text: NARRATION, speed: 1.25, pronunciation: { PA: 'P A' } }, sfx: 'auto' },
    base: null,
    scenes: [
      { id: 'guess', module: 'ui-scene', start: 0, end: 'word:picture', energy: 3, params: { elements: [
        { id: 'fifty', kind: 'cutout', rect: box(125, 910, 318, 530), at: 0, enter: 'cut', props: tube(...FIFTY), moves: [{ at: 0.03, rect: box(125, 680, 318, 530), duration: 0.27 }, { at: 'word:spf', tilt: { z: -4 } }, { at: 'word:grab', tilt: { z: 4 } }, { at: 'word:worry', tilt: { z: 0 }, dim: 0.5 }, { at: 'word:line', rect: box(250, 900, 225, 375) }, { at: 'word:back', dim: 0 }] },
        { id: 'thirty', kind: 'cutout', rect: box(637, 680, 318, 530), at: 'word:this#2', enter: 'toss', props: tube(...THIRTY), moves: [{ at: 'word:wrinkles', tilt: { z: -4 } }, { at: 'word:line', rect: box(605, 900, 225, 375), tilt: { z: 0 } }, { at: 'word:back', rect: box(575, 850, 270, 450) }] },
        { id: 'fifty-count', kind: 'headline', rect: box(134, 1220, 300, 110), at: 'word:sunscreen', out: 'word:line', props: counted(50, 'muted') },
        { id: 'thirty-count', kind: 'headline', rect: box(640, 1220, 300, 110), at: 'word:one', out: 'word:line', props: counted(93) },
        { id: 'counted', kind: 'leader', rect: box(440, 1235, 200, 70), at: 'word:thirty', out: 'word:line', props: { text: 'ageing rays', sub: 'stopped, at least' } },
        { id: 'crown', kind: 'prop', rect: box(214, 560, 140, 112), at: 'word:grab', enter: 'toss', out: 'word:line', becomes: 'label', props: { name: 'crown' }, moves: [{ at: 'word:wrong', rect: box(726, 560, 140, 112), ease: 'smooth' }] },
        { id: 'label', kind: 'token', rect: line, at: 'word:line', props: { parts: PARTS }, beats: [{ at: 'word:tells', set: { focus: 0 } }, { at: 'word:why', set: { focus: 2 } }, { at: 'word:come', set: { focus: null } }] }
      ] } },
      { id: 'decode', module: 'ui-scene', start: 'word:picture', end: 'word:count', energy: 2, params: { elements: [
        { id: 'fifty', kind: 'cutout', rect: box(250, 900, 225, 375), at: 0, enter: 'cut', out: 'word:burning', becomes: 'burning', props: tube(...FIFTY), moves: [{ at: 'word:skin', rect: box(60, 800, 180, 300) }] },
        { id: 'thirty', kind: 'cutout', rect: box(575, 850, 270, 450), at: 0, enter: 'cut', out: 'word:house', becomes: 'house', props: tube(...THIRTY) },
        { id: 'label', kind: 'token', rect: line, at: 0, enter: 'cut', props: { parts: PARTS }, beats: [
          { at: 'word:spf#2', set: { focus: 0 } }, { at: 'word:thirty#2', set: { focus: 1 } }, { at: 'word:pa', set: { focus: 2 } }, { at: 'word:plus', set: { focus: 3 } }, { at: 'word:quick', set: { focus: null } }, { at: 'word:roof#3', set: { focus: 0 } }, { at: 'word:curtain#3', set: { focus: 2 } }] },
        { id: 'house', kind: 'cutout', rect: home, at: 'word:house', props: house({ roof: 'word:spf#2', curtain: 'word:curtain', folds: ['word:thicker', 'word:four'] }), moves: [{ at: 'word:spf#2', rect: aside, ease: 'smooth' }, { at: 'word:pa', rect: home, ease: 'smooth' }] },
        { id: 'burning', kind: 'cutout', rect: box(170, 780, 240, 128), at: 'word:burning', out: 'word:thirty#2', becomes: 'thirty-stops', props: rays('#ffc83d'), moves: [{ at: 'word:hit', rect: box(230, 830, 240, 128), ease: 'back' }, { at: 'word:spf#2', rect: box(90, 800, 240, 128) }] },
        { id: 'ageing', kind: 'cutout', rect: box(780, 880, 240, 128), at: 'word:ageing', enter: 'toss', out: 'word:spf#2', props: rays('#b78bff'), moves: [{ at: 'word:through', rect: box(500, 1010, 240, 128), duration: 0.5 }] },
        { id: 'roof', kind: 'leader', rect: box(700, 780, 220, 56), at: 'word:roof', out: 'word:ageing', props: { text: 'roof', target: 'house' } },
        { id: 'window', kind: 'leader', rect: box(850, 1130, 170, 56), at: 'word:window', out: 'word:spf#2', props: { text: 'window', target: 'house' } },
        { id: 'sunlight', kind: 'cutout', rect: box(800, 780, 220, 118), at: 'word:glass', enter: 'toss', props: rays('#ffc83d'), moves: [{ at: 'word:stops#3', rect: box(690, 900, 220, 118) }, { at: 'word:most#2', rect: box(800, 780, 220, 118), dim: 0.7, ease: 'back' }] },
        { id: 'through', kind: 'cutout', rect: box(800, 930, 220, 118), at: 'word:day', from: 'sunlight', props: rays('#b78bff'), moves: [{ at: 'word:lets', rect: box(500, 1020, 220, 118), duration: 0.6 }] },
        { id: 'thirty-stops', kind: 'headline', rect: box(620, 850, 320, 170), at: 'word:thirty#2', out: 'word:pa', props: { lines: [{ text: 'SPF 30', size: 's' }, { text: '97%', size: 90, count: { from: 0, dur: 0.6 } }] } },
        { id: 'fifty-stops', kind: 'headline', rect: box(620, 1060, 320, 170), at: 'word:fifty#3', from: 'thirty-stops', out: 'word:pa', props: { lines: [{ text: 'SPF 50', size: 's' }, { text: '98%', size: 90, count: { from: 0, dur: 0.6 } }] } }
      ] } },
      { id: 'return', module: 'ui-scene', start: 'word:count', end: 48, energy: 3, params: { elements: [
        { id: 'label', kind: 'token', rect: line, at: 0, enter: 'cut', out: 'word:bottles', becomes: 'thirty', props: { parts: PARTS }, beats: [{ at: 'word:pluses', set: { focus: 3 } }, { at: 'word:number', set: { focus: 1 } }, { at: 'word:unless', set: { focus: null } }, { at: 'word:both', set: { focus: 0 } }, { at: 'word:weaker', set: { focus: 3 } }] },
        { id: 'house', kind: 'cutout', rect: home, at: 0, enter: 'cut', out: 'word:bottles', becomes: 'fifty', props: house({ roof: 0, curtain: 0, folds: [0, 0] }), moves: [{ at: 'word:thin', dim: 0.6 }] },
        { id: 'fifty', kind: 'cutout', rect: box(130, 700, 330, 550), at: 'word:bottles', props: tube(...FIFTY, '+'), moves: [{ at: 'word:take', dim: 0.6 }] },
        { id: 'thirty', kind: 'cutout', rect: box(620, 700, 330, 550), at: 'word:bottles', props: tube(...THIRTY, '++++') },
        { id: 'crown', kind: 'prop', rect: box(220, 560, 150, 120), at: 'word:fifty#4', enter: 'toss', props: { name: 'crown' }, moves: [{ at: 'word:four#2', rect: box(710, 560, 150, 120), ease: 'smooth' }] }
      ] } }
    ],
    overlays: [{ type: 'captions', style: 'selection-box', position: 'top' }, { type: 'presenter', character: 'theo', from: 'word:picture' }]
  };
}
