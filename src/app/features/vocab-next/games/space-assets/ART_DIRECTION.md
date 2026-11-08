# TnEnglish arcade-space visual specification

## Evidence reviewed

- ZType gameplay/card screenshots: compact bottom ship, high negative space, small threats, minimal HUD.
  - https://zty.pe/media/ztype-card.png
  - https://www.mobygames.com/game/49957/z-type/screenshots/
- SEnglish Word Blast runtime capture at 1440×900: playfield approximately 896×784; ship approximately 100 px; four answer meteors approximately 113–127 px.
- Kenney Space Shooter Redux (CC0): player ships 99–112×75 px; large meteors 89–120×82–98 px; medium meteors 43–45 px.
  - https://opengameart.org/content/space-shooter-redux
- Falling Words references: large, readable targets; physical-keyboard-first; progressive target density.
  - https://learntype.app/typing-games/falling-words

## Layout scale

| Element            | Short laptop (≤760 px tall) | Large laptop / desktop |
| ------------------ | --------------------------: | ---------------------: |
| Arena height       |                  390–430 px |             560–620 px |
| Meteor with text   |                   88–104 px |             104–120 px |
| Player ship        |                    72–80 px |               88–96 px |
| Concurrent threats |          1 tutorial, then 2 |              maximum 3 |
| HUD                |                    40–48 px |               44–52 px |
| Command deck       |                   96–120 px |             100–128 px |

Target diameter should stay around 11–15% of arena width and below roughly 25% of arena height. Four 120 px targets require a playfield around 850–900 px wide; narrower laptop layouts should reduce target size or target count.

## Art direction

- Soft sci-fi vector, not pixel art.
- Faceted neutral slate meteors inspired by the readability of Kenney CC0 shapes; do not copy source paths or sprites.
- Three angular silhouettes; restrained craters and highlights.
- Brand color is an interaction accent (locked rim, projectile, success), not the rock's body color.
- Meaning text uses a dark translucent plaque above the texture.
- Ship uses a clear triangular silhouette with a neutral hull, brand panel lines and a cyan/brand core.
- Engine and muzzle effects remain restrained so labels and threats stay visually dominant.
- Reduced-motion removes pulsing, recoil and explosion motion while preserving state information.
