| état | draw calls, vue de jeu | draw calls, vue entière | textures du terrain | textures du kit | mémoire des cartes + palette | bascule jusqu'à la scène prête (ms, moyenne ; min–max) | palette par tuile (ms) |
|---|---:|---:|---|---|---:|---:|---:|
| (c) toon + cartes | 22–32 | 27–33 | 2 (board_overlay, board_boardLight) | 3 (board_overlay, board_boardLight, http://127.0.0.1:5193/kit/atlas.png) | 585.0 Kio | 317 ; 314–322 | – |
| (d) toon + cartes + sol net | 22–32 | 27–33 | 3 (board_overlay, board_boardLight, board_tiles) | 3 (board_overlay, board_boardLight, http://127.0.0.1:5193/kit/atlas.png) | 596.3 Kio | 209 ; 208–210 | 3.82 |
| (d') sol net, biomes nets | 22–32 | 27–33 | 3 (board_overlay, board_boardLight, board_tiles) | 3 (board_overlay, board_boardLight, http://127.0.0.1:5193/kit/atlas.png) | 596.3 Kio | 210 ; 208–211 | 4.2 |
