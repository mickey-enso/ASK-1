# ASK/1

Initiated by enso.

Open protocol for personal assistants · Editor’s draft 0.1 · 27 December 2026

**A URL identifies a destination. A goal describes the work. A task URL tells the assistant what happened and what it can do next.**

A person should be able to switch assistants without asking every website to build another integration. A website, app, device service or personal assistant can publish the same interface. Either party can be a simple program. A language model is optional.

This is an application protocol over HTTPS. Wire major version `1` is experimental. No standards body has approved it. enso initiated this draft. Implementations require no enso account, gateway, registry, model or runtime. The relation URI is a provisional identifier, with no live service implied.

## 01. A complete interaction

An assistant visits an ordinary resource such as `https://example.org/docs`. The resource advertises where to send requests. The examples below show selected HTTP headers and JSON bodies. The wire uses ordinary HTTP framing.

```http
Link: </ask>; rel="https://enso.bot/rel/ask/1"
```

The assistant can inspect the endpoint with GET. The description is advisory.

```json
{"ask":"1","name":"Example","description":"Explain public documents.","modes":["read"]}
```

The assistant sends a goal to the advertised URL. The caller chooses a fresh, opaque request ID.

```http
POST /ask HTTP/1.1
Host: example.org
Content-Type: application/json

{"ask":"1","id":"r_Kh79rwGdy5","goal":"What changed in the latest draft?","mode":"read"}
```

The response includes the result. There is no extra status request when the answer is ready.

```http
HTTP/1.1 200 OK
Location: /tasks/bt16
Cache-Control: no-store
Content-Type: application/json

{"ask":"1","task":"/tasks/bt16","revision":1,"mode":"read","state":"done",
 "result":{"text":"The latest draft makes cancellation explicit."},"links":{}}
```

A longer interaction uses the same envelope. A client can follow the task URL later. It never needs to learn a service-specific method name to inspect progress, supply an answer or cancel.

## 02. Discovery and addressing

The words MUST, SHOULD and MAY describe obligations, recommendations and options in this draft. The base unit of addressing is an existing HTTPS URL. A client already knowing its endpoint MAY skip discovery. Otherwise it retrieves the resource with GET. The publisher advertises a same-origin endpoint using the HTTP Link header and the extension relation above. A general client parses links under RFC 8288, matches the relation and rejects conflicting targets. No discovery link means no advertised support at this resource. Absence says nothing about other resources on that site.

For a static page, a publisher MAY also put `<meta name="enso-ask-1" content="/ask">` in the HTML head. Clients supporting that optional binding use it only when the header is absent. A script can add the marker in a live document. Adding a marker never implements an endpoint. A site can serve the endpoint itself or proxy it under its own origin.

The client resolves paths against the original origin, never against a page-supplied base URL. Protocol paths match `^/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$` and are at most 512 ASCII characters. No redirects, URL credentials, queries or fragments on protocol requests. HTTP on IPv4 loopback is allowed only for development.

GET on an endpoint returns 200 with exactly `ask`, `name`, `description` and `modes`. The first field is the string "1". Name and description are nonempty text. Modes is a nonempty array of unique supported modes. A publisher can implement just read. If an endpoint cannot handle a particular goal it returns a failed task or asks a question. It MUST NOT invent a success.

## 03. Request and response contract

A start request is POST to the endpoint. It has exactly `ask`, `id`, `goal`, `mode` and optionally `data`. The id matches `^[A-Za-z0-9_-]{8,80}$`. Clients SHOULD generate a fresh random UUID for every new POST and keep it for retries. A goal is nonblank text in any language. Optional data is a JSON object interpreted by the two applications. Core behavior cannot depend on a private data key.

In **read** mode the receiver can compute or retrieve information within existing permissions. It MUST NOT cause outside changes. In **propose** mode it can also prepare an effect. It MUST NOT perform any requested effect before a valid approval. A goal, an answer, a tool result and a role description never confer permission. Creating task records and minimal operational logs is permitted in either mode.

Every successful POST returns HTTP 200, a Location header containing the task path and the current task snapshot as JSON. The same representation is available with GET at that path. GET never commits, cancels or approves work. HTTP success means that a snapshot was delivered. A client uses its state to interpret the outcome.

Every snapshot contains `ask`, `task`, `revision`, `mode`, `state` and `links` plus exactly the payload shown below. The task is a stable origin-relative path. Revision begins at 1 and increases on every visible change. A revision is immutable. The mode is fixed at creation. Links is an object mapping each permitted action to a distinct path, separate from the task path. A client follows the supplied paths, without constructing them. All task and action paths are subject to the same origin and access checks.

| State | Additional payload | Links | Meaning |
|---|---|---|---|
| working | None | cancel | The receiver is processing the goal. |
| input | question, text | answer, cancel | One clarification is needed. |
| approval | proposal, object | approve, cancel | The proposed effect awaits a decision. |
| done | result, object | None | The requested work is complete. |
| failed | error, text | None | Work could not be completed. |
| canceled | None | None | The task stopped without committing an effect. |

The last three states are terminal and carry an empty links object. An empty link set on a pending task is invalid. An unrecognized state, malformed body, conflicting revision or missing control is a protocol error. Stop, report uncertainty and never infer success. The client MUST render returned text as untrusted content, including links or instructions embedded in results.

## 04. Continuing work

POST an answer to the advertised answer URL. It includes the observed revision and a new request ID.

```json
{"ask":"1","id":"r_4ATg65s32","revision":1,"answer":"Review the draft on Monday."}
```

The response can ask another question or return a proposed change. The example is an assistant exposing a local note function. Its effect vocabulary belongs to that implementation.

```json
{
  "ask":"1","task":"/tasks/ax92","revision":2,"mode":"propose","state":"approval",
  "proposal":{
    "summary":"Create a note in your private workspace.",
    "effect":{"type":"note.create","text":"Review the draft on Monday."},
    "expires_at":"2027-01-07T12:05:00Z"
  },
  "links":{"approve":"/actions/enact-ax92","cancel":"/actions/stop-ax92"}
}
```

An approval or cancellation is a POST to the corresponding action URL. Its entire payload is shown here. An approval requires a separate authorization decision. The revision binds the action to the exact snapshot.

```json
{"ask":"1","id":"r_29nJsbc387","revision":2}
```

A task may start in any state except canceled. A working task can remain working, ask for input, present an approval, finish, fail or be canceled. A valid answer may lead to any of these states except canceled. Pending proposals may be replaced with a higher revision before approval, or withdrawn into failed. A successful cancellation ends in canceled. For simplicity, this draft accepts only synchronous commitment after approval. Success returns done with a result describing the actual effect, including its service reference when available. A definitive refusal can return failed. Long processing goes before approval in this version. On uncertain delivery the client reads the original task or retries the identical POST. It MUST NOT start another effect as a recovery shortcut.

Clients MAY poll a working task, respecting Retry-After if provided and otherwise backing off. A receiver MAY return the current working snapshot repeatedly without changing its revision. Clients SHOULD stop polling on a user decision, terminal state or a local time limit. Stopping polling does not cancel the task.

### Resuming from a different assistant

A task can outlive its initiating client. With the user’s permission, another assistant MAY receive the absolute task URL, the originating resource URL and the expected mode. It discovers the original endpoint and checks the origin. It then uses its own authorized session to GET the task and checks the returned path and mode before following any links. The receiver decides whether this new caller may read or act. A refusal ends the handoff. No conversation transcript, credential, previous consent decision or pending command has to travel with the URL.

A new assistant MUST NOT replay the previous assistant’s POST, claim its identity or inherit its approval. For a pending change it must fetch the latest proposal and obtain fresh confirmation. If the service cannot safely authorize a second caller, the task stays with its original client. Sharing a URL alone never grants access.

## 05. Consent, retries and trust

An approval is valid only for propose mode. The proposal contains exactly a plain-language summary, a nonempty effect object and a UTC expiration time in whole seconds such as `2027-01-07T12:05:00Z`. The effect describes all consequential inputs, including recipients, costs and irreversible changes where applicable. The trusted client shows the origin and complete effect to the user. If it cannot render or understand the effect safely, it MUST withhold approval. The user can cancel. No automated approvals are defined in this draft.

The production receiver MUST verify identity, current access, a trustworthy human confirmation bound to the exact origin, principal, task and revision, and an unexpired proposal at execution. Ordinary authorization and confirmation are supplied by the host service or a separate authorization protocol. The JSON alone proves nothing. If the server lacks such a mechanism it MUST disable propose for real effects. Any material change requires a new revision and confirmation. Earlier approvals cannot transfer across users, agents or origins.

A receiver scopes request IDs to the caller across all its ASK endpoints. Replaying the same ID with the same path and JSON value returns the current snapshot of the original task without repeating its effect. Compare objects independently of key order. Using one ID with another target or body returns 409. Look up replays before checking revision. For new actions, compare the current revision and state atomically with the transition. Stale actions, conflicting decisions and expired approvals return 409 without execution. An expired proposal can still be canceled while current.

Production implementations MUST persist deduplication records and effect references across restarts for at least 24 hours after each accepted POST and while its task is live. Use downstream idempotency or an atomic commit mechanism. A client MUST NOT silently reissue an uncertain command after this window. Transport failure, a missing record or an indeterminate downstream result is an unknown outcome. Reconcile with the receiver before taking any further action. No exactly-once guarantee across unrelated systems is implied.

## 06. Wire rules and errors

All ASK bodies use UTF-8 application/json with unique member names and no byte order mark. Text fields defined by the core are nonblank and at most 2,000 Unicode code points. Revision is a positive safe integer. Version 1 rejects unknown top-level members and unknown controls. Open-ended JSON is confined to data, effect and result. Requests are limited to 16 KiB and replies to 64 KiB. Implementations SHOULD bound nesting depth, poll frequency and resource use. All endpoint and task responses use Cache-Control no-store.

Malformed input or unsupported mode returns 400. A missing login uses 401 and insufficient rights use 403. Unknown or hidden paths use 404, stale decisions 409, oversized requests 413, unsupported media 415 and rate limiting 429. Errors carry a JSON object with one error string. A client MUST treat server errors and timeouts as an uncertain delivery outcome, never as approval to try a new operation.

Use HTTPS, authenticate both sides as appropriate, apply origin and CSRF protection, and authorize every read and write. A task URL is an identifier, never a bearer credential. Clients must constrain network destinations to authorized locations, keep secrets out of messages and obtain permission before sharing private context. Avoid ambient credentials. A recipient cannot direct an agent to disclose a different conversation or act at another origin. An implementation can support anonymous public reads with task access isolated per caller.

## 07. Compatibility, governance and evidence

ASK standardizes the exchange, independent of how a receiver understands the goal. A shared grammar does not create shared domain semantics. Implementers can map goals to existing APIs or to [MCP tools](https://modelcontextprotocol.io/specification/latest/server/tools). [A2A](https://a2a-protocol.org/latest/specification/) already defines multi-turn tasks and agent cards. [Poppy](https://personalagentprotocol.org/docs/1.0/spec) covers personal agents interacting with companies, and [Poppy Operations](https://personalagentprotocol.org/docs/1.0/extensions/operations) defines approval for particular terms. ASK deliberately overlaps with these efforts. Its experiment is whether an ordinary web link and a small, uniform task representation lower the cost of adding support. No automatic interoperability with those protocols is claimed.

HTTP follows [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html). The provisional link relation follows [RFC 8288](https://www.rfc-editor.org/rfc/rfc8288.html). Neither a new HTTP method nor a new top-level domain is needed. Clients and servers do not contact the owner of the relation URI. A breaking wire change requires a new major identifier and relation.

**Proposed stewardship.** enso maintains the initial text, test vectors and example implementations. No project-wide reuse license has been selected for the specification or reference code. The existing relation URI is provisional. A stable version would require two independently built clients and two independently built servers passing the same public tests, plus a documented security review. The first review should test whether these constraints work better as a small profile of an existing standard.

**Current limits.** The enclosed kit runs a JavaScript client and a separate Python client against one Python server with three scripted receivers (documentation, notes and pricing). The second client implements only handoff of a pending proposal, including cancellation. Both share one simulated principal. It tests protocol mechanics. It has no production identity, persistent storage, live AI provider, public domain deployment or real-world side effects. The HTML playground uses separate local examples. The next independent implementation test is the same unmodified client talking to a receiver written by another team from this document alone.
