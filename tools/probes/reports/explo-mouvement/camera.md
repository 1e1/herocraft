# Effet de la vitesse du héros sur la caméra — plateau `large`, graines s1…s20, zoom moyen

Généré par `npx vite-node tools/move-demo/probe-camera.ts`. Code de `tools/camera-demo/` importé sans modification ; chemins des scénarios rejoués par le modèle (`retime`).

Colonnes : moyennes sur les graines (rotations brusques : total). « Retard » = distance horizontale entre la cible de la caméra et le héros actif (tuiles). « Actif hors cadre » : pied ou tête du héros actif hors du cadre 16:9.

| scénario, mode, PI | héros | durée (s) | rotation totale (°) | rot. brusques | v. ang. p95 (°/s) | glissement max (t/s) | retard p95 | retard max | actif hors cadre | héros le moins vu | torse caché | zone morte |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S2 fixe actif | actuel (110 ms/pas) | 7.8 | 0 | 0 | 0 | 10.8 | 6.1 | 7.3 | 0.0 % | 100.0 % | 0.2 % | 10.4 % |
| S2 fixe actif | modèle 9,1 t/s | 9.4 | 0 | 0 | 0 | 8.8 | 5.1 | 5.3 | 0.0 % | 100.0 % | 0.1 % | 11.3 % |
| S2 fixe actif | modèle 4 t/s | 19.2 | 0 | 0 | 0 | 4.0 | 2.3 | 2.3 | 0.0 % | 100.0 % | 0.1 % | 12.3 % |
| S2 fixe actif | modèle 3 t/s | 25.1 | 0 | 0 | 0 | 3.0 | 1.7 | 1.8 | 0.0 % | 100.0 % | 0.1 % | 12.6 % |
| S2 continu actif | actuel (110 ms/pas) | 7.8 | 192 | 21 | 84 | 17.0 | 12.5 | 18.2 | 0.9 % | 99.1 % | 0.4 % | 10.4 % |
| S2 continu actif | modèle 9,1 t/s | 9.4 | 197 | 19 | 82 | 14.5 | 10.6 | 16.8 | 0.0 % | 100.0 % | 0.3 % | 11.3 % |
| S2 continu actif | modèle 4 t/s | 19.2 | 213 | 17 | 68 | 8.0 | 5.4 | 9.6 | 0.0 % | 100.0 % | 0.1 % | 12.3 % |
| S2 continu actif | modèle 3 t/s | 25.1 | 217 | 17 | 56 | 7.0 | 4.2 | 8.4 | 0.0 % | 100.0 % | 0.0 % | 12.6 % |
| S4 fixe barycentre | actuel (110 ms/pas) | 42.2 | 0 | 0 | 0 | 2.3 | 21.8 | 36.8 | 11.8 % | 73.9 % | 1.7 % | 16.5 % |
| S4 fixe barycentre | modèle 9,1 t/s | 57.1 | 0 | 0 | 0 | 1.8 | 22.1 | 36.8 | 11.9 % | 73.7 % | 1.7 % | 16.6 % |
| S4 fixe barycentre | modèle 4 t/s | 99.4 | 0 | 0 | 0 | 1.0 | 22.1 | 36.8 | 11.7 % | 73.9 % | 1.6 % | 16.7 % |
| S4 fixe barycentre | modèle 3 t/s | 124.6 | 0 | 0 | 0 | 0.7 | 22.1 | 36.8 | 11.7 % | 74.0 % | 1.6 % | 16.7 % |
| S4 continu barycentre | actuel (110 ms/pas) | 42.2 | 279 | 15 | 24 | 5.2 | 21.9 | 36.8 | 11.8 % | 73.1 % | 3.2 % | 16.5 % |
| S4 continu barycentre | modèle 9,1 t/s | 57.1 | 299 | 15 | 15 | 4.8 | 22.1 | 36.8 | 12.1 % | 73.2 % | 3.2 % | 16.6 % |
| S4 continu barycentre | modèle 4 t/s | 99.4 | 321 | 14 | 8 | 4.5 | 22.1 | 36.8 | 11.8 % | 73.5 % | 3.2 % | 16.7 % |
| S4 continu barycentre | modèle 3 t/s | 124.6 | 328 | 14 | 6 | 4.5 | 22.1 | 36.8 | 11.7 % | 73.6 % | 3.2 % | 16.7 % |
| S4 fixe bary-dezoom | actuel (110 ms/pas) | 42.2 | 0 | 0 | 0 | 2.3 | 21.8 | 36.8 | 2.1 % | 97.9 % | 1.4 % | 16.5 % |
| S4 fixe bary-dezoom | modèle 9,1 t/s | 57.1 | 0 | 0 | 0 | 1.8 | 22.1 | 36.8 | 1.7 % | 98.5 % | 1.4 % | 16.6 % |
| S4 fixe bary-dezoom | modèle 4 t/s | 99.4 | 0 | 0 | 0 | 1.0 | 22.1 | 36.8 | 0.5 % | 99.5 % | 1.4 % | 16.7 % |
| S4 fixe bary-dezoom | modèle 3 t/s | 124.6 | 0 | 0 | 0 | 0.7 | 22.1 | 36.8 | 0.2 % | 99.8 % | 1.4 % | 16.7 % |
| S4 continu bary-dezoom | actuel (110 ms/pas) | 42.2 | 279 | 15 | 24 | 5.2 | 21.9 | 36.8 | 3.0 % | 96.4 % | 2.9 % | 16.5 % |
| S4 continu bary-dezoom | modèle 9,1 t/s | 57.1 | 299 | 15 | 15 | 4.8 | 22.1 | 36.8 | 2.5 % | 97.3 % | 3.0 % | 16.6 % |
| S4 continu bary-dezoom | modèle 4 t/s | 99.4 | 321 | 14 | 8 | 4.5 | 22.1 | 36.8 | 1.3 % | 98.5 % | 3.0 % | 16.7 % |
| S4 continu bary-dezoom | modèle 3 t/s | 124.6 | 328 | 14 | 6 | 4.5 | 22.1 | 36.8 | 0.8 % | 98.9 % | 3.0 % | 16.7 % |
