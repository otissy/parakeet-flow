#!/bin/bash
# Windows x64 dependencies for the Parakeet Flow installer, fetched on Linux (no install scripts run)
set -euo pipefail
cd /w/src
npm ci --ignore-scripts --no-audit --no-fund --os=win32 --cpu=x64
ELECTRON_INSTALL_PLATFORM=win32 ELECTRON_INSTALL_ARCH=x64 node node_modules/electron/install.js
npm --prefix llm-runtime ci --omit=optional --ignore-scripts --no-audit --no-fund --os=win32 --cpu=x64
npm --prefix mcp ci --ignore-scripts --no-audit --no-fund
ls node_modules/electron/dist/electron.exe node_modules/sherpa-onnx-win-x64/sherpa-onnx.node llm-runtime/node_modules/@node-llama-cpp/win-x64/package.json node_modules/@anthropic-ai/sdk/package.json
echo DEPS-OK
