# H5 — générateur d'architecture v1 : rapport de sonde

> Généré par `npx vite-node tools/probes/architecture-report.ts` le 2026-12-18. Graines : s0…s199 en terrasses (défaut), s0…s49 × 4 cataclysmes forcés, s0…s49 en mode organique.

## 1. Couverture par thème (terrasses, s0…s199)

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 200 | 41.0 % | 59.0 % | 0.0 % | 100.0 % |
| trésor → ruine | 200 | 89.0 % | 10.0 % | 1.0 % | 99.0 % |
| sanctuaire | 200 | 79.0 % | 21.0 % | 0.0 % | 100.0 % |
| atelier → village | 200 | 32.0 % | 16.0 % | 52.0 % | 48.0 % |
| départ → avant-poste | 200 | 94.5 % | 4.0 % | 1.5 % | 98.5 % |
| épicentre → sauvage | 200 | 47.5 % | 3.0 % | 49.5 % | 50.5 % |
| **thèmes forts (4)** | 800 | **60.3 %** | 26.5 % | 13.3 % | **86.8 %** |

Cataclysmes forcés (s0…s49 × CRATER, VOLCANO, RIFT, NONE) :

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 200 | 38.5 % | 61.5 % | 0.0 % | 100.0 % |
| trésor → ruine | 200 | 85.0 % | 14.0 % | 1.0 % | 99.0 % |
| sanctuaire | 200 | 81.5 % | 18.5 % | 0.0 % | 100.0 % |
| atelier → village | 200 | 30.0 % | 17.0 % | 53.0 % | 47.0 % |
| départ → avant-poste | 200 | 92.5 % | 7.0 % | 0.5 % | 99.5 % |
| épicentre → sauvage | 200 | 46.5 % | 2.5 % | 51.0 % | 49.0 % |
| **thèmes forts (4)** | 800 | **58.8 %** | 27.8 % | 13.5 % | **86.5 %** |

Mode organique (s0…s49, sans objectif de couverture) :

| Salle → thème | n | complète | réduite | nue | habillée |
|---|---|---|---|---|---|
| repaire → camp | 50 | 36.0 % | 64.0 % | 0.0 % | 100.0 % |
| trésor → ruine | 50 | 86.0 % | 12.0 % | 2.0 % | 98.0 % |
| sanctuaire | 50 | 72.0 % | 28.0 % | 0.0 % | 100.0 % |
| atelier → village | 50 | 34.0 % | 14.0 % | 52.0 % | 48.0 % |
| départ → avant-poste | 50 | 92.0 % | 6.0 % | 2.0 % | 98.0 % |
| épicentre → sauvage | 50 | 50.0 % | 4.0 % | 46.0 % | 54.0 % |
| **thèmes forts (4)** | 200 | **57.0 %** | 29.5 % | 13.5 % | **86.5 %** |

### Pourquoi un gabarit échoue (terrasses)

Étape où le gabarit complet puis le réduit ont échoué, par thème (une salle peut échouer au complet puis réussir au réduit).

| Thème | échecs (étape : nombre de salles) |
|---|---|
| camp | deps : 91 ; enclosure : 14 ; gates : 13 |
| outpost | props : 9 ; anchor : 2 ; empty : 1 |
| ruin | enclosure : 20 ; old-props : 2 |
| sanctuary | enclosure : 35 ; deps : 4 ; gates : 3 |
| village | anchor : 96 ; enclosure : 27 ; gates : 7 ; old-props : 6 ; empty : 2 |
| wild | anchor : 93 ; deps : 6 ; old-props : 6 |

## 2. Poses par carte (terrasses)

Moyenne **64.9**, médiane 62, min 33, max 111. Passes d'habillage (régénération pour rendre leurs props aux salles nues) : 1 passe : 186, 2 passes : 14, 3 passes : 0, 4 passes : 0.

Poses par rôle (moyenne par carte) : post 22.1, prop 15.5, anchor 8.8, ambient 8.3, corner 5.8, wall 2.7, nature 1.7.

## 3. Refus du moteur (terrasses, toutes passes)

20399 appels à `tryPlace` (102.0 par carte), 3821 refus (18.7 %). Les poses validées puis annulées par un repli comptent comme acceptées.

| Raison | refus | part des refus |
|---|---|---|
| `pocket` | 1622 | 42.4 % |
| `objective` | 1409 | 36.9 % |
| `occlusion` | 354 | 9.3 % |
| `overlap` | 222 | 5.8 % |
| `relief` | 214 | 5.6 % |

## 4. Composition (A3)

| Mesure | Valeur | Objectif |
|---|---|---|
| Salles habillées sans ancre dans la salle (toutes graines) | 0 / 1981 | 0 |
| Chaînes de mur (terrasses) : nombre, longueur moyenne en tuiles | 1288, **4.9** (médiane 4, max 27) | ≥ 3 (état de départ : 1) |
| Couverture de la couronne non réservée, salles complètes à enceinte | moyenne **73.9 %**, min 50.0 % (952 salles) | ≥ 50 % |
| Props bloquants en amas (touchent mur, ancre ou prop) | 2770 / 3106 = **89.2 %** | ≥ 60 % |

## 5. Raccords, portes, hauteurs (A4, A5, A6, NAV-10)

| Mesure (s0…s199 + cataclysmes) | Valeur |
|---|---|
| Sockets orphelins | **0** |
| Pièces d'enceinte (terrasses) : poteaux / modules et angles | 4420 / 1706 (72.2 % de poteaux) |
| Embouchures de salles à enceinte | 2759, dont 2590 franchissables sans habillage |
| … conformes (≥ 3 tuiles, pas en coin, encadrées, franchissables 2×2) | **2590 / 2590** |
| … largeur d'ouverture : moyenne, min | 5.9, 2 |
| … tuiles de couronne qui bordent l'ouverture : poteau de porte / terrain / obstacle du semis / autre | 2869 / 78 / 189 / 0 |
| … embouchures hors de la ligne d'enceinte (aucune tuile de couronne autour) | 428 |
| Pièces de mur `.tall` posées (terrasses) ; au sud du centre | 2306 ; **0** |
| Pièces > 1,2 avec une tuile protégée dans l'ombre | **0** |
| Cellules bloquées sur tuile réservée (NAV-10) | **0** |
| Cartes dont la garde taillerait après habillage | **0** |
| Anciens props thématiques dans une salle habillée | 0 |

## 6. Budget (A7)

Maillages sources par carte : moyenne 19.2, max **25** (plafond 35). Triangles du kit par carte : moyenne 9878, max **17116** (plafond 85 000).

## 7. Coût (A10)

| Mesure (ms, terrasses) | moyenne | p95 | max |
|---|---|---|---|
| Génération complète avec habillage | **30.8** | **47.0** | 66.9 |
| … dont étapes 9 à 15 (marchabilité, squelette, habillage), toutes passes | 23.0 | 36.8 | 56.8 |
| Génération sans habillage (`architecture: false`) | 8.7 | 9.4 | 11.3 |

Machine : Node v26.9.0, darwin/arm64 ; mesure prise sans contrôle de la charge. Durée totale de la sonde : 15.2 s.
