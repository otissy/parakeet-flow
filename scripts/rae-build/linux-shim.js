'use strict';
// preloaded with node -r: build-installer.js finds the VC++ DLLs and csc under WINDIR (/w/vc on this Linux build);
// electron-builder gets the environment without that WINDIR, and --x64 (on an ARM host it would default to arm64;
// on the Windows x64 build PC the default was x64).
process.env.WINDIR = '/w/vc';
const cp = require('child_process');
const orig = cp.spawnSync;
cp.spawnSync = function (cmd, args, opts) {
  if (opts && opts.env && Array.isArray(args) && args.some((a) => String(a).includes('electron-builder'))) {
    opts = { ...opts, env: { ...opts.env } }; delete opts.env.WINDIR;
    if (!args.includes('--x64')) args = [...args, '--x64'];
    process.stdout.write('linux-shim: electron-builder ' + args.slice(1).join(' ') + '\n');
  }
  return orig.call(this, cmd, args, opts);
};
