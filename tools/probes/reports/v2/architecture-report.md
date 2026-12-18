# v1.1 — générateur d'architecture : rapport de sonde

> Généré par `npx vite-node tools/probes/architecture-report.ts` le 2026-12-18. Graines : s0…s199 en terrasses (défaut), s0…s49 × 4 cataclysmes forcés, s0…s49 en mode organique.

## 0. Avant / après (s0…s199 en terrasses sauf mention)

AVANT = générateur v1 (jalon H5, `GEN_VERSION` 2), chiffres recopiés de [`reports/h5/architecture-report.md`](../h5/architecture-report.md) ; « — » : mesure absente du rapport v1. APRÈS = ce rapport.

| Mesure | AVANT (v1) | APRÈS (v1.1) | Cible |
|---|---|---|---|
| Salles à thème fort habillées | 86,8 % | **98.3 %** | ≥ 92 % |
| … complètes | 60,3 % | **73.6 %** | ≥ 70 % |
| Village habillé | 48,0 % | **96.0 %** | ≥ 85 % |
| Camp complet | 41,0 % | **68.0 %** | ≥ 65 % |
| Ruine complète / sanctuaire complet | 89,0 % / 79,0 % | 83.0 % / 79.0 % | — |
| Poteaux ordinaires parmi les pièces d'enceinte | 72,2 % (poteaux de toute sorte) | **8.4 %** (337 / 4006) | ≤ 30 % |
| Tronçon droit (par côté du rectangle), longueur moyenne | — (chaînes en escalier : 4,9 tuiles de chaîne) | **4.3** tuiles (1340 tronçons) | ≥ 4 |
| Vrais angles par enceinte complète (toutes graines) | — (5,8 angles par carte, tous thèmes) | **2.26** (276 enceintes) | ≥ 2 |
| Pièces de mur hors des côtés du rectangle de leur salle | — (pas de rectangle) | **0** | 0 |
| Portes jugées conformes | 2 590 / 2 590 (cadre « poteau » = tout poteau) | **1313 / 1313** | 100 % |
| Cadres de porte : poteau de porte / terrain / semis / autre | 2 869 / 78 / 189 / 0 (poteaux ordinaires comptés « poteau de porte ») | 2518 / 124 / 0 / 0 | semis et autre : 0 |
| Part minimale d'un type de salle à une position | 0 % (ordre fixe) | **11.0 %** | ≥ 8 % |
| Part minimale d'une variante dans son thème | — (une variante par thème) | **43.0 %** | ≥ 15 % |
| Maillages sources SEMIS + POSES par carte, moyenne / max (toutes graines) | — (semis cloné hors kit à H5 ; poses seules : 19,2 / 25) | **26.5 / 35** | ≤ 35 |
| Triangles SEMIS + POSES par carte, moyenne / max | — (poses seules : 9 878 / 17 116) | **19375 / 32115** | ≤ 85 000 |
| Poses par carte | 64,9 | 55.4 | — |
| Génération complète, moyenne / p95 (ms) | 30,8 / 47,0 | **30.9 / 44.8** | ≤ 40 en moyenne |

Le changement de `GEN_VERSION` (2 → 3, types de salle tirés) modifie toutes les cartes : AVANT et APRÈS ne portent pas sur les mêmes cartes, seulement sur les mêmes graines.

## 1. Couverture par thème (terrasses, s0…s199)

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 200 | 68.0 % | 31.5 % | 0.5 % | 99.5 % |
| trésor → ruine | 200 | 83.0 % | 16.5 % | 0.5 % | 99.5 % |
| sanctuaire | 200 | 79.0 % | 19.0 % | 2.0 % | 98.0 % |
| atelier → village | 200 | 64.5 % | 31.5 % | 4.0 % | 96.0 % |
| départ → avant-poste | 200 | 96.0 % | 2.0 % | 2.0 % | 98.0 % |
| épicentre → sauvage | 200 | 98.5 % | 0.0 % | 1.5 % | 98.5 % |
| **thèmes forts (4)** | 800 | **73.6 %** | 24.6 % | 1.8 % | **98.3 %** |

Cataclysmes forcés (s0…s49 × CRATER, VOLCANO, RIFT, NONE) :

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 200 | 73.0 % | 26.5 % | 0.5 % | 99.5 % |
| trésor → ruine | 200 | 77.5 % | 20.0 % | 2.5 % | 97.5 % |
| sanctuaire | 200 | 71.5 % | 26.0 % | 2.5 % | 97.5 % |
| atelier → village | 200 | 62.0 % | 32.0 % | 6.0 % | 94.0 % |
| départ → avant-poste | 200 | 88.5 % | 7.5 % | 4.0 % | 96.0 % |
| épicentre → sauvage | 200 | 98.5 % | 0.0 % | 1.5 % | 98.5 % |
| **thèmes forts (4)** | 800 | **71.0 %** | 26.1 % | 2.9 % | **97.1 %** |

Mode organique (s0…s49, sans objectif de couverture) :

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 50 | 78.0 % | 22.0 % | 0.0 % | 100.0 % |
| trésor → ruine | 50 | 82.0 % | 16.0 % | 2.0 % | 98.0 % |
| sanctuaire | 50 | 78.0 % | 22.0 % | 0.0 % | 100.0 % |
| atelier → village | 50 | 70.0 % | 28.0 % | 2.0 % | 98.0 % |
| départ → avant-poste | 50 | 94.0 % | 4.0 % | 2.0 % | 98.0 % |
| épicentre → sauvage | 50 | 100.0 % | 0.0 % | 0.0 % | 100.0 % |
| **thèmes forts (4)** | 200 | **77.0 %** | 22.0 % | 1.0 % | **99.0 %** |

Par variante de gabarit (terrasses ; variante tirée par la sous-graine de la salle) :

| Variante | enceinte | salles | complète | réduite | nue |
|---|---|---|---|---|---|
| camp.fort | complete | 102 | 69.6 % | 29.4 % | 1.0 % |
| camp.open | none | 98 | 66.3 % | 33.7 % | 0.0 % |
| outpost | none | 200 | 96.0 % | 2.0 % | 2.0 % |
| ruin.colonnade | none | 86 | 97.7 % | 2.3 % | 0.0 % |
| ruin.court | partial | 114 | 71.9 % | 27.2 % | 0.9 % |
| sanctuary.circle | none | 101 | 82.2 % | 17.8 % | 0.0 % |
| sanctuary.closed | complete | 99 | 75.8 % | 20.2 % | 4.0 % |
| village.hamlet | partial | 86 | 65.1 % | 32.6 % | 2.3 % |
| village.square | partial | 114 | 64.0 % | 30.7 % | 5.3 % |
| wild | none | 200 | 98.5 % | 0.0 % | 1.5 % |

### Pourquoi un gabarit échoue (terrasses)

Étape où le gabarit complet puis le réduit ont échoué, par variante (une salle peut échouer au complet puis réussir au réduit). `dep/<pièce>/<raison>` et `anchor/<pièce>/<raison>` : pièce essayée sans succès et dernier refus du moteur (`no-candidate` : aucun emplacement candidat après filtres).

| Variante | échecs (étape : nombre de salles) |
|---|---|
| camp.fort | anchor/gen.tent.large/no-candidate : 36 ; dep/gen.tent/no-candidate : 21 ; dep/gen.totem/no-candidate : 20 ; dep/gen.shelter/no-candidate : 15 ; enclosure : 15 ; anchor/gen.tent/no-candidate : 14 ; deps : 11 ; anchor/gen.tent.large/pocket : 4 |
| camp.open | dep/gen.shelter/no-candidate : 24 ; dep/gen.tent/no-candidate : 24 ; deps : 24 ; anchor/gen.tent/no-candidate : 10 ; props : 10 ; dep/gen.shelter/relief : 3 ; dep/gen.tent/relief : 3 ; dep/gen.totem/no-candidate : 1 |
| outpost | props : 5 ; anchor : 3 ; anchor/gen.campfire/no-candidate : 1 ; anchor/gen.tent/no-candidate : 1 ; empty : 1 |
| ruin.colonnade | dep/gen.column.full/no-candidate : 4 ; deps : 2 ; dep/gen.column.full/pocket : 1 ; dep/gen.column.broken/pocket : 1 ; dep/gen.column.broken/no-candidate : 1 |
| ruin.court | enclosure : 29 ; dep/dgn.rubble/no-candidate : 7 ; gates : 2 ; old-props : 1 ; dep/gen.column.full/pocket : 1 ; dep/dgn.rubble/pocket : 1 |
| sanctuary.circle | dep/gen.stele/no-candidate : 49 ; deps : 18 ; dep/gen.stele/pocket : 3 ; dep/gen.stele/objective : 1 |
| sanctuary.closed | dep/gen.stele/no-candidate : 34 ; deps : 12 ; enclosure : 5 ; old-props : 4 ; gates : 3 ; anchor/hlw.shrine/no-candidate : 1 ; dep/gen.stele/pocket : 1 |
| village.hamlet | dep/gen.house.2/no-candidate : 42 ; enclosure : 27 ; dep/gen.well/no-candidate : 18 ; dep/gen.house.2/relief : 12 ; dep/gen.house.2/overlap : 6 ; dep/gen.house.2/objective : 6 ; dep/gen.stall/no-candidate : 5 ; dep/gen.well/relief : 4 |
| village.square | dep/gen.house.2/no-candidate : 55 ; dep/gen.well/no-candidate : 48 ; enclosure : 34 ; anchor/gen.stall/no-candidate : 16 ; dep/gen.house.2/relief : 13 ; dep/gen.stall/no-candidate : 6 ; dep/gen.house.2/overlap : 6 ; dep/gen.well/relief : 5 |
| wild | dep/gen.rock.large/no-candidate : 26 ; dep/gen.rock.large/pocket : 6 ; dep/gen.rock.medium/pocket : 2 ; anchor/gen.stele/no-candidate : 2 ; anchor : 2 ; anchor/dgn.rubble/no-candidate : 1 ; dep/gen.column.broken/no-candidate : 1 ; dep/gen.rock.medium/no-candidate : 1 |

## 2. Poses par carte (terrasses)

Moyenne **55.4**, médiane 55, min 14, max 83. Passes d'habillage (régénération pour rendre leurs props aux salles nues) : 1 passe : 194, 2 passes : 6, 3 passes : 0, 4 passes : 0.

Poses par rôle (moyenne par carte) : prop 17.3, anchor 13.2, wall 10.2, post 7.0, nature 3.6, corner 2.9, ambient 1.0, dependency 0.3.

## 3. Refus du moteur (terrasses, toutes passes)

14253 appels à `tryPlace` (71.3 par carte), 2122 refus (14.9 %). Les poses validées puis annulées par un repli comptent comme acceptées.

| Raison | refus | part des refus |
|---|---|---|
| `pocket` | 1466 | 69.1 % |
| `relief` | 423 | 19.9 % |
| `overlap` | 174 | 8.2 % |
| `objective` | 59 | 2.8 % |

## 4. Composition (A3)

| Mesure | Valeur | Objectif |
|---|---|---|
| Salles habillées sans ancre dans la salle (toutes graines) | 0 / 2345 | 0 |
| Chaînes de mur (terrasses) : nombre, longueur moyenne en tuiles | 756, **6.8** (médiane 6, max 29) | ≥ 3 (état de départ : 1) |
| Couverture de la ligne d'enceinte couvrable, salles complètes à enceinte complète | moyenne **85.5 %**, min 50.0 % (276 salles) | ≥ 50 % |
| Props bloquants en amas (touchent mur, ancre ou prop) | 2795 / 3457 = **80.9 %** | ≥ 60 % |

## 5. Raccords, portes, hauteurs (A4, A5, A6, NAV-10)

| Mesure (s0…s199 + cataclysmes) | Valeur |
|---|---|
| Sockets orphelins | **0** |
| Pièces d'enceinte (terrasses) : poteaux ordinaires / poteaux de porte / modules et angles | 337 / 1053 / 2616 (8.4 % de poteaux ordinaires) |
| Portes (couloirs de la salle et traversées du squelette) des salles à enceinte | 1879, dont 1758 franchissables sans habillage |
| … conformes (≥ 3 tuiles, pas en coin, poteaux de porte à la rotation 0 ou terrain, franchissables 2×2) | **1758 / 1758** |
| … dont jugées sur la ligne d'enceinte ; largeur d'ouverture moyenne, min | 1313 ; 12.4, 3 |
| … tuiles de la ligne qui bordent l'ouverture : poteau de porte / terrain / semis / autre | 2518 / 124 / 0 / 0 |
| … couloirs qui ne croisent pas une partie bâtie de la ligne (couloir intérieur, côté non bâti d'une enceinte partielle) | 445 |
| Pièces de mur `.tall` posées (terrasses) ; au sud du centre | 386 ; **0** |
| Pièces > 1,2 avec une tuile protégée dans l'ombre | **0** |
| Cellules bloquées sur tuile réservée (NAV-10) | **0** |
| Cartes dont la garde taillerait après habillage | **0** |
| Anciens props thématiques dans une salle habillée | 0 |

## 6. Budget (A7, B5)

Poses seules — maillages sources par carte : moyenne 22.1, max 30 ; triangles : moyenne 9619, max 19013.

**Semis + poses (`legacyBudget`)** — maillages sources : moyenne **26.5**, max **35** (plafond 35) ; triangles : moyenne **19375**, max **32115** (plafond 85 000) ; cartes hors budget : 0. Instances du semis : moyenne 120.

## 7. Coût (A10)

| Mesure (ms, terrasses) | moyenne | p95 | max |
|---|---|---|---|
| Génération complète avec habillage | **30.9** | **44.8** | 101.0 |
| … dont étapes 9 à 15 (marchabilité, squelette, habillage), toutes passes | 23.3 | 36.1 | 70.2 |
| Génération sans habillage (`architecture: false`) | 8.6 | 9.4 | 10.8 |

Machine : Node v26.9.0, darwin/arm64 ; mesure prise sans contrôle de la charge. Durée totale de la sonde : 16.0 s.
