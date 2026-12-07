# Toon world: the cast in a lit 3D town

`toon-world` stands two to four cast members, as flat drawings, in a 3D town
built in code (houses, flats, trees, bushes, lamps, a road and clouds; nothing
downloaded). One sun gives soft shadows and two-tone shading, the world gets
ink outlines, and the lens blurs by depth. It draws the same in HyperFrames
and Remotion (WebGL: both renderers run the same three.js painter).

Use it for a story between characters in a place. Run one scene under the
whole dialogue, with captions on top, and move the camera with keys rather
than cutting between scenes:

```json
{
  "id": "street", "module": "toon-world", "start": 0, "end": 12,
  "params": {
    "cast": [{"id": "maya"}, {"id": "theo"}],
    "camera": [{"at": 0}, {"at": 3, "on": "maya"}, {"at": 6.5, "on": "theo"}, {"at": 10, "distance": "wide"}]
  }
}
```

- **Cast.** Starter ids or story cast ids, drawn in `story.cast.style`. By
  default they stand 1.5 apart and face the next member, from wherever they
  stand; `face` names another member or gives a yaw in degrees. `expression`
  sets the drawn face.
- **Talking.** Each card moves its mouth on its own dialogue words (words
  with its id as `speaker`, the way `cast-scene` does), shaped by the voice's
  phonemes when it gives them. `says` sets spoken ranges by hand; `says: []`
  keeps the mouth shut. The lip-sync gate checks these mouths too.
- **Blinks.** Every card blinks in four frames, at the rhythm of
  `story.motion.acting.blink` when a learned style sets it, and once across
  every expression change, so the face swaps while the eyes are shut.
- **Acting cues.** `cues: [{at, pose?, expression?, walk?}]`, with `at` in
  seconds or `"word:<text>"`. Poses are the rig's standing ones (`wave`,
  `point`, `think`, `cheer`, `shrug`, `look`, `stretch`, `arms-crossed`,
  `hands-on-hips`, `facepalm`, `lean-in`, `point-self`, `laugh`, `slump`,
  `stand`); keep pose changes 0.45 s apart. A pose change plays as a few
  drawings on twos, eased slow-fast-slow, and a gesture (a wave, a laugh)
  loops while the pose holds.
- **Walking.** `{at, walk: {x, z?}}` walks the card to that mark at a walking
  pace (about 1.25 a second), easing in and out, legs in step with the ground
  covered and a gentle bob; it ends with its feet together, then faces whom
  it faces from where it stopped. It must arrive before the scene ends. A
  camera key `on` a walker (or `both` with one) follows them.

```json
{"id": "maya", "cues": [{"at": "word:hello", "pose": "wave", "expression": "delighted"}, {"at": 3, "walk": {"x": 1.2}}]}
```

- **Camera.** A key `on` one member frames them close, 40° off their line of
  sight, so shot and reverse shot stay on one side of the line; `both` frames
  the group square on. `at` takes a word anchor too. `angle` swings round the
  subject, `travel` sets how long the move takes (slow-fast-slow). Keys at
  least 0.4 s apart.
- **Cards.** Each card turns to the camera on its upright axis only and shows
  the three-quarter view toward the side its character faces; the view is
  fixed for a shot and changes halfway through the move into the next one.
  Each card casts its own silhouette across the ground away from the sun,
  softer further from the feet.
- **Look keys.** `story.world.shadow` colours the shadows;
  `story.world.occlusion: false` drops the pools under the feet (the cast
  shadows stay). A kit with drift `none` holds the camera still between moves.

## Sets: a place, not only the town

`set` builds the scene's place in code from a small vocabulary of parts:
textured ground (sand, gravel, grass, planks, tile, water), layered rock,
walls seen from inside (a camera pulled back through one still sees the
room), scatter (pebbles, tufts, chips, foam, sleepers), accent glows, light
shafts, smoke, and a time of day that sets sky, sun and haze.

```json
"set": {"place": "railway", "spots": 3, "time": "golden", "haze": 0.3, "glows": 2, "shafts": 0, "dressing": "dense", "reveal": 12}
```

- **place:** `room` (a workshop or office: windows with shafts, shelves, a
  workbench or a machine, hanging lamps), `canyon` (layered rock in three
  rows and far mesas, an arch, boulders, cactus), `railway` (ballast,
  sleepers and rails, a steam engine that smokes, a station), `sea` (a
  ship's deck, mast and sail, crates and barrels, islands and a
  lighthouse), `street` (the town). Left out: the town.
- **spots** 1–4: places in one world, 18 apart along x, each with its own
  landmark. A cast member stands at `spot` (its `x` and `z` are from there);
  a walk may go to a `spot`.
- **The reveal grammar.** A camera key with `distance: "reveal"` pulls out
  and up from the cast to show the place at its scale (`reveal`: how many
  figure heights the frame shows, default 9); a key with `spot` frames that
  spot's landmark, and the move into it travels through the world. Close on
  a character, reveal, then travel to the spot ahead:

```json
"camera": [{"at": 0, "on": "maya"}, {"at": 2, "distance": "reveal"}, {"at": 4.5, "spot": 1, "distance": "reveal", "travel": 1.8}, {"at": 7, "on": "theo"}]
```

- **From a kit.** A learned kit's `sets.json` lists `picks`: ready `set`
  params, one a place type the set uses most, with its time, haze, glows,
  shafts, dressing and reveal (learned-styles.md). Copy one into each
  toon-world scene and change only `spots` and `seed`.

Not yet: a back view, sitting, contact actions (hand-offs, pushes), crowds,
forests, interiors other than the one room, and sets built in 3D software.
