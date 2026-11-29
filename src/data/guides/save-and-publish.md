---
title: Save and publish
category: check
order: 2
---

## Save {#save}

Ctrl+S saves the .map. Quests are written into the .map; the scenario JSON next to it is the editor's own copy. **Save As** (Ctrl+Shift+S) makes a new file.

## Publish {#publish}

The game only gets your dialogs, texts and custom content through **Publish**. It embeds the quests in the .map, writes the scenario JSON and puts the ZIP into the game's StreamingAssets folder.

- Errors block publishing. Warnings do not.
- The Publish button shows a dot while you have unpublished changes.
- After you save, a reminder asks you to publish.

## Names must be unique {#names}

The game loads every ZIP next to its Core.zip, and a repeated dialog id or text token in one ZIP replaces the other. Start your own ids with the map name.

## After a game update {#updates}

A Steam update can remove ZIPs. Publish again to restore them.
