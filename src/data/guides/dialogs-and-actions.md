---
title: Dialogs and actions
category: quests
order: 2
---

## Message and Conversation {#templates}

**New from template** has two quick templates. **Message** shows a text at a month, week and day you choose, with an optional speaker portrait. **Conversation** is a talk where the player picks answers and replies can nest. Each makes the quest, trigger, dialog and texts in one go.

## The dialog editor {#editor}

Open a dialog under **Dialogs** in the sidebar. The slide outline lists the slides; **Add Slide** adds one. Each slide has its text, speaker, **Leads to** (the next slide or **End dialog**) and a live **Preview**. Slide text is stored as localization tokens (see [Text and translations](guide:dialogs-and-actions#text)).

## Add an action {#actions}

**Add Action** opens **Choose an action**. Search by what you want to do ("fight", "give gold"), or pick from **Most used** and the categories. The detail pane explains the selected action.

## Workflow templates {#workflow}

**Workflow template…** next to **Add Action** inserts a ready-made set of actions, such as **Squad ambush: attack after the line**. Pick a template, fill in the fields (the red line says which are missing) and press **Add actions**. A template only adds actions; it never asks for dialog text.

## After the line {#after-line}

Actions in a slide run when the slide opens, so an attack starts before the player has read the line. To act after the line is closed, give the line a `next` slide with no text, tick `invokeOnlyActions` and put the actions there. Workflow templates do this for you. Played in the game: an attack, `GiveRes` and `OpenUI` fired from such a slide. `closeMapActions` on the last text slide never ran.

## Open UI {#open-ui}

`OpenUI` takes one of five values from the official guide: `LevelUp`, `HeroUI`, `HeroWithHero`, `MagicBook`, `MagicBookBattle`. `HeroUI` opened the hero screen in the game. An unknown value does nothing, with no error in `Player.log`. There is no reward screen; use a dialog and `GiveRes`.

## Squads with an exact count {#units}

In a spawn action, **Size of the squad** can be **Units** (an exact number of creatures) or **Strength value**. **Units** saves a small squad template in the map's zip, so publish after changing it. The strength value is optional and defaults to the chosen squad's own value.

## Text and translations {#text}

Dialog texts live in the Localization dialog, one language at a time. Text written into the map stays English; only the editor's own interface is translated. Give dialogs and tokens a name that starts with the map's name, so two maps never overwrite each other's.
