# Crédits

## Modèles 3D et textures

Tous les packs ci-dessous sont sous licence **CC0 1.0** (domaine public, http://creativecommons.org/publicdomain/zero/1.0/). Le crédit n'est pas obligatoire ; il est donné ici par courtoisie et pour la traçabilité.
Téléchargés depuis les archives GitHub de l'auteur par `tools/spikes/h0/fetch-assets.sh`, le 18/12/2026.

| Pack | Auteur | URL | Licence | Version | Utilisation dans herocraft |
|---|---|---|---|---|---|
| KayKit : Dungeon Remastered | Kay Lousberg (www.kaylousberg.com) | https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0 — https://kaylousberg.itch.io/kaykit-dungeon-pack | CC0 1.0 | 1.0 (dépôt GitHub, HEAD récupéré le 18/12/2026) | Kit d'habillage (`public/kit/`) : murs, piliers, tonneaux, caisses, torche, gravats ; texture recopiée dans l'atlas fusionné |
| KayKit : Halloween Bits | Kay Lousberg (www.kaylousberg.com) | https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0 — https://kaylousberg.itch.io/halloween-bits | CC0 1.0 | 1.0 (dépôt GitHub, HEAD récupéré le 18/12/2026) | Kit d'habillage : clôtures, autel, lanterne, banc, pierre tombale, arbres ; texture recopiée dans l'atlas fusionné |
| KayKit : Medieval Hexagon Pack | Kay Lousberg (www.kaylousberg.com) | https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 — https://kaylousberg.itch.io/kaykit-medieval-hexagon | CC0 1.0 | 1.0 (dépôt GitHub, HEAD récupéré le 18/12/2026 par `tools/kit/fetch-packs.sh`, archive de 7,9 Mo) | Kit d'habillage (P3) : maison `building_home_A_red` (pièce `hex.house.small`) ; texture recopiée dans l'atlas fusionné (quart bas-gauche), dont les cases de couleur servent aussi aux pièces générées (verts, pierre, toits, enduit) |
| KayKit : Adventurers Character Pack | Kay Lousberg (www.kaylousberg.com) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | CC0 1.0 | 1.0 (dépôt GitHub, HEAD récupéré le 18/12/2026) | Héros (`public/characters/knight.glb`, 427 912 octets) : Knight, allégé par `tools/characters/build-knight.mjs` (animations Idle, Running_B et Running_A seules, armes non portées retirées) ; non modifié par ailleurs |

Les pièces `gen.*` du kit (palissade et ses modules d'une tuile et angles, poteaux de porte, tentes, abri, totem, feu, bannière, ponton, pont, colonnes, maisons 2×2 et 3×3, tour, puits, étal, charrette, stèle, autel, marches, socles, arbres, rochers, buisson) ainsi que `hlw.fence.1` et `hlw.fence.corner` sont générées en code par `tools/kit/lib/procgen.mjs` et n'utilisent que des cases de couleur des textures Dungeon, Halloween Bits (pierre et fer de la clôture) et Medieval Hexagon.
