# Windows installer on rae-build (ARM Linux)

How the 0.2.67 test build was made without a Windows PC (2026-12-09). Output is the same set as `npm run installer` on
Windows: `Parakeet Flow Setup <v>.exe`, `parakeet-flow-<v>-full.nupkg`, `RELEASES`, checked by `scripts/build-installer.js`.

rae-build is aarch64. Two containers share `/home/ubuntu/pf-build` as `/w` (source in `/w/src`, these files in `/w/tools`):

- **pf-arm** (`ubuntu:24.04`, native arm64, Docker socket + host `docker` CLI mounted): Node 22.23.4, electron-builder,
  Mono 6.8 (nuget.exe, Squirrel-Mono.exe), Roslyn for the input helper, 7-Zip. `arm-setup.sh`, then `build-arm.sh`.
- **pf-wine8** (`debian:bookworm`, linux/amd64 under qemu): Wine 8 for the 32-bit Windows tools. `wine-setup.sh`.
  Needs x86 emulation registered on the host first:
  `docker run --privileged --rm tonistiigi/binfmt:qemu-v10.2.3 --install amd64,386` (undo with `--uninstall qemu-x86_64,qemu-i386`).

Steps: copy the source (no .git, no node_modules) to `/w/src`, and `msvcp140.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`
from a Windows System32 to `/w/vc/System32`; `setup-tools.sh` (Roslyn 3.11.0 from NuGet, hash-checked, plus the csc.exe
stand-in at `/w/vc/Microsoft.NET/Framework64/v4.0.30319/csc.exe`); `deps.sh` (Windows x64 packages); then the build.

What differs from a Windows build, and why:
- `linux-shim.js` (preloaded): WINDIR=/w/vc for the DLL copy and csc; electron-builder gets `--x64` (an ARM host defaults to arm64).
- The input helper is compiled by Roslyn on Mono instead of the .NET Framework csc; same options, manifest and icon.
- `bin/mono`: nuget pack runs with `-NoPackageAnalysis` (warnings only; on Mono it re-reads the package once per entry).
- `bin/wine`: Squirrel's `wine 7z.exe` zip step uses native 7-Zip; other Windows tools run in pf-wine8.
- Mono under qemu is far too slow for nuget/Squirrel (hours); natively the whole build takes about 25 minutes.
- llm-runtime is installed with `--omit=optional`, so `@reflink/reflink` (an optional, try/catch import of ipull) is not shipped.
