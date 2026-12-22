| variante | draw calls | niveaux sur la sphère (≥ 0,5 % des pixels) | couverture de ces niveaux | faces des thin instances à ±2 de albédo × bande | dessus de tuiles à ±3 de la couleur de sommet | pixels au rapport 1 / 0,72 / 0,45 de l'albédo | prête en (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| actuel | 28 | 3 | 29.64 % | 5 / 12 (écart max 15) | 169 / 222 | 78.26 % | 2 |
| p1 | 28 | 6 | 64.97 % | 4 / 12 (écart max 69) | 169 / 222 | 93.38 % | 1 |
| p1-lumieres | 28 | 1 | 100 % | 4 / 12 (écart max 133) | 178 / 222 | 100 % | 1 |
| p2 | 28 | 3 | 95.49 % | 12 / 12 (écart max 0) | 179 / 222 | 97.84 % | 51 |
| p2-lumieres | 28 | 3 | 95.49 % | 12 / 12 (écart max 0) | 179 / 222 | 97.84 % | 1 |
| p2-albedo | 28 | 1 | 100 % | 4 / 12 (écart max 133) | 179 / 222 | 100 % | 0 |
| p2-cartes | 28 | 21 | 95.53 % | 5 / 12 (écart max 12) | 123 / 222 | 67.05 % | 167 |

Indépendance vis-à-vis des lumières de Babylon (hémisphérique ×2,35, soleil ×0,21) : P2 0 pixels différents ; P1 654006 pixels différents (écart max 68).

Niveaux principaux sur la sphère blanche :

- actuel : (255,255,255) 28.51 % ; (130,130,130) 0.61 % ; (129,129,129) 0.53 %
- p1 : (255,255,255) 62.32 % ; (240,238,235) 0.55 % ; (188,188,188) 0.54 % ; (241,239,236) 0.54 % ; (239,237,234) 0.51 % ; (195,196,197) 0.51 %
- p2 : (115,115,115) 51.28 % ; (184,184,184) 22.88 % ; (255,255,255) 21.33 %

Erreurs ou avertissements de la page : aucun.
