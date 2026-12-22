# Reprise du générateur d'architecture pour le plateau 72×40 avec eau (v1.3, `GEN_VERSION` 7)

> Rédigé par IA (Claude Code), le 22/12/2026. Non relu par un humain.
> Sonde rejouable : `npx vite-node tools/probes/reprise-architecture-72x40.ts mesure <étiquette>`, puis
> `… tableau avant apres` (tableau.md, diagnostic-avant.md, diagnostic-apres.md) et `… vues apres avant` (vues et planches).
> « avant » = code de la branche avant la reprise (commit a10a8e1, extrait dans un répertoire temporaire), « après » = cet
> état ; mesurés dans la même passe, sur la même machine (partagée et chargée : les temps sont indicatifs).

Échantillons : **A** = graines des tests (s0…s199, plus s0…s49 × 4 cataclysmes forcés ; liberté de mouvement sur s0…s199) ;
**B** = vérification croisée (s200…s399, plus s200…s249 × 4 ; liberté sur s200…s399). Rien n'a été réglé sur B.

## 1. Diagnostic (avant tout réglage)

### 1.1 Pourquoi les enceintes complètes ont plus de 2 ouvertures (échantillon A, 193 enceintes complètes bâties)

Chaque tuile NON fermée de la ligne d'enceinte (mesure `closedLine` de l'oracle) a reçu une cause, en observant le générateur
sans le modifier (statut de chaque tuile, portes retenues, refus du moteur par tuile). Une ouverture est une PORTE si elle
contient une tuile de porte voulue (couloir, squelette, allée), une BRÈCHE sinon.

| décomposition (A, avant) | enceintes | part |
|---|---:|---:|
| ≤ 2 ouvertures | 75 | 38,9 % |
| > 2 ouvertures parce que la salle a ≥ 3 PORTES (couloirs, chemins du squelette) | 69 | 35,8 % |
| … dont salles à ≥ 3 embouchures de couloir | 26 | 13,5 % |
| > 2 ouvertures avec ≤ 2 portes : les BRÈCHES font la différence | 49 | 25,4 % |
| (≥ 3 portes ET au moins une brèche) | 32 | 16,6 % |

| cause dominante des 128 brèches (A, avant) | part |
|---|---:|
| refus `pocket` du moteur (le mur isolerait plus de 8 ancres : recoin) | 71,1 % |
| eau peu profonde ou berge sur la ligne (ne porte pas de mur) | 25,8 % |
| tronçon court abandonné ou élargissement de porte | 3,1 % |
| refus `relief`, `occlusion`, `reserved`, `overlap` | 0 (ils coupent un module de 2 en deux modules de 1, sans laisser de trou) |

Recoins des refus `pocket` (100 graines, 22 enceintes concernées) : la région isolée est bordée par les murs de la salle (22),
par le **semis** (arbres, rochers : 19), le bord de la carte (16), le terrain (9), une pièce de la salle (8) ; 7 recoins
font plus de 20 ancres.

Portes : 155 portes « squelette hors couloir » (un chemin du squelette coupe la ligne loin de tout couloir : terrain ouvert
du 72×40, couloirs de sortie absents de `map.corridors`), 198 « couloir de la salle », 67 autres.

### 1.2 Pourquoi les portes sont plus larges (5,62 en moyenne sur A)

| tuiles ouvertes des portes (A, avant) | part |
|---|---:|
| fenêtre de 3 tuiles d'une traversée | 33,7 % |
| squelette (tuiles réservées, forcément ouvertes) | 31,0 % |
| élargissement à 3 ou tronçon court abandonné entre deux portes | 21,7 % |
| allée de porte entière (**repli « porte large »**) | 10,3 % |
| autres | 3,3 % |

La cause première est le **repli « porte large »** : 73 des 193 enceintes complètes bâties (38 %) n'ont tenu qu'en portes
larges, et **145 variantes à enceinte complète n'ont eu AUCUN mur** (gabarit `reduced`, invisibles dans C1). Sur 60 graines
(sonde de passage), la porte de 3 échouait à la garde des portes pour deux raisons :

| échec de la porte de 3 (60 graines) | cas |
|---|---:|
| la ligne longe l'embouchure d'un couloir large : le mur en prend une partie, et l'oracle exigeait l'embouchure entière libre (règle contradictoire avec « un couloir large peut être muré de part et d'autre de sa porte ») | 42 |
| fenêtre de 3 mal placée (pas d'allée calculée, ou fenêtre là où le héros 2×2 ne traverse pas) | 27 |

Ce qui n'est PAS en cause : le stock de pièces (38 tentatives de pose de mur par enceinte en moyenne, 77 au plus, pour un
plafond de 160) ; la largeur des couloirs en elle-même (une embouchure de 7 reçoit bien une porte de 3 quand la fenêtre est
bien placée).

## 2. Ce qui a été changé (générateur d'architecture v1.3) et pourquoi

| changement | fichier | cause visée |
|---|---|---|
| Porte d'un couloir de la salle choisie en **simulant la traversée 2×2** de l'oracle, la ligne supposée murée (fenêtre de 3, puis 4, puis 5 tuiles) ; tout couloir qui croise la ligne y garde une porte sur ses propres tuiles | `enclosure.ts` | fenêtre mal placée (27 cas / 60 graines) ; couloir muré en cul-de-sac |
| Oracle : l'embouchure d'un couloir large peut être en partie murée quand la ligne la longe (traversée 2×2 exigée, embouchure non entièrement bouchée) | `audit.ts` (`gateChecks`) | règle contradictoire (42 cas / 60) |
| Rectangle : l'eau peu profonde compte comme forcément ouverte ; parmi les 12 meilleurs rectangles, le premier dont la ligne murée n'isole pas plus de 8 ancres (terrain, **semis**, bord de carte) | `audit.ts` (`lineCost`, `pocketAnchors`, `chooseRect`) | brèches d'eau (25,8 %) et de recoin (71,1 %) |
| Le rectangle retenu est écrit dans le compte rendu (`architecture.rooms[].rect`) et relu par l'oracle | `index.ts`, `audit.ts`, `types.ts` | le choix lit désormais le semis, que les poses modifient |
| **Salle-carrefour** étendue : une variante à enceinte complète dont le plan d'enceinte, sur la carte avant habillage, prévoit plus de 2 ouvertures prend la variante ouverte de son thème | `index.ts` (`settleVariant`, `MAX_PLANNED_OPENINGS`) | salles à ≥ 3 portes (35,8 %) |
| **Goulets** : après l'enceinte, une position des chemins objectif/sorties où un héros arrêté coupe le passage, créée par la salle, fait reprendre l'enceinte avec les ouvertures voisines élargies à 5 (`WIDE_DOOR`), puis en portes larges, puis l'annule ; après les props, les props sont annulés | `chokepoints.ts`, `index.ts` | une porte de 3 sur le chemin de l'objectif est un goulet (sans ce contrôle : 20,5 % de cartes coupées au lieu de 14,5 %) |
| **Capacité** : une salle qui tenait 4 héros mobiles les tient encore après l'enceinte et après les props | `chokepoints.ts`, `index.ts` | 1 salle sur 1 200 perdait cette capacité (s393) |
| Aucune pièce bloquante à 3 tuiles ou moins du carré de départ (`SPAWN_CLEARANCE`) | `index.ts` | les props de l'avant-poste collés au départ (sans cette règle : 67,5 % de cartes où les 4 héros passent, au lieu de 69,5 %) |

Contrôles de goulets et de capacité : franchissabilité de la carte AVANT habillage plus les poses de la salle seule ; le
verdict ne dépend pas des autres salles (DET-1 : témoin A8 vert, 0 couplage sur 900 comparaisons en 72×40, 2 couplages par
occupation sur 860 en 54×30, aucune exception nommée par graine). Toute pose passe toujours par `DressingSession.tryPlace` ;
le générateur ne mute aucune tuile.

Pistes évaluées et écartées par la mesure : trier les rectangles d'abord par nombre de passages (pas de gain : 0,364 contre
0,413 sur 40 graines) ; compter les passages (couloirs, squelette) sur la ligne pour la salle-carrefour (sous-estime les
portes : sur 60 graines, 19 des 42 enceintes complètes avaient plus de 2 ouvertures avec 2 passages prévus au plus) —
remplacé par le plan d'enceinte lui-même ; contrôle
des goulets sur la carte entière (dépend des autres salles : contraire à DET-1) — remplacé par le contrôle salle par salle.
Non essayé : éléments bas « franchissables à la vue mais pas au pas » pour fermer les brèches (une brèche de recoin est
refusée parce que la fermer isole des ancres ; un élément bloquant serait refusé de même).

Étapes mesurées, cumulées (A ; entre parenthèses B), part des enceintes complètes à ≤ 2 ouvertures :
avant 0,389 (0,339), largeur 5,62 (5,25) ; + portes simulées et règle d'embouchure de l'oracle : 0,392 (0,381), largeur
4,18 (4,32), mais 283 (289) enceintes complètes bâties au lieu de 193 (183) — les salles difficiles, jusque-là sans mur,
entrent dans la mesure ; + contrôle des goulets : 0,391 (0,384) ; + eau et recoins (semis compris) et une première
salle-carrefour par comptage des passages : 0,474 (0,478) ; salle-carrefour par plan d'enceinte : **0,749 (0,731)** —
la même chose sans le semis dans le contrôle des recoins donnait 0,626 (0,589).

## 3. Avant / après

### Échantillon A (graines des tests)

| mesure | avant | après |
|---|---:|---:|
| C1 portes jugées ; largeur moyenne (seuil d'origine ≤ 5) | 539 ; 5,62 | 499 ; **4,60** |
| C1 portes de 3 tuiles ; de plus de 5 tuiles | 54,2 % ; 31,2 % | 52,1 % ; 29,3 % |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures | 193 ; 75 | 171 ; **128** |
| C1 part à ≤ 2 ouvertures (seuil d'origine ≥ 0,55) | 0,389 | **0,749** |
| C1 ouvertures moyennes ; fermeture moyenne | 2,87 ; 0,740 | 2,18 ; 0,807 |
| Variantes complètes : bâties (`full`) ; sans mur (`reduced`) | 193 ; 145 | 171 ; 14 |
| Variantes retenues (s0…s199) : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 88 / 112 ; 82 / 118 | 53 / 147 ; 48 / 152 |
| Enceintes en repli « porte large » | 134 | 14 |
| C2 ancres perdues (total ; max par carte, seuil ≤ 2 %) | 0,12 % ; 1,52 % | 0,11 % ; 1,03 % |
| C3 villages avec bâtiment (≥ 0,75) | 0,958 | 0,953 |
| C4 tour ou maison 3×3 (≥ 0,20) | 0,910 | 0,902 |
| C5 enceintes avec > 2 props de nature (0) | 0 | 0 |
| Budget : maillages max (≤ 35) ; triangles kit + semis max (≤ 45 000) ; moyenne | 35 ; 43 436 ; 24 865 | 34 ; 40 395 ; 26 903 |
| Draw calls estimés : max (≤ 60) ; moyenne | 38 ; 30,2 | 37 ; 31,4 |
| Solutions cassées ; `navRepairs.afterDressing` non vide | 0 ; 0 | 0 ; 0 |
| Liberté : salles à thème qui tiennent 4 héros mobiles | 100,0 % | 100,0 % |
| Liberté : cartes où les 4 héros passent | 69,5 % | **85,5 %** |
| Liberté : cartes où un héros arrêté coupe une sortie ou l'objectif | 14,5 % | **12,0 %** |
| Refus `pocket` ; `relief` ; `overlap` (s0…s199) | 1 452 ; 1 225 ; 137 | 1 000 ; 1 252 ; 170 |

### Échantillon B (vérification croisée)

| mesure | avant | après |
|---|---:|---:|
| C1 portes jugées ; largeur moyenne | 480 ; 5,25 | 493 ; **4,37** |
| C1 enceintes complètes bâties ; dont à ≤ 2 ouvertures | 183 ; 62 | 175 ; **128** |
| C1 part à ≤ 2 ouvertures | 0,339 | **0,731** |
| C1 fermeture moyenne | 0,740 | 0,811 |
| Variantes complètes : `full` ; `reduced` | 183 ; 142 | 175 ; 24 |
| Variantes retenues : camp.fort / camp.open ; sanctuary.closed / sanctuary.circle | 84 / 116 ; 81 / 119 | 53 / 147 ; 42 / 158 |
| C2 ; C3 ; C4 ; C5 | 0,10 % / 0,73 % ; 0,958 ; 0,910 ; 0 | 0,11 % / 1,04 % ; 0,948 ; 0,895 ; 0 |
| Budget : maillages max ; triangles max ; draw calls max | 34 ; 42 325 ; 37 | 35 ; 41 665 ; 38 |
| Solutions cassées ; `afterDressing` | 0 ; 0 | 0 ; 0 |
| Liberté : 4 héros mobiles par salle ; 4 héros passent ; un héros coupe | 100,0 % ; 68,5 % ; 15,5 % | 100,0 % ; **86,5 %** ; **11,0 %** |

### Budgets (sonde `integration-large-measure.ts`, s0…s29, exécutée sur des copies avant / après)

| mesure | avant (moy. ; max) | après (moy. ; max) | budget |
|---|---:|---:|---:|
| triangles kit + semis | 25 206 ; 36 978 | 27 103 ; 38 338 | ≤ 45 000 |
| draw calls estimés (1 + sources + gabarits) | 31 ; 34 | 32 ; 35 | ≤ 60 |
| triangles du terrain | 8 056 ; 8 434 | 8 056 ; 8 434 | ≤ 10 000 |

### Temps de génération

Machine chargée par un autre agent (charge moyenne 20 à 70) : les temps murs varient du simple au double d'une passe à
l'autre (sonde : 215 → 198 ms sur A, 151 → 192 ms sur B). Mesure plus robuste : **temps CPU** de `MapGenerator.generate`,
s0…s39, trois tours alternés avant / après : moyenne 232, 231, 241 ms avant ; 275, 249, 263 ms après, soit **+10 à +12 %**
(médiane 204–223 → 238–241 ms). Le surcoût vient des contrôles de goulets et de capacité et du choix de rectangle sans recoin.

## 4. Seuils

| témoin | avant la reprise | après | mesure (A ; B) | raison |
|---|---|---|---|---|
| C1 largeur moyenne des portes (`architecture.test.ts`) | ≤ 6 | **≤ 5** (origine) | 4,60 ; 4,37 | rétabli, marge 0,4 |
| C1 part des enceintes complètes à ≤ 2 ouvertures | ≥ 0,36 | **≥ 0,60** (cible du brief, au-dessus de l'origine 0,55) | 0,749 ; 0,731 | marge 0,13 |
| C1 fermeture moyenne | ≥ 0,70 | **≥ 0,75** | 0,807 ; 0,811 | relevé, marge 0,06 |
| C5 portails ancrés posés sur 50 cartes (`dressing-engine.test.ts`) | ≥ 35 | **≥ 38** | 39 (14 fermetures détectées) | **ne tient pas l'origine (40)** : voir ci-dessous |

**C5 (portails ancrés)** : ce témoin travaille sur des cartes NUES (`architecture: false`) ; le générateur d'architecture
n'y joue aucun rôle et la mesure n'a pas bougé (39). L'écart à 40 vient du préréglage `large` (couloirs de 5 et 7 tuiles :
moins de brèches de 5 tuiles bordées des deux côtés). Seuil relevé à 38 (mesure moins une carte).

Aucun seuil n'a été baissé. Les empreintes figées de `board-identity.test.ts` (12 cartes 54×30 et 12 cartes 72×40) ont été
régénérées pour `GEN_VERSION` 7 ; celles des cartes nues de `architecture.test.ts` sont inchangées (cartes nues identiques).

## 5. Vues de dessus (s3, s17, s42, s211, choisies avant de voir le résultat)

`planche-<graine>.png` : avant en haut, après en bas ; `vue-<graine>-<avant|apres>.png` séparées. Légende : sol vert (plus clair
= plus haut), salles beige clair, couloirs ocre, eau bleue (foncé = profonde), falaise brune, semis bloquant = petit carré vert
foncé, squelette = points jaunes ; murs noirs, poteaux de porte rouges, bâtiments violets, ancres roses, props orange, pièces
non bloquantes jaune pâle. Tuiles non fermées de la ligne d'enceinte, par ouverture entière : cadre cyan = porte (l'ouverture
contient du squelette ou touche un couloir), magenta = brèche, gris fin = côté non bâti d'une enceinte partielle. Défaut de
légende : les côtés est et ouest d'un village (amorces de 3 à 5 tuiles) comptent comme bâtis, leur partie sans amorce
apparaît donc en cyan ou magenta.

Ce que montrent réellement les images :

- **s3** : seul le camp fortifié (salle 2, en haut à droite) a une enceinte, avant comme après, avec les mêmes 2 ouvertures.
  Défauts visibles dans les deux : la porte du sud-ouest **contourne l'angle** (porte en L de 7 tuiles : 4 de la porte de
  couloir, 3 du squelette) ; une **brèche de 2 tuiles** reste sur le côté est (x = 68, y = 1–2), recoin entre le mur, la
  bande de bord et deux arbres, que le moteur refuse de fermer et que le choix du rectangle n'a pas su éviter. Le village
  (salle 3) reste sans mur dans les deux (`reduced`).
- **s17** : la cour de ruine (salle 2, en haut à droite) change de rectangle (plus étroit ; bâtie au nord et à l'ouest au
  lieu du nord et de l'est), porte de 3 nette à l'ouest. Le village (en haut à gauche, mur nord avec bâtiments intégrés)
  est inchangé. En bas à gauche, l'amas de tonneaux de l'avant-poste s'est écarté du départ (règle `SPAWN_CLEARANCE`).
- **s42** : quasi identique. Le camp fortifié (salle 2, à droite) garde 2 portes de 3 tuiles ; ruine à gauche et village au
  centre inchangés à l'œil.
- **s211** : le sanctuaire clos (salle 1, au centre en haut), qui avait 5 ouvertures en portes larges, devient un **cercle de
  stèles sans clôture** (salle-carrefour). Le camp fortifié (salle 2) garde 2 portes, dont une de **7 tuiles** (chemin du
  squelette et porte de couloir voisins, fusionnés par l'abandon du tronçon court entre eux). La cour de ruine (salle 5)
  passe de 3 à 2 ouvertures. Le village (salle 3, en bas à gauche), sans mur avant, est maintenant bâti : son **côté nord est
  haché** (8 ouvertures : portes, poteaux, bâtiments et tronçons courts alternés), l'enceinte partielle la moins lisible des
  quatre cartes.

En résumé, sur ces quatre cartes, les enceintes complètes déjà bâties changent peu ; le gain mesuré vient surtout des salles
qui n'avaient aucun mur (145 → 14 variantes complètes sans mur sur A) et des salles-carrefours passées en variante ouverte.
Défauts encore visibles : portes en L autour d'un angle, portes de 7 tuiles par fusion de deux portes voisines, brèches de
recoin, côté nord haché d'un village.

## 6. Propositions qui relèvent du propriétaire

1. **Moins d'enceintes fermées, mieux fermées.** La salle-carrefour fait passer `camp.fort` de 88 à 53 et `sanctuary.closed`
   de 82 à 48 sur s0…s199 (tirées : la moitié des camps et des sanctuaires). Les salles reliées à 3 couloirs (salles 1, 3 et 4
   de la topologie de référence, plus les salles des couloirs de sortie) ne peuvent pas avoir 2 ouvertures au plus. Garder
   davantage d'enceintes complètes demanderait de changer la topologie (`REFERENCE_CONNECTIONS`) ou d'accepter 3 portes.
2. **Largeur des couloirs** (`large` : 5 et 7) : le générateur compense seul pour C1 ; **inutile de la changer pour C1**. Elle
   reste la cause du témoin C5 (39 portails ancrés au lieu de 40, cartes nues) : rétablir 40 demande soit des couloirs plus
   étroits, soit un portail de test plus large que 5 tuiles.
3. **Brèches de recoin restantes** (26 % des enceintes complètes : 100 % des enceintes à > 2 ouvertures, cause `pocket`) :
   les fermer demanderait de tolérer de plus grands recoins (`POCKET_TOLERANCE`, aujourd'hui 8 ancres), ce qui retire de
   l'espace jouable (C2), ou de dégager le semis qui ferme le recoin (le moteur refuse tout raccourci : non essayé).

## 7. Non vérifié

- Rendu 3D réel des enceintes (aucune capture dans le jeu) : seules les vues schématiques ont été regardées.
- Draw calls réels dans le navigateur (`integration-large-capture.ts`) : seule l'estimation hors navigateur est rapportée.
- Temps de génération sur une machine calme.
- Effet des contrôles de goulets sur les autres plateaux que `large` et `actuel` (`carre`, `grandCarre`).

## 8. Codes de sortie (dernière passe)

- `npx tsc --noEmit` : 0.
- `npx vitest run` : 0 — 315 tests sur 315 (23 fichiers). Passe précédente : 1 échec, `navigation-socle.test.ts`
  « porte la version du générateur » (attendait `GEN_VERSION` 6), corrigé à 7 ; aucun dépassement de délai.
- `npm run build` : 0.
