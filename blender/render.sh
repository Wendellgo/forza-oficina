#!/bin/sh
# Renderiza as cenas e gera os vídeos em ../public/patio
cd "$(dirname "$0")"
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
OUT=../public/patio; mkdir -p quadros "$OUT"
roda() { "$B" -b --factory-startup --python-exit-code 1 --python elevador.py -- "$1" "$2" "quadros/$3" > quadros/$3.log 2>&1 || { echo "falhou $3"; exit 1; }; }
video() { ffmpeg -y -loglevel error -framerate 24 -i "quadros/$1/%03d.png" $2 -c:v libx264 -crf 21 -pix_fmt yuv420p -movflags +faststart "$OUT/$3.mp4"; }
roda livre hatch livre; cp quadros/livre/000.png "$OUT/livre.png"; echo livre
for t in hatch sedan suv picape van; do
  for c in sobe servico espera; do
    roda $c $t $c-$t; video $c-$t "" $c-$t; echo "$c-$t pronto"
  done
  video sobe-$t "-vf reverse" desce-$t
done
echo FIM
