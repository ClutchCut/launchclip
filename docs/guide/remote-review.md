# Review a draft from your phone

`launchclip notes send` sends a draft to a chat on your phone. You watch it
there, tap **Approve** or **Reject**, or reply with what should change. Each
reply becomes a review note in the project, the same kind the
[studio's review page](studio.md) writes, so your agent picks it up the same
way.

Telegram is the one chat service today.

```text
machine                          Telegram                       phone
renders/draft.mp4  ── upload ──▶ your bot's chat ─────────────▶ you watch it
REVIEW-NOTES.json  ◀── poll ──── replies and button taps ◀───── "0:12 too fast"
```

## What leaves your machine

Read this before you set it up.

- **The video is uploaded to Telegram's servers.** So is the text of your
  replies. LaunchClip sends it straight from your machine to Telegram; no
  other server is involved. Telegram keeps it like any other message in the
  chat. Bots cannot use Telegram's end-to-end encrypted secret chats.
- Nothing else is sent: no footage, no project files, no notes from the review
  page.
- Your machine opens no port. LaunchClip asks Telegram for new replies (long
  polling); Telegram never connects to you.

If a draft must not leave the building, review it on the
[studio's review page](studio.md) instead.

## Set it up once

1. **Make a bot.** In Telegram, open a chat with `@BotFather`, send `/newbot`
   and follow it. It gives you a token that looks like `123456789:AAF...`.
   Anyone with the token controls the bot, so treat it as a password.
2. **Store the token** in a file named `.env` in the folder you keep your
   videos in (or set it in your environment):

   ```bash
   TELEGRAM_BOT_TOKEN=123456789:AAF...
   ```

   Never pass the token on the command line, where it would land in your
   shell history, and never commit it. If the folder is a git repository,
   make sure `.env` is in its `.gitignore`. On macOS and Linux, `chmod 600
   .env` keeps other accounts on the machine from reading it.
3. **Say hello to the bot.** Open your bot in Telegram and send it any
   message. A bot cannot write to you until you have written to it.
4. **Find your chat id** and allow it:

   ```bash
   launchclip notes chats
   ```

   ```text
   4242424242  Sam Rivera

   Allow one: TELEGRAM_REVIEW_CHATS=4242424242 in your environment or .env
   ```

   Add that line to the same `.env`. Several ids are separated by commas.

Only chats in `TELEGRAM_REVIEW_CHATS` are listened to. A message or a button
tap from any other chat is ignored and gets no answer, so a stranger who finds
your bot learns nothing and changes nothing. If you allow a group, every
member of the group can leave notes.

## Send a draft

```bash
launchclip notes send out/my-video           # one project
launchclip notes send                        # every project under this folder
launchclip notes send out/my-video --wait 600   # then listen for replies for 10 minutes
```

It sends the newest video in each project's `renders/` folder, the one the
review page shows. Each render is sent once: run it again and nothing is sent
until there is a new render. Each run also reads the replies that are waiting.

```text
sent my-video renders/draft.mp4 to chat 4242424242
```

## Reply from your phone

| You do | The note |
|---|---|
| Tap **Approve** | `approve`, on the whole draft |
| Tap **Reject** | `reject`, on the whole draft |
| Reply `the music is too loud` | a change, on the whole video |
| Reply `0:12 the chart comes in late` | a change at 0:12 |
| Reply `0:12-0:15 hold this longer` | a change on that range |
| Reply `hook make the headline bigger` or `scene s3: slower zoom` | a change on that scene, when the first word is a scene id in `storyboard.json` |

Use Telegram's **Reply** on a draft's video to say which draft you mean. A
message that is not a reply is about the draft sent most recently. The bot
answers each note so you can see where it landed:

```text
Noted as n3 · 0:12.0
```

Tapping the same button twice records it once.

**Approve only marks the draft.** It writes an `approve` note in the project
and does nothing else. LaunchClip never publishes or posts a video, from a
chat or anywhere else.

## How your agent gets the notes

Exactly as it gets notes from the review page: see
[How your agent gets the notes](studio.md#how-your-agent-gets-the-notes).

```bash
launchclip notes list out/my-video
```

```text
out/my-video (1 open)
[n3] change · 0:12.0
    the chart comes in late
```

When the agent answers a note with `launchclip notes done n3 out/my-video
--reply "..."`, the next `notes send` (or the watcher) posts that reply in the
chat, under your message:

```text
n3 done: Chart now builds from 0:11.2, under the line that names it.
```

Then it renders again, and the new draft is sent.

## Keep it running

```bash
launchclip notes watch ~/videos
```

This stays up until you stop it (`Ctrl+C`). It sends each new render under the
folder once, as soon as it is finished, and records replies as they come.
Renders that were already there when it first starts are not sent; use `notes
send` for one of those.

It survives restarts. What was sent and how far the replies were read is kept
in `<folder>/.launchclip/review-channel/telegram.json`, saved after every send
and every reply, so starting it again sends nothing twice and records nothing
twice. If the network drops it says so once and keeps trying.

Use one folder per bot, and run one watcher on it. A second `notes watch` or
`notes send` on the same folder while one is running is refused. To start it
at login and keep it up, see [Run unattended](unattended.md#keep-the-review-chat-open).

## Limits

These are Telegram's, from the [Bot API documentation](https://core.telegram.org/bots/api)
(Bot API 10.5, read on 29 November 2026):

| Limit | Value |
|---|---|
| A video a bot uploads | 50 MB ("Bots can currently send video files of up to 50 MB in size") |
| The caption under it | 1024 characters |
| A text message | 4096 characters |
| How long Telegram keeps a reply your machine has not read | 24 hours |
| Messages a bot may send to one chat | about one a second ([Bots FAQ](https://core.telegram.org/bots/faq)) |

What that means for you:

- **A render over 50 MB is sent as a compressed preview.** LaunchClip makes a
  smaller copy with FFmpeg (at most 1280 pixels on the long side, at whatever
  bitrate fits) and the caption says `PREVIEW ONLY`, with the size of the real
  file. Judge colour and fine detail on the full render on your machine, not
  on the preview. A draft render of a short video is usually well under 50 MB;
  a long high-quality final often is not.
- If no preview can be made (FFmpeg is missing, or the video is so long that
  nothing watchable fits in 50 MB), the bot sends a message saying so instead
  of the video. You can still reply to it with notes.
- **If the machine is off for more than a day, replies sent in that time are
  lost.** Telegram drops them after 24 hours. Send them again.
- If Telegram asks the bot to slow down, LaunchClip waits the time it names
  and tries once more.

Telegram also lets you run [your own Bot API server](https://core.telegram.org/bots/api#using-a-local-bot-api-server),
which takes uploads up to 2000 MB. Point LaunchClip at one with
`TELEGRAM_API_URL=http://127.0.0.1:8081`. LaunchClip still makes a preview
above 50 MB.

## When something is wrong

| You see | What to do |
|---|---|
| `TELEGRAM_BOT_TOKEN is not set` | Put the token in `.env` in the folder you run from, or in the folder you pass. |
| `no chat is allow-listed` | Run `launchclip notes chats` and add your id to `TELEGRAM_REVIEW_CHATS`. |
| `the token was refused` | The token is wrong or was revoked. `/token` in `@BotFather` shows the current one. |
| `something else is reading this bot's updates` | Another program is using the same bot: a second watcher on another folder or machine, or a webhook set on the bot. One bot, one reader. |
| `another launchclip process ... is already reviewing` | A watcher is running on this folder. It will send the draft; you do not need `notes send`. |
| The bot never answers | Check you wrote to it from a chat whose id is in `TELEGRAM_REVIEW_CHATS`. Other chats are ignored on purpose. |

Error messages never contain the token: it is cut out of everything LaunchClip
prints.

`launchclip notes send` exits 1 when a draft could not be sent, so a script can
tell.

## For developers: adding another chat service

The notes logic does not know about Telegram. `src/studio/remote.js` drives a
channel, an object with `sendDraft`, `sendText` and `poll` (the header of that
file is the contract), and `src/studio/telegram.js` is the one channel. A
second service is a second file of that shape. The notes themselves follow
[REVIEW_NOTES.md](../REVIEW_NOTES.md).
