---
title: Custom game data
category: quests
order: 3
---

## Where they are {#where}

The sidebar has **Custom Heroes**, **Custom Objects**, **Custom Artifacts** and **Custom Buffs**. Use the add button of a group to make one, or click an entry to edit it. Load `Core.zip` (**Game Database**) first: the editors clone real game data.

## Clone or build {#clone}

Each editor can clone a real entry (every field starts from its values) under a new id. The id must be unique and also becomes the file name. A hero, artifact or buff can also be built from scratch with blank stats.

## Heroes {#heroes}

A custom hero has a faction, class type, start level, skills, spells, squad and **Starting artifacts**. Artifacts are given by a generated quest on the first turn. For a hero made by a spawn action, they are given right after the spawn.

## Game view of a hero {#hero-game-view}

The editor has two views, switched at the top right. **Form** shows every field in cards. **Game view** shows the game's own hero window: click the portrait, a unit, a skill, an artifact or a stat to change it, and the spell book button for start spells. The graphics come from the same extraction as **Game skin**; if they are missing, Game view offers to extract them. Fields the window has no place for (ID, text ids, cost, attack speed, biome) are in **Form**.

## Objects {#objects}

A custom object borrows the look of a real **Base object** and its size, pivot and interaction cells, so a hero can trigger it by standing on a green cell. Its **Native behavior** comes from the object it clones.

## Artifacts and buffs {#items}

A custom artifact has an icon, stats and bonuses, and can borrow another artifact's ground model. A custom buff is **Positive** or **Negative** and has a duration and a reapply rule. Other quests can refer to a buff by its id.

## Names and publishing {#publish}

Names and descriptions are written straight into the data, with no localization. Custom data goes into the map's zip with **Publish**. Not played in the game yet: check each one after publishing and send the `Player.log` lines if it fails.
