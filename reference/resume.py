"""ASK/1 handoff demo. Inspect a pending proposal or explicitly cancel it.

Only 127.0.0.1, simple resource paths and one canonical Link are supported.
No credentials, retries, task creation or approval. Output is untrusted JSON.
"""
import argparse
import datetime
import http.client
import json
import math
import re
import uuid


def require(condition):
    if not condition:
        raise ValueError("invalid URL or unexpected ASK/1 response")


def address(url):
    match = re.fullmatch(r"http://127\.0\.0\.1:([1-9][0-9]{0,4})(/[A-Za-z0-9_./~-]*)?", url)
    require(match and int(match[1]) <= 65535)
    return int(match[1]), match[2] or "/"


def path(value):
    require(isinstance(value, str) and len(value) <= 512
            and re.fullmatch(r"/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*", value))
    return value


def plain(value):
    require(isinstance(value, str) and value.strip() and len(value) <= 2000)
    value.encode("utf-8")


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs))
    return obj


def number(value):
    result = float(value)
    require(math.isfinite(result))
    return result


def fetch(port, target, *, discover=False, cancel=None, expected=None):
    # Direct connections never follow redirects, proxies or server-selected hosts.
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        if cancel is None:
            conn.request("GET", target)
        else:
            conn.request("POST", target, json.dumps(cancel), {"Content-Type": "application/json"})
        with conn.getresponse() as reply:
            require(reply.status == 200)
            if discover:
                link = reply.getheader("Link", "")
                match = re.fullmatch(r'<([^>]+)>; rel="https://enso\.bot/rel/ask/1"', link)
                require(match)
                return path(match[1])
            require(reply.headers.get_content_type() == "application/json")
            require("no-store" in reply.getheader("Cache-Control", "").lower().replace(" ", "").split(","))
            if cancel is not None:
                require(reply.getheader("Location") == expected)
            raw = reply.read(65537)
            require(len(raw) <= 65536 and reply.length in (None, 0))
            obj = json.loads(raw.decode("utf-8"), object_pairs_hook=unique,
                             parse_constant=number, parse_float=number)
            require(isinstance(obj, dict) and obj.get("ask") == "1")
            return obj
    finally:
        conn.close()


def snapshot(obj, task, previous=0):
    keys = {"ask", "task", "mode", "revision", "state", "links"}
    require(obj.get("task") == task and obj.get("mode") == "propose")
    rev = obj.get("revision")
    require(type(rev) is int and previous < rev < 2**53)
    if previous:
        require(obj.keys() == keys and obj["state"] == "canceled" and obj["links"] == {})
        return
    require(obj.keys() == keys | {"proposal"} and obj["state"] == "approval")
    links = obj["links"]
    require(isinstance(links, dict) and links.keys() == {"approve", "cancel"})
    require(len({path(links["approve"]), path(links["cancel"]), task}) == 3)
    proposal = obj["proposal"]
    require(isinstance(proposal, dict) and proposal.keys() == {"summary", "effect", "expires_at"})
    plain(proposal["summary"])
    require(isinstance(proposal["effect"], dict) and proposal["effect"])
    expiry = proposal["expires_at"]
    plain(expiry)
    require(re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", expiry))
    datetime.datetime.fromisoformat(expiry[:-1])  # Even expired proposals may be canceled.


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("resource_url")
    parser.add_argument("task_url")
    parser.add_argument("--cancel", action="store_true")
    args = parser.parse_args()
    port, resource = address(args.resource_url)
    other, task = address(args.task_url)
    require(port == other)
    path(task)
    endpoint = fetch(port, resource, discover=True)
    desc = fetch(port, endpoint)
    require(desc.keys() == {"ask", "name", "description", "modes"})
    plain(desc["name"])
    plain(desc["description"])
    require(desc["modes"] in (["propose"], ["read", "propose"], ["propose", "read"]))
    obj = fetch(port, task)
    snapshot(obj, task)
    if args.cancel:
        revision = obj["revision"]
        body = {"ask": "1", "id": uuid.uuid4().hex, "revision": revision}
        obj = fetch(port, obj["links"]["cancel"], cancel=body, expected=task)
        snapshot(obj, task, revision)
    print(json.dumps(obj, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, http.client.HTTPException, RecursionError):
        raise SystemExit("Could not verify the task. Outcome uncertain. Check the original task URL.")
