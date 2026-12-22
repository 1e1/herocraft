# Mesures du plateau par défaut (72×40), 30 graines (s0…s29), sous Node

Sonde rejouable : `npx vite-node tools/probes/integration-large-measure.ts`. Temps mesurés sur une machine partagée et chargée : indicatifs.

| mesure | min | moyenne | p95 | max | budget | max vs budget |
|---|---|---|---|---|---|---|
| temps de génération (ms) | 270 | 383 | 507 | 542 | – | – |
| triangles du terrain (terrasses) | 7558 | 7866 | 8144 | 8210 | 10000 | tenu |
| triangles kit + semis | 16597 | 25941 | 36352 | 37165 | 45000 | tenu |
| maillages sources du kit | 23 | 28 | 31 | 32 | – | – |
| gabarits procéduraux du semis | 2 | 2 | 2 | 2 | – | – |
| draw calls estimés (1 + sources + gabarits) | 26 | 31 | 34 | 35 | 60 | tenu |
