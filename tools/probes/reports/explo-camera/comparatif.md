# Essai croisé caméra × plateaux (graines s1, s2, s3, s4, s5, zoom moyen, réglages par défaut)

Généré par `npx vite-node tools/camera-demo/compare-boards.ts`. Réglages : {"rotation":"continu","deadZone":4,"smoothTime":0.6,"maxAngSpeed":90,"hysteresis":10,"zoom":"moyen","framing":"centre","poi":"actif"} ; S4 en barycentre et barycentre + dézoom.
Zone morte gardée en tuiles (4) sur tous les plateaux : le disque où la caméra ne peut plus suivre dépend de la vitesse du héros et du plafond angulaire (v / ω_max ≈ 5,7 tuiles à 90°/s), pas de la taille du plateau.

| mesure | `actuel` | `large` | `carre` | `grandCarre` |
|---|---|---|---|---|
| dimensions | 54×30 | 72×40 | 64×64 | 80×80 |
| S2 : distance minimale au centre (tuiles), moy. | 0.5 | 0.8 | 0.3 | 0.3 |
| S2 continu : rotation totale (°), moy. [min–max] | 163 [97–209] | 189 [149–222] | 178 [140–193] | 178 [130–202] |
| S2 continu : rotations brusques, total sur 5 graines | 5 | 5 | 5 | 5 |
| S2 cran90 : rotation totale (°), moy. [min–max] | 153 [80–179] | 196 [144–297] | 141 [80–180] | 167 [115–180] |
| S2 cran90 : rotations brusques, total sur 5 graines | 5 | 7 | 6 | 6 |
| S2 cran60 : rotation totale (°), moy. [min–max] | 141 [80–180] | 172 [144–180] | 173 [153–180] | 164 [115–227] |
| S2 cran60 : rotations brusques, total sur 5 graines | 5 | 4 | 5 | 5 |
| S4 continu (barycentre) : rotation totale (°), moy. | 244 | 288 | 301 | 321 |
| S4 continu (barycentre) : rotations brusques, total | 4 | 4 | 3 | 3 |
| S4 cran90 (barycentre) : rotation totale (°), moy. | 214 | 216 | 216 | 252 |
| S4 cran90 (barycentre) : rotations brusques, total | 10 | 9 | 12 | 11 |
| S4 cran60 (barycentre) : rotation totale (°), moy. | 202 | 215 | 275 | 264 |
| S4 cran60 (barycentre) : rotations brusques, total | 4 | 4 | 4 | 4 |
| S4 fixe barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 93 % [67 %] | 68 % [36 %] | 59 % [41 %] | 48 % [40 %] |
| S4 fixe bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 99 % [97 %] | 97 % [95 %] | 95 % [92 %] | 96 % [92 %] |
| S4 continu barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 88 % [75 %] | 67 % [39 %] | 68 % [55 %] | 61 % [47 %] |
| S4 continu bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 98 % [96 %] | 96 % [94 %] | 97 % [96 %] | 97 % [96 %] |
| S4 cran90 barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 84 % [68 %] | 64 % [33 %] | 69 % [51 %] | 58 % [46 %] |
| S4 cran90 bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 98 % [95 %] | 96 % [93 %] | 97 % [95 %] | 97 % [96 %] |
| S4 cran60 barycentre : héros le moins vu, part à l'écran moy. [pire graine] | 89 % [67 %] | 67 % [39 %] | 70 % [58 %] | 61 % [49 %] |
| S4 cran60 bary-dezoom : héros le moins vu, part à l'écran moy. [pire graine] | 98 % [95 %] | 96 % [95 %] | 97 % [96 %] | 97 % [96 %] |
| S4 fixe bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 42 [27] | 33 [24] | 27 [22] | 21 [17] |
| S4 continu bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 38 [31] | 26 [19] | 26 [21] | 21 [17] |
| S4 cran90 bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 36 [26] | 26 [20] | 26 [23] | 22 [19] |
| S4 cran60 bary-dezoom : tuile à l'écran au plus petit (px, 1080p), moy. [pire] | 38 [27] | 27 [20] | 25 [21] | 21 [17] |
| occultation pied / torse, fixe (S1–S4, moy.) | 5 % / 1 % | 2 % / 0 % | 3 % / 0 % | 4 % / 1 % |
| occultation pied / torse, continu (S1–S4, moy.) | 5 % / 1 % | 5 % / 0 % | 8 % / 1 % | 7 % / 3 % |
| occultation pied / torse, cran90 (S1–S4, moy.) | 7 % / 2 % | 5 % / 0 % | 6 % / 1 % | 5 % / 1 % |
| occultation pied / torse, cran60 (S1–S4, moy.) | 6 % / 1 % | 6 % / 1 % | 8 % / 1 % | 6 % / 2 % |
| occultation pied / torse sans .tall, continu | 5 % / 1 % | 5 % / 0 % | 7 % / 1 % | 7 % / 3 % |
| occultation pied / torse sans .tall, cran90 | 7 % / 2 % | 5 % / 0 % | 6 % / 1 % | 5 % / 1 % |
| occultation pied / torse sans .tall, cran60 | 6 % / 1 % | 6 % / 1 % | 7 % / 1 % | 6 % / 2 % |
| tuile à l'écran, zoom entier (px, fixe / continu) | 26 / 21 | 20 / 17 | 16 / 15 | 12 / 12 |
| tuile à l'écran, zoom moyen (px, fixe / continu) | 46 / 46 | 46 / 46 | 46 / 46 | 46 / 46 |
| tuile à l'écran, zoom proche (px, fixe / continu) | 71 / 71 | 71 / 71 | 71 / 71 | 71 / 71 |
| S1 : distance moyenne action–centre (tuiles) | 12.0 | 15.7 | 14.3 | 18.6 |
| S2 : distance moyenne action–centre (tuiles) | 11.0 | 16.4 | 17.3 | 21.2 |
| S3 : distance moyenne action–centre (tuiles) | 13.3 | 19.1 | 21.8 | 27.3 |
| S4 : distance moyenne action–centre (tuiles) (barycentre) | 8.1 | 10.7 | 10.6 | 13.4 |
| S1–S3 : part du temps dans la zone morte (< 4 tuiles du centre, angle gelé), continu | 8 % | 5 % | 7 % | 6 % |
| S4 barycentre : part du temps gelé dans la zone morte, continu | 24 % | 12 % | 10 % | 12 % |
| S1–S4 continu : v. ang. p95 (°/s), moy. | 65 | 54 | 44 | 41 |
| S1–S4 : héros le moins vu, fixe vs continu (zoom moyen, PI par défaut / barycentre) | 98 % / 97 % | 92 % / 91 % | 90 % / 91 % | 87 % / 90 % |
