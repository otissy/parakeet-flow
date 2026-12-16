#!/bin/bash
# Parakeet Flow test build on Linux (rae-build, x86 container under qemu): stand-ins for the Windows-only build inputs.
set -euo pipefail
T=/w/tools; mkdir -p $T/roslyn; cd $T
V=3.11.0   # Microsoft.Net.Compilers.Toolset, the official Roslyn compiler (2021); its net472 csc.exe runs on Mono
if [ ! -f roslyn/tasks/net472/csc.exe ]; then
  curl -fsSL -o toolset.nupkg "https://api.nuget.org/v3-flatcontainer/microsoft.net.compilers.toolset/$V/microsoft.net.compilers.toolset.$V.nupkg"
  cat_url=$(curl -fsSL "https://api.nuget.org/v3/registration5-semver1/microsoft.net.compilers.toolset/$V.json" | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).catalogEntry')
  want=$(curl -fsSL "$cat_url" | node -pe 'const j=JSON.parse(require("fs").readFileSync(0,"utf8")); j.packageHashAlgorithm+" "+j.packageHash')
  have="SHA512 $(openssl dgst -sha512 -binary toolset.nupkg | base64 -w0)"
  [ "$want" = "$have" ] || { echo "toolset hash mismatch: $want vs $have"; exit 1; }
  echo "toolset $V hash ok"
  (cd roslyn && unzip -q ../toolset.nupkg 'tasks/net472/*')
fi
# what win32-typer.js calls: <WINDIR>/Microsoft.NET/Framework64/v4.0.30319/csc.exe
C=/w/vc/Microsoft.NET/Framework64/v4.0.30319; mkdir -p $C
cat > $C/csc.exe <<'W'
#!/bin/bash
# stand-in for the Windows .NET Framework csc.exe: Roslyn on Mono, same options with - instead of /
out=()
for a in "$@"; do
  case "$a" in
    /nologo|/optimize+|/target:*|/platform:*|/win32manifest:*|/win32icon:*|/out:*) out+=("-${a#/}") ;;
    *) if [ -f "$a" ]; then out+=("$(realpath --relative-to="$PWD" "$a")"); else out+=("$a"); fi ;;
  esac
done
exec mono /w/tools/roslyn/tasks/net472/csc.exe "${out[@]}"
W
chmod +x $C/csc.exe
mono roslyn/tasks/net472/csc.exe -version
