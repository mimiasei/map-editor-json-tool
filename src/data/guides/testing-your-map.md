---
title: Testing Your Map
category: troubleshooting
order: 1
---

## Quests are not visible in the HoMM:OE map editor

Quest logic, counters and triggers are stored in the .map, but the game's own map editor shows only the visual layer (terrain, objects, heroes). The game reads the quests at runtime.

> **Warning:** To see your quests work, play the map in the game. Do not expect them in the game's map editor.

## The test workflow

1. Make your changes in this editor
2. Save (Ctrl+S), then click **Publish**
3. Start the game and load the map
4. Test the scenario, then iterate
5. If something does not run, send the lines from `Player.log`

## Where the quests are stored

Save and **Publish** write the quests into the .map itself. The .json next to it is the editor's own copy; the game does not read it. Do not unpack or edit the map by hand. The first save keeps a .bak copy of the original.

## Use validation first

Before testing in-game, click **Check map** in the toolbar. The validator catches:

- Missing localization tokens
- Counter references that don't match declared counters
- Quest/subquest SID references that don't exist
- Empty required parameters

Fix all errors before testing. Warnings are informational — the game may still run correctly.

## Quick iteration tips

- Use `CounterSet` to fast-forward quest state in a test trigger (e.g. set `quest_stage` to 5 on Turn 1 to test late-game logic)
- Use `SpawnHero` to place a specific hero for testing conditions that require a hero to exist
- Use `RevealFogOfWar` at map start with a large radius to see everything during testing
