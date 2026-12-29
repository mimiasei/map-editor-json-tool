---
title: Map Grid basics
category: map
order: 1
---

## Browse and Paint {#modes}

- **Browse**: click a tile to see what is on it. Use the search box to find objects by SID or name.
- **Paint**: pick a tool to change the map (see [Paint tools](guide:paint-tools)).

Esc ends the active tool.

## Move around {#navigate}

- Wheel: zoom. Right mouse button drag: pan. Arrow keys: pan.
- Toolbar buttons: zoom in, zoom out, **Zoom to 100%**, **Fit to window**.

## Minimap {#minimap}

The small map shows where you are. Click or drag on it to jump there. Drag its title bar to move it, double-click the title to reset it. The gear sets opacity and shows roads and rivers. Hide it with its X; the map icon in the toolbar brings it back.

Numbers mark each player's start.

## Overlays {#overlays}

- **Toggle blocked-tile overlay**: red tiles cannot be walked on, green tiles are object entrances. Red wins where they overlap.
- **Player Areas fill**: colours the player areas (see [Zones and player areas](guide:zones-player-areas)).

## Select and copy {#select}

With **Select** the bar is in groups: **Shape** (**Rectangle**, **Lasso**), **Selection** (**Invert**, **Deselect**, **Clear**), **Clipboard** (**Copy**, **Paste**, **Turn**), **Library** and **On the area**. Click an object, Shift+click to add, or drag. Ctrl+C copies; the bar then shows what you paste: X flips, R turns, click places, **Cancel** or Esc stops. Delete removes the selection.

## What to copy {#layers}

The strip under the bar, **What to copy**, has a chip per layer: **Objects**, **Water & elevation**, **Terrain**, **Roads**, **Rivers**, **Zone paint**. **Everything** turns all on. All but **Objects** need a selection area and are dimmed without one. Paste writes only the copied layers, listed under **Will write**. Untested in the game. The arrow at its left folds it to one line that still lists what is copied.

## Selection area {#area}

A rectangle or lasso drag with **Select** also sets the selection area (marching ants). Every paint tool, bucket fills included, then changes only tiles inside it. Hold Shift to add to the area (the cursor shows an add icon), hold Alt to take away (a remove icon). Ctrl+D deselects, Ctrl+Shift+I inverts, Esc clears it. **Fuzzy edge**: along the border (1-5 tiles) object tools place only objects you can walk on. Untested in the game.

## Hero reach {#reach}

The **Hero reach** button shows where a level-1 hero with no movement skills can walk from each start. The slider sets the days. Tiles are tinted by player, lines mark each day, animated arrows lead to each visit point, drawn for the player who gets there first (an option shows everyone's); badges show type and day. **Movement numbers** (175 points a day, +40 % off native terrain, +80 % on sand) are from community sources: untested in the game, editable.

## Favorites {#favorites}

The **Favorites** button opens a panel of objects and categories (Mines, Hills, ...) in three columns. Right-click an object (map, object browser, Game Database) and choose **Add to favorites**; **Add category** adds a category. Click an entry to place it; a category places random objects that suit each tile's terrain. **Save** and **Load** keep lists as files. The Game Database and object browser mark favorites and can show only them. Several lists, switched in the dropdown. Untested in the game.

## Grid settings {#settings}

The gear next to the zoom buttons sets textures, quality, grid lines and numbers, shading and more. Hover a setting for a short description. The first tab, **Presets**, sets the drawing settings that cost the most frames in one go (**Low**, **Medium**, **High**, **Ultra**); pick **Low** for very large maps.

## Fill area {#fill}

With a selection area, **Fill area** fills it like Finish the map: it matches how full the ground around it is and continues forests, mountains, roads and rivers from the edge. One undo step. T repeats the last Select action (Fill area, Copy or Turn) on the current selection.

## Beautify {#beautify}

With a selection, **Beautify** (next to **Fill area**) improves the area by the random map generator's own rules. It adds no treasure, guards, lakes or new roads. One undo step; T repeats it. The **Beautify** tool in the toolbar does the same on whatever you paint with a brush, rectangle or bucket.

- Roads painted twice (bands, ladders, grids) become one line.
- Scenery, animals, river banks, reeds, bridges and trees at mines, and rocks and trees at the foot of mountains.
- Single-tile spikes, dry specks in lakes and buried pickups are fixed.
- **Smooth ground** also repaints bare ground: soft biome seams, small patches, beaches.

Untested in the game. On big maps it can take a minute.

## Scale encounters {#scale}

**Scale encounters** raises or lowers the strength of many guards at once, by a percentage. It works on the selected encounters, or on all of them. Pick a **Difficulty** to limit it; a preview shows the total value before and after.

## Library {#library}

**Library** keeps copies under a name: copy with **Select**, type a name under **Save current copy**, save. Search the list and paste one, also in another map. **Open** shows them as pictures at 100 % zoom, with filters (**Objects only**...), sorting, rename and **Paste on map**. **Export all** and **Import** share a file. Objects the loaded game data does not know are left out.

## Map settings {#map-settings}

**Map settings** in the tool row opens a dialog with the map's title, description and switches such as **Tournament rules**, **Hero hire ban**, **Disable week effect** and **Custom AI**. Hover a switch for what it does.

## Portal links {#portal-links}

**Portal links** in the Map Grid settings draws a line between the two portals of every pair: solid for two-way, dotted with arrows (from the active to the inactive portal) for one-way. The lines keep their thickness at any zoom.
