#!/usr/bin/env python3
"""Inline the sources into the single index.html that GitHub Pages serves.

    python3 build.py

shell.html references style.css and the js files beside it, so the repo root can
also be opened directly for a quick local look. The build replaces those tags
with the file contents and writes ./index.html, which is the only file Pages
actually serves.
"""
import os, re

ROOT = os.path.dirname(os.path.abspath(__file__))

def rd(name):
    with open(os.path.join(ROOT, name), encoding='utf-8') as f:
        return f.read()

html = rd('shell.html')
css = rd('style.css')

classic = ['net.js', 'world.js', 'game.js', 'render.js', 'replay.js', 'main.js']
parts = ['<script>\n' + rd(f) + '\n</script>' for f in classic]
module = rd('render3d.js')

html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + css + '\n</style>')
html = re.sub(
    r'<script src="net\.js"></script>\s*<script src="world\.js"></script>\s*'
    r'<script src="game\.js"></script>\s*<script src="render\.js"></script>\s*'
    r'<script src="replay\.js"></script>\s*<script src="main\.js"></script>',
    '\n'.join(parts), html)
html = html.replace('<script type="module" src="render3d.js"></script>',
                    '<script type="module">\n' + module + '\n</script>')

with open(os.path.join(ROOT, 'index.html'), 'w', encoding='utf-8') as f:
    f.write(html)
print('built', len(html), 'bytes -> index.html')
