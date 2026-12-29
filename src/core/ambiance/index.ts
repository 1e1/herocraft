/**
 * [SPEC-SND-001…005] Module « ambiance sonore » du cœur (jalon A6 du plan d'ambiance, partie cœur). Aucun son n'est
 * joué ici : le client audio (graphe Web Audio, à venir) lit ces données.
 *
 * Ce que le client appelle :
 * - à chaque carte : `mapEmitters(carte, { atmosphere: état })` (liste regroupée, SND-1), `footGround(carte)` ;
 * - à chaque mise à jour (≈ 10 par seconde, et à chaque bruitage) : `ambianceMix(état, t)`, puis `emitterVoice(e,
 *   écoute, mix)` pour chaque lit et boucle, `ScatterScheduler.events(...)` pour les ponctuels (flux d'ambiance), et
 *   `VoicePolicy.update(t, demandes)` qui rend les voix à jouer, leur gain et leurs fondus (SND-2) ;
 * - pour chaque héros : `footfallsBetween(s0, s1, footstepGait(v))`, `materialAt(ax, ay)`, `footstepSound(matière, mix)`.
 */
export * from './sounds';
export * from './emitters';
export * from './mix';
export * from './voices';
export * from './footsteps';
export * from './simulate';
