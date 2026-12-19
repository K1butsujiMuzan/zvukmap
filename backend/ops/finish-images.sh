#!/usr/bin/env bash
# Start once after resuming covers and photos, in the same private CLI directory.
set -eu
umask 077
: "${STOP_AT:?UTC deadline in seconds required}"
exec 8>finish.lock
flock -n 8 || exit 75
report() {
  bash image-report.sh 14 wait >morning.new 2>&1 && mv morning.new morning.log
}
trap report EXIT
flock -w 28800 covers.lock true
[[ $(tail -1 covers.log) == *" exit covers 0" ]] || { echo "Archive incomplete"; exit 1; }
test -s caa/candidates.txt
node --input-type=module <<'JS'
import fs from 'node:fs';
const read=name=>JSON.parse(fs.readFileSync('caa/'+name+'.json','utf8'));
const source=read('source');
if (!read('cursor').done || source.sample !== undefined ||
 source.albums!=='60f39f55bbb9bb90f87c022d94584a7f7683d168a472043f4c13cdd00a8442d1' ||
 source.size!==22448583332 || source.mtimeMs!==1797089205000 ||
 source.version!==1) throw Error('Unexpected snapshot');
JS
if (( STOP_AT-$(date +%s)>120 )); then
  bash image-guard.sh albums node --env-file=.env album-write.mjs caa/candidates.txt apply >>albums.log 2>&1
fi
