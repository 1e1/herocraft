# Données A3 (sans navigateur), 30 graines (s0…s29), relief continu

## Méthode du rivage (eau seule ; 8×8 points par tuile)

| méthode | eau : part couverte min ; p01 ; médiane | centres d'eau manqués | sec voisin : part couverte max ; p99 | centres secs touchés | courbure du rivage p50 ; p95 (1/tuile) | rivage à ±5° d'un axe |
|---|---|---:|---|---:|---|---:|
| a. escalier (tuiles) | 1 ; 1 ; 1 | 0 | 0 ; 0 | 0 | angles droits | 100 % |
| b. overlay.A, ligne 0 | 1 ; 1 ; 1 | 0 | 0.06 ; 0.03 | 0 | 0 ; 32.01 | 78 % |
| c. overlay.A moyennée sur 4 points à ±0,35 tuile | 0.91 ; 0.91 ; 1 | 0 | 0.94 ; 0.53 | 0 | 0 ; 3.03 | 37 % |
| d. B-spline approchante du masque, seuil 0,5 | 0.47 ; 0.53 ; 1 | 0 | 1 ; 0.34 | 1 | 0.39 ; 1.27 | 27 % |
| e. B-spline interpolante du masque, seuil 0,5 (retenue) | 0.75 ; 0.86 ; 1 | 0 | 0.22 ; 0.16 | 0 | 0.61 ; 1.7 | 30 % |

## Ce qui est affiché (champ codé sur 8 bits, test de profondeur contre le terrain)

| tuiles | n | min | p01 | p05 | médiane | max |
|---|---:|---:|---:|---:|---:|---:|
| gué (part affichée en eau) | 2338 | 0.75 | 0.84 | 0.89 | 1 | 1 |
| eau profonde | 1331 | 0.83 | 0.88 | 0.94 | 1 | 1 |
| … dont rivière, gué | 602 | 0.8 | 0.84 | 0.86 | 1 | 1 |
| … dont rivière, profonde | 141 | 0.83 | 0.84 | 0.86 | 1 | 1 |
| lave | 133 | 0.86 | 0.86 | 0.89 | 0.92 | 1 |
| sèche voisine d'eau (part affichée en fluide) | 3710 | 0 | 0 | 0 | 0 | 0.22 |
| sèche voisine de lave | 379 | 0 | 0 | 0 | 0.03 | 0.19 |
| sèche voisine d'une rivière | 1594 | 0 | 0 | 0 | 0.08 | 0.22 |

- Centres de tuiles fluides non affichés : **0** ; centres de tuiles sèches affichés en fluide : **0**.
- Gués affichés à moins de 50 % : 0 ; eau profonde affichée à moins de 75 % : 0 ; tuiles sèches affichées à plus de 25 % : 0.
- Lèvre (surface au-dessus du terrain là où le champ coupe l'eau), unités monde : médiane 0.042, p95 0.06, max 0.114 (1 unité ≈ 46 px en vue de jeu).
- Montée de l'eau affichée au-dessus de la surface de son étendue (suivi des berges hautes, dernière demi-tuile), unités : médiane 0, p95 0.106, p99 0.156, max 0.618 ; part des points d'eau affichés montés de plus de 0,1 : 5.3 %.
- Points d'eau affichés à moins de 5 mm (0,005 unité) au-dessus du terrain (risque de scintillement) : 0 % (0 / 245558).
- Triangles du maillage (eau + lave, jupes comprises) : min 250, médiane 380, max 612 ; dont jupes du bord max 8. Budget du plan : 1 500.
- Rivières : chute de surface d'une tuile à la suivante (unités) : médiane 0, p90 0.091, p99 0.279, max 0.459 ; 66 pas > 0,1 et 18 > 0,2 sur 702.
