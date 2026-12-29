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
| Remix a video that did well | `make my version of <link>` |
| Edit your footage | `make a 45-second Short from this video` |
| Film a batch | `help me film three short videos about <topic>` |
| Make a carousel | `make a 6-slide carousel about <topic>` |
| Pick a format | `make a cutout presenter video about <topic>`, or Copy format in the studio |
| Film on your phone | `set up filming on my phone` ([Tailscale](docs/guide/film-on-your-phone.md), once) |
| Change it | `make the intro punchier` |
| Review it | `open my studio` |
| Export | `render the final` |

> [!IMPORTANT]
> **Your videos live in the studio: http://localhost:4400**
>
> It shows the library and every project. Open a draft, click a scene, say what should change; your agent reads the note and only that scene re-renders. If the page doesn't load, say **"open my studio"** (the port can be 4401 if 4400 is busy). On your phone: [film and review over Tailscale](docs/guide/film-on-your-phone.md).

## What's included

### Formats

A format is two things: the **editing style** (what is on screen: motion graphics, you cut out over visuals, a podcast clip…) and the **story format** (how it runs: A vs B, myth vs fact, levels…). Name the editing style and your agent does the rest: `make a cutout presenter video about solar panels`. Add the story format if you want one (`…as a myth vs fact`), or copy one from the **Formats** tab in the studio and add your topic. Each preview opens its example video.

| Preview | Format | What you get |
|:-:|---|---|
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/levels-motion.mp4"><img src="docs/images/formats/levels-motion.jpg" width="110" alt="Motion graphics · Levels"></a> | **Motion graphics · Levels** | A voice over moving text, diagrams and charts. The same thing at rising levels of cost or skill. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/scale-motion.mp4"><img src="docs/images/formats/scale-motion.jpg" width="110" alt="Motion graphics · Scale"></a> | **Motion graphics · Scale** | A voice over moving text, diagrams and charts. An abstract number made concrete. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/versus-motion.mp4"><img src="docs/images/formats/versus-motion.jpg" width="110" alt="Motion graphics · A vs B"></a> | **Motion graphics · A vs B** | A voice over moving text, diagrams and charts. Two options compared on clear criteria. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/challenge-animated.mp4"><img src="docs/images/formats/challenge-animated.jpg" width="110" alt="Animated explainer · Challenge"></a> | **Animated explainer · Challenge** | Drawn scenes or characters tell the whole story. Sets a test with stakes, then shows the result. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/qa-animated.mp4"><img src="docs/images/formats/qa-animated.jpg" width="110" alt="Animated explainer · Q&A"></a> | **Animated explainer · Q&A** | Drawn scenes or characters tell the whole story. Answers one real question from the audience. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/story-animated.mp4"><img src="docs/images/formats/story-animated.jpg" width="110" alt="Animated explainer · Personal story"></a> | **Animated explainer · Personal story** | Drawn scenes or characters tell the whole story. A first-person story with a turn. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/case-study-paper.mp4"><img src="docs/images/formats/case-study-paper.jpg" width="110" alt="Paper diorama · Case study"></a> | **Paper diorama · Case study** | Printed paper cut-outs on a moving camera. One real example: what happened and why. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/before-after-faceless.mp4"><img src="docs/images/formats/before-after-faceless.jpg" width="110" alt="Faceless footage · Before and after"></a> | **Faceless footage · Before and after** | A voice over real footage, with no presenter on screen. A change between two states. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/saas-screen.mp4"><img src="docs/images/formats/saas-screen.jpg" width="110" alt="Screen recording · Breakdown"></a> | **Screen recording · Breakdown** | A screen capture, with a voice or captions. Takes one thing apart and explains how it works. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/tutorial-screen.mp4"><img src="docs/images/formats/tutorial-screen.jpg" width="110" alt="Screen recording · Tutorial"></a> | **Screen recording · Tutorial** | A screen capture, with a voice or captions. The steps to do one task, in order. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/hidden-cost-talking.mp4"><img src="docs/images/formats/hidden-cost-talking.jpg" width="110" alt="Talking head · Hidden cost"></a> | **Talking head · Hidden cost** | You to camera, with captions and little else. The thing nobody tells you about something. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/listicle-edit.mp4"><img src="docs/images/formats/listicle-edit.jpg" width="110" alt="Talking head edit · Listicle"></a> | **Talking head edit · Listicle** | You to camera, cut with footage, graphics and zooms. A counted set of points, in order. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/myth-cutout.mp4"><img src="docs/images/formats/myth-cutout.jpg" width="110" alt="Cutout presenter · Myth vs fact"></a> | **Cutout presenter · Myth vs fact** | You, cut out of your room, over visuals that change behind you. Names a common belief, then corrects it. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/notes-breakdown.mp4"><img src="docs/images/formats/notes-breakdown.jpg" width="110" alt="Notes presenter · Breakdown"></a> | **Notes presenter · Breakdown** | You, cut out, over a page, article or screenshot you talk through. Takes one thing apart and explains how it works. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/split-a-vs-b.mp4"><img src="docs/images/formats/split-a-vs-b.jpg" width="110" alt="Split screen · A vs B"></a> | **Split screen · A vs B** | Two panels: you and the subject, or two things side by side. Two options compared on clear criteria. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/reaction-myth.mp4"><img src="docs/images/formats/reaction-myth.jpg" width="110" alt="Reaction · Myth vs fact"></a> | **Reaction · Myth vs fact** | You, cut out, reacting to a clip that plays above you and pauses on your lines. Names a common belief, then corrects it. |
| <a href="https://github.com/ClutchCut/launchclip/releases/download/examples-v1/story-podcast.mp4"><img src="docs/images/formats/story-podcast.jpg" width="110" alt="Podcast clip · Personal story"></a> | **Podcast clip · Personal story** | An excerpt of a conversation, the crop following who speaks. A first-person story with a turn. |

The pace, motion and sound of each editing style are set and checked by LaunchClip, so the result does not depend on how you word the prompt. Draw any of them in one of ten themes (`comic-print`, `bold-creator`, `editorial-dark`, `glass-explainer`, `minimal-tech`, `neon-explainer`, `object-explainer`, `paper-collage`, `signal-ui`, `warm-documentary`): say `use <theme>`.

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

## Films made in your game

Have a browser game? LaunchClip can film a funny or dramatic short acted by its own characters, in its own places: it writes the story, voices everyone, and films the game one frame at a time, with a real lens blur and explosions behind if you want them. It films a small rough first, so you can say what to change. Ask your agent for *"a funny 20-second short with the characters in my game"*, or see [Films made in your game](docs/guide/game-films.md).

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
