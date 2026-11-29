# Run unattended on an always-on machine

A Mac mini or a PC that stays on can keep making drafts by itself. You drop
footage and a brief into a folder; it makes a draft, sends it to your phone
for review, and on its next run applies what you said before it makes
anything new.

```bash
launchclip unattended ~/videos
```

That command is one run. Your operating system's scheduler starts it every
hour or so. This page gives the setup for macOS, Linux and Windows.

**An unattended run never publishes or posts anything.** It makes drafts and
sends them to your own review chat. When you approve one, an `approve` note is
written in the project and that is all. Rendering a final and putting it
anywhere is something you do.

## The folder

```text
~/videos/
  .env                      your keys (never commit this file)
  make-flags.txt            optional: flags for every draft, e.g. --aspect 9:16 --duration 45
  inbox/
    spring-launch/          one folder per video
      brief.md              what the video is
      interview.mp4         footage, screenshots, logos, a voiceover: anything make takes
  drafts/
    spring-launch/          the project made from it (written by the run)
      renders/draft.mp4
      REVIEW-NOTES.json
```

`brief.md` is the prompt you would give [`launchclip make`](headless.md): a
sentence or a page. The rest of the folder is its `--assets`. A folder with no
`brief.md` yet is skipped, so you can copy footage in first and write the
brief last.

`.env` holds the keys the run needs, one per line. LaunchClip reads it from
the workspace, then from `~/.launchclip/.env`; nothing has to be typed into a
scheduler:

```bash
OPENAI_API_KEY=...                # or ANTHROPIC_API_KEY: the model that writes and plans
TELEGRAM_BOT_TOKEN=...            # optional: review from your phone
TELEGRAM_REVIEW_CHATS=4242424242
```

Without the two Telegram lines the run still makes drafts, and you review
them on the [studio's review page](studio.md). To set the chat up, see
[Review a draft from your phone](remote-review.md); note that it uploads each
draft to Telegram's servers.

## What one run does

1. **Takes the lock.** If the run before is still going, this one prints
   that and stops. Two runs never work at once.
2. **Reads the replies** waiting in the review chat and writes them as notes.
3. **Applies open notes first.** Every draft with an open change note is
   remade before anything new is started.
4. **Makes a draft** for each `inbox/` folder that has a brief and no draft.
5. **Checks the disk before each render.** With less than 5 GB free
   (`--min-free-gb`) it starts no render, says so in the log and once in the
   review chat, and exits 1. The next run carries on when there is room.
6. **Sends the new drafts** to the review chat.

What it leaves alone: a draft you approved (the note is the record) and a
draft you rejected (it is not remade without a note saying what to change).

**Work that failed is not tried again every hour**, because each try can cost
model calls. A new draft that failed waits until you edit its `brief.md`; a
remake that failed waits until there is a newer note. The log says so on
every run until then.

There are two ways for a run to do the making.

### With `launchclip make` (no agent)

The default. Each draft is one [`launchclip make`](headless.md) call with the
brief as the prompt, so it needs a model key in `.env`. Put flags that every
draft should get in `make-flags.txt`.

To apply notes, the run writes them into `inbox/<name>/review-notes.md`,
which `make` reads as part of the brief, and runs `make --replan`. The script
and the storyboard are written again with your notes in front of the model.
Each note is then marked done with a reply saying the draft was remade. This
is a remake, not a targeted edit: a note such as "shorter intro" or "open on
the chart" lands well; a note about one pixel-level detail may not. Watch the
new draft, and say it again if it missed.

### With a coding agent in headless mode

An agent edits the project the way it would in a session with you, so a note
about one scene changes that scene and nothing else. Pass the agent's
headless command with `--agent`. LaunchClip keeps the lock, the disk check and
the chat; for each piece of work it starts your command in the workspace and
gives it the task on standard input (the brief, or the open notes with their
ids and how to answer them).

Claude Code:

```bash
launchclip unattended ~/videos --agent 'claude -p "Do the task given on standard input." --permission-mode acceptEdits --allowedTools "Bash(launchclip *),Read,Edit,Write,Glob,Grep"'
```

`-p` runs without a terminal. `acceptEdits` lets it change files in the
workspace and `--allowedTools` lets it run `launchclip` and nothing else in
the shell; a tool that is not allowed is refused, not asked about. Set
`ANTHROPIC_API_KEY` for it, or run `claude setup-token` once if you use a
subscription. Install the LaunchClip skills first
([Getting started](getting-started.md)).

Codex:

```bash
launchclip unattended ~/videos --agent 'codex exec --sandbox workspace-write -'
```

The `-` reads the task from standard input. Check `codex exec --help` for
your version, and whether its sandbox lets `launchclip` reach the network for
voices or models you use.

Any other agent works if it has a command that takes a task on standard
input, may write in the workspace and may run `launchclip`. The agent answers
each note itself with `launchclip notes done`; LaunchClip does not answer for
it. If the agent exits with an error, leaves no render, or answers none of
the notes, that counts as failed.

Try either form by hand once before you schedule it, and read what it prints.

## Schedule it

Each setup below runs every hour, writes a log, and never overlaps: the
scheduler will not start a job that is still running, and the lock covers the
case where it does.

Find the full path of `launchclip` first (`which launchclip`, or `where
launchclip` on Windows). A scheduler does not load your shell profile, so it
needs the full path, and a `PATH` that has `node` and `ffmpeg` on it.

### macOS (launchd)

Save as `~/Library/LaunchAgents/com.launchclip.unattended.plist`, with your
user name and paths:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.launchclip.unattended</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/launchclip</string>
    <string>unattended</string>
    <string>/Users/you/videos</string>
  </array>
  <key>WorkingDirectory</key><string>/Users/you/videos</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>StartInterval</key><integer>3600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>/Users/you/videos/unattended.log</string>
  <key>StandardErrorPath</key><string>/Users/you/videos/unattended.log</string>
</dict>
</plist>
```

To use an agent, add two more `<string>` lines to `ProgramArguments`:
`--agent` and then the whole agent command as one string. No shell quoting is
needed there, only XML's: write `&quot;` for each `"` inside it.

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.launchclip.unattended.plist   # start scheduling
launchctl kickstart gui/$(id -u)/com.launchclip.unattended                                # run once now
launchctl bootout gui/$(id -u)/com.launchclip.unattended                                  # stop scheduling
```

A LaunchAgent runs while you are logged in. On a Mac mini with no screen, turn
on automatic login (System Settings, Users & Groups) and set it to start up
after a power failure (System Settings, Energy).

### Linux (cron)

`crontab -e`, then:

```cron
PATH=/usr/local/bin:/usr/bin:/bin
0 * * * * cd $HOME/videos && flock -n .launchclip-cron.lock launchclip unattended . >> unattended.log 2>&1
```

`flock -n` makes cron skip the hour when the last run is still going.
LaunchClip's own lock does the same, so the line also works without it. To
use an agent, put the whole `launchclip unattended ... --agent '...'` command
in a small script and call the script from cron; quoting inside a crontab line
is easy to get wrong.

Stop scheduling: `crontab -e` and delete the line.

### Windows (Task Scheduler)

Save as `%USERPROFILE%\videos\run-unattended.cmd`:

```bat
@echo off
cd /d "%USERPROFILE%\videos"
launchclip unattended . >> unattended.log 2>&1
```

Then, in a terminal:

```bat
schtasks /Create /TN "LaunchClip unattended" /SC HOURLY /TR "%USERPROFILE%\videos\run-unattended.cmd"
schtasks /Run /TN "LaunchClip unattended"
schtasks /Delete /TN "LaunchClip unattended" /F
```

The first line schedules it, the second runs it once now, the third stops
scheduling. Task Scheduler does not start a task that is still running. The
task runs while you are signed in; to run it signed out, open the task in Task
Scheduler and choose "Run whether user is logged on or not".

## Logs, and stopping a run

- **Logs** go where the setup above sends them: `unattended.log` in the
  workspace. Every line LaunchClip writes starts with the time. `make` and
  the agent write their own output to the same file. The file grows; delete
  it or rotate it now and then.
- **Stop scheduling** with the command for your system above.
- **Stop a run that is going:**

  ```bash
  launchclip unattended ~/videos --stop
  ```

  It stops the run and the `make` or agent it started. The next run starts
  clean; nothing needs cleaning up, and `make` picks a half-made draft up
  where it stopped. (The run's process id is in
  `.launchclip/unattended.lock` in the workspace, if you would rather stop it
  yourself.)
- **Pause without unscheduling:** move a folder out of `inbox/`, or rename
  `brief.md`.

## Keep the review chat open

The hourly run reads replies and sends drafts when it runs, so a note can
wait up to an hour to be read. To have drafts arrive the moment they are
rendered and replies acknowledged at once, also keep the watcher running:

```bash
launchclip notes watch ~/videos
```

When the watcher is up, the hourly run leaves the chat to it. On macOS, a
second LaunchAgent keeps it alive: the same file as above with the label
`com.launchclip.review`, the arguments `notes`, `watch`, `/Users/you/videos`,
its own log file, and these two keys in place of `StartInterval` and
`RunAtLoad`:

```xml
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
```

On Linux, add `@reboot cd $HOME/videos && launchclip notes watch . >> review.log 2>&1`
to your crontab. On Windows, make a second task with `/SC ONLOGON`.

## Good to know

- **Cost.** Each draft made with `make` is paid model calls on your key, and
  so is each remake. `--max-cost-usd` in `make-flags.txt` caps one draft. An
  agent bills however your agent does.
- **Disk.** Projects are not deleted for you. The disk check stops new
  renders before the disk fills; it does not make room. See
  [Where your videos are stored](storage.md) for keeping projects on an
  external drive.
- **Power.** If the machine sleeps, nothing runs. Turn sleep off for an
  always-on machine.
- **A note left on the review page counts too.** The run reads the project's
  notes, wherever they came from.
- `launchclip unattended ~/videos --json` prints what the run did
  (`made`, `revised`, `failed`, `status`) after the log lines. It exits 1
  when a draft failed or the disk check stopped it, and 0 otherwise,
  including when it found another run going.
