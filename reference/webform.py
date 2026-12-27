"""A plain HTML entry point to the local read-only ASK pricing example."""
from html import escape
import re
import secrets
from urllib.parse import parse_qsl

CONTEXT = "https://enso.bot/ask/context/1"
LIMIT = 16384

STYLE = """
*{box-sizing:border-box}
body{margin:0;background:#f5f6fc;color:#151c34;font:16px/1.5 system-ui,sans-serif}
main{max-width:38rem;margin:auto;padding:clamp(18px,5vw,44px) 18px}
header{display:flex;align-items:center;gap:13px;color:#4c5879;font-size:14px}
header b{font-size:26px;letter-spacing:-2px;color:#181d31}
section{background:#fff;border:1px solid #dce0ef;box-shadow:0 10px 35px #26376808;
border-radius:20px;padding:clamp(18px,5vw,34px);margin:1.25rem 0;overflow-wrap:anywhere}
h1{font-size:clamp(26px,6vw,37px);font-weight:550;letter-spacing:-.05em;line-height:1.1;margin:0 0 12px}
p{margin:0 0 20px;color:#455372}
label{display:block;font-weight:570;margin:16px 0 6px}
input,select,button{display:block;width:100%;padding:11px 12px;background:#fff;
color:inherit;border:1px solid #b6bfd6;border-radius:9px;font:inherit}
button{background:#3145d6;color:#fff;border:0;cursor:pointer;font-weight:600}
button:hover{background:#2332a8}
:focus-visible{outline:3px solid #cf6600;outline-offset:3px}
a{color:#3145d6;text-underline-offset:.2em}
small,footer{display:block;font-size:14px;color:#54617b}
small{margin:20px 0 13px}
.answer{font-size:19px;color:#253484;background:#eff1ff;border-radius:12px;padding:16px}
"""


def _page(title, content):
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="form-action 'self'; base-uri 'none'">
<title>{escape(title)} | enso</title><style>{STYLE}</style></head>
<body><main><header><b>enso</b> ASK / 1 &nbsp;·&nbsp; Local demo</header>
<section><h1>{escape(title)}</h1>{content}</section>
<footer>Fictional plans. The demo keeps requests in memory until the local server stops.</footer>
</main></body></html>"""


def render():
    return _page("Find a plan for your team", """
<p>Ask a pricing question. Add the details you want the pricing service to use.</p>
<form action="/plans/form" method="post" accept-charset="UTF-8" autocomplete="off">
<label for="goal">Your question</label>
<input id="goal" name="goal" required maxlength="2000" value="Which plan fits our team?">
<label for="seats">Seats (optional)</label>
<input id="seats" name="seats" type="number" inputmode="numeric" min="1" max="9999" placeholder="For example, 12">
<label for="billing">Billing (optional)</label>
<select name="billing" id="billing"><option value="">Leave out</option><option value="monthly">Monthly</option></select>
<label for="support">Support (optional)</label>
<select name="support" id="support"><option value="">Leave out</option><option value="priority">Priority</option></select>
<small id="scope">This sends your question and the details you fill in to the local pricing service. It cannot read your chat or place an order.</small>
<button type="submit" aria-describedby="scope">Get a recommendation</button>
</form>""")


def _read_form(handler):
    h = handler.headers
    if (h.get_all("Origin", []) not in ([], [handler.server.origin])
            or h.get_all("Sec-Fetch-Site", []) not in ([], ["none"], ["same-origin"])):
        raise ValueError("cross_origin")
    if (len(h.get_all("Content-Type", [])) != 1
            or h.get_content_type() != "application/x-www-form-urlencoded"
            or h.get_content_charset("utf-8") != "utf-8"
            or "Content-Encoding" in h or "Transfer-Encoding" in h):
        raise ValueError("invalid_encoding")
    lengths = h.get_all("Content-Length", [])
    if len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,5}", lengths[0]):
        raise ValueError("invalid_length")
    size = int(lengths[0])
    if not 1 <= size <= LIMIT:
        raise ValueError("invalid_length")
    body = handler.rfile.read(size)
    if len(body) != size or re.search(br"%(?![0-9A-Fa-f]{2})", body):
        raise ValueError("invalid_form")
    pairs = parse_qsl(body.decode("ascii"), keep_blank_values=True, strict_parsing=True,
                      encoding="utf-8", errors="strict", max_num_fields=4)
    fields = dict(pairs)
    if len(fields) != len(pairs) or fields.keys() - {"goal", "seats", "billing", "support"}:
        raise ValueError("unexpected_fields")
    goal = fields.get("goal", "")
    if (not goal.strip() or len(goal) > 2000 or re.search(r"[\x00-\x1f\x7f-\x9f]", goal)
            or not re.fullmatch(r"(?:[1-9][0-9]{0,3})?", fields.get("seats", ""))
            or fields.get("billing", "") not in ("", "monthly")
            or fields.get("support", "") not in ("", "priority")):
        raise ValueError("invalid_value")
    return fields


def submit(handler, store):
    fields = _read_form(handler)
    body = {"ask": "1", "id": secrets.token_urlsafe(18), "mode": "read", "goal": fields["goal"]}
    items = [{"name": name, "value": fields[name], "source": "conversation"}
             for name in ("seats", "billing", "support") if fields.get(name)]
    if items:
        body["data"] = {CONTEXT: {"items": items}}
    task = store.post("/plans/ask", body)
    if task.get("state") != "done":
        return 422, _page("Try a plan question", '<p>The example can only compare plans.</p><a href="/plans/form">Return to the form</a>')
    answer = escape(task["result"]["text"])
    return 200, _page("Your recommendation", f'<p class="answer">{answer}</p><a href="/plans/form">Ask another question</a>')
