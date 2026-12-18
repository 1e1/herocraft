#!/usr/bin/env bash
# H0 — télécharge les packs KayKit CC0 (GitHub de l'auteur) dans tools/spikes/h0/.cache/<pack>/
# Rejouable : un pack déjà présent est sauté (FORCE=1 pour retélécharger).
# Données non fiables : on ne fait qu'extraire, rien n'est exécuté depuis les archives.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CACHE="$HERE/.cache"
mkdir -p "$CACHE"
fetch() { # <nom-local> <dépôt GitHub>
  local name="$1" repo="$2" dest="$CACHE/$1"
  if [[ -d "$dest" && -z "${FORCE:-}" ]]; then echo "[skip] $name"; return; fi
  rm -rf "$dest" "$CACHE/$name.tar.gz"; mkdir -p "$dest"
  echo "[get] $repo"
  curl -fsSL --retry 2 -o "$CACHE/$name.tar.gz" "https://codeload.github.com/KayKit-Game-Assets/$repo/tar.gz/HEAD"
  tar -xzf "$CACHE/$name.tar.gz" -C "$dest" --strip-components=1 --no-same-owner
  rm -f "$CACHE/$name.tar.gz"
}
fetch dungeon    KayKit-Dungeon-Remastered-1.0
fetch halloween  KayKit-Halloween-Bits-1.0
fetch adventurers KayKit-Character-Pack-Adventures-1.0
echo "OK -> $CACHE"
