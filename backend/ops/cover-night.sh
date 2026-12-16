#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C
archive=$1
out=$2
node --max-old-space-size=1200 cover-index.mjs "$@"
grep -q '"done":true' "$out/cursor.json"
# One release may not identify two groups. Never arbitrarily choose between editions.
sort -T "$out" -S 96M --parallel=1 -u "$out"/[0-9]*.tsv > "$out/unique.tmp"
sort -T "$out" -S 96M --parallel=1 -k3,3 "$out/unique.tmp" |
  awk 'prev==$3 {print $3} {prev=$3}' > "$out/conflicts.tmp"
if test -s "$out/conflicts.tmp"; then echo "Release mapped to multiple groups"; exit 1; fi
awk -v path="$out/ambiguous.tmp" '
  function emit() {
    if (!n) return
    if (n==1) print row "\thttps://coverartarchive.org/release/" release "/front-500"
    else print group "\t" n > path
  }
  BEGIN {printf "" > path}
  group!=$2 {emit(); group=$2; n=0}
  {n++; row=$0; release=$3}
  END {emit()}
' "$out/unique.tmp" > "$out/candidates.tmp"
mv "$out/ambiguous.tmp" "$out/ambiguous.txt"
mv "$out/candidates.tmp" "$out/candidates.txt"
wc -l "$out"/{candidates,ambiguous}.txt
