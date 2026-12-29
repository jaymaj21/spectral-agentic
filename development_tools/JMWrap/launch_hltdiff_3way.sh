#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SAMPLE_DIR="$SCRIPT_DIR/hltdiff_demo_3way"

exec wish "$SCRIPT_DIR/hltdiff.tcl" \
  -a "$SAMPLE_DIR/ancestor.hlt" \
  "$SAMPLE_DIR/yours.hlt" \
  "$SAMPLE_DIR/theirs.hlt" \
  -o "$SAMPLE_DIR/merged_output.hlt"
