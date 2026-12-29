---
title: Random map generator
category: generate
order: 1
---

## Open it {#open}

Open the arrow beside **New Map** and click **Generate Random Map** (Ctrl+Alt+R). Choose a **Map name**, **Size** and **Players**, then **Generate**.

## Classic or Advanced {#modes}

- **Classic**: the main choices only, such as **Richness**, **Complexity**, **Difficulty** and **Water**.
- **Advanced**: three pages of detailed settings: **Map setup**, **Terrain & biomes** and **World & routes**.

## Describe the map {#describe}

Click **Describe the map with AI…** to open a full-size window with two screens. **Brief** holds your description; the cards under **What to include** add an example sentence to it. Describe the map in your own words, as long as you like: places, who starts where, the goal, and what the map should have more or less of (trees, mountains, creature banks). Then click **Plan the zones**. The text service (the key from the Story Builder, Gemini or Groq) answers with a plan: zones, biomes, danger and how they connect. On **Review**, the plan is a schematic beside a list of zones; expand a zone to rename it or change its settings, then **Use this plan**: it becomes the game template and sets the map size. The description leaves the app; free tiers have limits. Untested in the game.

## Names and goal quest {#plan-story}

Each zone's first town gets the zone's name. With **Also add an intro and a quest to take the goal town** ticked, the map also gets an intro dialog and a quest that ends the map when you take the goal town. Texts are English; the text service writes them when it is set up. A start zone's hero gets the name in its **Hero name** box (a copy of the game's hero under a new name). Untested in the game.

## How the map is won {#goal-kinds}

The plan's goal kind comes from your wording and can be changed under the zone list: take the goal town (conquer, capture), defeat the goal zone's guards (slay a monster or boss), or defeat the enemy hero (the goal zone is then the enemy's start zone). Each becomes a quest that ends the map; the hero goal watches that hero and fires when the hero is removed, even by retreat or surrender. Untested in the game.

## A boss alone in a walled zone {#lone-boss}

Name a character to defeat and a place for it that is not a city (a wasteland, a lair, a ruin), and say it has no city. The map then walls that zone in and leads a one-way portal into it; the boss cannot leave.

- Say it plainly: "she has no city", "her lair is sealed off". Name her faction; with a picture, say where she stands.
- If the boss rules a city ("Vespira rules Suncinder"), she is that city's hero instead: no wall, no portal.
- If the plan took the city route, use **Change the plan**: "make Vespira a lone boss with no city".
- The boss belongs to the player of her faction. Untested in the game.

## Quests and acts {#story-acts}

If your description says what the quests should be, or divides the play into acts, the plan carries a story: ordered steps (visit sites, take a town, defeat guards, a reward, a choice) tied to the zones you named. Each step starts when the one before is done. Without such wording you get the plain goal quest. Untested in the game.

## Change the plan {#refine}

On **Review**, under the schematic, **Change the plan** takes a wish such as "make Mordor harder" or "add a third player". The service gets your description, the plan as it stands (with your edits) and the wish, and returns the whole plan again; the panel lists what changed. **Undo the last change** brings the previous plan back. Each zone expands to show its biomes (click to change, 1 to 3), size and danger.

## What a description can set {#describe-sets}

| Part | What you can ask for |
| --- | --- |
| Map | Size S to XL; 4 to 12 zones, each with a name, a role (start, neutral, treasure, goal), 1 to 3 biomes, a size and a danger from 1 to 5; links between zones: road, guarded or portal |
| Players | 1 to 8 start zones, each with a named hero and, if you name one, a faction (Temple, Necropolis, Dungeon, Grove, Hive or Schism); "6 cities" means 6 players unless you say some are neutral; extra named heroes (a lackey) beside a start zone's city |
| Items | A custom item a hero carries from the first turn (weapon, off-hand, helmet, armor, cloak, boots, ring or belt), such as a light saber made from a sword. It copies a real item of that kind, so its strength is that item's; only the name and text are new. Untested in the game |
| Difficulty | Each zone's danger (1 to 5) sets how hard its guards and its entrances are; a guarded link is harder still. The enemy hero's start zone is a stronghold: it takes a danger too and gets a ring of strong guards around its city. Zones hold half as much treasure and as many sites per tile again as the game's own large template. Ask for lots of treasure or a map packed with things to find for about twice that, or for a sparse map for about half. Untested in the game |
| Map name | The name the description gives the world or land, or one the service makes up. It becomes the project’s name and the prefix of the texts, quests and heroes made for it; change it in the name box |
| Weekly monsters | Monsters that appear on the map at the start of every week: how many, which tiers (1 to 7) and, optionally, one faction. A hidden quest spawns them on free land for 12 weeks; untested in the game |
| Goal | Take a town, defeat the guards of a zone, or defeat the enemy hero. A boss with no city (it stands in a wasteland or a lair) is alone in a walled-in zone that a one-way portal leads into; untested in the game |
| Scenery and sites | Trees, mountains, rocks, scenery overall, treasure, sites and guards as none, few, normal or many; whole site families left out (creature banks, dwellings, shrines and more) |
| Story | Quests and acts: up to 10 steps (intro, visit sites, take a town, defeat guards, resources, a timer, a reward, a choice, a finale), each tied to a zone |

## What it cannot set {#describe-limits}

- Where a zone lies on the map (west, middle, coast), borders, rivers, or one named mountain range. These are listed under **Not applied (no setting for it)** in the plan.
- A named object or unit, or an item for a hero. A hero gets only a name; its faction is random.
- Texts are always written in English first. **Also write the texts in:** adds one more game language, translated from the English (any language the game has, Polish, Russian or Chinese for example). It needs the text service.
- Treasure and guards change little under a game template. Everything here is untested in the game.

## Model level {#model-level}

In **Text writer** settings, **Model level** picks the Gemini model. **Light** is the cheapest and free keys cover it. **Standard** is the newest Flash model and **Advanced** the newest Pro model: they follow long descriptions better but cost more quota. A level your key cannot use falls back to the one below.

## The service's answer {#describe-log}

To see how the service read your description, open the app log (`%LOCALAPPDATA%\com.oe.map-editor\logs`). Each plan writes your description, the raw reply and the plan the app kept. The key is never logged.

## Game template {#template}

**Use a game template…** builds the map from one of the game's own templates. The template then sets players, heroes, richness, objects and water, and those controls turn grey.

## Seed {#seed}

The same **Seed** gives the same map. **Reroll seed** picks a new one. You can type an exact seed on the **Map setup** page of **Advanced**.

## Preview {#preview}

**Live preview** (on the **Map preview** card, on every page) shows the terrain before the objects and updates as you change the terrain settings. **Terrain only** stops after the terrain.

## Result {#result}

**Open map** loads the map in the Map Grid. **Regenerate** rolls again with the same settings. **Save Template…** and **Load Template…** keep your settings.

Check the result with **Check map** (the **Validate** and **Fairness** tabs).

## Add to an existing map {#generate-on-map}

**Generate on map** adds generated decorations and interactables to the map you have open.

## Bans {#bans}

**Banned factions** get no start town and no neutral town; a start on such land gets a random allowed faction. **Banned spells** and **Banned artifacts** open a list with tabs, filters and search; tick what the map must not contain.
