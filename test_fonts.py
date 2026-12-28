"""Check the generated PDF character class against both original Roboto fonts."""
import json
import subprocess

from fontTools.ttLib import TTFont

from build import ROOT, compact_font, unsupported_pdf_pattern


def test_font_coverage():
    directory = ROOT / "node_modules/pdfmake/build/fonts/Roboto"
    sources = [directory / f"Roboto-{face}.ttf" for face in ("Regular", "Medium")]
    fonts = {path.name: compact_font(path) for path in sources}
    expected = []
    for path in sources:
        font = TTFont(path)
        expected.append({cp for cp, name in font.getBestCmap().items()
                         if cp >= 32 and font.getGlyphID(name) != 0})
    allowed = set.intersection(*expected) | {9, 10, 13}
    # Use the same JavaScript RegExp semantics as the browser.
    script = """
const pattern = new RegExp(JSON.parse(require('node:fs').readFileSync(0, 'utf8')), 'u');
const accepted = [];
for (let cp = 0; cp <= 0x10ffff; cp++) {
  if (!pattern.test(String.fromCodePoint(cp))) accepted.push(cp);
}
process.stdout.write(JSON.stringify(accepted));
"""
    result = subprocess.check_output(
        ["node", "-e", script], input=json.dumps(unsupported_pdf_pattern(fonts)), text=True
    )
    actual = set(json.loads(result))
    if actual != allowed:
        raise AssertionError(f"Incorrect PDF coverage: {sorted(actual ^ allowed)[:10]}")
    print("PDF font coverage verified for all Unicode code points.")


if __name__ == "__main__":
    test_font_coverage()
