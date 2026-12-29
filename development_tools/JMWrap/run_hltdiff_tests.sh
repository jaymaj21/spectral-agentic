#!/usr/bin/env sh
set -eu
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
exec tclsh "$SCRIPT_DIR/run_hltdiff_tests.tcl"
