---
title: Map from image
category: generate
order: 3
---

## Start {#start}

Click **AI Map Setup** (desktop app, map view) and **Upload image**, then **Choose picture…**. Any picture of a world works: a painted map, a screenshot, an atlas. It is only read on this computer, unless you choose to send it with a description (see Describe the map).

## Pick the sea {#sea}

Click the sea in the picture. The **Tile result** card on the right shows the land and water the map will get.

- **The sea**: the next click replaces the sea colour.
- **More sea**: adds a colour, for a sea with a very different shallow band.
- **Land**: marks a colour as land, for a picture whose land is blue-ish.

Move the tolerance slider until the coast looks right.

## Create the map {#create}

Set the name, the size and the ground of the land, then click **Create**. The new map has land and water only. The picture stays behind it; its opacity is in the Map Grid settings. Paint biomes, lakes and cities with the Map Grid tools. Untested in the game.

## Paint and finish {#finish}

Paint biomes, lakes, rivers, roads, cities (a player city per player, **Random city** objects for neutral ones) and forest and mountain areas with **Regions**. Then open **Generate on map** and choose **Set up from my map** under **Start from** and click **Finish the map**. It derives the zones from the cities and landmasses, joins landmasses the sea cuts off with portals, gives every player city a hero and fills the marked areas. Untested in the game.

## Fill shapes {#fills}

**Fill a shape** gives a shape the meaning you pick under **Paint as**: a ground type, **Sea or lake**, **Forest**, **Mountains** or a city. The white outline shows what a click will fill. Colours within the tolerance count, and gaps in an outline up to the gap setting are closed, so a broken coast line does not let the fill leak.

- **Paint from blank** gives an empty sea to paint on, so no picture is needed: make land with **Brush**, **Rectangle**, **Ellipse** and **Fill a shape**, then place cities.
- **Brush** paints where a shape has no outline; **City** places a player's or a neutral city.
- **Undo** steps back (20 steps); **Clear all fills** empties the layer.
- **Fill automatically** guesses ground types, forests, mountains and cities from the picture’s colours (exactly, when it uses the legend’s colours); edit the result, or **Undo**. The mouse wheel zooms the picture.
- **Create** then reads the fills: ground types, lakes and cities, with zones and portals between landmasses. Forest and mountain fills become Regions hints. Untested in the game.

## Describe first, then shape {#plan-here}

**Describe it** is the first step: write what the map is about (kingdoms, lakes, dangers) and tick what to include, or **Skip** it. **Continue to shape** leads to painting. The **Description** row under the map settings shows the state and **Write one** / **Edit** / **Review plan** reopen it. **Create map** plans a description that has no plan yet, and asks before making a map from the picture alone (**Write a description** or **Create without a plan**).

When the plan names kingdoms and the painting has no player cities for them, Create adds them, on land near where the plan puts each zone. Your painting is not changed. A finished map opens a "Map ready" panel with what was added: **Open in Map Grid** to edit, or **Adjust layers** for the Generate on map settings. Untested in the game.

## Create plan, then map {#create-plan}

When the description has no plan yet, the button reads **Create plan**: it plans first and opens the plan for review, then **Create map** builds the map.

## Describe the map {#describe}

In **Generate on this map**, the **Describe the map (optional)** box works as for a random map, and with a picture behind the map **Also send the picture behind the map, so the plan follows it** lets Gemini read it too. The plan then gives each zone a position on the picture, which is matched to the map's regions. **Use this plan on the map** keeps it until you click **Finish the map**: guards scale with each zone's danger, towns and heroes get their names, and the goal, the enemy stronghold, extra heroes, items and the story are added; the amounts (treasure, sites, guards) follow the plan too. The land, water and biomes always come from the picture itself. Only Gemini reads pictures; the picture is shrunk to 1024 px and not kept. Untested in the game.

## Paint onto an open map {#open-map}

With a map open, **Paint onto open map** (next to the create button) paints this picture onto it. Set the map size to the open map's first. Biomes come from the fills. City fills add cities (player cities take the next free slots, not the painted numbers; neutral ones become random cities). Forest fills get trees and mountain fills mountains, matched to the ground with up to 10% from other biomes. One undo step. Untested in the game.

## Limits {#limits}

Only land and water are read from the picture. A picture over 16 megapixels is refused. Desktop app only.
