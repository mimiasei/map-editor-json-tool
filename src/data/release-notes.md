Desktop release for macOS (Apple Silicon), Windows, and Linux.

### What's new since 0.9.17

- **H3 import: Border Guards, Border Gates and Keymaster's Tents**: they now convert. Each colour gets its own custom objects, named with the colour, and one hidden quest. Visiting the tent of a colour opens every guard of that colour for everyone; before that the guard says which colour of tent to find. The texts are the H3 ones.
- **H3 import: decoration**: every blocking H3 decoration tile is now blocked in the converted map. Lakes are covered by pool models that lie on the lake, and cells the placed models missed get a one-tile tree, rock or bush of the right biome. Entrances stay open.
- **H3 import: islands and rooms**: shipyard portals stay on their island and are moved again after the last fix if something closes them in. The rooms behind Quest Guards are opened. Placements that cannot be reached are sorted: the ones the conversion cut off are moved, and the report lists last those that cannot be walked to in the H3 map either.
- **H3 import fixes**: no more "Source coordinate outside emitted envelope" error on maps with a landmark at the edge (Crimson and Clover, Tale of two lands, Carpe Diem).
- **Script template: Border Guard and Keymaster's Tent**: pick a colour and a look (Fort or Barracks), then place the guard and the tent on the map with the locate button. The template makes the objects and the quest. One pair per colour.
- **Custom map objects** show the render of the object they are cloned from in the Map Grid, not the small icon.

Not played in the game: the decoration, portal and Quest Guard changes were checked on imported maps only. The border guard quest was played from the H3 import, not from the script template. New texts in French, German, Norwegian, Polish, Ukrainian and Russian need native review.

See [CHANGELOG](https://github.com/mimiasei/map-editor-json-tool/compare/v0.9.17...v0.9.18) for what changed.
