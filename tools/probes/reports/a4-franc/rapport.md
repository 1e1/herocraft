# A4 : le niveau franc retenu, nuit et brume corrigées (24/12/2026)

Décision du propriétaire : « ok pour les versions franc ». Spécifications : `[SPEC-ATM-007]` et `[SPEC-RND-007]`.

```
npx vite-node tools/probes/a4-rendu.ts franc <dossier hors dépôt> <étiquette>   # captures et contraste gué / profond
npx vite-node tools/probes/a4-rendu.ts planche <avant> <après> --sortie a4-franc
npx vite-node tools/probes/a4-rendu.ts nuit --sortie a4-franc                   # témoin de nuit, 6 graines
npx vite-node tools/probes/a4-rendu.ts lis --sortie a4-franc --accent franc
```

« Avant » désigne le niveau franc de f2899e5 (code extrait dans un dossier temporaire). Toutes les captures sont faites au même cadrage, en temps figé et en 1920×1080. Fichiers :
- `<graine>-<jeu|entiere>-<nuit|brume>.jpg` : planches avant / après ;
- `gros-plans/` : héros loin de tout feu, rive de nuit, chemin dans la brume, lac dans la brume.

## Ce qui change

- **Franc devient la référence.** Tout état autre que midi clair s'affiche au niveau franc sans le demander. `?accent=actuel|fort` reste disponible pour comparer. Midi clair est identique aux trois niveaux.
- **Héros, la nuit :**
  - une flaque de lumière chaude au sol sous lui (rayon 1,4 tuile) ;
  - un anneau lumineux à ses pieds (0,5 à 0,88 tuile), à la couleur du héros (`HERO_GLOW_COLOR`, chaude par défaut, à remplacer par la couleur d'anneau de chaque héros) ;
  - les feux ne l'éclairent plus en émissive en pleine nuit.
  
  J'ai essayé une émissive propre à 0,45, 0,3 puis 0,12 : chaque fois le héros devenait blafard et délavé. Je l'ai retirée.
- **Rive, la nuit :** écume du rivage un peu lumineuse, reflet clair sur le gué ; l'eau profonde reste sombre.
- **Pièces du kit, la nuit :** plancher de luminosité à 0,3 × albédo, qui garde leur silhouette.
- **Chemin, la nuit :** le chemin est légèrement éclairci. Le masque net est multiplié par le masque étendu pour qu'une porte isolée ne fasse plus de carrés clairs (vus dans une version intermédiaire).
- **Couloirs de la brume :** un masque de lisibilité étendu (flouté sur environ 2 tuiles), lu en un point déformé par un bruit et modulé en volutes. Le shader garde le maximum du masque net et du masque étendu : la brume s'amincit vers le chemin au lieu de s'arrêter net. Le masque ne peut que monter, donc LIS-1 et LIS-2 tiennent ; seuils inchangés.
- **Brume sur l'eau :** l'eau reçoit la moitié de la brume, et 80 % de moins sur la bande du rivage et du tombant gué | profond.
- **Arbres « translucides » :**
  - ce n'est pas un défaut de tri ni d'alpha : le kit est opaque ;
  - c'est la brume de hauteur qui teint le pied des arbres de la même couleur que le sol derrière ;
  - correction : le kit ne reçoit plus que 60 % de la brume.
- **Pluie :** inchangée ; les deux variantes (`?pluie=averses|voile`) restent accessibles.
- **Sonde :** elle attend désormais 3 images rendues après chaque changement d'atmosphère. Une variante de shader neuve se compile pendant une image longue, et j'avais constaté une capture qui montrait encore l'image précédente (fond de midi sous la pluie). Cela faussait COL-1 et pouvait toucher les mesures antérieures faites sans cette attente.

## Témoin de nuit (remplace LIS-3 la nuit, décision du 24/12/2026)

C'est une conséquence du choix du niveau franc : LIS-3 la nuit est structurellement bas, à 12,8 % / 8,6 % au niveau franc corrigé. Contraste WCAG médian, 6 graines. Le héros est mesuré 2 fois par graine et par vue (au départ, près du feu, et loin de toute lumière), image avec et sans lui (personnage, ombre, flaque et anneau compris). Chiffres « vue de jeu / vue entière » :

| élément | seuil retenu | midi | nuit franc | marge |
|---|---|---|---|---|
| héros / ce qu'il cache | ≥ 1,25 | 1,83 / 1,85 | **1,41 / 1,54** | +0,16 / +0,29 |
| chemin principal / sol voisin | ≥ 90 % de midi | 1,13 / 1,14 | 119 % / 117 % | +29 / +27 points |
| points clés / anneau voisin | ≥ 95 % de midi | 1,30 / 1,28 | 111 % / 113 % | +16 / +18 points |
| rive / sol sec voisin | ≥ 80 % de midi | 1,70 / 1,66 | 92 % / 94 % | +12 / +14 points |

Avant les corrections (franc de f2899e5), le héros était à 1,23 et la rive à 72 %. Le seuil du héros (1,25) est plus bas que le 1,5 que j'avais proposé dans `a4-accentuation`. La raison : le contraste WCAG s'effondre la nuit pour tout ce qui est sombre. Le héros tient avec une marge de 0,16, plus mince que les trois autres éléments. Une lueur plus forte le ferait monter (1,86 avec une émissive de 0,3), mais au prix d'un héros délavé. À trancher sur capture.

## Brume : contraste gué / eau profonde

Contraste WCAG médian entre tuiles voisines de gué et d'eau profonde, 6 graines, « vue de jeu / vue entière » :

| | médiane | 10ᵉ centile |
|---|---|---|
| midi (référence) | 3,35 / 3,35 | 1,08 / 1,98 |
| brume franche, avant | 1,85 / 2,03 | 1,09 / 1,55 |
| brume franche, après | **2,29 / 2,31** | 1,07 / 1,69 |

La médiane monte nettement. Le 10ᵉ centile de la vue de jeu ne bouge pas : ce sont les paires lointaines, en vue rasante.

## Lisibilité au niveau franc (`lis/lis-franc.md`)

- **LIS-3, sol seul, jeu / entière :**
  - midi : 72,7 / 72,6 % ;
  - pluie : 57,8 / 48,8 % ;
  - brume : **49,2 / 45,2 %** (41,2 / 39,9 % avant les corrections) ;
  - nuit : 12,8 / 8,6 %, remplacé par le témoin ci-dessus.
  
  Aucun seuil n'est touché de jour, sous la pluie et dans la brume.
- **LIS-4** suit LIS-3 à un point près.
- **LIS-1 / LIS-2 :** 6 cartes sur 6 pour les 4 états (brume : squelette 0,239, point clé 0,100).
- **COL-1 :** 0 pixel à midi, sous la pluie et dans la brume ; 0,09 % la nuit.

## Ce que montrent les captures (regardées)

**Nuit**
- Le héros garde ses couleurs (armure grise, cape rouge) au lieu d'être blafard. L'anneau doré à ses pieds le rend trouvable loin de tout feu (`gros-plans/*-heros.jpg`).
- Près du feu du départ, la flaque se fond dans la lumière du feu.
- La rive de chaque lac a un liseré clair, et l'eau profonde reste sombre (`*-rive.jpg`).
- Le réseau de chemins se lit comme des traces un peu plus claires, sans les carrés de la version intermédiaire.
- **Défaut :** l'anneau est une décalcomanie au sol ; sur une pente forte, il suit le relief et peut se déformer (non vu sur ces graines).

**Brume**
- Les lacs ne sont plus effacés : gué turquoise, eau profonde sombre, tombant et rive lisibles (`*-lac.jpg`).
- Les couloirs le long des chemins ont un bord fondu sur 1 à 2 tuiles, en volutes. Ils restent visibles comme des bandes plus claires, sans bord net (`*-chemin.jpg`).
- **Défaut :** le masque étendu amincit la brume sur une bande large autour de tous les chemins. En vue entière, la brume couvre donc un peu moins le plateau qu'avant (`s19-entiere-brume.jpg`).
- Les arbres ont le pied moins voilé.

## Défaut du jeu, budgets

- **Rendu sans paramètre :** midi clair, rendu inchangé. REG-1 rend le code 0 (0 pixel différent).
- **Pleine résolution au seuil 0 :** 1 et 5 pixels d'un niveau, sur s1 vue entière et au bord de l'eau de s21. Ce sont les endroits exacts du bruit du code d'origine.
- **Draw calls :** 0 ajouté.
- **Lectures de texture du terrain :** 12 sous `HC_BOARD_ATMOS` (le masque étendu remplace la lecture décalée d'overlay), 11 sinon.
- **Mémoire :** une texture de 144×80 en plus (46 Kio).

## Non vérifié

- Quatre héros : les uniformes ne portent qu'un héros (`hcHero`, `hcHeroGlow`).
- Mouvement des volutes et des bancs (temps figé).
- Anneau du héros sur une pente forte.
- Téléviseur et images par seconde.
