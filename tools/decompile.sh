#!/usr/bin/env bash
# Decompile the managed NGENUITY assemblies that talk to HID devices.
# Requires: .NET SDK + `dotnet tool install -g ilspycmd`.
# Usage: tools/decompile.sh [msix_dir] [out_dir]
# Output lands in re/decompiled (git-ignored). Never commit it.
#
# Note: NGenuity2.dll (the UWP UI) is compiled with .NET Native (AOT machine code)
# and cannot be decompiled. HID access lives in the full-trust helpers below.
set -euo pipefail

MSIX="${1:-re/installer/payload_03/Setup_2.39.0.0_x64.msix.d}"
OUT="${2:-re/decompiled}"
export DOTNET_ROOT="${DOTNET_ROOT:-/opt/homebrew/opt/dotnet/libexec}"
export DOTNET_ROLL_FORWARD=Major
ILSPY="${ILSPY:-$HOME/.dotnet/tools/ilspycmd}"

ASSEMBLIES=(
  "Assets/Native/NGenuity2Helper.exe"
  "Assets/Native/GeneralHelper/NGenuity2GeneralHelper.exe"
  "Assets/Native/PublisherStorageLib.dll"
)

for asm in "${ASSEMBLIES[@]}"; do
  name="$(basename "$asm" | sed 's/\.[^.]*$//')"
  echo "==> $asm"
  mkdir -p "$OUT/$name"
  "$ILSPY" -p -o "$OUT/$name" -r "$MSIX/Assets/Native" "$MSIX/$asm"
done
echo "done: $OUT"
