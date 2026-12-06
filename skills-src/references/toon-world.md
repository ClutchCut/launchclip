# Toon world: the cast in a lit 3D town

`toon-world` stands two to four cast members, as flat drawings, in a 3D town
built in code (houses, flats, trees, bushes, lamps, a road and clouds; nothing
downloaded). One sun gives soft shadows and two-tone shading, the world gets
ink outlines, and the lens blurs by depth. It draws the same in HyperFrames
and Remotion (WebGL: both renderers run the same three.js painter).

Use it for a story between characters in a place. Run one scene under the
whole dialogue, with captions on top, and move the camera with keys rather
than cutting between scenes:

```json
{
  "id": "street", "module": "toon-world", "start": 0, "end": 12,
  "params": {
    "cast": [{"id": "maya"}, {"id": "theo"}],
    "camera": [{"at": 0}, {"at": 3, "on": "maya"}, {"at": 6.5, "on": "theo"}, {"at": 10, "distance": "wide"}]
  }
}
```

- **Cast.** Starter ids or story cast ids, drawn in `story.cast.style`. By
  default they stand 1.5 apart and face the next member; `face` names another
  member or gives a yaw in degrees. `expression` sets the drawn face.
- **Camera.** A key `on` one member frames them close, 40° off their line of
  sight, so shot and reverse shot stay on one side of the line; `both` frames
  the group square on. `angle` swings round the subject, `travel` sets how long
  the move takes (slow-fast-slow). Keys at least 0.4 s apart.
- **Cards.** Each card turns to the camera on its upright axis only and shows
  the three-quarter view toward the side its character faces; the view is
  fixed for a shot and changes halfway through the move into the next one.
- **Look keys.** `story.world.shadow` colours the contact shadows;
  `story.world.occlusion: false` drops the pools under the feet. A kit with
  drift `none` holds the camera still between moves.

Not yet: walking, gestures and lip sync on the cards (they hold one pose), a
back view, crowds, other sets than the town, and the sky by time of day.
