#!/bin/sh
# Reads and writes the items of Personal OS from the terminal, on whichever server the Mac app uses.
#   scripts/os.sh list routine             every item of a kind (kinds and fields: web/src/lib/os.ts)
#   scripts/os.sh put routine empuje '{"name":"Empuje","order":1,"exercises":[...]}'    creates or merges
#   scripts/os.sh del routine empuje
#   scripts/os.sh import data.json        creates or merges many at once: [{"k":"routine","i":"empuje","d":{...}}, ...]
#   scripts/os.sh backup backup.db
# OS_URL picks another server. Its password is OS_PASSWORD or, on a Mac, the Keychain entry "personal-os".
set -e
base=${OS_URL:-$(defaults read local.fabian.os serverURL 2>/dev/null || true)}
base=${base:-http://localhost:48620}
jar=$(mktemp)
trap 'rm -f "$jar"' EXIT
password() {
  if [ -n "$OS_PASSWORD" ]; then printf %s "$OS_PASSWORD"; return; fi
  # The second one is the entry from when the app was called Fabian OS.
  security find-generic-password -s personal-os -w 2>/dev/null || security find-generic-password -s fabian-os -a fabian -w
}
case $base in
  https://*)
    # The password goes through stdin, so it never shows up in `ps`.
    password | node -e '
      let p = ""; process.stdin.on("data", (c) => (p += c)).on("end", () => process.stdout.write(JSON.stringify({ password: p.trim() })))' |
      curl -fsS -c "$jar" -H "Origin: $base" -H "Content-Type: application/json" --data-binary @- "$base/api/login" >/dev/null
    ;;
esac
call() { curl -fsS -b "$jar" -H "Origin: $base" "$@"; }
[ $# -ge 2 ] || { sed -n '2,8p' "$0"; exit 1; }
case $1 in
  list)
    call "$base/api/os?since=0" | KIND=$2 node -e '
      let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
        for (const x of JSON.parse(s).items) if (x.k === process.env.KIND) console.log(x.i, JSON.stringify(x.d));
      })'
    ;;
  put | del)
    OP=$1 K=$2 I=$3 D=$4 node -e '
      const { OP, K, I, D } = process.env;
      console.log(JSON.stringify({ since: 0, ops: [OP === "del" ? { k: K, i: I, x: true } : { k: K, i: I, d: JSON.parse(D), n: true }] }));' |
      call -H 'Content-Type: application/json' --data-binary @- -o /dev/null "$base/api/os"
    echo "done"
    ;;
  import)
    node -e '
      const list = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
      console.log(JSON.stringify({ since: 0, ops: list.map(({ k, i, d }) => ({ k, i, d, n: true })) }));' "$2" |
      call -H 'Content-Type: application/json' --data-binary @- -o /dev/null "$base/api/os"
    echo "done"
    ;;
  backup) call -o "$2" "$base/api/backup" && ls -lh "$2" ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
