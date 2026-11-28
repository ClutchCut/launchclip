# Review notes: the contract

`REVIEW-NOTES.json` in a project folder holds what a reviewer asked for on a
draft and what the agent answered. It is the one place feedback lives, so any
surface that collects feedback (the studio's review page today; a chat thread
or a hosted review page later) and any agent that acts on it (with or without
hooks) meet at this file.

The guide for people is [guide/studio.md](guide/studio.md). This page is for
anyone building on the file.

## The file

```json
{
  "schema": "launchclip.notes.v1",
  "notes": [
    {
      "id": "n1",
      "scene": "s3",
      "start": 11.2,
      "end": 16.2,
      "note": "The chart finishes before the voice gets to it. Hold it a beat longer.",
      "mark": "change",
      "status": "done",
      "reply": "Chart now builds from 12.0 s to 14.8 s, under the line that names it.",
      "shots": ["review-shots/20261129-101502.jpg"],
      "render": "renders/draft.mp4",
      "author": "page",
      "created": "2026-11-29T10:15:07.412Z",
      "updated": "2026-11-29T10:31:44.090Z"
    }
  ]
}
```

| Field | Type | Meaning |
|---|---|---|
| `id` | string | `n1`, `n2`, … in the order added. Never reused in a file. |
| `scene` | string or null | The scene id in `storyboard.json` the note is about. null: no one scene. |
| `start`, `end` | seconds or null | The moment or range in the video. `end` null: one moment. Both null with `scene` null: the whole video. |
| `note` | string | What the reviewer said, at most 4000 characters. May be empty for an approve or reject mark. |
| `mark` | `change`, `approve` or `reject` | `change` asks for work. `approve` and `reject` are verdicts on the scene, the range, or the whole video. |
| `status` | `open` or `done` | `open` until the agent answers it. |
| `reply` | string or null | What the agent did about it. Set when the note is marked done; kept if it is reopened. |
| `shots` | array of paths | Screenshots, relative to the project, always under `review-shots/` (PNG or JPEG, at most eight a note, 8 MB each). |
| `render` | string or null | The render the reviewer was looking at, relative to the project. |
| `author` | string | Which surface wrote the note: `page` (the review page), `cli`, or the name an adapter gives itself. |
| `created`, `updated` | ISO 8601 | `updated` changes when the note is answered or reopened. |

Readers must ignore fields they do not know. A change that would break a
reader gets a new `schema` value.

## Who writes it

Two writers, and only two:

- the studio server, for the review page (`POST /api/notes`, same-origin only);
- the CLI:

```bash
launchclip notes add <project> --note "..." [--mark change|approve|reject] [--scene <id>] [--start <s>] [--end <s>] [--author <name>]
launchclip notes done <id> <project> --reply "what changed"
launchclip notes list <project> [--all] [--json]
```

Both write the whole file to a temporary name and rename it into place, so a
reader never sees half a file. Anything else that wants to add or answer a
note runs one of those commands (or calls `addNote` and `replyNote` in
`src/studio/notes.js`) and does not edit the JSON itself. That keeps ids,
limits and timestamps in one place.

`--json` on every `notes` command prints the note or notes as data.

## How notes reach the agent

- **Claude Code with the LaunchClip plugin.** A hook on session start and on
  each prompt (`hooks/review-notes.mjs`) looks for `REVIEW-NOTES.json` in the
  working folder and up to three levels under it, and prints the open notes
  the session has not been shown. It prints nothing when there is nothing
  new. What a session has been shown is kept per session in
  `<project>/.launchclip/notes-seen/`, never in the notes file. After a
  `/clear` or a compaction the session is told every open note again.
- **Any other agent.** Run `launchclip notes list <project>` before the next
  change. It prints every open note; the agent answers each with
  `launchclip notes done`.

A note reads like this to the agent:

```text
[n1] change · scene s3, 0:11.2–0:16.2
    The chart finishes before the voice gets to it. Hold it a beat longer.
    screenshot: out/launch/review-shots/20261129-101502.jpg
```

## Building another surface on it

None of these exist yet. The file is shaped so they can be added without
changing it.

**A chat adapter** (post a draft to a channel, read replies back):

1. Post `render` (the newest file in `renders/`) to the thread.
2. For each reply, run `launchclip notes add <project> --note "<text>" --author <adapter name>`,
   with `--start` when the reply names a time and `--mark approve` or
   `--mark reject` for a tick or a cross.
3. Poll `launchclip notes list <project> --all --json` and post each note whose
   `status` turned `done` with its `reply`, once. The adapter keeps its own
   record of what it has posted (keyed by `id` and `updated`), as the hook
   does.

**A hosted review page** uploads the render and the notes file, lets a
reviewer add notes there, and on the way back adds each new one with
`launchclip notes add --author <service>`. Ids are assigned by the local
file, so the service keeps its own id and maps it.

**An unattended run** (a scheduled job on a home machine) has no session to
hook into. Its loop is: `launchclip notes list <project> --json`; if any note
is open, make the change, render, `launchclip notes done` each one; exit.
The studio does not need to be running for any of that: it is only the page.
