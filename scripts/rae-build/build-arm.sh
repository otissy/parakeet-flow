#!/bin/bash
# Parakeet Flow installer: native ARM container; Wine calls go to the x86 Wine 8 container
set -euo pipefail
export PATH=/w/tools/bin:/opt/node/bin:$PATH
cd /w/src
echo "start $(date -u +%T)"
PF_BUILDS=/w/out node -r /w/tools/linux-shim.js scripts/build-installer.js
echo "BUILD-EXIT $? $(date -u +%T)"
