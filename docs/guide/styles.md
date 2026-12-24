# Make it look like you

Every LaunchClip video follows a **style pack**: your colours and fonts, how things move, how the camera behaves, the caption look, and how busy the sound is. Pick one and every video you make stays on brand.

## No style? You get a fresh look

If you give LaunchClip no style and no brand (no `--style`, no `brand.json`, no logo), it doesn't fall back to one house look. It draws a random **seed** and builds a whole style from it: the palette, the type pairing, light or dark, panels, motion, captions, the camera and the characters. Every choice comes from curated families that pass the same contrast and legibility checks as the built-in styles, and the look always stays clearly apart from them. Words in your prompt such as *calm*, *playful* or *premium* set the tone, and the seed picks a look within it.

```
style: seed 7f3a91c2 (dark, playful, Unbounded / Inter). Reroll with launchclip style reroll
```

The style is saved in the project (`.launchclip/styles/seed-7f3a91c2/style.json`) and the storyboard names it, so re-renders and edits always look the same.

- **A different look:** `launchclip style reroll ./my-video` (then `launchclip finish ./my-video`). It keeps the tone and any art direction and changes the seed. `--tone playful` changes the tone as well, and `--undo` goes back once.
- **A look you've seen before:** `launchclip make "…" --seed 7f3a91c2` makes exactly that look again.
- **A look to keep:** `launchclip style keep ./my-video --as my-look` copies it to `~/.launchclip/styles/my-look`, so `--style my-look` uses it anywhere.
- **Without a project:** `launchclip style generate --seed 7f3a91c2 --tone warm --theme light --out ./looks/warm` writes the pack. The `--world`, `--drawing-style`, `--character-set`, `--background` and `--panel` options pin those choices too.

Naming a style or giving a brand always wins over a seed.

### A look for a brand

Give a brand and the seed fills in only what the brand leaves open. Colours keep their roles and the rest are drawn around the brand's hue. Fonts map to the closest bundled open-licence family. Tone words and the industry set the tone and the worlds, and a name or logo makes the lockup.

```bash
launchclip style generate --name Northwind --colors "#0b3d91,accent=#f2a900" --fonts "Montserrat,Inter" --brand-tone "warm, friendly" --industry "coffee roasting" --logo assets/logo.svg --out ./looks/northwind
```

`--brand brand.json` takes the same fields as a file. `--reference shop.jpg` (repeatable) adds the colours of a still, and a raster logo's colours are extracted the same way. The result lists any brand colour it had to darken or lighten for contrast (`adjusted`) and any font it swapped (`substituted`).

Every style also carries a **motion feel**: world camera or cuts, an ease family with no overshoot (moves go slow, fast, slow), a tempo, motion blur on fast moves, a whip style, and how often the camera zooms into a detail. Dark looks usually get a set of soft backdrop plates that change every few shots.

- **Keep brands apart:** `--avoid other/style.json,another/style.json` keeps the new look clearly different from each of them.
- **Compare looks:** `launchclip style distance a/style.json b/style.json` scores how different two styles look, from 0 to 1, across palette, type, motion, backdrops and module variants. Under 0.2, they read as the same brand.
- **See it move:** `launchclip style preview ./looks/northwind --out northwind.mp4` renders a 10-second reel with a title, a chart, a card, a camera move and a backdrop change. `--aspect 9:16`, `--duration 8` to `12` and `--renderer remotion` are optional.
- **Lock it:** `launchclip style pin ./my-video` stops `style reroll` from changing the look until `--off`. A reroll keeps the brand and moves clearly away from the old look.

## Three ways to get a style

### 1. Start from a built-in style

| Style | Feel | Effects round you on camera |
|---|---|---|
| `editorial-dark` | Calm, premium, gold on near-black, serif headlines | Your name behind your head, your app on a phone, the room swapped for your product; no playful set |
| `bold-creator` | Loud creator energy, thick outlined captions, snappy cuts | Scrapbook stickers, cards circling you, a doodled outline |
| `minimal-tech` | Light, clean, blue accents, smooth camera glides | The same as `editorial-dark` |
| `warm-documentary` | Warm tones, a serif voice, slow and restrained | Only gentle punch-ins and a growth line |
| `neon-explainer` | Violet and cyan, playful motion, glowing captions | No preference |
| `signal-ui` | Tool and workflow explainers on dark animated interface panels, one lime accent, one-word chip captions, real motion blur | No preference (built for `ui-scene`) |
| `object-explainer` | Objects on plain black that fly in as they are named, captions at the top, a drawn presenter at the bottom | No preference (built for `ui-scene`) |
| `comic-print` | A printed comic: flat red, blue and yellow on cream paper, ink outlines, hard shadows, Bangers lettering, cartoon sound | Its own pieces: comic panels, sound-word bursts and narrator boxes, joined by `panel-slide` |

For a whole video in the `object-explainer` manner, name it in your one line: `launchclip make "Object explainer: how to read a sunscreen label"`. Its length, shape, script structure, pace and look are set for you.

Tell your agent: *"Use the bold-creator style."* Or set `"style": "bold-creator"` in a storyboard.

### 2. Match a video you already like

Point LaunchClip at one or more of your previous videos, and it drafts a style from them: palette, pacing, how much motion there is, caption position, size and case, how often you sit beside a panel rather than full frame, and loudness. It also measures a pacing profile from them (shot lengths and how often the picture changes), so new videos aim for the rhythm of your own best ones. Three or more references give a truer range than one.

```bash
launchclip style create my-channel --from-reference episode-12.mp4 episode-13.mp4
```

You get `.launchclip/styles/my-channel/style.json` plus a short report explaining each choice. Fonts are matched to the closest bundled font, never copied. Then check a new video still looks like your channel:

```bash
launchclip style check ./my-video --against my-channel
```

The same command also measures how the reference is **drawn**, not only how it is paced: whether shapes have outlines and how heavy the line is, whether fills are flat, cel-shaded, graded or textured, how saturated and contrasty the colours are, whether shapes are rounded or angular, whether there is paper or grain, and whether the animation moves on every frame or holds each drawing for two or three. Each measurement has a confidence. LaunchClip then sets what it can already draw: the closest of its character drawing styles, the backdrop (flat, gradient or paper), the illustration treatment and how round panel corners are. The report's Drawing section lists what was set, and just as plainly what has no dial yet (line weight and held frames, for example). It matches these measurements only: it never copies a reference's characters or designs.

To see how close the draft gets, render a short sample in the style and measure it the same way:

```bash
launchclip style compare my-channel
```

It prints the distance from the reference for each drawing trait, and for a trait that is far off, the setting to change. Edit the style, run it again, and watch the numbers.

When a video names a style, `launchclip finish` runs this check for you and won't call the video ready until it passes: the colours, the caption look, the pacing within your style's range and the brand frame all have to match. The pacing is counted from your storyboard (every graphic that appears or leaves, every camera move and layout change), not guessed from the pixels. The report is in `qa/style-check.json`.

### 3. Write your own

A style pack is a small JSON file. Anything you leave out falls back to sensible defaults, and anything a single video specifies overrides the pack.

```json
{
  "schema": "launchclip.style.v3",
  "name": "my-channel",
  "brand": {
    "colors": { "bg": "#0b0d12", "primary": "#ffa630", "accent": "#5cc8ff", "ink": "#0b0d12", "paper": "#f2eee6" },
    "fonts": { "display": "anton", "body": "inter", "meta": "jetbrains-mono" }
  },
  "motion": { "grammar": "snappy" },
  "camera": { "mode": "world" },
  "ambient": { "level": "standard" },
  "captions": { "preset": "pop-word" },
  "sound": { "sfx_density": "normal" }
}
```

Save it as `.launchclip/styles/<name>/style.json` in your project (or `~/.launchclip/styles/<name>/` to use it everywhere).

Older `launchclip.style.v2` packs keep working and look exactly as they did. To pick up the brand frame and the quieter footage captions, upgrade one in place (the old file is kept as `style.v2.json`):

```bash
launchclip style upgrade my-channel
```

## What you can control

- **Colours and fonts:** your brand palette. Fonts come from a bundled set of 39 open-licence families, so videos render the same on any machine. Besides the everyday faces (Anton, Inter, Instrument Serif, JetBrains Mono, Space Grotesk, Syne, Unbounded and more) it holds faces for themes: Bangers and Comic Neue (comic), Saira Stencil One (stencil), Caveat Brush (marker), Bodoni Moda and Abril Fatface (high-contrast serif), Krona One (wide), Press Start 2P and Silkscreen (pixel), and Share Tech Mono and IBM Plex Mono (technical). The studio gallery's Fonts tab shows each one.
- **Motion feel (`motion.grammar`):**
  - `editorial`: the default; measured and clean.
  - `snappy`: fast, punchy, a touch of overshoot.
  - `smooth`: long, gentle glides.
  - `playful`: springy and bouncy.
  - `documentary`: slow and restrained.
  - `cinematic`: film-like. Every entrance and camera move eases slow → fast → slow into place, and resting scenes keep a slow push-in, so no frame is ever fully still.
- **Camera (`camera.mode`):**
  - `cuts`: classic scene changes.
  - `world`: scenes laid out on one canvas, and the camera pans, pushes, orbits and whip-pans between them, with depth and motion blur.
- **Ambient motion (`ambient.level`):** `off`, `subtle`, `standard` or `lively`. Gentle drifting light and a slow push keep frames from ever sitting dead still.
- **Captions (`captions.preset`):** `word-highlight`, `karaoke-fill`, `pop-word`, `bounce`, `typewriter`, `box-highlight`, `underline-sweep`, `kinetic-stack`, `minimal-line`, `glow`, `outline-heavy`, `split-color`, `lower-band`, `bubble`, `quiet-accent`, `kinetic-hierarchy` and `soft-card`. Each one also takes options for position ([where each position sits](caption-positions.md)), words per line, case, weight, letter spacing, emphasis words, colours, outline, shadow and plate style.
- **Captions per kind of video (`captions.lanes`):** a different caption look for talking-head footage than for motion graphics, for example `"lanes": { "footage-led": { "preset": "quiet-accent" } }`. Footage with no style at all already gets `quiet-accent`: calm sentence-case lines with one word picked out in your accent colour. Ask for `word-highlight` when you want the loud look. A character story (`make --animation`, or any story made with a show bible) does not take the style's caption preset, because a band or a plate would sit on the characters: it gets white outlined lines placed clear of the cast. Set `"lanes": { "characters": { "preset": "…" } }` to choose its captions yourself.
- **Sound (`sound`):**
  - effect density: `low`, `normal` or `high`;
  - music hints such as tempo range and mood;
  - your own sound-effect library (see [Sound](sound.md)).
- **Modules:** the visual building blocks the video prefers or avoids, with your default settings for each.
- **Intro, outro and looping:** a recurring opener or end card, and whether Shorts loop back to the hook.
- **Layouts for your footage (`layouts`):** which layout each kind of line or section prefers (for example lists beside you on the right with `"list": "split-right"`), and how panels look: `solid`, `glass` or `paper`, with a corner radius.
- **Vocabulary (`vocabulary`):** the tint of icons, whether illustrated objects are allowed, and which modules each kind of line reaches for.
- **Pacing profile (`profile`):** the cadence your videos aim for, either a built-in profile such as `short-talking-head` or one measured from your own videos.
- **Cast (`cast`):** the drawing style and colours of your characters, and which characters appear by default, so a series keeps the same people. Thirteen drawing styles share one rig, so any cast works in any of them:
  - `flat`: flat fills and a dark outline (the default).
  - `stick`: a stick figure, coloured by the character's clothes.
  - `stick-classic`: the classic black-and-white stick figure.
  - `round-stick`: a big round white head on a filled coat, with ink-line arms and legs.
  - `line`: single-weight line art.
  - `outlined`: comic ink with a hard cel shadow.
  - `paper`: cut paper.
  - `soft-shade`: soft gradients, no outline.
  - `lifelike`: realistic proportions, detailed faces, hair and hands.
  - `cinematic`: lifelike, lit by the scene with a rim light and a cast shadow.
  - `avatar`: cute avatar proportions: a big head on a short, chunky body, soft shading and pin joints.
  - `chibi`: the cute family: a very big round head with large glossy eyes on a small soft body, flat fills and a heavy outline.
  - `chibi-plain`: the chibi figure in paper white with no skin tone, for a neutral cast.
  - `rubber-hose`: an early theatrical cartoon: a paper-white round face with two hair tufts, the body and limbs single bending strokes of ink that swell and thin like a brush pen, white gloves and black shoes. Its worlds are painted to match: pen outlines over flat muted colour (sage gray, pearl gray, gray-taupe and ivory with faded brick-red touches), lamps that never glow.

  A generated style also generates its cast from a character set (office team, founders, family, kids, seniors, students, chefs, medical, athletes, creators, city crowd), so every project gets different people.

  A cast does not have to be people. The same rig draws horses on four legs (a stallion, a mare and a foal, in bay, chestnut, grey or black, with an optional blaze, star or socks), a deer (with antlers or a fawn's spots), upright animals (cat, dog, bear, rabbit, fox, frog, squirrel, hedgehog), birds (songbird, duck, owl, penguin), soft mascots in your brand colours (blob, droplet, star, little monster) and everyday objects with faces (phone, laptop, coffee cup, light bulb, robot, coin, book, cloud). They take the same poses, expressions, looks and speech as people, in every drawing style, and can share a scene with them:
  - Use a ready-made one by id: the horses `comet` and `copper` (stallions), `duchess` and `misty` (mares), `sprig` and `shadow` (foals); `mochi` and `soot` (cats), `biscuit` (dog), `bruno` (bear), `clover` (rabbit), `rusty` and `ember` (foxes), `puddle` (frog), `pebble` (penguin), `hoot` (owl), `chirp` (songbird), `dabble` (duck), `hazel` (fawn), `bramble` (stag), `nutmeg` (squirrel), `thistle` (hedgehog), `bloop` and `fizz` (blobs), `drip` (droplet), `twinkle` (star), `grumble` (monster), `ping` (phone), `byte` (laptop), `latte` (cup), `watt` (bulb), `rivet` and `cog` (robots), `penny` (coin), `paige` (book), `nimbus` (cloud).
  - Make your own: `launchclip cast create whiskers --describe "a small orange cat"`, or in a story cast `{ "id": "mug", "kind": "cup", "colors": { "accent": "red" } }`. Each takes a `size` (small, medium, large) and three colours (`body`, `detail`, `accent`); hair, clothes and the rest of a person's options do not apply and are refused.
  - A horse stands on four legs, so each pose means its four-legged version: `walk` trots, `look` lifts the head, `slump` lowers it, `wave` and `point` lift a foreleg with a nod, `cheer` is a little prance, and `sit` (or any seated set) lies down. Describe one by its coat: `launchclip cast create rosie --describe "a bay mare with a blaze"`.
  - Want it simpler? Set the cast's style to `stick`, `stick-classic` or `rubber-hose` and every one of them, horses included, is a stick figure: a few lines and a face.
  - Generate a whole cast of them by asking for the character set `horse-family`, `forest-friends`, `birds`, `animal-friends`, `mascots`, `everyday-objects` or `mixed-company` (people and others, turn about). A generated style never picks these on its own.
- **Brand frame (`brand_frame`):** your logo and a short kicker label with an underline, section labels and an optional progress line, drawn around every scene so the whole video hangs together. Name the kicker and sections per video with `"frame": { "kicker": { "label": "Inside Ship Mode" }, "labels": [{ "scene": "how", "label": "How it works" }] }`, or turn it off for one video with `"frame": false`.

- **Recurring segments (`segments`):** named formats a series repeats, like a "tool of the week" with its own kicker, icon, layout and favourite graphics. Every episode's chapter of that name opens and looks the same way; see [long videos](long-form.md#recurring-segments).

## Paint every frame

A style can also set the **medium**: the material every frame looks made of, so a motion-graphics video reads as hand-animated. The colours, motion and captions stay yours; the medium paints over the whole picture.

| Medium | What it looks like |
|---|---|
| `oil` | Thick paint: wobbly edges, short brush strokes curving through every fill and dragging the colour, standing up in relief. |
| `watercolour` | Soft washes: edges that bleed, pigment pooled darker at each edge, uneven washes and paper grain. |
| `pastel` | Chalk pastel or crayon: crumbly edges, directional strokes and the paper's tooth showing through. |
| `ink` | Inked like a graphic novel: a black line round every shape, richer colour and a little paper. |
| `gouache` | Flat storybook paint: matte colour, rough dry-brush edges and soft brush marks. |
| `none` | The default: no medium, the video renders exactly as before. |

```json
"medium": "watercolour"
```

or, with its dials:

```json
"medium": { "kind": "oil", "strength": 0.8, "boil": true, "grain": 0.5 }
```

- `strength` (0 to 1, default 0.6): how far the paint moves away from the clean frame.
- `boil` (default on): the lines are redrawn every third frame, the hand-animated "boil". Turn it off for steady lines.
- `grain` (0 to 1): how much paper or canvas shows. 0 turns it off.

Put `medium` in a style pack, or in one video's `storyboard.json` (the video's own value wins). Captions and the brand frame are never painted, so they stay as sharp and readable as ever, and the render is the same every time: a re-render, a preview of one scene or a partial re-render paints each frame the same way.

You can also just describe it. With no style named, words in your prompt such as *"oil paint, like the faith shorts"*, *"soft watercolour, dreamy"*, *"crayon on paper, for kids"*, *"inked, like a graphic novel"* or *"flat gouache storybook"* pick the medium, and a look that suits it (dreamy watercolour is calm, on light paper; crayon for kids is playful). *Soft* or *subtle* paints lighter, *thick* or *bold* heavier, and *no boil* keeps the lines still. From the command line, `launchclip style generate --medium watercolour` does the same.

Painting every frame takes time: expect a medium to make a render a few times slower.

## A whole-scene look

A **look** treats the world, the characters and the cards together, so the whole video reads as one thing: a hologram, a blueprint, a thermal camera. Name one in a style pack or in one video's `storyboard.json`:

```json
"look": "hologram"
```

| Look | What it shows |
|---|---|
| `blueprint` | Deep blue paper and a fine grid, the scene as white and cyan line drawing, dimension lines with measurements and a title block. Each shot draws in from the left behind a drawing line. |
| `hologram` | Everything as translucent cyan light on black: a glowing rim, rolling scanlines, a faint wireframe, small glitch flickers, a glowing grid floor and floating technical labels. |
| `thermal` | The scene through a black, purple, red, orange, yellow, white heat palette with slight blur and sensor noise, under a camera overlay: crosshair, scale bar, record dot and a running clock. |
| `neon-night` | A dark scene lit by pink and cyan neon: a rim light of each colour, glow on bright areas, long reflections on a wet floor, haze, and rain outdoors. |
| `paper-cutout` | Layered craft paper: rough cut edges, paper fibre and soft shadows between layers, the cast as jointed paper puppets with pin fasteners, animated on twos with a tiny jitter at every step. |
| `watercolour` | Soft washes that bleed at the edges with darker pooled borders and paper grain, loose pencil lines slightly off register, and washes that shift every few frames like hand-painted frames. It is the `watercolour` medium with a pencil drawing under it, held at ten drawings a second. |
| `anime-cel` | Thin dark outlines and two-tone cel shading with hard shadow edges on the characters and the world alike, big shiny eyes, light rays, and speed lines when a character is surprised. |
| `ascii-terminal` | The rendered scene converted to green monospace characters on black by brightness, with a screen glow, scanlines, a vignette and a typed command line. A real conversion: each character cell picks one of nine characters by how bright the scene is there. |
| `clay-2d` | A flat drawing shaded to suggest plasticine: soft rounded rims on every shape, a fingerprint texture, warm studio light, held on twos with a slight wobble, the top and bottom of the frame out of focus. |
| `isometric-layers` | The scene's layers standing as flat cut-outs on a pastel floor, seen from a 45-degree orthographic camera, with soft shadows between them and small floating icon cards. |
| `none` | The default: no look, the video renders exactly as before. |

A look brings its own colours, and where it needs them a drawing style for the characters, a time of day, a backdrop and lighting. Anything your video sets itself wins, then the look, then the style pack. With its dials:

```json
"look": { "name": "blueprint", "strength": 0.8, "labels": ["Checkout flow", "Scale 1:4"] }
```

- `strength` (0 to 1, default 1): how far the frame moves from the clean render.
- `step`: how many drawings a second the picture holds at. `12` animates "on twos", the way stop motion and cut-out animation move; `paper-cutout` and `clay-2d` use it by default (`watercolour` holds at 10), and `false` turns it off. Captions and sound never step.
- `furniture` (default on): the look's overlay, such as the hologram's labels and grid floor or the thermal camera's crosshair. `false` leaves only the picture's treatment.
- `palette`: `"brand"` keeps your style's colours instead of the look's. The looks that map the whole frame through their own colours (blueprint, hologram, thermal) still do.
- `labels`: up to six short labels for the looks that show text: the hologram's floating labels, the blueprint's title and scale, the thermal scale's hottest and coldest values, the ASCII terminal's command.

You can also just describe it: with no style named, *"as a hologram"*, *"blueprint style"*, *"thermal camera"*, *"cyberpunk"*, *"paper cutout"*, *"watercolour and pencil"*, *"anime"*, *"ASCII"*, *"claymation"* or *"isometric"* in your prompt picks the look. (*Watercolour* on its own picks the medium, without the pencil or the held frames.) From the command line, `launchclip style generate --look hologram` does the same.

Captions and the brand frame are never treated, so they stay readable, and a look renders the same every time. A look and a medium can be used together: the medium paints first.

Three looks are named for how far code-drawn frames can take them:

- **`ascii-terminal` is the real thing**, but small text inside a scene does not survive being turned into characters. Keep the words in the captions, which stay sharp above the look, and make any on-screen title large.
- **`clay-2d` is shading, not clay.** It follows the edges between colours, so every shape gets a rim but nothing gains real thickness, an underside or a shadow that knows what is in front of what. Real claymation needs 3D materials and lights, which LaunchClip does not render.
- **`isometric-layers` is a true isometric view of flat layers.** The world stands at the back and the characters and cards in front of it, like a toy theatre, but a desk does not gain a top and a character does not turn. It needs `camera.mode: "cuts"` (the look sets it): with a world camera the layers stay flat and only the colours and the icon cards apply. The tilted layers have to fit the frame, so text inside a scene is drawn at about half its size on a 9:16 video and about a third on 16:9.

What a look cannot do: it treats the finished picture, so it cannot tell a person from a wall. The thermal look reads brightness as heat (it sets the scene to night so people are the brightest thing in it), and the neon reflections fall on the lower part of the frame, not on a floor it can see.

In `anime-cel`, the speed lines fire on their own whenever a cue turns a character `surprised`. For a punch-in on the face, add `"shot": "close"` to the same cue.

To see every look on a test scene in both renderers, run `node scripts/look-sheet.mjs`.

## A finish over every frame

A **finish** is a set of passes over the finished picture: film grain, a colour grade, bloom, chromatic aberration and more (the full list and their settings are in the [finishing RFC](../FINISHING_AND_ELEMENTS_RFC.md)). Captions and the brand frame stay crisp under it. Name a ready-made finish in a style pack, so every video of the brand gets it:

```json
"finish": "subtle-film"
```

| Finish | What it does |
|---|---|
| `subtle-film` | A light warm film grade (`warm-film` at 0.35) and fine mono grain. |
| `soft-glow` | A gentle bloom on the brightest areas and fine grain. |

Or list the passes yourself:

```json
"finish": [{ "pass": "grain", "amount": 0.02 }, { "pass": "aberration", "px": 1 }]
```

Four passes give a theme its texture. Each is seeded (`seed`, 0 by default), so the same frame always comes out the same:

| Pass | What it does | Settings |
|---|---|---|
| `scratches` | Thin vertical film scratches that come and go, mostly light, some dark. | `amount`, `density`, `width` (px at 1080) |
| `dust` | Specks and short hairs, a new scatter every frame. | `amount`, `density`, `size` |
| `photocopy` | Crushed contrast, boiling toner noise, dark specks and drum streaks. Made for light paper. | `amount`, `toner`, `streaks` |
| `light-leak` | Warm light drifting in from the edges, screened over the picture. | `amount`, `colour`, `speed` |

Grain, dust, scratches and photocopy draw new noise on every frame, which a video file cannot compress. A finish that uses one is delivered under a bitrate ceiling (8 Mbit/s at 1080p30, more for bigger frames and higher frame rates), so the file stays a sensible size. Keep grain at 0.02 or below: more takes bits the picture needs, and finish warns about it.

`node scripts/finish-sheet.mjs` draws every pass side by side.

A video's own `finish` in its `storyboard.json` (a name or a list) replaces the pack's whole, and `"finish": []` turns it off for that video. The style pack's `look` and `background` work the same way: the pack fills them only when the video sets none.

## One theme for the whole video

A style pack can be a **theme**: it owns the texture of every scene and the transitions between them, so every scene of the video matches. All built-in styles are themes. The [themes RFC](../THEMES_RFC.md) has the plan.

```json
"theme": {
  "texture": { "finish": "subtle-film", "grain": 0.02, "background": { "kind": "paper" } },
  "transitions": ["fade", "light-leak", "push", "pan"],
  "pieces": []
}
```

| Field | What it does |
|---|---|
| `texture.finish` | A finish name or pass list, as above, on every scene. |
| `texture.grain` | Film grain from 0 to 1, on top of the finish (0 takes it out). |
| `texture.background` | A background kind, or `{kind, params}`, behind every scene. |
| `transitions` | The only transitions the video plays (a cut is always allowed). Any other a storyboard names is swapped for the first one in the list, with a warning, and the planner is told the list. |
| `pieces` | Modules from `kit/core/themes/<theme>.mjs` that are offered only in this theme: comic-print has `comic-panels`, `comic-burst` and `comic-caption`. With another style they are not offered, and a storyboard that uses one gets a warning. |

The texture fills only what the video leaves open: a storyboard's own `finish` or `background` wins, and `"finish": []` turns the texture's finish off. A pack's own top-level `finish` and `background` win over its texture too. A pack without `theme` works exactly as before.

The comic-print theme's pieces:

| Piece | What it draws |
|---|---|
| `comic-panels` | Two to four panels in ink boxes with paper gutters (`stack-2`, `side-2`, `l-3`, `grid-4`). A clear panel is a window onto the footage or scene under it; a toned panel carries a line of lettering. |
| `comic-burst` | One sound word on a spiky, inked, tilted burst. Use a generic noise of your own: BOOM, ZING, THWOK, SPLAT, CLONK. |
| `comic-caption` | The narrator's box in a top corner ("Meanwhile…"), with an ink border and a hard shadow. |

The comic-print pack keeps its cream paper with `"palette": "as-given"`: without it a pale ground is turned into a dark one, as it is for every other brand.

In the studio gallery, pick a style to see its texture on every sample and only its transitions in the Transitions tab. The finish passes and grain are drawn over the rendered video, so the gallery shows the backdrop and lists the rest on the style's card.

## Turn the dials

Every style has four dials, each from 0 to 1:

- `energy`: shorter shots, quicker transitions and livelier motion as it rises.
- `density`: how much of the video carries a graphic, and how long your face holds without one.
- `playfulness`: from serious to playful vocabulary and mood.
- `polish`: how much ambient motion, texture and blur.

```json
"dials": { "energy": 0.8, "density": 0.6, "playfulness": 0.3, "polish": 0.7 }
```

Put them in the style, or turn them for one video with `"style": { "name": "my-channel", "dials": { "energy": 0.3 } }`. The dials move your video within the pacing measured from strong videos of the same kind; they can't push it outside that range, so turning them never produces something that doesn't work.

## Full motion graphics or minimal editorial

The same tool makes both. A motion-graphics explainer is built entirely from animated scenes. A minimal editorial video keeps your footage in front, with light captions and a few callouts. Say which you want in your prompt (*"keep it minimal, mostly my talking head with a few callouts"*), or let LaunchClip decide from what you give it.

For field-level detail, see the style section of [`KIT_CONTRACTS.md`](../KIT_CONTRACTS.md).
