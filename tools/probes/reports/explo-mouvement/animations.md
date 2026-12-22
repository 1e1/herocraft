# Vitesse naturelle des animations du chevalier (KayKit Adventurers)

Généré par `npx vite-node tools/move-demo/probe-animations.ts`.

Hauteur du modèle à la pose de repos (Idle, image 0, mêmes maillages que l'asset du jeu) : 2.4538 unités ; affiché à 2.5 tuiles, soit 1 unité = 1.0188 tuile.

Méthode : cinématique directe à 240 Hz ; contact = le plus bas de la cheville et des orteils ; appui = contact à moins de ε du plus bas du cycle ; vitesse = pente de la position avant du contact par rapport au bassin pendant l'appui (moindres carrés). Valeur retenue : ε = 2 % de la hauteur, moyenne des deux pieds ; fourchette : ε = 1 à 3 %, chaque pied.

| animation | cycle (s) | vitesse sans glissement (tuiles/s) | fourchette | hauteurs de héros/s | foulée par cycle (tuiles) | part d'appui (g / d) | rebond du bassin (tuiles) |
|---|---|---|---|---|---|---|---|
| Walking_A | 1.07 | **0.83** | 0.77–0.85 | 0.33 | 0.88 | 43 % / 42 % | 0.06 |
| Walking_B | 1.07 | **0.83** | 0.79–0.86 | 0.33 | 0.89 | 45 % / 45 % | 0.06 |
| Walking_C | 1.60 | **0.57** | 0.37–0.57 | 0.23 | 0.91 | 41 % / 41 % | 0.06 |
| Running_A | 0.80 | **4.59** | 4.50–4.66 | 1.84 | 3.67 | 10 % / 10 % | 0.16 |
| Running_B | 1.07 | **2.39** | 2.35–2.40 | 0.96 | 2.55 | 17 % / 17 % | 0.08 |
| Walking_Backwards | 1.07 | **-0.83** | -0.85–-0.77 | -0.33 | -0.88 | 43 % / 39 % | 0.06 |

Bassin : déplacement horizontal maximal pendant le cycle 0.00 tuile (animations sur place, sans mouvement de racine). Pied le plus bas sous la base de repos : -0.00 tuile au pire (négatif = au-dessus).

## Les autres personnages du pack

| personnage | os | même liste d'os | même pose de liaison | animations | mêmes noms | Walking_A (t/s) | Running_A (t/s) |
|---|---|---|---|---|---|---|---|
| Barbarian | 41 | oui | oui | 76 | oui | 0.85 | 4.72 |
| Mage | 41 | oui | oui | 76 | oui | 0.76 | 4.16 |
| Rogue | 41 | oui | non | 76 | oui | 0.78 | 4.34 |
| Rogue_Hooded | 41 | oui | non | 76 | oui | 0.77 | 4.23 |
