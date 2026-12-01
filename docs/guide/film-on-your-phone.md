# Film on your phone

Open the studio in your phone's browser, read your lines off the
teleprompter there, and record with the phone's own camera. Each take you
keep is sent to the computer running the studio and filed under its video
and scene, exactly as a take recorded on the computer is.

A phone's browser gives a page the camera only at an `https://` address. A
studio reached at a plain `http://192.168…` address on your wifi is refused
the camera, which is why `--lan` gives a phone the cue cards and the shot
list and nothing that films. [Tailscale](https://tailscale.com) is the way
round that: it joins your own devices into one private network (a tailnet),
and its Serve feature puts a local port behind a trusted HTTPS certificate
at your computer's name on that network. Only devices signed in to your
tailnet can reach it.

## Set it up once

1. Install Tailscale on the computer and on the phone, and sign both in to
   the same account: <https://tailscale.com/download>.
2. In the Tailscale admin console, on the DNS page, enable **MagicDNS** and
   then, under **HTTPS Certificates**, **Enable HTTPS**. Your machine names
   and tailnet name then appear in the public certificate ledger, as every
   HTTPS name does. The steps are Tailscale's own:
   <https://tailscale.com/kb/1153/enabling-https>.

## Each time you film

```bash
launchclip studio my-block --tailscale
```

The studio prints a `phone:` line with an address like
`https://your-computer.your-tailnet.ts.net/shoot?b=my-block`, and the
storyboard shows the same address as a QR code (under More). With Tailscale on, point the
phone's camera at the code, or type the address.

On the phone, open the storyboard and press **Capture** under a line, allow the camera and
microphone, and record:

- **Record**, **Keep take** and **Pickup** are the large buttons; **Redo**
  does the take again. Previous and next scene sit beside them.
- **Settings** has the speed, the text size, how the lines move, the camera
  (front or back, or one that is plugged in) and the microphone (the
  phone's, or an external one when it is connected). Every choice is
  remembered on that phone.
- **Clean view** leaves only the picture, the lines and the recording
  state; tap for the controls.
- With the lines set to move **by hand**, a tap on them moves to the next.
- Hold the phone upright or on its side: the part of the picture the video
  keeps is marked either way.

A kept take is sent in the background. The top of the page says how far it
has got; if the connection drops it is sent again by itself a few times,
and after that Settings offers **Try again**. The take stays on the phone
until the computer has it: keep the page open until the top of it stops
saying a take is being saved.

## What the studio does to Tailscale

`--tailscale` runs one command for you:

```bash
tailscale serve --bg --https=443 http://127.0.0.1:4400
```

- If something of yours is already served on port 443 it is left alone and
  the studio takes the next HTTPS port (8443, then 10000); the address then
  ends in that port.
- If the studio's port is already served (by hand, or left from a studio
  that was killed), that mapping is used as it is.
- When the studio stops (`Ctrl+C`) it turns off the mapping it made, and
  only that one: `tailscale serve --https=443 off`. A mapping it found
  already there stays.
- It never uses Funnel, so the studio is not on the public internet, and it
  never resets your Serve configuration.

Without `--tailscale` the studio does not run or change Tailscale at all.

When it cannot be used, the `phone:` line says why and what to do: Tailscale
not installed, not signed in, or HTTPS certificates not switched on for the
tailnet.

## Who can reach what

- The studio still listens on `127.0.0.1` only. Tailscale on the same
  computer hands requests to it, so `--tailscale` does not open the studio
  to your wifi. (`--lan` is separate and still gives the local network the
  shot list and cue cards only.)
- Through the tailnet address a device gets the Shoot section whole: the
  Storyboard with its Capture buttons and the teleprompter, Review, the drafts with
  their notes, and sorting footage and making the videos. The gallery, the
  review pages and every project that is not a video of a shoot block are
  refused: those stay on the computer.
- Writes are accepted only from the studio's own page at exactly that
  HTTPS address.
- Everyone on your tailnet can open the address and do what the Shoot pages
  do, which includes making videos with whatever model the computer is set
  up to use. On a tailnet you share with other people, they can too.

## What a phone's browser cannot promise

- **A locked screen, a call, or switching to another app can end or pause a
  recording.** The page keeps the screen on while the camera is on, where
  the browser allows it, and tells you when a take ran while the page was
  in the background so you can check it or do it again.
- The take is held in the browser's memory until it is sent. Very long
  takes on an older phone can run out; record a scene at a time.
- iPhone Safari records MP4 (H.264 with AAC); Android Chrome records WebM
  or MP4 depending on its version. The studio accepts both and saves every
  take as an MP4 the edit reads, which needs FFmpeg on the computer
  (`launchclip doctor`).
- The page asks the browser for 1080p at 30 frames a second and records
  what it is given. For everything the phone's camera can do, film with its
  camera app from the cue cards and add them with **Add file** under the storyboard's cards instead.
