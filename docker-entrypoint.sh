#!/bin/sh
# Starts the server as "node", never as root. A mounted volume usually belongs to root, so when the container starts as
# root, the data folder is handed to "node" first. If that isn't possible the server still runs, without saving.
dir="${DATA_DIR:-data/live}"

[ "$(id -u)" = 0 ] || exec "$@"

mkdir -p "$dir" 2>/dev/null
if ! su-exec node test -w "$dir" && [ "$(readlink -f "$dir")" != / ]; then
  echo "[storage] $dir isn't writable by node; changing its owner"
  chown -hR node:node "$dir" || echo "[storage] the owner of $dir couldn't be changed; starting anyway"
fi
exec su-exec node "$@"
