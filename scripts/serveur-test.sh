#!/bin/sh
# Redémarre proprement le serveur de test sur le port 3100.
pkill -9 -f "next-server" 2>/dev/null
sleep 1
nohup npx next start -p 3100 > /tmp/next.log 2>&1 &
