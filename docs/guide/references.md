# Build on videos that did well

LaunchClip can follow creators, find the posts that beat their normal, take one apart, and make your own version with the same structure. It needs `yt-dlp`, `ffmpeg` and local Whisper. Nothing here is charged unless you use Apify or `--model`.

## The short version

You don't have to do anything. Ask your agent for a video as usual. The first time, it finds creators who do well in your subject and breaks down their winners (two or three minutes). After that every video is built on one that worked, and the creators are checked again in the background once a week, free.

You are asked for two things, because you are better at them than an AI:

1. **The script.** You get a link to the video it is built on, what the numbers show about it (saves, shares and length beside that creator's usual), the AI's guesses, three openings and the script. Change what doesn't sound like you, or say "go". Your changes are remembered in `niches/TASTE.md` and used in the next script.
2. **The storyboard.** Play it, note anything wrong, and approve the render.

Say "just make it" to skip both. `launchclip make` never stops for the script.

Two things help if you feel like saying them:

- "Make my version of `<link>`" builds on that video.
- "My TikTok is @name" counts what worked for your own audience double.

`--reference none` turns it off for one video, `LAUNCHCLIP_REFERENCE=none` for all of them. The rest of this page is for doing it by hand.

## Follow creators

```bash
launchclip reference watch fitness --accounts creator_one,youtube:creator_two --mine my_account
```

It lists the creators' newest posts, keeps each post's views by date in `niches/fitness/views.jsonl`, and breaks down the new winners: posts with at least twice the account's usual views. The first run needs `--accounts`; later runs remember them. They can come from any niche.

TikTok and YouTube Shorts are listed free. Instagram goes through Apify, which charges and needs a token; `--free` leaves it out.

## Break down one video

```bash
launchclip reference add https://www.tiktok.com/@creator/video/123 --niche fitness
```

You get a folder with the measured pace, the transcript, a sheet of the first three seconds and a sheet of the whole video. The analysis covers:

- the visual, spoken and on-screen hooks, and the spoken hook as a fill-in pattern
- the script strategy, beat by beat
- the format (how the argument is built) and the editing style (what is on screen)
- visuals, motion, captions, voice, music and effects
- why it may have worked, what to borrow and what to leave

With `--model provider:model` a vision model writes the analysis. Without one, your agent does: ask it to follow `ANALYSE.md`. `launchclip reference check <folder>` says when it is complete.

## Make your version

```bash
launchclip make "Why warm-ups matter for runners" --reference fitness
```

`--reference` takes a breakdown's folder, or a niche's name to use one of its five best. Left out, `make` picks one of the best from every niche you follow. Your own flags, rules and prompt win over the reference.

The reference sets the format, the pace and the editing style when your video can carry it. An editing style with its own look, such as `object-explainer`, brings that too. The reference also guides the script, storyboard and sound. When both videos share an editing style, the render is measured against the reference, and the critic sees the gaps and can send the video back for repair. Find them in `MAKE.json` under `reference.gaps`, or compare any video yourself:

```bash
launchclip reference compare <breakdown> --video final.mp4
```

## Keep it as a format

A breakdown that worked once is worth keeping. Save it as a format card of your own, then name it in any prompt:

```bash
launchclip format save niches/fitness/references/<id>
launchclip format list
launchclip make "Make an animated explainer video in the Breakdown format (format card: breakdown-animated-explainer-fitness). … About: why warm-ups matter"
```

The card goes to `~/.launchclip/formats/<id>/card.json` (or `$LAUNCHCLIP_HOME/formats`). It keeps the structure only: the format, the editing style, the hook kinds, the beats (what each one does, and where it falls), the measured pace, the notes on what to repeat, and where it came from. It never keeps the video, the transcript, captions, pictures or the original's words. A breakdown is saved only once `reference check` passes. A prompt with the card's tag is built on it exactly as with `--reference`, without the breakdown's folder. `reference auto --prompt` hands back the card a prompt names, a storyboard may name it in `skeleton.id`, and `script check --wpm` takes its measured pace. The studio's Formats tab lists your cards first, the most proven on top, each with its copyable prompt and the original's link. A card of yours wins over a starter with the same id.

## What it does not do

- It does not copy. The original's words, footage, claims and look are kept out of your video.
- It does not know why a video did well. "Why it may have worked" is a guess, and a big post can be luck or paid reach.
