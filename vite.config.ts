import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    port: 3000,
    host: true
  },
  test: {
    // Les témoins parcourent des centaines de cartes : 5 s par défaut ne tient pas sur une machine chargée.
    testTimeout: 60_000
  }
});
