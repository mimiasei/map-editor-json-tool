Desktop release for macOS (Apple Silicon), Windows, and Linux.

### What's new since 0.9.14

- **H3 import, timed events**: a timed event reaches only the players its player mask names, instead of every player. Unowned H3 towns (random towns) get no owner instead of defaulting to Player 1. The day-1 message dialog's first slide is now called `start`, so the game no longer shows a blank dialog.
- **H3 import, auto-fix**: the fixer runs once more as the last pass of an import, deletes a cave rock that stands on an object's entrance, and clears the chain of objects between a player start and the rest of the map when it is walled off from every other player.
- **Validation**: a **Scale all guards** button in the guard section of the validator.
- **Publish**: the notice after Save to publish the map is a centred modal instead of a corner toast, slightly wider, with its title on one line.

Not played in the game: the H3 import and auto-fix changes were checked by importing real H3 maps in scripts, not by playing the results.

See [CHANGELOG](https://github.com/mimiasei/map-editor-json-tool/compare/v0.9.14...v0.9.16) for what changed.
