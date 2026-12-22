---
title: Dialog Integration
category: recipes
order: 1
---

## Overview

Dialogs in HoMM:OE are defined as separate JSON files in `DB/dialogs/dialogs/`. Each dialog has a unique ID and contains one or more slides (text + speaker info).

The `Dialog` action plays a dialog by its ID. The `RandomDialog` action plays one of several dialogs at random.

## Creating a dialog

Open a dialog under **Dialogs** in the sidebar, or use **Edit dialog** in a Dialog action. For a quick message or a talk with answers, use **New from template**. See [Dialogs and actions](guide:dialogs-and-actions).

Slide texts are localization tokens; edit them in the Localization dialog.

## Using the Dialog action

Add a `Dialog` action to any trigger and set the **Dialog key** to the dialog's SID. It fires when the trigger's conditions are met.

> **Note:** The dialog and its tokens reach the game with **Publish**.

## Object interaction dialogs

A common pattern is to show a dialog when the player interacts with a map object:

1. Add a trigger in a subquest
2. Add an `ObjectInteractionBefore` condition — set the entity SID to your map object
3. Add a `Dialog` action

The dialog fires before the default object interaction (treasure pickup, battle, etc.).

## Including dialogs in the map ZIP

The game reads dialogs from the map's ZIP, in `DB/dialogs/`. **Publish** writes them for you; do not place dialog files by hand.

> **Warning:** If you reference a dialog id that is not in the ZIP, the game skips it silently, with no error. Test dialog triggers in the game.
