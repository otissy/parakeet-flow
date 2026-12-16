#!/bin/bash
# x86 Wine 8 container (debian:bookworm, linux/amd64 under qemu): runs WriteZipToSetup.exe and rcedit.exe (32-bit Windows
# tools) for the ARM build container. Wine 11 (WineHQ) does not start under qemu (anon_mmap_fixed page assert); 8.0 does.
set -uo pipefail
export DEBIAN_FRONTEND=noninteractive
dpkg --add-architecture i386
apt-get update -qq >/dev/null
apt-get install -y -qq --no-install-recommends wine wine64 wine32:i386 >/dev/null 2>&1 || apt-get -y --fix-broken install >/dev/null 2>&1
apt-get install -y -qq --no-install-recommends wine wine64 wine32:i386 >/dev/null 2>&1
mkdir -p /w/sqtemp /root/.local/share && ln -sfn /w/sqtemp /root/.local/share/SquirrelTemp
WINEDEBUG=-all wine cmd /c echo wine-ok
