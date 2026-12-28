"""Собрать ZIP для установки через настройки Super Productivity."""
import argparse
import base64
import io
import json
import re
import subprocess
from itertools import groupby
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.woff2 import WOFF2FlavorData

ROOT = Path(__file__).resolve().parent
MAX_PLUGIN_CACHE_BYTES = 1024 * 1024


def compact_font(source: Path) -> str:
    """Keep the original character coverage and glyph advances in a smaller font."""
    font = TTFont(source, recalcTimestamp=False)
    original_cmap = font.getBestCmap().copy()
    original_metrics = {name: font["hmtx"][name] for name in original_cmap.values()}
    options = subset.Options()
    options.hinting = False
    options.glyph_names = True
    # Keep the default shaping features. The report uses no discretionary alternates.
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.name_legacy = True
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(glyphs=font.getGlyphOrder())
    subsetter.subset(font)
    if font.getBestCmap() != original_cmap:
        raise ValueError(f"Character coverage changed in {source.name}")
    if any(font["hmtx"][name] != value for name, value in original_metrics.items()):
        raise ValueError(f"Glyph metrics changed in {source.name}")
    font.flavor = "woff2"
    # PDFKit's subsetter needs the original glyf and loca tables.
    font.flavorData = WOFF2FlavorData(transformedTables=set())
    output = io.BytesIO()
    font.save(output)
    return base64.b64encode(output.getvalue()).decode("ascii")


def unsupported_pdf_pattern(fonts: dict[str, str]) -> str:
    """Build a compact negated character class from both embedded fonts."""
    coverage = []
    for data in fonts.values():
        font = TTFont(io.BytesIO(base64.b64decode(data)))
        coverage.append({cp for cp, glyph in font.getBestCmap().items()
                         if font.getGlyphID(glyph) != 0 and cp >= 32})
    # PDF layout handles tabs and line breaks separately from visible glyphs.
    allowed = set.intersection(*coverage) | {9, 10, 13}
    ranges = []
    for _, run in groupby(enumerate(sorted(allowed)), lambda pair: pair[1] - pair[0]):
        codes = [cp for _, cp in run]
        first, last = chr(codes[0]), chr(codes[-1])
        ranges.append(first if len(codes) == 1 else first + "-" + last)
    return "[^" + "".join(ranges) + "]"


def minify(source: str, loader: str = "js") -> str:
    script = """
const fs = require('node:fs');
const esbuild = require('esbuild');
process.stdout.write(esbuild.transformSync(fs.readFileSync(0, 'utf8'), {
  loader: process.argv[1],
  minify: true,
  target: 'es2020',
  charset: 'utf8',
  legalComments: 'inline',
}).code);
"""
    return subprocess.run(
        ["node", "-e", script, loader],
        cwd=ROOT,
        input=source,
        text=True,
        encoding="utf-8",
        capture_output=True,
        check=True,
    ).stdout


def build(destination: Path) -> None:
    node_modules = ROOT / "node_modules"
    pdfmake = node_modules / "pdfmake"
    library = (pdfmake / "build/pdfmake.min.js").read_text(encoding="utf-8")
    library = library.split("\n//# sourceMappingURL=", 1)[0]
    font_directory = pdfmake / "build/fonts/Roboto"
    # The PDF document uses regular and bold text only.
    fonts = {
        f"Roboto-{face}.woff2": compact_font(font_directory / f"Roboto-{face}.ttf")
        for face in ("Regular", "Medium")
    }
    modules = []
    for name in ("strings.mjs", "report.mjs", "save.mjs"):
        module = (ROOT / name).read_text(encoding="utf-8")
        module = re.sub(r"^import [^\n]+\n", "", module, flags=re.M)
        modules.append(re.sub(r"^export ", "", module, flags=re.M))
    model = "\n".join(modules)
    css = json.dumps(
        minify((ROOT / "report.css").read_text(encoding="utf-8"), "css"),
        ensure_ascii=False,
    )
    entry = (ROOT / "plugin.js").read_text(encoding="utf-8")
    source = f"""/*! Roboto fonts: converted to WOFF2 with hinting removed for this package, OFL-1.1. */
(() => {{
'use strict';
const REPORT_CSS = {css};
const unsupportedPdfCharacter = new RegExp({json.dumps(unsupported_pdf_pattern(fonts), ensure_ascii=False)}, "u");
let pdfMake;
function getPdfMake() {{
  if (pdfMake) return pdfMake;
  const module = {{ exports: {{}} }};
  const exports = module.exports;
{library}
  const engine = module.exports;
  engine.addVirtualFileSystem({json.dumps(fonts, separators=(",", ":"))});
  engine.addFonts({{Roboto: {{
    normal: "Roboto-Regular.woff2",
    bold: "Roboto-Medium.woff2",
    italics: "Roboto-Regular.woff2",
    bolditalics: "Roboto-Medium.woff2",
  }}}});
  pdfMake = engine;
  return pdfMake;
}}
{model}
{entry}
}})();
"""
    source = minify(source)
    source_bytes = source.encode("utf-8")
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    # Report labels live in strings.mjs. SP still expects an i18n dictionary
    # for each declared language, and counts those files in its cache size.
    translations = [
        f"i18n/{lang}.json" for lang in manifest.get("i18n", {}).get("languages", [])
    ]
    cached_bytes = len(source_bytes) + sum(
        (ROOT / name).stat().st_size for name in ("manifest.json", "icon.svg", *translations)
    )
    if cached_bytes > MAX_PLUGIN_CACHE_BYTES:
        raise ValueError(
            f"Cached plugin files total {cached_bytes} bytes; limit is {MAX_PLUGIN_CACHE_BYTES}"
        )

    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(destination, "w", ZIP_DEFLATED) as archive:
        for name in ("manifest.json", "config-schema.json", "icon.svg", *translations):
            archive.write(ROOT / name, name)
        archive.writestr("plugin.js", source_bytes)
        if (ROOT / "LICENSE").is_file():
            archive.write(ROOT / "LICENSE", "LICENSE")
        archive.write(ROOT / "Roboto-LICENSE.txt", "licenses/Roboto-LICENSE.txt")
        for path in node_modules.glob("*/LICENSE*"):
            if path.is_file():
                archive.write(path, f"licenses/{path.parent.name}-{path.name}")
        for path in node_modules.glob("@*/*/LICENSE*"):
            if path.is_file():
                archive.write(path, f"licenses/{path.parent.parent.name}-{path.parent.name}-{path.name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist/completed-task-report.zip")
    build(parser.parse_args().out)
