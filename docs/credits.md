# Credits

<p class="lede">The buildings, boats, textures and sound effects are generated in code. These are the
people and projects everything else comes from.</p>

## Made by

Designed and built by the creator of [hxr.life](https://hxr.life), where you can find more projects. The source
is on [GitHub](https://github.com/H-Bombmxpwr/aqualenta).

<a class="pill" href="https://hxr.life">Visit hxr.life ↗</a>
<a class="pill dark" href="https://github.com/H-Bombmxpwr/aqualenta">View on GitHub ↗</a>

## Software

| Project | Used for | Licence |
| --- | --- | --- |
| [three.js](https://threejs.org) ([source](https://github.com/mrdoob/three.js)) | The 3D engine that draws the world. | <span class="license">MIT</span> |
| [Vite](https://vite.dev) ([source](https://github.com/vitejs/vite)) | The dev server and production build. | <span class="license">MIT</span> |
| [nipplejs](https://github.com/yoannmoinet/nipplejs) | The on-screen joystick on phones and tablets. | <span class="license">MIT</span> |
| [Node.js](https://nodejs.org) | Runs `server.js` and the leaderboard API. | <span class="license">MIT</span> |

### three.js add-ons and assets

These come from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/jsm), all under
the [three.js MIT licence](https://github.com/mrdoob/three.js/blob/dev/LICENSE):

| Piece | Where it's used |
| --- | --- |
| [`Reflector`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Reflector.js) | The mirrored canal water (`environment/water.js`). |
| [`Sky`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Sky.js) | The sky and sun scattering (`environment/atmosphere.js`). |
| [`EffectComposer`, `RenderPass`, `ShaderPass`, `OutputPass`](https://github.com/mrdoob/three.js/tree/dev/examples/jsm/postprocessing) | Photo mode's render pipeline (`ui/photoMode.js`). |
| [`BokehPass`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/postprocessing/BokehPass.js) | Photo mode's depth of field. |
| [`waternormals.jpg`](https://github.com/mrdoob/three.js/blob/dev/examples/textures/waternormals.jpg) | The water ripple normal map (`public/waternormals.jpg`). |

### These docs

Built with [Sphinx](https://www.sphinx-doc.org) (<span class="license">BSD</span>),
the [Furo](https://github.com/pradyunsg/furo) theme (<span class="license">MIT</span>),
[MyST-Parser](https://github.com/executablebooks/MyST-Parser) (<span class="license">MIT</span>) and
[sphinx-copybutton](https://github.com/executablebooks/sphinx-copybutton) (<span class="license">MIT</span>),
and hosted on [GitHub Pages](https://pages.github.com).

## Music

The *Playlist* music style plays seven freely licensed recordings from
[Wikimedia Commons](https://commons.wikimedia.org). The compositions are long out of copyright. The licences
below are for the recordings. They're kept in `public/music/`, with the same list in `public/music/CREDITS.md`.

| # | Piece | Performer | Licence |
| --- | --- | --- | --- |
| 1 | **Mendelssohn**, Songs Without Words Op. 30 No. 6, "Venetian Gondola Song" | Membeth | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [source](https://commons.wikimedia.org/wiki/File:Mendelssohn.Venetianisches.Gondellied.opus.30.6.ogg) |
| 2 | **Vivaldi**, The Four Seasons, Spring RV 269, II. Largo | The Modena Chamber Orchestra | Public domain · [source](https://commons.wikimedia.org/wiki/File:The_Modena_Chamber_Orchestra_-_Vivaldi%27s_Spring,_RV_269_-_II._Largo.ogg) |
| 3 | **Chopin**, Barcarolle in F-sharp major, Op. 60 | Musopen | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) · [source](https://commons.wikimedia.org/wiki/File:Chopin_-_Barcarole-op-60.ogg) |
| 4 | **Vivaldi**, Lute Concerto in D major RV 93, II. Largo (accordion orchestra) | Paul De Bra | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [source](https://commons.wikimedia.org/wiki/File:Paul_De_Bra_-_Vivaldi%27s_Lute_Concerto_in_D_major,_RV_93_-_II._Largo_(Accordion_Orchestra).ogg) |
| 5 | **Mendelssohn**, Songs Without Words Op. 19 No. 6, "Venetian Boat Song No. 1" | FAE Piano cafe | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) · [source](https://commons.wikimedia.org/wiki/File:FAE_Piano_cafe_-_Mendelssohn%27s_Songs_Without_Words,_Book_1,_Op._19b,_No._6,_Andante_sostenuto_(Venetian_Boat_Song_No._1),_MWV_U_78.ogg) |
| 6 | **Vivaldi**, The Four Seasons, Autumn RV 293, II. Adagio molto | The Modena Chamber Orchestra | Public domain · [source](https://commons.wikimedia.org/wiki/File:The_Modena_Chamber_Orchestra_-_Vivaldi%27s_Autumn,_RV_293_-_II._Adagio_molto.ogg) |
| 7 | **Vivaldi**, The Four Seasons, Winter RV 297, II. Largo | The Modena Chamber Orchestra | Public domain · [source](https://commons.wikimedia.org/wiki/File:The_Modena_Chamber_Orchestra_-_Vivaldi%27s_Winter,_RV_297_-_II._Largo.ogg) |

All seven were converted from Ogg Vorbis to MP3 at 128 kbps and loudness-matched (EBU R128, −20 LUFS) with a
short fade-in.

The *Adaptive* music style (accordion, strings, pulse, drums, the festa tarantella) is synthesized live in
`audio/score.js` and `audio/music.js`. No recordings are used.

## The party song

The hidden yacht's party plays **"I'm On A Boat"** by
[The Lonely Island featuring T-Pain](https://en.wikipedia.org/wiki/I%27m_on_a_Boat), from the album
*Incredibad* (2009). ℗ 2008 Universal Republic Records, a division of UMG Recordings, Inc.
[Listen on Spotify](https://open.spotify.com/track/3IQSYqnKsCTMLWn2xE3HFT).

:::{note}
The song is copyrighted and is **not** part of Acqua Lenta. It isn't licensed for redistribution. The game
looks for a local clip at `public/easter/boat-party.mp3`, and `.railwayignore` keeps it out of deploys. Without
the file, the party is silent.
:::

## A submarine that is yellow

The hidden boat *a submarine that is yellow* is a fan homage to the submarine in the animated film
[*Yellow Submarine*](https://en.wikipedia.org/wiki/Yellow_Submarine_(film)) (1968), and while you're aboard it plays
**"Yellow Submarine"** by [The Beatles](https://en.wikipedia.org/wiki/Yellow_Submarine_(song)), from the album
*Revolver* (1966).

:::{note}
The song and the film's design are copyrighted and are **not** part of Acqua Lenta, which claims no rights in
either. The game plays a clip at `public/easter/boat-beatle.mp3`; without the file, the submarine is silent.
:::

## The black galleon

The hidden *black galleon* is a fan homage to the pirate ship of the film
[*Pirates of the Caribbean: The Curse of the Black Pearl*](https://en.wikipedia.org/wiki/Black_Pearl) (2003) and
its sequels, rolling over to sail upside down as the ship does in *At World's End* (2007). While you're aboard it
plays **"He's a Pirate"** by Klaus Badelt, from the film's soundtrack (2003).

:::{note}
The music and the film's ship are copyrighted and are **not** part of Acqua Lenta, which claims no rights in
either. The game plays a clip at `public/easter/boat-pirate.mp3`; without the file, the galleon is silent.
:::

## The Iron Runner

The hidden *Iron Runner* is drawn from the Great Lakes ore carrier
[*SS Edmund Fitzgerald*](https://en.wikipedia.org/wiki/SS_Edmund_Fitzgerald), lost with all 29 of her crew in a
November gale on 10 November 1975. Its storm scene follows the most widely held account of how she went: seas from
astern, a run of big waves, a bow-first dive and the break, the bow upright and the stern overturned. While it
plays you hear **"The Wreck of the Edmund Fitzgerald"** by Gordon Lightfoot, from the album *Summertime Dream* (1976).
In the game the ship carries an invented name.

:::{note}
The song is copyrighted and is **not** part of Acqua Lenta, which claims no rights in it. The game plays a clip at
`public/easter/boat-iron.mp3`; without the file, the scene is silent.
:::

## The fishing boat

The hidden *fishing boat* is a fan homage to the shark-hunting boat of the film
[*Jaws*](https://en.wikipedia.org/wiki/Jaws_(film)) (1975), and its scene to the film's last attack, when the shark
comes up onto the stern and the boat goes down. In the game the boat and the shark carry no names from the film.

:::{note}
The film and its music are copyrighted and are **not** part of Acqua Lenta, which claims no rights in either. The
game plays a clip at `public/easter/boat-jaws.mp3`; without the file, the scene is silent.
:::

## Places

The region kinds are inspired by real places in and around the Venetian lagoon. Only the ideas are borrowed:
everything is generated, and nothing is copied from maps or photographs.

| Region | Inspired by |
| --- | --- |
| Fishing town | [Chioggia](https://en.wikipedia.org/wiki/Chioggia) |
| Painted village | [Burano](https://en.wikipedia.org/wiki/Burano) |
| Glassworks | [Murano](https://en.wikipedia.org/wiki/Murano) |
| Fish farms | the lagoon's [valli da pesca](https://en.wikipedia.org/wiki/Venetian_Lagoon) |
| Abandoned islands | [Poveglia](https://en.wikipedia.org/wiki/Poveglia), [Lazzaretto Vecchio](https://en.wikipedia.org/wiki/Lazzaretto_Vecchio) and other abandoned islands of the lagoon |
| Barrier beach | the [Lido di Venezia](https://en.wikipedia.org/wiki/Lido_di_Venezia) |
| Walled shipyard | the [Venetian Arsenal](https://en.wikipedia.org/wiki/Venetian_Arsenal) |
| Mainland port | [Porto Marghera](https://en.wikipedia.org/wiki/Porto_Marghera) and the [Ponte della Libertà](https://en.wikipedia.org/wiki/Ponte_della_Libert%C3%A0) |
| River & locks | the [Brenta](https://en.wikipedia.org/wiki/Brenta_(river)) and its [Riviera del Brenta](https://en.wikipedia.org/wiki/Riviera_del_Brenta) villas |

## Everything else

The canals, islands, buildings, boats, sky, textures, engine noise, bells, gulls and ambience are generated in
code as you play. The brass interface icons are hand-drawn SVG in `index.html`. The teleport pictures in these
docs are screenshots of the game itself.

## The tour boat

The hidden *tour boat* is a fan homage to the little charter boat of the television sitcom
[*Gilligan's Island*](https://en.wikipedia.org/wiki/Gilligan%27s_Island) (1964–1967), and its scene to the show's
opening: a storm, a three-hour tour gone wrong, and the boat wrecked on an uncharted island. In the game the boat
and the island carry no names from the show.

:::{note}
The show and its theme song are copyrighted and are **not** part of Acqua Lenta, which claims no rights in either.
The game plays a clip at `public/easter/boat-minnow.mp3`; without the file, the scene is silent.
:::
