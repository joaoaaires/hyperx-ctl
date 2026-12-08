#!/usr/bin/env python3
"""Carve the ZIP/MSIX payloads embedded in the NGENUITY installer and unpack them.

The installer is a .NET PE that carries one or more ZIP archives (an MSIX bundle
and its inner packages) as raw resources. We locate every End-Of-Central-Directory
record, compute where each archive starts, carve it to disk and unzip it.

Usage: python3 -I tools/extract_installer.py refs/HyperX_NGENUITY_Installer_2.39.0.0.exe re/installer
Output goes under the given directory (ignored by git). Nothing here is redistributed.
"""
import struct
import sys
import zipfile
from pathlib import Path

EOCD_SIG = b"PK\x05\x06"
ZIP64_LOC_SIG = b"PK\x06\x07"
ZIP64_REC_SIG = b"PK\x06\x06"


def find_archives(data: bytes):
    pos = 0
    while True:
        p = data.find(EOCD_SIG, pos)
        if p < 0:
            return
        pos = p + 4
        if p + 22 > len(data):
            continue
        (_, _, _, _, total, cd_size, cd_off, comment_len) = struct.unpack_from("<IHHHHIIH", data, p)
        end = p + 22 + comment_len
        cd_end = p
        if cd_off == 0xFFFFFFFF or cd_size == 0xFFFFFFFF or total == 0xFFFF:
            # ZIP64 (MSIX always uses it): locator sits 20 bytes before the EOCD
            loc = p - 20
            if data[loc : loc + 4] != ZIP64_LOC_SIG:
                continue
            rec_rel = struct.unpack_from("<Q", data, loc + 8)[0]
            rec = data.rfind(ZIP64_REC_SIG, 0, loc)
            if rec < 0:
                continue
            total, cd_size, cd_off = struct.unpack_from("<QQQ", data, rec + 32)
            if rec - rec_rel < 0:
                continue
            cd_end = rec
        start = cd_end - cd_size - cd_off
        p = cd_end
        if start < 0 or total == 0:
            continue
        # sanity: central directory must begin with a CD signature
        if data[p - cd_size : p - cd_size + 4] != b"PK\x01\x02":
            continue
        if data[start : start + 4] != b"PK\x03\x04":
            continue
        yield start, end, total


def first_name(blob: bytes) -> str:
    n = struct.unpack_from("<H", blob, 26)[0]
    return blob[30 : 30 + n].decode("utf-8", "replace")


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    data = src.read_bytes()
    archives = list(find_archives(data))
    # drop archives fully contained in a larger one (they will be unpacked from it)
    outer = [a for a in archives if not any(b != a and b[0] <= a[0] and a[1] <= b[1] for b in archives)]
    for i, (start, end, total) in enumerate(outer):
        blob = data[start:end]
        name = f"payload_{i:02d}.zip"
        (out / name).write_bytes(blob)
        print(f"[{i}] offset=0x{start:x} size={end - start} entries={total} first={first_name(blob)!r} -> {name}")
        dest = out / f"payload_{i:02d}"
        unpack(out / name, dest)
    return 0


def unpack(zpath: Path, dest: Path, depth: int = 0) -> None:
    with zipfile.ZipFile(zpath) as z:
        for info in z.infolist():
            target = (dest / info.filename).resolve()
            if not str(target).startswith(str(dest.resolve())):
                print(f"  skip unsafe path {info.filename}")
                continue
            z.extract(info, dest)
    # recurse into nested packages (.msix / .appx / .msixbundle)
    if depth < 3:
        for nested in list(dest.rglob("*")):
            if nested.suffix.lower() in {".msix", ".appx", ".msixbundle", ".appxbundle"} and nested.is_file():
                sub = nested.with_suffix(nested.suffix + ".d")
                print(f"  unpack nested {nested.relative_to(dest)}")
                unpack(nested, sub, depth + 1)


if __name__ == "__main__":
    sys.exit(main())
