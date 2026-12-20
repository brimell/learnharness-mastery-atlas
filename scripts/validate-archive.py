#!/usr/bin/env python3
import json
import re
import stat
import sys
import zipfile
from pathlib import PurePosixPath

MAX_ARCHIVE = 16 * 1024 * 1024
MAX_TOTAL = 48 * 1024 * 1024
MAX_FILE = 16 * 1024 * 1024
MAX_ENTRIES = 768
MAX_MANIFEST = 32 * 1024


def fail(message):
    raise SystemExit(f"archive validation failed: {message}")


def main(path):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,123}\.zip", path.rsplit("/", 1)[-1]):
        fail("unsafe ZIP asset filename")
    if __import__("os").path.getsize(path) > MAX_ARCHIVE:
        fail("compressed archive exceeds 16 MiB")
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
        if not entries or len(entries) > MAX_ENTRIES:
            fail("archive has no entries or exceeds 768 entries")
        names, folded, total = set(), set(), 0
        manifest_bytes = None
        payload = {}
        for item in entries:
            name = item.filename
            is_dir = item.is_dir()
            normalized = name[:-1] if is_dir else name
            if not normalized or "\\" in normalized or not normalized.isascii():
                fail(f"invalid path: {name!r}")
            pieces = normalized.split("/")
            if len(pieces) > 16 or len(normalized) > 240:
                fail(f"path too long: {name}")
            for part in pieces:
                if len(part) > 128 or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", part) or part.endswith("."):
                    fail(f"non-portable path segment: {name}")
                if part.split(".", 1)[0].upper() in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}:
                    fail(f"reserved path segment: {name}")
            if name in names or normalized.lower() in folded:
                fail(f"duplicate or case-colliding path: {name}")
            names.add(name)
            folded.add(normalized.lower())
            basename = PurePosixPath(normalized).name.lower()
            if basename in {"credentials.json", "secrets.json", "id_rsa", "id_ed25519"} or basename.endswith((".env", ".pem", ".key", ".p12", ".pfx", ".sqlite", ".sqlite3", ".db")):
                fail(f"credential or private-data filename: {name}")
            if item.flag_bits & 1 or item.extract_version >= 45 or item.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                fail(f"encrypted, ZIP64 or unsupported compression entry: {name}")
            mode = item.external_attr >> 16
            kind = stat.S_IFMT(mode)
            if kind not in (0, stat.S_IFREG, stat.S_IFDIR) or (is_dir and kind == stat.S_IFREG):
                fail(f"non-regular entry: {name}")
            if not is_dir:
                if item.file_size > MAX_FILE:
                    fail(f"file exceeds 16 MiB: {name}")
                total += item.file_size
                if total > MAX_TOTAL:
                    fail("expanded archive exceeds 48 MiB")
                data = archive.read(item)
                payload[normalized] = data
                if normalized.endswith("manifest.json"):
                    if manifest_bytes is not None:
                        fail("multiple manifests")
                    manifest_bytes = data
        if manifest_bytes is None or len(manifest_bytes) > MAX_MANIFEST:
            fail("missing manifest or manifest exceeds 32 KiB")
        manifest = json.loads(manifest_bytes)
        plugin_id = manifest.get("id")
        if not isinstance(plugin_id, str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", plugin_id) or len(plugin_id) > 80:
            fail("invalid manifest ID")
        if manifest.get("apiVersion") != 1 or not isinstance(manifest.get("name"), str) or not manifest["name"].strip() or len(manifest["name"]) > 128:
            fail("invalid manifest API version or name")
        for field in ("version", "minAppVersion"):
            value = manifest.get(field)
            if not isinstance(value, str) or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", value):
                fail(f"invalid manifest {field}")
            if any(len(part) > 8 or (len(part) > 1 and part.startswith("0")) for part in value.split(".")):
                fail(f"invalid manifest {field} component")
        if set(payload).issubset({"manifest.json"}):
            fail("archive contains no runtime entry")

        if "manifest.json" in payload:
            prefix = ""
        elif f"{plugin_id}/dist/manifest.json" in payload:
            prefix = f"{plugin_id}/dist/"
        else:
            fail("expected root dist contents or exact <id>/dist wrapper")
        if prefix and any(not name.startswith(prefix) for name in payload):
            fail("archive mixes package layouts or contains stray files")
        allowed_directories = {"assets"} if not prefix else {plugin_id, f"{plugin_id}/dist", f"{plugin_id}/dist/assets"}
        for item in entries:
            if not item.is_dir():
                continue
            directory = item.filename.rstrip("/")
            if directory not in allowed_directories and not directory.startswith(prefix + "assets/"):
                fail(f"unexpected distributable directory: {item.filename}")
        required = {"manifest.json"}
        for field, extension in (("main", ".js"), ("backend", ".cjs"), ("styles", ".css")):
            entry = manifest.get(field)
            if entry is None:
                continue
            if not isinstance(entry, str) or "/" in entry or not entry.endswith(extension):
                fail(f"invalid {field} entry")
            required.add(entry)
        if not (manifest.get("main") or manifest.get("backend")):
            fail("manifest has no runtime entry")
        if manifest.get("styles") and not manifest.get("main"):
            fail("styles require main")
        for name in required:
            if prefix + name not in payload or not payload[prefix + name]:
                fail(f"missing or empty packaged entry: {name}")
        allowed = {prefix + name for name in required}
        for name in payload:
            if name.startswith(prefix + "assets/"):
                allowed.add(name)
            elif name not in allowed:
                fail(f"unexpected distributable file: {name}")
        if any("data" in PurePosixPath(name).parts or "node_modules" in PurePosixPath(name).parts for name in payload):
            fail("private data or node_modules present")
        expected_asset = f"{plugin_id}-{manifest['version']}.zip"
        if path.rsplit("/", 1)[-1] != expected_asset:
            fail(f"asset filename must be {expected_asset}")
        print(f"Archive valid: {len(entries)} entries, {total} expanded bytes, {plugin_id}@{manifest.get('version')}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        fail("usage: validate-archive.py FILE.zip")
    main(sys.argv[1])
