# Build on videos that did well

LaunchClip can follow creators, find the posts that beat their normal, take one apart, and make your own version with the same structure. It needs `yt-dlp`, `ffmpeg` and local Whisper. Nothing here is charged unless you use Apify or `--model`.

## Follow creators

```bash
launchclip reference watch fitness --accounts creator_one,creator_two --free
```

Run it again whenever you like (a weekly schedule works). It lists the creators' newest posts, keeps each post's views by date in `niches/fitness/views.jsonl`, and breaks down the new winners: posts with at least twice the account's usual views. The first run needs `--accounts`; later runs remember them. They can come from any niche.

`--free` covers TikTok and YouTube Shorts (`--platform youtube`). Instagram goes through Apify, which charges and needs a token.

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

`--reference` takes a breakdown's folder, or a niche's name to use one of its five best. Set `LAUNCHCLIP_REFERENCE=fitness` to build every video this way; `--reference none` turns it off for one. Your own flags, rules and prompt win over the reference.

The reference sets the format, the pace and the editing style when your video can carry it, and guides the script, storyboard and sound. When both videos share an editing style, the render is measured against the reference, and the critic sees the gaps and can send the video back for repair. Find them in `MAKE.json` under `reference.gaps`, or compare any video yourself:

```bash
launchclip reference compare <breakdown> --video final.mp4
```

## What it does not do

- It does not copy. The original's words, footage, claims and look are kept out of your video.
- It does not know why a video did well. "Why it may have worked" is a guess, and a big post can be luck or paid reach.
