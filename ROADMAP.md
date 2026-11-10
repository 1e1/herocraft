# HEROCRAFT — Feuille de Route du Développement (Roadmap)

Document Version: 1.0.0  
Status: ACTIVE  
Référence architecturale : [SPECS.md](file:///Users/AyGLR/Documents/repogit/herocraft/SPECS.md)

---

## 🗺️ Vision Globale

**HeroCraft** est un jeu coopératif asymétrique (1 à 4 joueurs) combinant :
* Les mécaniques tactiques de plateau d'**Hero Quest** (exploration par salles, cases, héros $2 \times 2$, butin, monstres).
* La lisibilité diorama et l'architecture de carte de **Warcraft III** (terrasses, défilés, camps fortifiés, ressources).
* La direction artistique lumineuse de **Zelda: Breath of the Wild** (palette chaude, cel-shading, nature vivante).
* Un affichage fixe plein écran sur **Smart TV 4K** (72 px / tuile) contrôlé par les smartphones des joueurs.

---

## 📌 Jalons de Développement (Milestones)

```mermaid
flowchart LR
    M1[M1: Topologie & Diorama<br/>Salles HQ & Déterminisme] --> M2[M2: Textures & Shaders<br/>Splatting BotW & Assets 3D]
    M2 --> M3[M3: Destructibles & Butin<br/>Ressources & Objets]
    M3 --> M4[M4: Gameplay Hold & Build<br/>Vagues & Évacuation]
    M4 --> M5[M5: Contrôleurs Mobiles<br/>TV + Smartphones WS]
```

---

### ✅ Jalon 1 : Moteur Déterministe & Diorama Tactique *(Actuel - Finalisation)*
* [x] `[SPEC-SYS-001]` Écran fixe 16:9 4K ($54 \times 30$ tuiles de 72 px, caméra diorama sans scrolling).
* [x] `[SPEC-GEO-001]` PRNG Mulberry32 bit-exact et reproductible par seed.
* [x] `[SPEC-NAV-001]` à `[SPEC-NAV-003]` Franchissabilité, Clearance Field dynamique et pathfinding A* pour entité $2 \times 2$.
* [x] `[SPEC-TOP-001]` Topologie fonctionnelle HeroQuest (Salles, Murs naturels, Couloirs).
* [x] `[SPEC-GEO-005]` Lithologie et dureté des roches (Granit, Grès, Alluvions, Basalte, Météorite).
* [x] `[SPEC-GEO-006]` Cataclysmes rares (Cratère de météorite, Cône volcanique, Faille de rift).
* [x] `[SPEC-RND-004]` Terrasses étagées façon Warcraft III / HeroQuest Tabletop.
* [ ] **En cours** : Salles à thème (POIs), couloirs sinueux/vastes plaines, écoulement multi-fluides (Eau & Lave).

---

### 🎨 Jalon 2 : Textures du Sol, Shaders BotW & Intégration d'Assets GLTF *(Prochaine étape logique)*
> **Objectif** : Remplacer les couleurs de sommets unies par un texturage splatté stylisé avec cel-shading digne de Breath of the Wild.
* [ ] **Splatting multi-textures du sol (`[SPEC-TEX-001]`)** :
  * Texture d'herbe stylisée BotW (avec brins peints).
  * Texture de roche sédimentaire / falaises striées.
  * Texture de terre battue / gravier pour les couloirs et salles.
  * Texture de sable / galets pour les berges.
  * Croûte de lave refroidie et scories volcaniques.
* [ ] **Custom Toon Shader Babylon.js (`[SPEC-RND-003]`)** :
  * Rampe de luminance à 3 bandes discrètes.
  * Contour d'esquisse (*ink outline*) ou *rim light* doré zénithal.
  * Shader d'eau transparent avec ondulations et écume de rive.
* [ ] **Banque d'Assets 3D Low-Poly Stylisés (CC0)** :
  * Intégration des packs modulaires **Quaternius** & **Kenney** (format `.glb` / `.gltf`).
  * Système de chargement et instanciation automatique des meshes.

---

### 🪓 Jalon 3 : Décor Destructible, Ressources & Butin (`[SPEC-PRP]`)
> **Objectif** : Rendre le monde vivant et interactif façon HeroQuest & BotW.
* [ ] **Objets destructibles** :
  * Tonneaux et caisses en bois (cassables par les héros pour libérer des potions, or, équipements).
  * Arbres abattables (récolte de bois pour les constructions).
  * Filons de minerai et rochers friables (fer, pierre, cristaux météoritiques).
  * Palissades et barricades orques destructibles.
* [ ] **Système de points de vie des objets (PV) & particules d'éclatement**.
* [ ] **Points d'intérêt interactifs** :
  * Coffres au trésor avec serrures / clés.
  * Autels magiques offrant des buffs temporaires.
  * Tanières de monstres générant des vagues d'ennemis.

---

### 🏰 Jalon 4 : Boucle de Mission "Hold-and-Build" & Évacuation (`[SPEC-BLD]`)
> **Objectif** : Jouer la boucle complète de survie et transition.
* [ ] Placement des chantiers (Campement $3 \times 3$, Pirogue $2 \times 4$, Aéronef $4 \times 4$, Abri).
* [ ] Vagues d'assaut d'ennemis attaquant les défenses.
* [ ] Timer de construction avec jauge de progression.
* [ ] Déclenchement de l'évacuation et raccordement continu vers la carte suivante (`[SPEC-TRN-003]`).

---

### 📱 Jalon 5 : Serveur Autoritaire Node.js & Manettes Tactiles Mobiles (`[SPEC-NET]`)
> **Objectif** : 1 TV + 1 à 4 smartphones connectés via QR Code.
* [ ] Serveur WebSocket Node.js headless utilisant le package `core` partagé.
* [ ] Interface web tactile responsive pour smartphones (joystick virtuel, boutons d'action, sorts, inventaire personnel).
* [ ] Synchronisation d'état fluide et reconnexion automatique.

