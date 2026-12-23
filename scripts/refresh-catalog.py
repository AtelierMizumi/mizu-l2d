#!/usr/bin/env python3
"""refresh-catalog.py — update the local skin catalogue from its source.

usage: scripts/refresh-catalog.py [--dry-run] [--source URL|FILE] [--data DIR]

Fetches l2d_mapping.json (ship -> skins -> prefab), checks its shape, adds the
skins listed in l2d_extra.json (same shape; ours, for what the source lacks),
replaces the local file in one step and prints which skins are new. Models are
not downloaded; that is fetch-model.py. The catalogue never enters git.
"""
import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

SOURCE = "https://data.nagami.moe/live2d/EN/l2d_mapping.json"
DATA = Path.home() / ".local/share/mizu/data"
UA = "mizu-l2d-fetch/0.3"
PREFAB_RE = re.compile(r"[a-z0-9_]+")


def die(msg):
    sys.exit(f"refresh-catalog: {msg}; nothing was changed")


def parse(text, name):
    """The catalogue as a dict, or exit: a wrong file would empty the picker."""
    try:
        data = json.loads(text)
    except ValueError as err:
        die(f"{name} is not JSON ({err})")
    if not isinstance(data, dict) or not data:
        die(f"{name} is not a table of ships")
    for ship_id, ship in data.items():
        skins = ship.get("skins") if isinstance(ship, dict) else None
        if not isinstance(skins, list) or not isinstance(ship.get("names"), dict):
            die(f"{name}: ship {ship_id} has no names or skins")
        for skin in skins:
            prefab = skin.get("prefab") if isinstance(skin, dict) else None
            if not isinstance(prefab, str) or not PREFAB_RE.fullmatch(prefab):
                die(f"{name}: ship {ship_id} has a skin with a bad prefab: {prefab!r}")
    return data


def fetch(source):
    if not source.startswith("https://"):
        return Path(source).read_text(encoding="utf-8")
    cmd = ["curl", "-fsSL", "--retry", "3", "--max-time", "60", "-A", UA, source]
    done = subprocess.run(cmd, capture_output=True, text=True)
    if done.returncode:
        die(f"download failed: {done.stderr.strip()}")
    return done.stdout


def skin_names(data):
    return {skin["prefab"]: (skin.get("names") or {}).get("EN") or ship["names"].get("EN") or ""
            for ship in data.values() for skin in ship["skins"]}


def merge(data, extra):
    """Adds the skins of `extra` that `data` does not have, with their ships."""
    known = skin_names(data)
    for ship_id, ship in extra.items():
        skins = [s for s in ship["skins"] if s["prefab"] not in known]
        if skins:
            data.setdefault(ship_id, {**ship, "skins": []})["skins"].extend(skins)


def main():
    ap = argparse.ArgumentParser(description="update the local skin catalogue")
    ap.add_argument("--source", default=SOURCE, help="URL or file (default: the nagami.moe catalogue)")
    ap.add_argument("--data", type=Path, default=DATA, help=f"data directory (default {DATA})")
    ap.add_argument("--dry-run", action="store_true", help="only print what would change")
    args = ap.parse_args()

    target = (args.data / "l2d_mapping.json").resolve()  # replace the file, not a link to it
    extra_file = args.data / "l2d_extra.json"
    data = parse(fetch(args.source), "the source")
    if extra_file.is_file():
        merge(data, parse(extra_file.read_text(encoding="utf-8"), extra_file.name))

    old = skin_names(parse(target.read_text(encoding="utf-8"), target.name)) if target.is_file() else {}
    new = skin_names(data)
    if len(new) * 2 < len(old):
        die(f"the source has {len(new)} skins, the local file {len(old)}")
    for prefab in sorted(set(new) - set(old)):
        print(f"new   {prefab}  {new[prefab]}")
    for prefab in sorted(set(old) - set(new)):
        print(f"gone  {prefab}  {old[prefab]}")
    print(f"{len(new)} skins of {len(data)} ships, {len(set(new) - set(old))} new")
    if args.dry_run:
        return

    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f"{target.name}.tmp-{os.getpid()}")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    os.replace(tmp, target)


if __name__ == "__main__":
    main()
