# Nixchan

Walk through [Jihoo’s 3D studio](https://jihoo12.github.io/nixchan/) with Nixchan, a child of snow
(*nix* is Latin for snow). Step through the sky gate to [Nixchan’s Island](https://jihoo12.github.io/nixchan/island/)
for gardening, fishing, crafting and a quiet spot by the fire. Built with TypeScript, three.js and Astro.

She started out as a little NixOS personification on [jihoo's site](https://jihoo12.github.io/)
([jihoo12/jihoo12.github.io](https://github.com/jihoo12/jihoo12.github.io)), and grew into a
character of her own; this repository was split out of that one, history and all.

## Exploring the site

The site is published under `/nixchan/`. Use `to('/island/')` from `src/lib/base.ts` for its own links.
The parent site shares the same origin and browser storage.

| Destination | Address |
| --- | --- |
| 3D studio | [English](https://jihoo12.github.io/nixchan/) · [한국어](https://jihoo12.github.io/nixchan/ko/) |
| Nixchan’s Island | [Play](https://jihoo12.github.io/nixchan/island/) · [한국어](https://jihoo12.github.io/nixchan/island/?lang=ko) |

Scroll or pick a stop on the bottom bar to visit the studio, projects, notes, comics and sky gate.
**Free walk** on desktop lets you move with **WASD**, drag to look around, run with **Shift** and
sit down or get up with **E**. Press **Esc** to return to the path. The Island button works from
every stop. At the end, click the little lighthouse island to play or choose **Start with the story**.
The gate shows the number of places already discovered in this browser.

`src/components/Studio.astro` supplies both languages and useful links even without a 3D renderer.
`src/lib/experimental/studio.ts` loads the 3D scene and, on Pages, recent work from the parent
site's `/home-scene.json`. The local server uses built-in recommendations. The lighthouse model
in `miniature.ts` uses the same tree geometry as the Island. All the other models are checked in,
so developing and building the site works without Blender.

The cottage (`/home/`) and the grey place (`/monochrome/`) are rooms in the Island. The sitemap
lists only the two studio languages and the Island. Previous `/experimental/` bookmarks reach the
studio. The old profile links reach the sky gate in their original language. Gallery, skills and
standalone game bookmarks go to the Island. The games and their credits remain in `src/games/`,
and the former trailer and poster are in `archive/gallery/`. The Island and its rooms still use
Nixkit for movement, input, rendering, menus and saves.

## Development

Tools come from the Nix flake (`nix develop`), which provides Node.js:

```sh
nix develop
npm ci
astro dev --background   # open http://localhost:4321/nixchan/
astro dev status
astro dev logs
astro dev stop
npm run check            # types (astro check)
npm run check:games
npm test                 # Nixkit's unit tests (tools/test-nixkit-*.mjs)
npm run build
node --test tools/test-island-site.mjs  # verify the generated Pages routes
```

Check the 3D pages in Chrome on a real GPU. For agent-assisted visual checks use Claude in Chrome,
as described in [AGENTS.md](AGENTS.md). The Node tests exercise geometry, framing, travel and built
links without drawing the scene.

## Nixchan's Island

The first visit shows a short movement hint on the beach. Press **H** or tap **?** for the full guide.

Explore to fill in the map, grow a garden, visit Pebble the otter at the market and mine ore for
the Old Forge. The Windspout carries Nixchan’s glider to Cloudrest, a group of islands in the sky
with a ring temple, a lake with fish of its own, a spire and crystals that regrow. A heightfield
tells Nixchan how high the ground is, with her own height deciding which surface is under her.

On the homestead, the cottage porch faces the garden across a flat yard, with the Old Forge
in a side yard. Follow the footpath past the garden to visit Pebble's market on the village green.
The garden uses the original crop, sprinkler and inventory saves. Press **B** or tap **Build** to
choose any construction piece. The chooser folds away, leaving that piece selected. Use **E** or
the action button to place it repeatedly, and **Q** or **Take back** to recover it. **B** only opens
or hides the chooser; **Esc** or **Done** ends placement. Aim every piece with the mouse; on touch,
face the target instead. Sprinklers and drills snap to a nearby pointed garden slot or ore vein. The forge can make portable ore hoppers for two iron ingots each; all
hoppers share the forge's ore stock. The old freestanding receiver is gone. Already mined ore is
safe in the shared stock; place a new hopper at the end of an older conveyor to reconnect it.

At Lighthouse Point, walk up behind the brass telescope and use the normal interaction button
(**E** on desktop). Pan with the arrow keys or drag, zoom with **+**/**−** or the wheel, and step back
to return to the previous camera. The view shows the live island, no separate scene or save.

The page is `src/pages/island/index.astro` (HTML/CSS for the menus and prompts), and the game is in `src/lib/island/`:

| Module | What it does |
| --- | --- |
| `game.ts` | Puts the island together and runs the frame |
| `terrain.ts`, `features.ts` | Heightfield, pier, and what stands on the ground (`groundAt`) |
| `places.ts`, `layout.ts`, `scatter.ts` | Place IDs and translated names, landmark positions, rocks, trees and flowers |
| `sky.ts`, `water.ts`, `theme.ts` | Light, sky, sea, and day/night (parts register with `theme.on`) |
| `landmarks.ts` | Lighthouse, campfire, standing stones, chest, buoy |
| `skyisle.ts` | Cloudrest, the islands in the sky, and the Windspouts that lift her up to them |
| `look.ts` | The little geometries trees and rocks are made of (the toon shading is Nixkit's) |
| `explore.ts`, `menu.ts` | Places found, the maps, the menu |
| `fishing.ts`, `farm.ts`, `npc.ts`, `inventory.ts` | Things to do, and her bag |
| `house.ts` | Her cottage: the porch, the wardrobe and mirror, and the front door into `/nixchan/home/` |
| `talk.ts` | The conversation box and speech bubble everyone she talks to shares |
| `owl.ts` | Somebody who lives somewhere hard to find (spoilers inside) |
| `tortoise.ts`, `fourthwall.ts` | Parmen on the Lonely Islet and the secret way through the screen back to the 3D studio |
| `forge.ts` | The smithy: ore veins, smelting (iron, and ashen ore from the grey place), and the upgrades made at the anvil |
| `machines.ts` | Sprinklers and Sprocket the clockwork helper, looking after the garden |
| `rift.ts` | The grey rift at the standing stones, through to `/nixchan/monochrome/` |
| `lantern.ts` | The Grey Lantern at her shoulder, made at the forge |
| `blocks.ts` | Stone blocks, made at the forge, that she builds with on a one-metre grid |
| `power.ts` | Windmills, the drills they power on the ore veins, and belts that carry ore (and power) to the hopper by the forge: power is only ever on or off, what's on a belt is worked out from when it set off, and a belt with power carries her too |
| `lang.ts` | Which language the island speaks (the site's; `?lang=ko` to try one), and the names to keep the same in both |
| `save.ts` | Every localStorage key the island uses |

Nixchan herself, how she moves, the follow camera, the keys and touch controls, and what E does
(`interact.ts`: sources register offers) are Nixkit's (`src/lib/nixkit/`), shared with the games.
So are the workings of `talk.ts`, `inventory.ts`, `menu.ts`, `save.ts`, `theme.ts` and `lang.ts`:
the island's files say only what's the island's own (its save keys, its palettes, its kinds of
thing, where its page keeps the box and the bag). Keys go through Nixkit's key router in layers
(the fourth wall, then a conversation, the menu, a shop, the wardrobe), and the camera's framing
through its focus. It draws with three's WebGPURenderer, as the games do (WebGPU, or WebGL 2
without it; `?webgl` on the URL forces that), so its own shaders are TSL: the sky, the sea, Cloudrest's
waterfalls and wind, the rift (`monochrome/rift-nodes.ts`), the mirror (three's reflector node) and
the ink lines round Pebble, Hollis, Parmen, the fish and the garden. And its frame is Nixkit's
engine's: `game.ts` makes an engine, puts Nixchan in it with `createNixchan` on the island's terrain,
and adds each part of the island to it as a system, in the engine's order.

On smaller touch screens the studio, the Island and its rooms draw their 3D canvases at up to
1.25× device scale without multisample antialiasing. HTML controls stay at full resolution. Use `?quality=high` for the desktop draw settings, or
`?quality=low` to use the lighter settings on any device. These options can be combined
with `?webgl` via `&` and follow the visitor between scenes.

To add something she can do, register it with `interactions.add(() => ({ label, go }))`. To add a landmark, add a function to `landmarks.ts`.

The fish, garden, otter, sky ruin, forge and power models (and the grey place's walls and pieces, `tools/monochrome/`) are made in Blender by the scripts in `tools/` (`nix develop .#blender -c blender -b -P tools/<name>/build.py -- <out.glb>`).

## Monochrome

The grey place through the rift. The rift opens between the island's standing stones at night, once Nixchan has opened the chest at the top of Cloudrest. Through it, everything is grey but her, and the place doesn't fit together the way a map would: a hall that runs on for ever, a wood that goes round, three cells round an obelisk where there ought to be four, a house bigger inside than out, and a tower it takes two laps to get round. Three colour shards are hidden in it; each one brings a little colour back, and they colour the rift and the altar crystal on the island once they're home. She can leave snowflakes on the floor (Q) to know a place again. Dark rocks here and there grow ashen ore, which she chips off and carries home: at the island's forge it smelts into ashen ingots, for a Rift Compass (whose needle then knows the way back to the Threshold from anywhere), a Grey Lantern, and, once all three shards are found, the Prism Glider.

There's no map underneath it. The world is a graph of square cells, each side either walled or joined to a side of some other cell, turned any way. Each frame asks "which cell is she in, and where in it?": the cells round hers are laid out flat round her as far as the fog (where two ways round reach the same spot, the shorter wins), and when she steps over a side, the cell she steps into becomes the middle and everything shifts back by a cell.

The page is `src/pages/monochrome/index.astro`, and the code is in `src/lib/monochrome/`:

| Module | What it does |
| --- | --- |
| `world.ts` | The cells and how they're joined, and `place`, which lays them out round her |
| `blocks.ts` | What each cell looks like (merged from the Blender pieces) and what in it is solid |
| `game.ts` | Stepping her from cell to cell, the camera, the shards, ashen ore, snowflakes and the compass |
| `moves.ts` | How she moves here, as Nixkit's player is told it: the walls, boxes and columns round her push her out as they always have (`tools/test-nixkit-grey-feel.mjs` keeps it feeling the same) |
| `rift.ts` | The rift, shared with the island: its shader (TSL) and its uniforms |

## Deployment

GitHub Actions builds and publishes the site at [jihoo12.github.io/nixchan](https://jihoo12.github.io/nixchan/). The base path is set in `astro.config.mjs`.

## Artwork

All the artwork is Nixchan and her world, drawn and modelled by jihoo:

- **Illustrations** — `src/assets/nixchan/*.png`, optimized at build time by `astro:assets`. (The rest of her illustrations are on jihoo's site.)
- **Live Nixchan** — `src/assets/nixchan/live/`, body, eyes and legs for the studio’s 2D character option.
- **3D Nixchan** — `src/assets/nixchan/nixchan-3d.glb`, built by `tools/nixchan-3d/build.py`.
- **Island, house, path and grey place models** — `src/assets/island/`, `src/assets/home/`, `src/assets/experimental/`, `src/assets/monochrome/`, built by the Blender scripts in `tools/`.

## License

- **Code** (including the Blender scripts in `tools/`) — [Apache License 2.0](LICENSE).
- **Artwork** (`src/assets/nixchan/`, `src/assets/island/`, `src/assets/home/`, `src/assets/experimental/`, `src/assets/monochrome/`) — [CC BY 4.0](LICENSE-ARTWORK). Use and adapt it freely, with credit: "Nixchan by jihoo, CC BY 4.0".
