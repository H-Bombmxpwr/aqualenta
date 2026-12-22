# Sound and music

<p class="lede">Every sound effect is synthesized live with the Web Audio API. The only recordings are the
classical playlist.</p>

## The audio graph

`audio/audio.js` owns the `AudioContext`. It starts on the first key press or tap, since browsers require a
user gesture. The graph has four buses:
- master
- engine
- ambience
- music

Each bus has its own gain, driven by the settings sliders. A **canal reverb** (a convolver with a generated impulse) grows between close walls, and
sounds are panned left or right by where they are.

## Sound effects

`audio/audio.js`
: The boat's own noises:
  - **The engine:** a two-stroke outboard, with pitch and grit from the throttle and speed. Each boat type has
    its own note: the vaporetto's diesel, the fan boat's propeller.
  - **Other:** the boost, horns and sirens, and bumps.

`audio/hullSounds.js`
: The boat heard close to:
  - water slapping the hull: a lap at rest, a patter at speed, a crack off a wave
  - mooring ropes creaking by a quay
  - rain drumming on the deck, louder under a cabin roof
  - the engine coming back off the walls: a slapback in a narrow rio and a boom under a bridge

`audio/soundscape.js`
: The city:
  - church bells striking the hour
  - gondoliers singing as you pass
  - café chatter
  - gulls by day, crickets at night
  - thunder in storms (in `audio.js`), and the acqua alta siren's rising tones

Noise comes from generated buffers (white and brown noise). Pitched sounds come from oscillators through
filters and envelopes. There are no sample files.

## Music

There are two music styles, chosen under *Settings → Sound*.

Adaptive (`audio/score.js`)
: Synthesized music in layers that fade in and out with what's happening, all locked to one clock so they
  always fit together:

  | Layer | When |
  | --- | --- |
  | strings | Always: a soft pad, thinner in a chase. |
  | lead | The tune, in the voice of the place, when idling or drifting (quieter at speed). |
  | pulse | Bass and hi-hat that grow with your speed. |
  | chase | Toms, a snare and a nervous ostinato while the police are after you. |
  | festa | A bright tarantella with tambourine on festa nights. |

  The calm music is composed as it goes (`compose()`). A *piece* is an eight-bar tune over a chord
  progression, built from a motif that comes back over the next chords and ends at home on the key note. It
  plays two or three times round, then after a bar of just the strings a new one is written. Its style comes
  from where you are, checked every 1.5 s, and a new place changes the music at the end of the phrase (after a
  teleport, at once: on the next bar):

  | Place | Scales | Tempo | Lead |
  | --- | --- | --- | --- |
  | City canals | minor, dorian | 72–82 | accordion, a lazy waltz |
  | Open lagoon | major, dorian, mixolydian | 62–70 | flute, long notes |
  | In the air | lydian, major | 80–90 | bells (a celesta), running |
  | Night (city or lagoon) | minor, dorian | 58–66 | flute |
  | Fishing town | dorian, minor | 96–108 | accordion, a jig |
  | Painted village | major, mixolydian | 92–104 | mandolin, with tremolo on long notes |
  | Glassworks | harmonic minor, minor | 66–74 | bells |

  A chase pulls it toward E♭ and a festa to F major, with their own fixed tunes. The game feeds the score
  its mood every frame (`score.setMood`: speed, chase stars, festa, night, place). That call once went
  missing, and the score then sat on a single loop, so `tests/unit/score.test.mjs` checks the composer.

Playlist (`audio/music.js`)
: A shuffled playlist of seven freely licensed recordings of Venetian pieces, streamed one at a time from
  `public/music/`. It plays through the game's audio graph, so the volume and mute apply. See
  {doc}`../credits` for every recording and its licence.

## The radio

`life/radio.js` is the city's voice. Radio Laguna is a line of text at the top of the screen with weather
alerts, acqua alta warnings, festa nights, police calls during a chase, and the odd time check or traffic
report. Gondoliers call "Oé!" round corners, and water taxis toot when you sit in their way. All of it can be
switched off under *Settings → Radio & hails*.

## The yacht party

`easter/partyMusic.js` plays a local clip, `public/easter/boat-party.mp3`, on repeat while you're aboard the
hidden yacht, with the playlist ducked underneath. The clip is a commercial song that isn't part of the game
and is never deployed (see {doc}`../credits`). Without it, the party is silent.
