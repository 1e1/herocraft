# HeroCraft — Guide Développeur

**HeroCraft** est un moteur de diorama tactique coopératif (1 à 4 joueurs) pensé pour un affichage fixe 16:9 4K (`54 × 30` tuiles de `72 px`), mêlant exploration par salles façon *HeroQuest*, terrasses lisibles façon *Warcraft III* et direction artistique lumineuse inspirée de *Zelda: Breath of the Wild*.

Ce dépôt contient actuellement le **workbench interactif** (génération procédurale déterministe, pathfinding $2 \times 2$, construction dynamique, calques de diagnostic) basé sur les spécifications de [`SPECS.md`](./SPECS.md) et la feuille de route de [`ROADMAP.md`](./ROADMAP.md).

---

## Prérequis

* **Node.js** >= 20 (testé avec v23.7.0) et **npm** >= 10
* Navigateur supportant **WebGL 2.0**
* *(Optionnel)* **Docker** et **Docker Compose** (v2) pour lancer l'environnement conteneurisé

---

## Démarrage rapide

### En local (Node.js)

```bash
npm install
npm run dev
```

L'application est servie par Vite sur `http://localhost:3000` (`host: true` activé dans `vite.config.ts`, accessible sur le réseau local).

### Scripts disponibles

| Commande | Description |
| :--- | :--- |
| `npm run dev` | Démarre le serveur de développement Vite sur le port `3000` |
| `npm run build` | Vérifie le typage TypeScript (`tsc`) puis compile le bundle dans `dist/` (`vite build`) |
| `npm run preview` | Prévisualise le build de production généré dans `dist/` |
| `npx tsc --noEmit` | Vérification stricte des types sans émission de fichiers |

### Avec Docker Compose

Si vous préférez isoler l'environnement Node/Vite dans un conteneur, vous pouvez utiliser les fichiers [`Dockerfile`](./Dockerfile) et [`docker-compose.yml`](./docker-compose.yml) fournis à la racine :

```bash
docker compose up --build
```

Puis ouvrez `http://localhost:3000`. Les sources locales sont montées en volume pour conserver le *Hot Module Replacement (HMR)* de Vite.

---

## Architecture du code

Le projet impose un découplage strict entre logique pure et rendu (`[SPEC-SYS-003]`) :

```text
herocraft/
├── index.html                  # Canvas WebGL + HUD + styles lil-gui
├── SPECS.md                    # Spécifications formelles [SPEC-<DOMAIN>-<ID>]
├── ROADMAP.md                  # Jalons M1 à M5
└── src/
    ├── main.ts                 # Workbench : lil-gui, raycasting, boucle de test A* & construction
    ├── core/                   # CŒUR PUR (0 dépendance DOM / Canvas / Babylon.js)
    │   ├── types.ts            # Constantes MAP_CONFIG (54x30, HERO_SIZE=2...) et interfaces
    │   ├── math/
    │   │   ├── prng.ts         # PRNG Mulberry32 déterministe + hashString (FNV-1a 32-bit)
    │   │   └── noise.ts        # Bruit Simplex 2D, fBm et ridged multifractal
    │   ├── generator/
    │   │   ├── map-generator.ts        # Pipeline séquentiel de génération [SPEC-GEO-002]
    │   │   ├── functional-topology.ts  # Grille 3x2 de salles HeroQuest, POIs, couloirs & chokes
    │   │   ├── geology.ts              # Altitudes, lithologie & cataclysmes (Crater/Volcano/Rift)
    │   │   ├── erosion.ts              # Érosion thermique (talus) & hydraulique (gouttelettes)
    │   │   ├── water.ts                # Hydrologie dédiée (lacs, gués, rivières) [SPEC-WAT-001/002]
    │   │   ├── fluids.ts               # Simulation multi-fluides (Eau & Lave + trempe basalte)
    │   │   ├── biomes.ts               # Climat (température/humidité) & blending 1..4 biomes
    │   │   ├── props.ts                # POIs thématiques, destructibles et végétation
    │   │   └── world-graph.ts          # Dérivation seed par chunk & stitching Hermite
    │   ├── navigation/
    │   │   ├── clearance.ts    # Pentes, falaises, walkability & Clearance Field Bottom-Up
    │   │   └── pathfinding.ts  # A* multi-tuiles (2x2), heuristique Octile, no corner-cutting
    │   └── construction/
    │       └── building-system.ts      # Validation d'empreinte & mutation dynamique NavGrid
    └── renderer/               # RENDU 3D BABYLON.JS (WebGL 2.0)
        ├── diorama-scene.ts    # Engine, Scene, lumières, ArcRotateCamera, picking grille
        ├── terrain-mesh.ts     # Mesh diorama + slice rocheux + terrasses + 8 calques debug
        ├── props-mesh.ts       # Props procéduraux, pion héros 2x2 et ruban de tracé A*
        ├── building-renderer.ts# Ghost vert/rouge temps réel & modèles de bâtiments
        └── palette.ts          # Palettes Zelda BotW / Warcraft III & lithologie
```

---

## Invariants & conventions de développement

1. **Pureté de `src/core/` (`[SPEC-SYS-003]`)** :
   * Aucun import de `@babylonjs/*`, `window`, `document` ou `performance` non portable (attention à préparer un fallback si usage Node strict) dans `src/core/`.
   * Le PRNG `Mulberry32` (`src/core/math/prng.ts`) doit être utilisé pour tout tirage aléatoire dans la génération afin de garantir la reproductibilité bit-exacte à graine identique.
2. **Système de coordonnées (`[SPEC-MAP-002]`)** :
   * Grille logique : `(x, y)` avec `0 <= x < 54`, `0 <= y < 30`, origine `(0, 0)` en haut à gauche.
   * Monde 3D Babylon.js : `X = (x - 26.5) * cellSize`, `Z = -(y - 14.5) * cellSize`, `Y` calculé depuis l'altitude.
   * Les entités multi-tuiles (héros $2 \times 2$, bâtiments $W \times H$) ont pour ancre le coin supérieur gauche `(x, y)` sur la grille.
3. **TypeScript strict** :
   * `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`. Toujours valider avec `npx tsc --noEmit` avant commit.
4. **Spécifications** :
   * Toute nouvelle règle métier ou constante doit être alignée avec `SPECS.md` (balises `[SPEC-...]`) et répercutée dans `TODOLIST.md` / `ROADMAP.md`.

---

## Utilisation du Workbench

* **Panneau droit (`lil-gui`)** :
  * **1. Mode de Jeu & Construction** : bascule entre déplacement du héros $2 \times 2$ (A*) et pose de bâtiments (`STRUCTURE_CAMP`, `STRUCTURE_PIROGUE`, `STRUCTURE_AIRSHIP`, `STRUCTURE_PALISADE`).
  * **2. Graine & Monde** : changement de seed ou de secteur macro `(chunkX, chunkY)`.
  * **3. Géologie & Cataclysmes** : forcer un cataclysme (`CRATER`, `VOLCANO`, `RIFT`, `NONE`) et régler le mode terrasses.
  * **4. Biomes & Climat / 5. Érosion & Relief** : nombre de biomes actifs, niveau d'eau, passes d'érosion thermique/hydraulique, rugosité, densité d'arbres.
  * **6. Calques de Rendu** : inspection visuelle de la carte (`BOTW_DIORAMA`, `HEROQUEST_ROOMS`, `LITHOLOGY`, `HEIGHTMAP`, `BIOMES`, `SLOPES`, `WALKABLE`, `CLEARANCE`).
* **Contrôles 3D** :
  * **Clic gauche** : déplace le héros $2 \times 2$ ou pose la structure sélectionnée.
  * **Clic droit / Molette** : orbite et zoom sur le diorama.

---

## Prochaines étapes & Corrections en attente

Voir [`TODOLIST.md`](./TODOLIST.md) pour la liste priorisée des corrections techniques (réactivation de la physique `water.ts`, alignement des hauteurs terrasses/props, instancing GPU, correction du stitching de bordure) et [`ROADMAP.md`](./ROADMAP.md) pour les jalons produit M2–M5.
