#!/usr/bin/env python3

import stat
import sys
import zipfile
from pathlib import Path


def main(source, target):
    source = Path(source).resolve()
    target = Path(target).resolve()
    entries = []
    for path in source.rglob("*"):
        metadata = path.lstat()
        if stat.S_ISLNK(metadata.st_mode) or not (stat.S_ISDIR(metadata.st_mode) or stat.S_ISREG(metadata.st_mode)):
            raise SystemExit(f"refusing non-regular package path: {path}")
        entries.append(path)
    entries.sort(key=lambda path: path.relative_to(source).as_posix())
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9, strict_timestamps=True) as archive:
        for path in entries:
            name = path.relative_to(source).as_posix()
            if path.is_dir():
                name += "/"
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (stat.S_IFDIR | 0o755 if path.is_dir() else stat.S_IFREG | 0o644) << 16
            if path.is_dir():
                archive.writestr(info, b"")
            else:
                archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    print(f"Created deterministic ZIP with {len(entries)} entries: {target}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: create-archive.py PACKAGE_DIRECTORY OUTPUT.zip")
    main(sys.argv[1], sys.argv[2])
