import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    port: 3000,
    host: true
  },
  test: {
    // Les témoins parcourent des centaines de cartes : 5 s par défaut ne tient pas sur une machine chargée.
    testTimeout: 60_000,
    // Même raison pour les préparations (`beforeAll`) : 20 cartes 72×40 dépassent 10 s sur une machine chargée.
    hookTimeout: 60_000
  }
});
