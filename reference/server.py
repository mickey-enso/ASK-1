"""ASK/1 demo publisher. One local mock principal, volatile storage, no external I/O."""

import argparse
import json
import re
import secrets
import threading
import time
import unicodedata
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REL = "https://enso.bot/rel/ask/1"
TOKEN = re.compile(r"[A-Za-z0-9_-]{8,80}")
LIMIT = 16 * 1024


# Three fictional applications. None interprets arbitrary text as executable code.
CONTEXT = "https://enso.bot/ask/context/1"


def context_items(data):
    if CONTEXT not in data:
        return {}
    part = data[CONTEXT]
    if set(data) != {CONTEXT} or not isinstance(part, dict) or set(part) != {"items"}:
        raise Problem(400, "invalid_context")
    items = part["items"]
    if not isinstance(items, list) or not 1 <= len(items) <= 8:
        raise Problem(400, "invalid_context")
    seen = {}
    for row in items:
        if not isinstance(row, dict) or set(row) != {"name", "value", "source"}:
            raise Problem(400, "invalid_context")
        for key, limit in (("name", 64), ("value", 500)):
            value = row[key]
            if (not isinstance(value, str) or not value.strip() or len(value) > limit
                    or any(ord(x) < 32 or 127 <= ord(x) <= 159 for x in value)):
                raise Problem(400, "invalid_context")
        name = unicodedata.normalize('NFC', row['name'].strip()).lower()
        if name in seen or row["source"] not in ("conversation", "preference", "inference"):
            raise Problem(400, "invalid_context")
        seen[name] = row
    return seen


PRIVATE = "https://enso.bot/ask/local/1"
PUBLIC_TABLE = {"v": 1, "currency": "USD", "period": "month", "bands": [
    {"from": 1, "to": 10, "label": "Starter", "unitCents": 1000},
    {"from": 11, "to": 50, "label": "Team", "unitCents": 2000}
]}


class Plans:
    name = "Studio · Plan guide"
    description = "Compare fictional subscriptions by team size."
    modes = ["read"]

    def start(self, task, goal, data):
        if goal == "Show the public monthly pricing rules.":
            if data:
                raise Problem(400, "public_request_only")
            task.set("done", result={PRIVATE: PUBLIC_TABLE})
            return
        rows = context_items(data)
        if goal.strip().lower().rstrip("?") != "which plan fits our team":
            task.set("failed", error="unsupported_goal")
            return
        def field(name):
            return rows.get(name, {}).get("value", "").strip().lower()
        seats = field("seats")
        if not re.fullmatch(r"[1-9][0-9]{0,5}", seats):
            text = "Starter covers up to 10 people. Team covers 11 to 50. How many seats do you need?"
        elif int(seats) > 50:
            text = "For more than 50 seats, ask for a custom quote."
        else:
            plan, price = ("Starter", 10) if int(seats) <= 10 else ("Team", 20)
            text = f"{plan} fits {seats} people."
            if field("billing") == "monthly":
                text += f" Monthly billing comes to ${int(seats) * price:,}."
            else:
                text += " Choose monthly or annual billing for a quote."
            if field("support") == "priority":
                text += f" Optional priority support adds ${int(seats) * 5:,} per month."
        if any(v["source"] == "inference" for v in rows.values()):
            text += " Confirm any assumptions before deciding."
        task.set("done", result={"text": text})


class Documentation:
    name = "Example documentation"
    description = "Read a short example from the local ASK guide."
    modes = ["read"]

    def start(self, task, goal, data):
        if goal.strip().lower().rstrip("?.") not in {
                "what can you do", "explain how this website works", "summarize"}:
            task.set("failed", error="unsupported_goal")
            return
        if data.get("defer") is True:
            task.ready_at = time.monotonic() + 0.25
            task.set("working")
        else:
            self.finish(task)

    def finish(self, task):
        task.set("done", result={"text": "Follow the ASK link on a resource to read its capabilities."})


class Assistant:
    name = "Example assistant"
    description = "Read about this assistant or propose a local note. Creation needs approval."
    modes = ["read", "propose"]

    def __init__(self):
        self.notes = {}

    def start(self, task, goal, data):
        intent = goal.strip().lower().rstrip("?.")
        if task.mode == "read" and intent == "what can you do":
            task.set("done", result={"text": "I can prepare a note for your review and approval."})
        elif task.mode == "propose" and intent in {
                "write a note", "draft a note for me", "prepare a note for review", "prepare a draft"}:
            task.set("input", question="What should the note say?")
        else:
            task.set("failed", error="unsupported_goal")

    def answer(self, task, answer):
        task.propose("Create one note in this local demo.", {"type": "note.create", "text": answer})

    def commit(self, task, effect):
        note_id = secrets.token_urlsafe(12)
        self.notes[note_id] = effect["text"]
        task.set("done", result={"text": "One local note created.", "note_id": note_id})


# Generic task state. Only the application adapter knows what the effect does.
class Problem(Exception):
    pass


class Task:
    def __init__(self, app, mode):
        self.app, self.mode = app, mode
        self.path = "/tasks/" + secrets.token_urlsafe(24)
        self.revision = 0

    def set(self, state, **extra):
        self.revision += 1
        self.state, self.extra = state, extra

    def propose(self, summary, effect):
        if self.mode != "propose":
            raise Problem(409, "read_only")
        self.expiry = int(time.time()) + 300
        expires = datetime.fromtimestamp(self.expiry, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        self.set("approval", proposal={"summary": summary, "effect": effect, "expires_at": expires})

    def refresh(self):
        if self.state == "working" and time.monotonic() >= self.ready_at:
            self.app.finish(self)

    def links(self):
        if self.state not in {"working", "input", "approval"}:
            return {}
        links = {"cancel": self.path + "/cancel"}
        if self.state == "input":
            links["answer"] = self.path + "/answer"
        if self.state == "approval":
            links["approve"] = self.path + "/approve"
        return links

    def act(self, action, msg):
        keys = {"ask", "id", "revision"}
        if action == "answer":
            keys.add("answer")
            require_text(msg.get("answer"))
        if msg.keys() != keys or type(msg["revision"]) is not int or not 1 <= msg["revision"] <= 9007199254740991:
            raise Problem(400, "invalid_request")
        self.refresh()
        if action not in self.links() or msg["revision"] != self.revision:
            raise Problem(409, "state_conflict")
        if action == "cancel":
            self.set("canceled")
        elif action == "answer":
            self.app.answer(self, msg["answer"])
        elif action == "approve":
            # Expiry blocks execution. The current proposal can still be canceled.
            if time.time() >= self.expiry:
                raise Problem(409, "approval_expired")
            # Only the stored revision supplies the effect. The caller cannot replace it.
            self.app.commit(self, self.extra["proposal"]["effect"])

    def snapshot(self):
        self.refresh()
        return {"ask": "1", "task": self.path, "revision": self.revision,
                "mode": self.mode, "state": self.state, "links": self.links(), **self.extra}


def require_text(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 2000:
        raise Problem(400, "invalid_request")


def unique_pairs(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate JSON key")
    return obj


class Store:
    def __init__(self):
        self.apps = {"/docs/ask": Documentation(), "/assistant/ask": Assistant(), "/plans/ask": Plans()}
        self.tasks, self.replays = {}, {}
        self.lock = threading.Lock()

    def get(self, path):
        if path in self.apps:
            app = self.apps[path]
            return {"ask": "1", "name": app.name, "description": app.description, "modes": app.modes}
        with self.lock:
            if path not in self.tasks:
                raise Problem(404, "not_found")
            return self.tasks[path].snapshot()

    def post(self, path, msg):
        if (not isinstance(msg, dict) or msg.get("ask") != "1"
                or not isinstance(msg.get("id"), str) or not TOKEN.fullmatch(msg["id"])):
            raise Problem(400, "invalid_request")
        # Compare decoded objects independent of member order. Reject invalid Unicode and NaN.
        fingerprint = (path, json.dumps(msg, sort_keys=True, ensure_ascii=False, allow_nan=False).encode())
        with self.lock:
            parent, _, action = path.rpartition("/")
            if path not in self.apps and (parent not in self.tasks
                                          or action not in ("cancel", "answer", "approve")):
                raise Problem(404, "not_found")
            # Check, transition, commit and record the replay in one local critical section.
            if msg["id"] in self.replays:
                original, task = self.replays[msg["id"]]
                if original != fingerprint:
                    raise Problem(409, "id_conflict")
                return task.snapshot()
            if path in self.apps:
                app = self.apps[path]
                required = {"ask", "id", "goal", "mode"}
                if (not required <= msg.keys() <= required | {"data"}
                        or msg["mode"] not in app.modes or not isinstance(msg.get("data", {}), dict)):
                    raise Problem(400, "invalid_request")
                require_text(msg["goal"])
                if CONTEXT in msg.get("data", {}) and path != "/plans/ask":
                    raise Problem(400, "unsupported_context")
                task = Task(app, msg["mode"])
                app.start(task, msg["goal"], msg.get("data", {}))
                self.tasks[task.path] = task
            else:
                task = self.tasks[parent]
                task.act(action, msg)
            self.replays[msg["id"]] = (fingerprint, task)
            return task.snapshot()


def html(title, body):
    return f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} | ASK/1</title><style>
body{{max-width:36rem;margin:12vh auto;padding:1.5rem;background:#f6f6f2;color:#192d26;
font:18px/1.5 system-ui}}h1{{font:normal 2.6rem Georgia}}a{{color:#06705f}}
small{{font-size:13px;letter-spacing:.05em}}</style>
<main><small>ASK/1 · enso · Local demo</small><h1>{title}</h1>{body}
<p><small>Simulated responses. All data disappears when this server stops.</small></p>
</main></html>"""


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def reply(self, status, value, **headers):
        webpage = isinstance(value, str)
        body = (value if webpage else json.dumps(value, allow_nan=False)).encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8" if webpage else "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
        for key, value in headers.items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/plans/form":
            import webform
            return self.reply(200, webform.render())
        if self.path == "/":
            return self.reply(200, html("Three examples", '<a href="/plans/form">Compare plans</a> · ' '<a href="/docs">Documentation</a> · '
                                        '<a href="/assistant">Assistant</a>'))
        endpoint = self.path + "/ask"
        if endpoint in self.server.store.apps:
            app = self.server.store.apps[endpoint]
            body = f'<p>{app.description}</p><a href="{endpoint}">View ASK capabilities</a>'
            if self.path == "/plans":
                body += '<p><a href="/plans/form">Compare plans with a normal form</a></p>'
            return self.reply(200, html(app.name, body), Link=f'<{endpoint}>; rel="{REL}"')
        try:
            self.reply(200, self.server.store.get(self.path))
        except Problem as exc:
            self.reply(exc.args[0], {"error": exc.args[1]})

    def read_body(self):
        h = self.headers
        if (h.get_all("Origin", []) not in ([], [self.server.origin])
                or h.get_all("Sec-Fetch-Site", []) not in ([], ["none"], ["same-origin"])):
            raise Problem(403, "cross_origin")
        if (len(h.get_all("Content-Type", [])) != 1 or h.get_content_type() != "application/json"
                or h.get_content_charset("utf-8") != "utf-8" or "Content-Encoding" in h):
            raise Problem(415, "unsupported_media_type")
        lengths = h.get_all("Content-Length", [])
        if ("Transfer-Encoding" in h or len(lengths) != 1 or not re.fullmatch("[0-9]+", lengths[0])):
            raise Problem(400, "invalid_request")
        digits = lengths[0].lstrip("0") or "0"
        if len(digits) > len(str(LIMIT)) or int(digits) > LIMIT:
            raise Problem(413, "payload_too_large")
        body = self.rfile.read(int(digits))
        if len(body) != int(digits):
            raise Problem(400, "invalid_request")
        return json.loads(body.decode("utf-8"), object_pairs_hook=unique_pairs)

    def do_POST(self):
        try:
            if self.path == "/plans/form":
                import webform
                status, page = webform.submit(self, self.server.store)
                return self.reply(status, page)
            task = self.server.store.post(self.path, self.read_body())
            self.reply(200, task, Location=task["task"])
        except Problem as exc:
            self.reply(exc.args[0], {"error": exc.args[1]})
        except (ValueError, RecursionError, TimeoutError):
            self.reply(400, {"error": "invalid_request"})

    def log_message(self, *args):
        pass  # Do not log private task URLs.


class DemoServer(ThreadingHTTPServer):
    # Accept the concurrent retry test without overflowing the default backlog.
    request_queue_size = 32


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()
    with DemoServer(("127.0.0.1", args.port), Handler) as server:
        server.store = Store()
        server.origin = f"http://127.0.0.1:{server.server_port}"
        print(server.origin, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
