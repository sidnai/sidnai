#!/bin/sh
# Ciblage canal 1 sur toute la France métropolitaine, département par département.
#
#   sh scripts/prospection/campagne-france.sh [dossier] [url-base]
#
# Reprend là où il s'est arrêté : un département déjà traité est sauté.
# Les DROM sont exclus : leurs carreaux INSEE utilisent d'autres projections.
# Ensuite : npx tsx scripts/prospection/fusionner.mts --dossier <dossier>
set -u
DOSSIER="${1:-prospection-data/france}"
URL_BASE="${2:-}"
FILOSOFI="${FILOSOFI:-prospection-data/insee/carreaux_200m_met.csv}"
export NODE_USE_ENV_PROXY=1 NODE_NO_WARNINGS=1
mkdir -p "$DOSSIER/dpe"

DEPS="01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 2A 2B"
i=21; while [ $i -le 95 ]; do DEPS="$DEPS $i"; i=$((i + 1)); done

for d in $DEPS; do
  if [ -f "$DOSSIER/$d/zones.csv" ]; then continue; fi
  echo "=== $d $(date +%H:%M:%S)"
  if [ ! -f "$DOSSIER/dpe/$d.ok" ]; then
    npx tsx scripts/prospection/telecharger-dpe.mts --departement "$d" --sortie "$DOSSIER/dpe/$d.ndjson" \
      | tr '\r' '\n' | tail -1 || { echo "ÉCHEC téléchargement $d"; continue; }
    touch "$DOSSIER/dpe/$d.ok"
  fi
  set -- --dpe "$DOSSIER/dpe/$d.ndjson" --filosofi "$FILOSOFI" --sortie "$DOSSIER/$d" --adresses
  if [ -n "$URL_BASE" ]; then set -- "$@" --url-base "$URL_BASE"; fi
  npx tsx scripts/prospection/cibler.mts "$@" | tail -2 || echo "ÉCHEC ciblage $d"
done
echo "=== terminé $(date +%H:%M:%S)"
