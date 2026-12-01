# LaunchClip

**Describe your video. Drop in your stuff. Get the finished video.**

One prompt, plus whatever you have (a logo, a product demo, a talking-head clip), becomes an edited, designed, scored and captioned video. It runs on your machine with the AI subscription you already pay for. Open source, MIT.

![Nine themes and seven effects around a presenter, all made by LaunchClip](docs/images/hero.jpg)

| ![A raw take beside the edited Short](docs/images/before-after.jpg) | ![The studio gallery: every module, effect and look, playing](docs/images/studio-gallery.jpg) | ![The review page: the draft over its scene timeline](docs/images/studio-review.jpg) |
|---|---|---|
| One raw take, edited | The whole library, playing | Review it scene by scene |

## Install

Works with Claude Code and Codex. Tell your AI agent:

```text
setup https://github.com/ClutchCut/launchclip
```

It installs everything and starts the studio ([what it runs](SETUP.md)). As a Claude Code plugin: `/plugin install launchclip --marketplace ClutchCut/launchclip`. By hand: [Getting started](docs/guide/getting-started.md).

## How to use it

Open your agent in `~/launchclip-videos` and ask. Drag a file into the chat when a prompt needs one.

| To | Say |
|---|---|
| Get ideas | `give me 10 video ideas about my business` |
| Make a video | `make a 30-second faceless video about <topic>` |
| Edit your footage | `make a 45-second Short from this video` |
| Film a batch | `help me film three short videos about <topic>` |
| Make a carousel | `make a 6-slide carousel about <topic>` |
| Pick a look | `show me the themes`, then `use comic-print` |
| Change it | `make the intro punchier` |
| Review it | `open my studio` |
| Export | `render the final` |

> [!IMPORTANT]
> **Your videos live in the studio: http://localhost:4400**
>
> It shows the library and every project. Open a draft, click a scene, say what should change; your agent reads the note and only that scene re-renders. If the page doesn't load, say **"open my studio"** (the port can be 4401 if 4400 is busy). On your phone: [film and review over Tailscale](docs/guide/film-on-your-phone.md).

## What's included

### Themes

Pick one and every scene matches: colours, type, captions, transitions, texture and sound. Say `use <theme>`, or let your agent choose.

| Preview | Theme | Look |
|:-:|---|---|
| <img src="docs/images/themes/comic-print.jpg" width="110" alt="comic-print"> | `comic-print` | Printed comic: flat primary panels in ink boxes on cream paper, Ben-Day dots, shouted lettering. |
| <img src="docs/images/themes/bold-creator.jpg" width="110" alt="bold-creator"> | `bold-creator` | Creator-channel energy: black and white with hot yellow and pink, condensed caps, thick outlined captions. |
| <img src="docs/images/themes/editorial-dark.jpg" width="110" alt="editorial-dark"> | `editorial-dark` | Magazine explainer: near-black paper, warm gold, a literary serif, quiet captions. |
| <img src="docs/images/themes/glass-explainer.jpg" width="110" alt="glass-explainer"> | `glass-explainer` | Long-form tech: glass panels with a cyan rim over a dark, out-of-focus plate. |
| <img src="docs/images/themes/minimal-tech.jpg" width="110" alt="minimal-tech"> | `minimal-tech` | Light product explainer: off-white, electric blue, grotesk type, one hero object. |
| <img src="docs/images/themes/neon-explainer.jpg" width="110" alt="neon-explainer"> | `neon-explainer` | Playful science: deep violet night, cyan and magenta neon, glowing captions. |
| <img src="docs/images/themes/paper-collage.jpg" width="110" alt="paper-collage"> | `paper-collage` | A paper diorama in real 3D: die-cut cut-outs, torn strips and tape on a dark table. |
| <img src="docs/images/themes/signal-ui.jpg" width="110" alt="signal-ui"> | `signal-ui` | Tools and workflows: dark animated interface panels with one signal-lime accent. |
| <img src="docs/images/themes/warm-documentary.jpg" width="110" alt="warm-documentary"> | `warm-documentary` | Archival documentary: warm umber, cream serif type, a broadcast lower band. |

### Effects around you

Your agent cuts you out of the background on your machine and puts graphics behind, around or over you. Say `add the scrapbook effect`, or let it choose.

| Preview | Effect | What it does |
|:-:|---|---|
| <img src="docs/images/effects/scrapbook.jpg" width="110" alt="scrapbook"> | `scrapbook` | Paper and crayon scribbles replace the room, you become a paper sticker, and ransom-note letters spell a number. |
| <img src="docs/images/effects/doodle-outline.jpg" width="110" alt="doodle-outline"> | `doodle-outline` | A hand-drawn marker line traces round you and wobbles, with little doodles beside your head. |
| <img src="docs/images/effects/backdrop-swap.jpg" width="110" alt="backdrop-swap"> | `backdrop-swap` | The room gives way to your brand colours or a product shot, and you glide down in front of it. |
| <img src="docs/images/effects/feed-frame.jpg" width="110" alt="feed-frame"> | `feed-frame` | The video springs into a social feed window and you break out over its edges. |
| <img src="docs/images/effects/light-neon.jpg" width="110" alt="light-neon"> | `light-neon` | Your style's colours light you from either side; the room goes dark. |
| <img src="docs/images/effects/cinema-bars.jpg" width="110" alt="cinema-bars"> | `cinema-bars` | Film-crop bars slide in with a small title and a running timecode. |
| <img src="docs/images/effects/masthead.jpg" width="110" alt="masthead"> | `masthead` | One huge word, usually your product's name, rises in the frame like a magazine cover. |

Plus eight lights (spot, rim, golden hour, silhouette…), punch-ins, dolly zoom, app and phone stages, orbit cards and more: [Effects around you on camera](docs/guide/effects.md).

### Everything else

| | |
|---|---|
| **Scenes** | 177 modules: hook titles, charts, quotes, timelines, device frames, terminals, comic panels, 3D glass bars |
| **Text and captions** | 25 text effects, 21 caption styles: word highlight, karaoke fill, pop word, typewriter |
| **Transitions** | 33: whip, zoom, iris, morph, slash wipe, panel slide |
| **Looks and finish** | 17 looks (blueprint, hologram, thermal, watercolour, anime cel), 20 grades and film finishes |
| **Characters** | 107 animated characters, or design your own cast |
| **Sound** | 66 sounds, synthesised on your machine, plus music beds and ambience |
| **Fonts** | 39 open-licence fonts |
| **Pipeline** | Cut, transcribe, cut you out, plan, render, check, repair. Local voice and transcription, so the default path costs nothing |
| **Your style** | Your colours, fonts and captions, kept for every next video |

Browse it all, playing, in the studio.

## Why people use it

- **One prompt → a finished video.** Story, script, voiceover, motion graphics, camera moves, captions, music, sound effects and the final mix are all handled.
- **It decides what to make.** Give it a talking head and it edits around you. Give it a product demo and it builds the walkthrough. Give it just an idea and it makes a full motion-graphics explainer. Landscape or portrait, from a 15-second Short to a couple of minutes.
- **It looks like you.** Pick a style, or point it at your previous videos to match them, and every video stays on brand.
- **It fixes its own work.** Before you see anything, it checks the render (layout, timing, motion, audio, legibility) and repairs what it finds.
- **Change it by chatting.** *"Make the intro punchier."* Only the changed part re-renders.
- **Raw footage? The base edit is done.** Silences, bad takes and filler words are removed, and the audio is cleaned up. Great for podcasts and talking heads.
- **Carousels too.** The same engine makes swipeable carousels and single-image posts, with captions and alt text, for Instagram, TikTok, LinkedIn and more ([guide](docs/guide/carousels.md)).

## No API keys needed

LaunchClip works with **the AI subscription you already pay for.** Install the skill into **Claude Code** or **Codex** (Codex works on a ChatGPT plan), and your agent does the creative work. The voice, music, sound effects and rendering all run on your machine, so there's no extra AI bill.

Want more? Add an ElevenLabs key for premium voices, composed music and your own sound-effect library. Prefer automation? Run it headless with your own ElevenLabs, OpenAI or Anthropic keys.

## Make it yours

Start from a theme above, match your previous videos, or write your own: colours, fonts, how things move, camera behaviour, caption styles and how busy the sound is. See [Make it look like you](docs/guide/styles.md).

## Headless, from the command line

No agent needed. One command, your own API keys:

```bash
launchclip make "A 60-second launch video for Ledgerly, which reconciles Stripe payouts automatically" \
  --assets ./assets --aspect 16:9 --duration 60
```

It sorts your assets, chooses the right kind of video, writes and voices the script, plans every scene, renders it, checks it and repairs it. See [Headless CLI](docs/guide/headless.md).

## It gets it right more often, every release

Every video passes automatic quality checks: nothing outside the safe zone, text big enough to read on a phone, captions that never collide with graphics, motion that never goes dead, and audio at the right level. When a check fails, LaunchClip repairs the problem and checks again, so you get a finished video rather than a list of problems. Each release lowers the number of repairs needed; the goal is right first time, every time.

## Demo autopilot

Point LaunchClip at your SaaS codebase and it records your product demo for you: it starts your app, uses safe demo data, records the key flows in a real browser, and edits them in with zooms and callouts timed to every click. Ask your agent for *"a launch video with a demo of my app"*, or see [Demo autopilot](docs/guide/demo-autopilot.md).

## Learn more

- [Getting started](docs/guide/getting-started.md): install, agents and your first video
- [The studio](docs/guide/studio.md): the gallery of the library, the review page, and how notes reach your agent
- [Review a draft from your phone](docs/guide/remote-review.md): a draft goes to a Telegram chat, your replies come back as notes
- [Run unattended](docs/guide/unattended.md): an always-on machine that makes drafts on a schedule and never publishes
- [Voice, music and sound effects](docs/guide/sound.md): free built-ins and optional upgrades
- [A shoot block](docs/guide/shoot-block.md): film several videos in one sitting from one shot list
- [Raw footage](docs/guide/raw-footage.md): the base edit for podcasts and talking heads
- [Effects around you on camera](docs/guide/effects.md): your product name behind your head, your app around you, one effect on a clip with `launchclip fx`
- [Finish in your editor](docs/guide/editors.md): export to Final Cut Pro, Premiere Pro or DaVinci Resolve
- [Roadmap](docs/ROADMAP.md) · [All guides](docs/guide/README.md) · [Advanced reference](docs/guide/advanced.md) · [CLI reference](skills/launchclip-cli/references/cli-reference.md)

## Licence

LaunchClip is MIT-licensed. Its rendering tools have their own terms. Remotion is free for individuals and companies with up to three employees; larger companies need a Remotion company licence. Details are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)
