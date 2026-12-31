#!/usr/bin/env bash
# Run CS50 only with the reviewed per-problem file manifest, in a private disposable copy.
set -euo pipefail
script_dir="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
exec python3 -I "$script_dir/clean-cs50-command.py" "$@"
