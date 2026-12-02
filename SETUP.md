# Setup, for your AI agent

Someone asked you to "setup https://github.com/ClutchCut/launchclip". Do the
steps below one at a time, in order (each needs the one before), without
asking at each one; ask only where a step says so.
Tell them in one line what you are doing. Everything runs on their machine:
no API keys, nothing paid.

1. **Node 22+ and FFmpeg.** Check `node -v` and `ffmpeg -version`. If one is
   missing, ask once, then install it: `brew install node ffmpeg` on a Mac,
   `sudo apt install nodejs ffmpeg` on Ubuntu (Node from nodejs.org if apt's
   is older than 22), `winget install OpenJS.NodeJS.LTS Gyan.FFmpeg` on
   Windows. With no package manager, send them to nodejs.org and ffmpeg.org
   and stop.
2. **Get the code.** If `~/launchclip` is already a clone of this repo, run
   `git -C ~/launchclip pull --ff-only`; otherwise
   `git clone https://github.com/ClutchCut/launchclip.git ~/launchclip`.
3. **Install.** In `~/launchclip`: `npm install`, then `npm link`. If
   `npm link` fails on permissions, do not use sudo: use
   `node ~/launchclip/bin/launchclip.js` wherever these steps say
   `launchclip`.
4. **Check.** `launchclip doctor`. Report only what it says is missing, in
   plain words.
5. **Skills.** Ask once: "Next I add LaunchClip's skills to your agent's
   skills folder, so it knows how to make videos. OK?" With their yes, run
   `launchclip skills install --agent claude` (Codex: `--agent codex`). If
   your agent's permission check still stops it, give them that command to
   run themselves, and go on.
6. **A folder for their videos.** `mkdir -p ~/launchclip-videos`.
7. **The studio.** Start `launchclip studio ~/launchclip-videos --no-open` in
   the background and leave it running. Its first line gives the address
   (`gallery: http://127.0.0.1:4400/`, or the next free port).
8. **Hand over.** Say, in this order:
   - LaunchClip is set up. Your videos live in the studio: the address from
     step 7.
   - Open a new Claude Code session in `~/launchclip-videos` (skills load when
     a session starts), then try: `make a 30-second faceless video about
     <your topic>`.
   - The first video takes 10–15 minutes longer: the renderer's browser and
     the offline voice download once.
   - To film with their phone later, they can say "set up filming on my
     phone": it needs Tailscale, and you walk them through it then.

Do not render a video, add API keys or change their settings during setup.
