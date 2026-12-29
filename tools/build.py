#!/usr/bin/env python3
"""Compose index.html (standalone, offline) and dist/artifact.html (the same page without
the document skeleton) from src/. No dependencies. Usage: python3 tools/build.py"""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"

SIM_ORDER = ["embers", "lagoon", "primordium", "mycelium", "alembic", "drift"]

TITLE = "Life Lab"
META = ('<meta name="description" content="Six small universes of emergent life in one page. Like, mutate and breed them.">\n'
        '<meta property="og:title" content="Life Lab">\n'
        '<meta property="og:description" content="Six small universes of emergent life in one page.">\n'
        '<meta property="og:image" content="https://ijdio.github.io/life-lab/worlds.jpg">')
FONTS = ('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?'
         'family=IBM+Plex+Mono:wght@400;600&family=Instrument+Serif&display=swap">')

def read(p):
    return p.read_text(encoding="utf-8")

def main():
    css = read(SRC / "page.css")
    body = read(SRC / "body.html")
    shell = read(SRC / "shell.js")
    sims = []
    for sid in SIM_ORDER:
        p = SRC / "sims" / f"{sid}.js"
        if p.exists():
            sims.append(read(p))
        else:
            print(f"  (missing sim: {sid})", file=sys.stderr)
    for p in sorted((SRC / "sims").glob("*.js")):
        if p.stem not in SIM_ORDER:
            sims.append(read(p))
    scripts = "\n".join(f"<script>\n{s}\n</script>" for s in [shell] + sims)

    head = f"<title>{TITLE}</title>\n{FONTS}\n<style>\n{css}</style>"
    content = f"{body}\n{scripts}\n"

    (ROOT / "index.html").write_text(
        "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
        f"{META}\n{head}\n</head>\n<body>\n{content}</body>\n</html>\n",
        encoding="utf-8")
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    (dist / "artifact.html").write_text(f"{head}\n{content}", encoding="utf-8")
    kb = (ROOT / "index.html").stat().st_size / 1024
    print(f"built index.html ({kb:.0f} KB) + dist/artifact.html ({len(sims)} sims)")

if __name__ == "__main__":
    main()
