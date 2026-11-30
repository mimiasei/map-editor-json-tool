Desktop release for macOS (Apple Silicon), Windows, and Linux.

### What's new since 0.9.18

- **Map size**: the size dropdown is now two, **Width** and **Height**, in the random map generator and in New Map. Widths go from 32 to 512 in steps of 16. The height is the same as the width or half of it, and stays greyed out until a width is chosen. A saved size that no longer fits is moved to the nearest one.
- **Random map generator on big maps**: a 512×512 map with 4 players no longer freezes at "Laying out zones and terrain". Laying out the zones, the river routing and the organic terrain blending are much faster. Zone layouts and rivers are the same as before. Organic terrain blending on 256×256 and larger maps now gives slightly different border tiles for the same seed. Generating a 512×512 map still takes a while.
- **Generation time**: the end report of the random map generator and of Generate on map now shows **Time taken**, the total and the time spent in each stage (also written to the log).

Not played in the game: the map-size and speed changes were checked with generated maps only. New texts in French, German, Norwegian, Polish, Ukrainian and Russian need native review.

See [CHANGELOG](https://github.com/mimiasei/map-editor-json-tool/compare/v0.9.18...v0.9.19) for what changed.
