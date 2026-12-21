# Grille de relevé — essai sur téléviseur (jalon A0)

Une grille par téléviseur et par lancement. Recopier ce fichier, le remplir, le verser dans le dépôt avec la photo du récapitulatif et le JSON (`tools/tv-bench/results/`).

Pas besoin d'être spécialiste : recopier ce que la page affiche, et noter ce que vous **voyez** et **entendez**. Une case qu'on ne sait pas remplir reste vide ; ne rien deviner.

## 1. Le téléviseur

| Question | Réponse |
|---|---|
| Marque et modèle exact (étiquette au dos, ou Paramètres → Assistance → À propos) | |
| Année du modèle | |
| Taille de l'écran (pouces) ; UHD (4K) ou Full HD | |
| Système et version (Tizen x.y / webOS x.y) | |
| Version du logiciel du téléviseur | |
| Chromium (dans la ligne « Navigateur » du récapitulatif : nombre après `Chrome/`) | |
| Carte graphique (ligne « WebGL » du récapitulatif) | |
| Date et heure de l'essai | |
| Téléviseur allumé depuis combien de minutes avant l'essai | |

## 2. Le lancement

| Question | Réponse |
|---|---|
| Mode de lancement : navigateur intégré / application hébergée / application embarquée | |
| Premier essai de la journée, ou après un redémarrage complet du téléviseur | |
| Mode d'image (Standard, Dynamique, Cinéma…) | |
| Mode jeu actif ? | |
| Lissage de mouvement coupé ? | |
| Économie d'énergie coupée ? | |
| Le bouton OK a-t-il démarré l'essai du premier coup ? | |
| L'accueil signalait-il un essai précédent interrompu ? Lequel, à quel palier ? | |
| Le récapitulatif indique-t-il « envoyé au serveur » ? | |
| Durée totale de l'essai (montre en main) | |

## 3. Les paliers

Recopier les colonnes du récapitulatif. Puis, pour chaque palier, regarder l'écran pendant les 10 secondes de mesure :

- **Saccades** : l'image s'arrête-t-elle ou saute-t-elle ? Les héros, les particules, la pluie bougent-ils régulièrement ? (non / légères / fortes)
- **Son** (P14 à P16 seulement) : souffle régulier, ou craquements, claquements, coupures ? (régulier / craquements / coupures / pas de son)
- **Autre** : écran noir, image figée, téléviseur qui ne répond plus, retour au menu, ventilateur ou chauffe audible.

| Palier | Contenu | i/s moy. | médiane ms | p95 ms | > 33 ms % | draw calls | verdict affiché | Saccades | Son | Autre |
|---|---|---|---|---|---|---|---|---|---|---|
| P0 | canvas vide | | | | | | | | — | |
| P1 | terrain seul | | | | | | | | — | |
| P2 | + kit | | | | | | | | — | |
| P3 | + 4 héros | | | | | | | | — | |
| P4 | + eau factice | | | | | | | | — | |
| P5 | + sol lourd factice | | | | | | | | — | |
| P6 | + textures réécrites | | | | | | | | — | |
| P7 | + 100 particules | | | | | | | | — | |
| P8 | + 500 particules | | | | | | | | — | |
| P9 | + 2 000 particules | | | | | | | | — | |
| P10 | + pluie factice | | | | | | | | — | |
| P11 | + bloom | | | | | | | | — | |
| P12 | P3, échelle 1,5 | | | | | | | | — | |
| P13a | P3, anticrénelage coupé | | | | | | | | — | |
| P13b | P3, anticrénelage demandé | | | | | | | | — | |
| P14 | P3 + 8 voix | | | | | | | | | |
| P15 | P3 + 16 voix | | | | | | | | | |
| P16 | P3 + 32 voix | | | | | | | | | |
| P17 | P3 + calque HTML | | | | | | | | — | |
| P11-s1 | scène complète, graine s1 | | | | | | | | — | |
| P11-s10 | scène complète, graine s10 | | | | | | | | — | |

| P18 — génération ×10 | moyenne (ms) | max (ms) |
|---|---|---|
| | | |

Lignes « ÉCHEC » : recopier le message tel qu'il s'affiche.

## 4. Identité relevée par la page

Recopier depuis le haut du récapitulatif (ou laisser vide si la photo est jointe) :

| Ligne | Valeur |
|---|---|
| Écran (taille, dpr, canvas, rafraîchissement) | |
| WebGL (contexte, carte graphique, texture max, highp, ASTC / ETC2 / S3TC, anticrénelage accordé) | |
| Audio (fréquence, état après OK, latences) | |
| Mémoire | |

## 5. Règle de décision du plan

Source : `PLAN-AMBIANCE.md` § 9 et chapitre 12, Cours b et c. Un palier **tient** si la médiane est ≤ 15 ms (relevée à la période de l'écran), le p95 ≤ 20 ms et s'il y a moins de 1 % d'images au-delà de 33 ms. Un palier où l'on voit des saccades ou entend des craquements est compté comme ne tenant pas, quoi qu'affiche la page.

**Si P2 ne tient pas** : le problème est le kit ou le coût de base de l'image ; le plan d'ambiance s'arrête là et l'on revient à l'habillage.

**Si P2 tient**, lire les paliers dans l'ordre et appliquer la première ligne qui s'applique ; recommencer la lecture avec la coupe appliquée en tête :

| Constat | Ce qu'on coupe |
|---|---|
| P11 ne tient pas, P10 tient | 1. le post-traitement (pas de bloom) |
| P9 ne tient pas, P8 tient | 2. les particules : plafond 500 |
| P8 ne tient pas, P7 tient | 2. les particules : plafond 100 |
| P7 ne tient pas, P6 tient | 2. pas de particules |
| P3 à P6 ne tiennent pas, P12 tient | 3. la résolution de rendu : échelle 1,25, puis 1,5 |
| P5 ou P6 ne tient pas, P4 tient | 4. le détail du sol : couches du chapitre 07 C ramenées à A (pas de tableau de couches) |
| P4 ne tient pas, P3 tient | 4. le détail de l'eau |
| P3 ne tient pas, P2 tient | 5. le semis (le kit des poses reste) |
| P16 craque, P15 propre | 6. voix audio : 16 au plus |
| P15 craque, P14 propre | 6. voix audio : 8 au plus |
| P14 craque | son à revoir entièrement (format, nombre de sources) |
| P13b ne tient pas, P13a tient | anticrénelage coupé (`antialias: false`) |
| P17 nettement plus lent que P3 | interface à dessiner dans le canvas plutôt qu'en HTML |
| P18 : moyenne au-delà de 60 ms | génération à découper (budget du plan § 5.2) |
| P11-s1 ou P11-s10 nettement plus lent que P11 | noter la graine : la carte compte, le budget doit viser la pire |

Niveau de qualité qui en découle (chapitre 12, Cours c) : P9 tient → niveau 3 permis ; P8 tient → niveau 2 « vivant » ; seul P7 ou moins tient → niveau 1 « sobre ».

## 6. Remarques libres

(Tout ce qui a surpris : temps de chargement, écran noir au démarrage, son qui ne démarre pas, image différente entre deux essais, téléviseur chaud…)
