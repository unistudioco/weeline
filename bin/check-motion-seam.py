#!/usr/bin/env python3
"""
Guard the motion kit's seam.

    python3 bin/check-motion-seam.py

Weeline's animation engine is Anime.js, and exactly one folder may talk to
it: assets/src/js/kit/. The engine, the panel, the runtime modules — and
Weeline Pro and NovaKit, through window.weeline.kit — use the kit's own
API instead (engineer plan §4.3).

Why it matters: if modules import Anime.js directly, the engine choice leaks
into dozens of files, the shared defaults (seconds, Weeline's easing
words, reduced motion, one frame loop) are bypassed one call at a time, and
the next engine change is a migration instead of a kit change.

GSAP is not used anywhere: this also fails on any GSAP import, and on `gsap`
appearing as a dependency in package.json.

Ported from ns-framework/scripts/check-motion-seam.py (@62ac893).
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SOURCES = [REPO / "assets" / "src"]
KIT = REPO / "assets" / "src" / "js" / "kit"
PACKAGE = REPO / "package.json"

IMPORT = re.compile(r"""(?:\bimport\b[^'"]*?|\bimport\s*\(\s*|\brequire\s*\(\s*)['"](animejs|gsap)(?:/[^'"]*)?['"]""")


def main() -> int:
    problems: list[str] = []
    for root in SOURCES:
        if not root.exists():
            continue
        for path in sorted(root.rglob("*")):
            if path.suffix not in {".js", ".mjs", ".ts"} or "node_modules" in path.parts:
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            for match in IMPORT.finditer(text):
                lib = match.group(1)
                line = text.count("\n", 0, match.start()) + 1
                rel = path.relative_to(REPO)
                if lib == "animejs" and KIT not in path.parents:
                    problems.append(f"{rel}:{line}: imports animejs outside assets/src/js/kit/ (use the kit's API)")
                if lib == "gsap":
                    problems.append(f"{rel}:{line}: imports gsap")
    if PACKAGE.exists() and re.search(r'"gsap"\s*:', PACKAGE.read_text(encoding="utf-8")):
        problems.append("package.json: lists gsap as a dependency")
    if problems:
        print("Motion seam check failed:")
        for p in problems:
            print("  " + p)
        return 1
    print("Motion seam: animejs is imported only inside assets/src/js/kit/, and nothing imports or depends on gsap.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
