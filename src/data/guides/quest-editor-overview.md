---
title: Quest editor overview
category: quests
order: 1
---

## The Quests view {#view}

Click **Quests** (or press Q). The sidebar lists your quests, subquests, triggers, counters and interruptions. The editor shows the one you select. **Toggle sidebar**, **Toggle editor** and **Toggle JSON preview** show or hide the panels.

## Start from something {#start}

**Add from template** opens a small gallery:

- **Template**: a ready quest pattern.
- **Script Templates**: scripting for classic H3 objects Olden Era lacks.
- **Story**: a ready-made or custom story with quests, dialogs and choices.
- **New from template**: a **Message** or a **Conversation**, made in one go (see [Dialogs and actions](guide:dialogs-and-actions)).

## Win conditions {#win}

A one-player map cannot be won with the built-in win conditions (tested in the game). Only a quest that ends in **Player Victory** works. **Script Templates** has a **Win conditions** section that makes one for you:

- **Win: hold a city**: hold a chosen city for N days; losing it resets the count.
- **Win: capture objects**, **Win: visit an object**, **Win: defeat squads**, **Win: defeat all squads on map**, **Win: survive a number of days**, **Win: gather resources**.

Only hold a city is tested in the game. Saving a map with no way to win opens **Check map**.

## Check and publish {#check}

**Check map** checks your quests. **Quest overview** shows how they connect, as an **Event Timeline** and a **Quest Flow Diagram** on two tabs. **Publish** puts everything into the game (see [Save and publish](guide:save-and-publish)).

## Quest guides {#guides}

1. [How quests work](guide:how-quests-work)
2. [Your first quest](guide:first-quest)
3. [Triggers and conditions](guide:triggers-and-conditions)
4. [Counters](guide:counters-and-tracking)
5. [Interruptions](guide:interruptions)
6. [Interaction triggers and zones](guide:interaction-triggers-and-zones)
7. [Dialogs](guide:dialog-integration)
8. [Timed events](guide:timed-event)
9. [Story Builder](guide:story-builder)
10. [Testing your map](guide:testing-your-map)
11. [Gotchas](guide:gotchas-and-workarounds)

## Dialogs and custom data {#more}

- [Dialogs and actions](guide:dialogs-and-actions)
- [Custom game data](guide:custom-game-data)

## Statistics {#stats}

**Check map** → **Statistics** opens **Map Statistics**: counts of quests, triggers, actions, conditions, counters and interruptions, a complexity score per quest (subquests ×0.5 + triggers + actions + conditions ×0.5) and facts about the map. Click a quest to jump to it.
