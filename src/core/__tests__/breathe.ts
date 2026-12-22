/**
 * Rend la main à la boucle d'événements. À appeler dans les longues boucles synchrones des tests :
 * sans cela, le fil du test ne répond plus à vitest et la machine chargée fait expirer `onTaskUpdate`.
 */
export const breathe = () => new Promise<void>(r => setTimeout(r, 0));
