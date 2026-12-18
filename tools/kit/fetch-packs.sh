#!/usr/bin/env bash
# P3 — télécharge les packs KayKit CC0 supplémentaires du kit (GitHub de l'auteur, organisation
# KayKit-Game-Assets) dans le cache d'assets ignoré par git, à côté de ceux de H0.
# Usage : bash tools/kit/fetch-packs.sh [<cache>]   (défaut : tools/spikes/h0/.cache)
# Rejouable : un pack déjà présent est sauté (FORCE=1 pour retélécharger).
# Données non fiables : on ne fait qu'extraire (tar sans propriétaires), rien n'est exécuté.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CACHE="${1:-$HERE/../spikes/h0/.cache}"
mkdir -p "$CACHE"
CACHE="$(cd "$CACHE" && pwd)"
fetch() { # <nom-local> <dépôt GitHub>
  local name="$1" repo="$2" dest="$CACHE/$1"
  if [[ -d "$dest" && -z "${FORCE:-}" ]]; then echo "[skip] $name"; return; fi
  rm -rf "$dest" "$CACHE/$name.tar.gz"; mkdir -p "$dest"
  echo "[get] $repo"
  curl -fsSL --retry 2 -o "$CACHE/$name.tar.gz" "https://codeload.github.com/KayKit-Game-Assets/$repo/tar.gz/HEAD"
  ls -l "$CACHE/$name.tar.gz"
  tar -xzf "$CACHE/$name.tar.gz" -C "$dest" --strip-components=1 --no-same-owner
  rm -f "$CACHE/$name.tar.gz"
}
fetch hexagon KayKit-Medieval-Hexagon-Pack-1.0
echo "OK -> $CACHE"
