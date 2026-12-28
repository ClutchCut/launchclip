# The story of a game, written down once

Somebody has made a game and wants more than one film from it, or wants its
people to mean something. Write `GAME-STORY.json` once, beside the game, and
every film reads it: the same voices, the same flaws, the same trouble. Then
make each film with [game-films.md](game-films.md).

```
launchclip game look  <project>     who and what the game can show
launchclip game story <project>     check it, and write it as one page: qa/game/STORY.md
```

Name the file in each film's `GAME.json`: `"story": "../GAME-STORY.json"`.

## 1. Start from what is there

Read the game before you invent anything: the code's characters, levels,
missions, item names, text, colours, what happens when you lose. Read the
conversation: what the person calls things, what they laughed at, who it is
for. Run `game look` and look at the pictures. The game already decides what
everybody looks like; you decide what they want.

Ask at most two questions, and only what neither the game nor the talk can
tell you. Usually the first is: *what should somebody feel when it ends?*

Put everything you made up in `guessed`, in plain sentences, so the person can
correct it in one read. Take nothing from a real game, film or book, even when
the person names one to show the scale they mean.

## 2. The trouble

One sentence: what keeps going wrong and is never solved for good. It decides
everything else.

- It must come back **by itself**: a want nobody can meet for good, or two
  people whose wants collide. "A villain attacks" is an event, not a trouble.
- It should be something you can **see**.
- Funny: the people cause it by being who they are. *Quiet is what wakes her.*
- Dramatic: every way out costs something. *There is always one more boat than
  he has years left to give.*

Test it by writing the films. If you cannot find five different ones, the
trouble is too thin. Fix the trouble, not the ideas.

## 3. The leads

Two or three. For each:

- `want`: small and clear enough to point at.
- `flaw`: in themselves, and the reason the trouble keeps finding them.
- `speech`: how they talk, so you would know them with the names hidden. Make
  them as different as you can: length, what they talk about, what they avoid.
- `sounds_like`: two or more lines only they would say. Write these before
  any script; they are the ear for everything after.
- `never_says`: what would break them. `game script` stops a line that does.
- `voice`: one, kept for good. Contrast them: high and low, quick and slow.
- `feels`: what they feel about each other. The best scenes are here.

## 4. What comes back

`returns` holds a running joke, or what is at stake: a thing, a word or a
gesture that means more each time. When it changes, everything has changed.

## 5. The look

`look.palette` is taken from the game's own colours and becomes every film's
captions and cards. `always` and `never` are a few picture rules you can check
by looking ("warm light means people", "nobody explains how it works").

## 6. The films

Five or more, of different kinds: `short`, `cutscene`, `dialogue`, `ad`,
`story`. Each `idea` says who wants what, what happens every time, until what.
Mix the tones: a serious game needs one warm film, and a silly one needs one
that is nearly sad.

Run `game story`. Then **show the person the page and stop**. It is a minute's
reading, and every film after it costs hours if it is wrong.

Each kind has its own job ([game-films.md](game-films.md) has the recipe they
share):

- **cutscene** (4 to 60 s): begin where play stopped, change one thing, and end
  on what the player does next. If it could be cut and nobody would miss
  anything, cut it. Set `kind: "cutscene"` and `leads_to`.
- **dialogue**: the player is in the scene, so let them answer. Two to four
  `choices`, in the player's own voice, and each one shows us something else
  about whoever is talking; the mission is the same at the end. No line only
  gives an order. No filming: `game voice`, then `game pack`.
- **ad** (6 to 60 s): one promise, the one thing you do in this game that you
  cannot do in another. Real play in the first six seconds, the trouble instead
  of a list of features, the name last. Never show what the game cannot do.
- **story**: four to eight scenes, each a film that builds by itself, each
  starting from the mess the last one left. Write one line a scene first, and
  read only those lines: if two can change places, it is a list. Put a quiet
  one before the worst one. Then `game join`.

## 7. Keep it true

After a film, add what it showed to `settled` ("Wren has a white streak"), and
nothing the film only hinted at. A later film may not contradict it.
