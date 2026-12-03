"""Собрать ZIP для установки через настройки Super Productivity."""
import argparse
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parent


def build(destination: Path) -> None:
    node_modules = ROOT / "node_modules"
    pdfmake = node_modules / "pdfmake"
    library = (pdfmake / "build/pdfmake.min.js").read_text(encoding="utf-8")
    library = library.split("\n//# sourceMappingURL=", 1)[0]
    vfs_source = (pdfmake / "build/vfs_fonts.js").read_text(encoding="utf-8")
    fonts = json.loads(vfs_source.partition("var vfs = ")[2].partition(";")[0])
    modules = []
    for name in ("strings.mjs", "report.mjs", "save.mjs"):
        module = (ROOT / name).read_text(encoding="utf-8")
        module = re.sub(r"^import [^\n]+\n", "", module, flags=re.M)
        modules.append(re.sub(r"^export ", "", module, flags=re.M))
    model = "\n".join(modules)
    css = json.dumps((ROOT / "report.css").read_text(encoding="utf-8"), ensure_ascii=False)
    entry = (ROOT / "plugin.js").read_text(encoding="utf-8")
    source = f"""(() => {{
'use strict';
const REPORT_CSS = {css};
let pdfMake;
function getPdfMake() {{
  if (pdfMake) return pdfMake;
  const module = {{ exports: {{}} }};
  const exports = module.exports;
{library}
  const engine = module.exports;
  engine.addVirtualFileSystem({json.dumps(fonts, separators=(",", ":"))});
  pdfMake = engine;
  return pdfMake;
}}
{model}
{entry}
}})();
"""

    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(destination, "w", ZIP_DEFLATED) as archive:
        for name in ("manifest.json", "config-schema.json", "icon.svg"):
            archive.write(ROOT / name, name)
        archive.writestr("plugin.js", source)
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
