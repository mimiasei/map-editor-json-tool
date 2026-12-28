---
title: Import an H3 map
category: generate
order: 2
---

## Import {#import}

Load the game data first (**More** → **Game Data**). Then click **Import H3 Map…** and **Choose File & Import…**. The .h3m map opens as a new map.

## What converts {#converted}

- Terrain, decoration, towns, monsters, resources and portals.
- A win condition, where one can be made.
- Towns that belonged to no player stay neutral.
- Timed events become quests. An event for only some players is shown only to them (untested in the game).
- A last auto-fix pass moves objects that block entrances or paths.

## Ships and islands {#ships}

Olden Era has no boats, so each shipyard becomes a portal on its island, and every island gets a two-way portal pair to one hub island. A hero can then reach every island, as a ship did. Untested in the game.

## Mapping table {#mapping}

**More** → **H3 Object Mapping** shows which Olden Era object each H3 object becomes. Your edits are kept and used by the next import.

## Read the report {#report}

The import dialog lists what could not be fixed: portals without a partner, unreachable items, isolated players, objects outside the source map. **Save report…** and **Save detail (CSV)…** keep it.

## Afterwards {#after}

1. Click **Check map** and fix what it lists (see [Validate and fix](guide:validate-and-fix)).
2. Check guards and rewards: H3 strengths differ from Olden Era.
3. Play it in the game. A converted map is untested until played.
