#!/bin/bash
# native ARM build container: Mono, 7-Zip, Node 22.23.4 (official arm64 build, SHA-256 checked), shared Squirrel temp
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq >/dev/null
apt-get install -y -qq --no-install-recommends mono-complete p7zip-full ca-certificates curl xz-utils >/tmp/apt.log 2>&1 || { tail -5 /tmp/apt.log; exit 1; }
V=v22.23.4; F=node-$V-linux-arm64.tar.xz
cd /tmp && curl -fsSLO https://nodejs.org/dist/$V/$F && curl -fsSL https://nodejs.org/dist/$V/SHASUMS256.txt | grep " $F\$" | sha256sum -c -
mkdir -p /opt/node && tar -xJf $F -C /opt/node --strip-components=1
mkdir -p /w/sqtemp /root/.local/share && ln -sfn /w/sqtemp /root/.local/share/SquirrelTemp
chmod +x /w/tools/bin/*
echo "node $(/opt/node/bin/node -v) npm $(/opt/node/bin/npm -v) $(mono --version | head -1 | cut -c1-40) $(7z | sed -n 2p | cut -c1-30) docker $(docker version --format '{{.Client.Version}}/{{.Server.Version}}')"
