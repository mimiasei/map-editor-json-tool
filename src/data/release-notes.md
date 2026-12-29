Desktop release for macOS (Apple Silicon), Windows, and Linux.

### New in 0.9.26

- **Fewer, merged windows**: **Check map** (Validate, Fairness and Statistics are tabs), **Quest overview** (Event Timeline and Quest Flow Diagram), **Game artwork** (thumbnails, object images and the game skin) and one **Settings** window (language, Theme editor, Keyboard shortcuts and the text writer key as tabs). **New map** is one split button: its arrow lists **Generate Random Map**, **AI Map Setup** and **Import H3 Map…**. **Add from template** opens one small gallery. The Image map tool is gone from the More menu.
- **Create New Map** dialog is redesigned: size presets, a live preview of the shape, and a random default name (the dice button re-rolls it).
- **Paint onto open map** (AI Map Setup): applies the picture to the map that is open. Land and water, cities (player cities take the next free player slots, neutral ones become random cities), trees in forest areas and mountains in mountain areas, matched to the ground with up to 10% from other biomes.
- **Map Grid settings**: each tab's sections are sub-tabs, and a **Presets** tab (Low, Medium, High, Ultra) sets the drawing options in one click. Rotation numbers and object count are off by default. The Handle icon switch moved from the VFX toaster to Effects.
- **Select bar**: tidier and narrower. The count sits under the Select chip, **Clear** is short, and shortcut hints, then labels, drop out as the window narrows. The result note ("Pasted 25…") sits beside the folded **What to copy** and has a close button. No **Scale encounters** button while Select is on.
- **Library**: the save box only shows with a selection, a click on a saved row pastes it, and Delete is a separate, larger button. The preview is centred on the objects.
- **Beautify** no longer turns an island into water (an island with only scenery looked like a speck in a lake).
- **Import H3 Map**: the **Don't show this again** box shows what is saved and clears it when unticked.
- **Clean-up**: unused code and duplicate dialogs removed (Spell and Artifact bans share their parts).

Not played in the game: **Paint onto open map** changes the map's data. The merged windows, the new dialog and the Presets were checked with static checks only, and not clicked through in the app. New texts in French, German, Norwegian, Polish, Ukrainian and Russian need native review.

### What's new since 0.9.22

- **Message and Conversation templates** (New from Template): a **Message** shows a text dialog at a month, week and day you choose (or every turn), with an optional speaker portrait. A **Conversation** is a talk where the player picks answers, with replies that can nest. Each makes the quest, trigger, dialog and texts in one go, with a live preview. After a Conversation, the dialog editor opens on the closing line so you can give it an action.
- **Dialog editor**: new look with a slide outline, inline text, sections and a live preview.
- **Action picker**: adding an action opens a dialog with search (everyday words work, so "give gold" finds **Give Resources**), most used, categories and a detail pane. It replaces the dropdown.
- **Workflow templates** (**Workflow template…** next to **Add Action**): a ready-made set of actions for the dialog, quest or interruption you are in. **Squad ambush** spawns a squad and starts the attack after the player closes the line (it adds a text-less end slide for that). Others reveal a guard and pan the camera. The form says which required fields are missing.
- **Spawned squads**: new **Units** mode gives an exact creature count (it writes a squad template into the map's zip). The strength value is optional and defaults to the chosen squad's value. The Entity SID is a plain name field with a tooltip.
- **Dialog map actions** are cleaned on export like quest actions. A blank **Spawn Squad** value crashed the game with a FormatException.
- **Saving under a new file name** gives the map a new hash. Two files with one hash made the game load the other copy, so picking one map jumped back to the earlier one.
- **Stories**: beats can wait for other beats and run in parallel, dialog-only beats fire when unlocked, and the Story Builder warns when a slot pick cannot do what its step needs.
- **Names and SIDs**: object names, SID renames and hero edits apply to the open map without saving first. **Publish** and update save the map first.
- **AI Map Setup**: **Create plan** plans a description and shows it for review before **Create map**. A **Map ready** panel lists what the plan created. Kingdoms in the description get their cities when the picture has none.
- **Random map generator**: water weed and reeds along shores, water mountains, banning factions (no start town or neutral town for a banned faction), classic defaults that follow Beltway and Tale of Two Lands, and 4-player maps can get Hive and Dungeon zones.
- **Select tool in the Map Grid**: **Fill area** finishes the selection in one click (forests, mountains, lakes, roads, rivers and bridges that fit the surroundings). **T** repeats the last Select action. Copy also copies the area's water and elevation, and the Select tool shows as a chip with an exit.
- **Map Grid**: roads and rivers add a bridge where they cross, and **Portal links** setting draws a line between the two portals of every pair. **Always show objects** replaces Fast zoom. Flip leaves turned objects unmirrored so shadows point the right way.
- **Start screen**: new hero pictures, a tagline that says it is a 2D map editor and generator with quests and stories.

- **Manual**: links between guides work again (they did nothing before) and open the article at the top, or at the section they point to. New articles **Dialogs and actions** and **Custom game data**, new sections for Fill area, Library, Map settings, map identity, generator bans, Portal links, Create plan and H3 ships, and the quest guides now describe **Publish** and the current dialog editor.

Played in the game: an attack, **Give Resources** and **Open UI** (`HeroUI`) from a text-less end slide after a line. Not played in the game: the templates, workflow templates, **Units** mode, the new hash on save (the map **elsombrero** was given a new hash by hand and is not yet tested), the stories changes and the generator and Map Grid changes, and the manual links were checked in code but not clicked through in the app. They were checked with static checks and generated maps. New texts in French, German, Norwegian, Polish, Ukrainian and Russian need native review.

See [CHANGELOG](https://github.com/mimiasei/map-editor-json-tool/compare/v0.9.22...v0.9.26) for what changed.
