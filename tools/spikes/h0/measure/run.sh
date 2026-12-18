#!/bin/sh
# Rejoue les mesures H0 (stdlib Python, mode isolé, cwd hors du cache d'assets).
set -e
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
C=$ROOT/tools/spikes/h0/.cache
OUT=$ROOT/tools/probes/reports/h0
cd /tmp
export MEASURE_CMDLINE="sh $ROOT/tools/spikes/h0/measure/run.sh"
python3 -I $ROOT/tools/spikes/h0/measure/gltf_measure.py all \
  --json $OUT/mesures-fichiers.json --md $OUT/mesures-fichiers.md \
  $C/dungeon/addons/kaykit_dungeon_remastered/Assets/gltf/*.glb \
  $C/halloween/addons/kaykit_halloween_bits/Assets/gltf/*.gltf \
  $C/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf/*.glb
