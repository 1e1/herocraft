# v1.2 — générateur d'architecture : rapport de sonde

> Généré par `npx vite-node tools/probes/architecture-report.ts` le 2026-12-21. Graines : s0…s199 en terrasses (défaut), s0…s49 × 4 cataclysmes forcés, s0…s49 en mode organique.

## 0. Avant / après (s0…s199 en terrasses sauf mention)

AVANT = générateur v1.1 (`GEN_VERSION` 3, `main` à `28327fd`) : chiffres du [rapport v2](../v2/architecture-report.md), et, pour les mesures nouvelles (marquées ¹), sonde rejouée le 2026-12-21 sur le code de `main` avec les mêmes définitions (rectangle de la v1.1). APRÈS = ce rapport. Les deux colonnes portent sur les mêmes graines, pas sur les mêmes cartes (`GEN_VERSION` 4).

| Mesure | AVANT (v1.1) | APRÈS (v1.2) | Cible |
|---|---|---|---|
| C1 — largeur moyenne d'une porte jugée (toutes graines) | 12,4 | **5.00** (403 portes) | ≤ 5 |
| C1 — enceintes complètes à au plus 2 ouvertures | 49,3 % ¹ (146 enceintes) | **69.8 %** (86 enceintes ; 2.17 ouvertures en moyenne, 2,62 avant ¹) | ≥ 60 % |
| C1 — part du pourtour fermée (mur, bâtiment, terrain), moyenne | 51,2 % ¹ | **71.1 %** (min 50.0 %) | ≥ 75 % par enceinte |
| C1 — enceintes complètes fermées à ≥ 75 % | 2,7 % ¹ | **44.2 %** | 100 % |
| C1 — salles tirées camp fermé / sanctuaire clos (variante gardée) | ≈ 102 / 99 tirées | 64 / 60 (le reste : variante ouverte de salle-carrefour) | — |
| C2 — part des refus `pocket` | 69,1 % | **51.7 %** (1453 / 2809) | baisse |
| C2 — ancres perdues en recoins tolérés, max par carte (toutes graines) | 0 (aucune tolérance) | 16 ancres ; 933 au total | ≤ 2 % par carte |
| C3 — villages habillés avec un bâtiment | 33,9 % ¹ (65 / 192) | **79.7 %** (153 / 192) | ≥ 75 % |
| C4 — villages avec tour ou maison 3×3 | 0 % ¹ (sorties des gabarits) | **68.2 %** | ≥ 20 % |
| C4 — maillages sources SEMIS + POSES, moyenne / max (toutes graines) | 26,5 / 35 | **25.8 / 34** | ≤ 35 |
| C4 — triangles SEMIS + POSES, moyenne / max | 19 375 / 32 115 | **17885 / 29690** | ≤ 85 000 |
| C4 — cartes dont le semis perd des variantes | — | 197 / 400 | — |
| C5 — props de nature dans une enceinte complète, moyenne ; enceintes à ≤ 2 | 2,64 ; 56,2 % ¹ | **0.00 ; 100.0 %** | ≤ 2 partout |
| C5 — ruines avec un poteau à bannière (`mast`) | 82 / 199 ¹ | **0** | 0 |
| C6 — salles à thème fort habillées | 98,3 % | **98.5 %** | ≥ 95 % |
| C6 — … complètes | 73,6 % | **70.3 %** | ≥ 70 % |
| C6 — village habillé | 96,0 % | **96.0 %** | ≥ 90 % |
| C6 — camp complet | 68,0 % | **68.5 %** | ≥ 65 % |
| Ruine complète / sanctuaire complet | 83,0 % / 79,0 % | 77.0 % / 69.0 % | — |
| Poteaux ordinaires parmi les pièces d'enceinte | 8,4 % | 17.1 % (620 / 3617 ; piliers des ruines compris) | ≤ 30 % |
| Tronçon droit, longueur moyenne | 4,3 | 5.1 (1045 tronçons) | ≥ 4 |
| Vrais angles par enceinte complète | 2,26 | 2.35 (170 enceintes) | ≥ 2 |
| Pièces de mur hors des côtés du rectangle | 0 | 0 | 0 |
| Portes jugées conformes | 1 313 / 1 313 | 403 / 403 | 100 % |
| Cadres de porte : poteau de porte / pilier ou mur (ruines) / terrain / semis / autre | 2 518 / — / 124 / 0 / 0 | 656 / 130 / 24 / 0 / 0 | semis et autre : 0 |
| Part minimale d'un type de salle à une position | 11,0 % | 11.0 % | ≥ 8 % |
| Part minimale d'une variante dans son thème | 43,0 % | 30.0 % | ≥ 15 % |
| Poses par carte | 55,4 | 54.7 | — |
| Génération complète, moyenne / p95 (ms) | 30,9 / 44,8 | **35.7 / 48.3** | ≤ 40 en moyenne |

Le changement de `GEN_VERSION` (3 → 4) modifie toutes les cartes habillées ; avec `architecture: false`, la carte nue est identique à celle de la version 3 (témoin d'empreintes A9).

## 1. Couverture par thème (terrasses, s0…s199)

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 200 | 68.5 % | 31.5 % | 0.0 % | 100.0 % |
| trésor → ruine | 200 | 77.0 % | 22.5 % | 0.5 % | 99.5 % |
| sanctuaire | 200 | 69.0 % | 29.5 % | 1.5 % | 98.5 % |
| atelier → village | 200 | 66.5 % | 29.5 % | 4.0 % | 96.0 % |
| départ → avant-poste | 200 | 94.5 % | 5.0 % | 0.5 % | 99.5 % |
| épicentre → sauvage | 200 | 98.0 % | 0.0 % | 2.0 % | 98.0 % |
| **thèmes forts (4)** | 800 | **70.3 %** | 28.3 % | 1.5 % | **98.5 %** |

Cataclysmes forcés (s0…s49 × CRATER, VOLCANO, RIFT, NONE) :

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 200 | 67.5 % | 31.0 % | 1.5 % | 98.5 % |
| trésor → ruine | 200 | 72.0 % | 25.0 % | 3.0 % | 97.0 % |
| sanctuaire | 200 | 70.0 % | 26.0 % | 4.0 % | 96.0 % |
| atelier → village | 200 | 67.0 % | 29.5 % | 3.5 % | 96.5 % |
| départ → avant-poste | 200 | 94.5 % | 3.0 % | 2.5 % | 97.5 % |
| épicentre → sauvage | 200 | 99.0 % | 0.0 % | 1.0 % | 99.0 % |
| **thèmes forts (4)** | 800 | **69.1 %** | 27.9 % | 3.0 % | **97.0 %** |

Mode organique (s0…s49, sans objectif de couverture) :

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 50 | 62.0 % | 38.0 % | 0.0 % | 100.0 % |
| trésor → ruine | 50 | 82.0 % | 16.0 % | 2.0 % | 98.0 % |
| sanctuaire | 50 | 68.0 % | 28.0 % | 4.0 % | 96.0 % |
| atelier → village | 50 | 74.0 % | 20.0 % | 6.0 % | 94.0 % |
| départ → avant-poste | 50 | 96.0 % | 4.0 % | 0.0 % | 100.0 % |
| épicentre → sauvage | 50 | 100.0 % | 0.0 % | 0.0 % | 100.0 % |
| **thèmes forts (4)** | 200 | **71.5 %** | 25.5 % | 3.0 % | **97.0 %** |

Par variante de gabarit (terrasses ; variante tirée par la sous-graine de la salle) :

| Variante | enceinte | salles | complète | réduite | nue |
|---|---|---|---|---|---|
| camp.fort | complete | 64 | 71.9 % | 28.1 % | 0.0 % |
| camp.open | none | 136 | 66.9 % | 33.1 % | 0.0 % |
| outpost | none | 200 | 94.5 % | 5.0 % | 0.5 % |
| ruin.colonnade | none | 86 | 57.0 % | 43.0 % | 0.0 % |
| ruin.court | partial | 114 | 92.1 % | 7.0 % | 0.9 % |
| sanctuary.circle | none | 140 | 70.0 % | 28.6 % | 1.4 % |
| sanctuary.closed | complete | 60 | 66.7 % | 31.7 % | 1.7 % |
| village.hamlet | partial | 86 | 60.5 % | 37.2 % | 2.3 % |
| village.square | partial | 114 | 71.1 % | 23.7 % | 5.3 % |
| wild | none | 200 | 98.0 % | 0.0 % | 2.0 % |

### Pourquoi un gabarit échoue (terrasses)

Étape où le gabarit complet puis le réduit ont échoué, par variante (une salle peut échouer au complet puis réussir au réduit). `dep/<pièce>/<raison>` et `anchor/<pièce>/<raison>` : pièce essayée sans succès et dernier refus du moteur (`no-candidate` : aucun emplacement candidat après filtres).

| Variante | échecs (étape : nombre de salles) |
|---|---|
| camp.fort | gates-width-Infinity : 18 ; dep/gen.tent/no-candidate : 17 ; dep/gen.totem/no-candidate : 16 ; anchor/gen.tent.large/no-candidate : 14 ; anchor/gen.tent/no-candidate : 12 ; gates : 11 ; dep/gen.shelter/no-candidate : 10 ; deps : 5 |
| camp.open | dep/gen.shelter/no-candidate : 41 ; dep/gen.tent/no-candidate : 41 ; deps : 35 ; anchor/gen.tent/no-candidate : 34 ; props : 10 ; dep/gen.shelter/relief : 6 ; dep/gen.tent/relief : 6 ; dep/gen.totem/no-candidate : 5 |
| outpost | props : 10 ; anchor/gen.campfire/no-candidate : 1 ; anchor/gen.tent/no-candidate : 1 ; anchor : 1 |
| ruin.colonnade | dep/colonnade : 74 ; deps : 37 |
| ruin.court | gates-width-Infinity : 20 ; dep/dgn.rubble/no-candidate : 16 ; enclosure : 5 ; gates : 3 ; dep/gen.column.full/no-candidate : 1 ; old-props : 1 |
| sanctuary.circle | dep/gen.stele/no-candidate : 77 ; deps : 40 ; dep/gen.stele/pocket : 4 ; old-props : 2 |
| sanctuary.closed | dep/gen.stele/no-candidate : 13 ; gates-width-Infinity : 8 ; deps : 7 ; enclosure : 6 ; gates : 6 ; old-props : 1 ; dep/gen.stele/pocket : 1 |
| village.hamlet | dep/gen.house.2/no-candidate : 31 ; enclosure : 25 ; dep/gen.well/no-candidate : 23 ; dep/gen.tower/no-candidate : 19 ; dep/gen.house.2/objective : 18 ; dep/gen.house.3/no-candidate : 9 ; dep/gen.house.2/relief : 8 ; gates : 7 |
| village.square | dep/gen.well/no-candidate : 55 ; dep/gen.house.2/no-candidate : 29 ; dep/gen.tower/no-candidate : 27 ; anchor/gen.stall/no-candidate : 26 ; enclosure : 25 ; dep/gen.house.2/objective : 21 ; dep/gen.house.2/relief : 16 ; dep/gen.house.3/no-candidate : 13 |
| wild | dep/gen.rock.large/no-candidate : 35 ; anchor/gen.stele/no-candidate : 4 ; anchor/dgn.rubble/no-candidate : 4 ; anchor : 4 ; dep/gen.rock.large/pocket : 3 ; dep/gen.rock.medium/no-candidate : 2 |

## 2. Poses par carte (terrasses)

Moyenne **54.7**, médiane 54, min 29, max 94. Passes d'habillage (régénération pour rendre leurs props aux salles nues) : 1 passe : 195, 2 passes : 5, 3 passes : 0, 4 passes : 0.

Poses par rôle (moyenne par carte) : prop 16.4, anchor 14.1, wall 10.2, post 5.7, nature 4.2, corner 2.2, ambient 1.5, dependency 0.4.

## 3. Refus du moteur (terrasses, toutes passes)

16348 appels à `tryPlace` (81.7 par carte), 2809 refus (17.2 %). Les poses validées puis annulées par un repli comptent comme acceptées.

| Raison | refus | part des refus |
|---|---|---|
| `pocket` | 1453 | 51.7 % |
| `relief` | 816 | 29.0 % |
| `objective` | 402 | 14.3 % |
| `overlap` | 138 | 4.9 % |

## 4. Composition (A3)

| Mesure | Valeur | Objectif |
|---|---|---|
| Salles habillées sans ancre dans la salle (toutes graines) | 0 / 2352 | 0 |
| Chaînes de mur (terrasses) : nombre, longueur moyenne en tuiles | 624, **7.9** (médiane 6, max 33) | ≥ 3 (état de départ : 1) |
| Couverture de la ligne d'enceinte couvrable, salles complètes à enceinte complète | moyenne **88.0 %**, min 50.0 % (170 salles) | ≥ 50 % |
| Props bloquants en amas (touchent mur, ancre ou prop) | 2742 / 3279 = **83.6 %** | ≥ 60 % |

## 5. Raccords, portes, hauteurs (A4, A5, A6, NAV-10)

| Mesure (s0…s199 + cataclysmes) | Valeur |
|---|---|
| Sockets orphelins | **0** |
| Pièces d'enceinte (terrasses) : poteaux ordinaires / poteaux de porte / modules et angles | 620 / 522 / 2475 (17.1 % de poteaux ordinaires) |
| Portes (couloirs de la salle et traversées du squelette) des salles à enceinte | 1842, dont 1708 franchissables sans habillage |
| … conformes (≥ 3 tuiles, pas en coin, poteaux de porte à la rotation 0 ou terrain, franchissables 2×2) | **1708 / 1708** |
| … dont jugées sur la ligne d'enceinte ; largeur d'ouverture moyenne, min | 403 ; 5.0, 3 |
| … tuiles de la ligne qui bordent l'ouverture : poteau de porte / terrain / semis / autre | 656 / 24 / 0 / 0 |
| … couloirs qui ne croisent pas une partie bâtie de la ligne (couloir intérieur, côté non bâti d'une enceinte partielle) | 1305 |
| Pièces de mur `.tall` posées (terrasses) ; au sud du centre | 365 ; **0** |
| Pièces > 1,2 avec une tuile protégée dans l'ombre | **0** |
| Cellules bloquées sur tuile réservée (NAV-10) | **0** |
| Cartes dont la garde taillerait après habillage | **0** |
| Anciens props thématiques dans une salle habillée | 0 |

## 6. Budget (A7, B5)

Poses seules — maillages sources par carte : moyenne 21.9, max 31 ; triangles : moyenne 10175, max 19077.

**Semis + poses (`legacyBudget`)** — maillages sources : moyenne **25.8**, max **34** (plafond 35) ; triangles : moyenne **17885**, max **29690** (plafond 85 000) ; cartes hors budget : 0. Instances du semis : moyenne 113.

## 7. Coût (A10)

| Mesure (ms, terrasses) | moyenne | p95 | max |
|---|---|---|---|
| Génération complète avec habillage | **35.7** | **48.3** | 74.0 |
| … dont étapes 9 à 15 (marchabilité, squelette, habillage), toutes passes | 31.0 | 42.7 | 63.9 |
| Génération sans habillage (`architecture: false`) | 6.3 | 7.0 | 106.2 |

Machine : Node v26.9.0, darwin/arm64 ; mesure prise sans contrôle de la charge. Durée totale de la sonde : 17.7 s.
