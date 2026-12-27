"""Build an offline landing page from audited local assets (no network)."""
import base64
from pathlib import Path
import subprocess
import sys
import json

ROOT = Path(__file__).resolve().parents[1]
S = ROOT / "site"
sys.path.insert(0, str(ROOT / "reference"))
from server import PUBLIC_TABLE

def data(name, mime):
    return "data:" + mime + ";base64," + base64.b64encode((S/"assets"/name).read_bytes()).decode()

def render_spec(name):
    output = subprocess.check_output(["pandoc", "--from=gfm", "--to=html5", "--no-highlight",
                                     "--wrap=none", str(ROOT/"spec"/name)], text=True)
    # The full document is embedded in an expandable offline panel.
    return output.replace('href="http', 'rel="noopener noreferrer" href="http')

def build():
    template = (S/"template.html").read_text()
    css = (S/"style.css").read_text()
    fonts = {"__FONT_REG__":"DMSans_400Regular.ttf","__FONT_BOLD__":"DMSans_700Bold.ttf","__FONT_MONO__":"DMMono_400Regular.ttf"}
    for key, name in fonts.items():
        css = css.replace(key, data(name,"font/ttf"))
    substitutions = {
        "__CSS__":css,"__LOGO__":data("enso-gradient.png","image/png"),
        "__ICON__":data("enso-icon.png","image/png"),
        "__SPEC__":render_spec("SPEC.md"),"__LOCAL__":render_spec("LOCAL.md"),
        "__EVALUATOR__":(ROOT/"reference/private.mjs").read_text().replace("export function evaluate","function evaluate",1),
        "__RULES__":json.dumps(PUBLIC_TABLE, separators=(",",":")),
        "__JS__":(S/"demo.js").read_text()
    }
    for key, replacement in substitutions.items():
        template = template.replace(key,replacement)
    (ROOT/"docs/index.html").write_text(template)

if __name__=="__main__":
    build()
