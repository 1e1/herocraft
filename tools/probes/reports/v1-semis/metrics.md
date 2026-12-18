# V1-semis — draw calls et triangles, avant / après

Vue canonique 1600×900, mode terrasses, habillage activé, héros présent. Avant = export de `HEAD` (596df92), même page `tools/h5-demo/` ; après = branche `habillage/v1-semis`. Mesure : `SceneInstrumentation.drawCallsCounter` et `scene.getActiveIndices() / 3` après chargement du kit.

| Graine | Draw calls avant | Draw calls après | Triangles avant | Triangles après |
|---|---:|---:|---:|---:|
| s1 | 168 | 28 | 33879 | 31545 |
| s3 | 189 | 27 | 31082 | 26993 |
| s7 | 158 | 32 | 36482 | 33859 |
| s10 | 219 | 27 | 34784 | 29886 |
| s21 | 166 | 29 | 33197 | 29491 |
| s42 | 173 | 28 | 28582 | 26737 |

Cible ≤ 60 draw calls : atteinte sur les 6 graines.

Gros plans (après) : close-forest-s10 16 draw calls, 25454 triangles ; close-ruin-s1 22 draw calls, 30406 triangles.

Détail des maillages actifs (un par draw call) : `metrics.json`, `after.shots.<prise>.activeMeshes`.
