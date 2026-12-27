<div align="center">
  <img src="site/assets/enso-gradient.png" width="104" alt="enso">
  <h1>ASK/1</h1>
  <p><strong>An open protocol for personal assistants, initiated by enso.</strong></p>
  <p>Editor’s draft 0.1 · Local rules experiment 0.2 · Experimental prototype</p>
</div>

## One goal. One task URL.

The web gives people a common way to retrieve information. ASK/1 proposes a small way for personal assistants to request work from a website, service or another assistant, follow its progress and make an explicit decision before a change is made. An implementation can use ordinary HTTPS and JSON without an enso account, gateway or particular model.

The most interesting experiment is **local rules**. A business can publish a bounded, declarative rule. An assistant can evaluate it with private inputs in a user-controlled environment. Think of a team exploring prices, comparing scenarios and staying under budget. A live service would receive a public request for the rate table, while the calculation could happen locally.

[Open the landing page](docs/index.html) · [Read the core specification](spec/SPEC.md) · [Read the local rules and context draft](spec/LOCAL.md)

The landing page is a self-contained HTML file. Open `docs/index.html` locally from a copy of the repository. It includes the actual enso mark, an interactive private pricing example, the full draft specifications and no network requests. The rates are fictional. A production quote or transaction needs separate authorization and current terms. A remote assistant may already have access to your private data.

## How ASK/1 works

An ordinary web resource advertises a same-origin endpoint with a Link header. A supported client reads its description and submits a goal.

```http
Link: </plans/ask>; rel="https://enso.bot/rel/ask/1"
```

```http
POST /plans/ask
Content-Type: application/json

{"ask":"1","id":"example_17","mode":"read","goal":"Show the public monthly pricing rules."}
```

The receiver returns a task snapshot. The task may finish immediately, ask a question, prepare a proposed action or remain in progress. The same task URL can be polled, and action URLs are supplied in the snapshot. Revision numbers bind confirmations to specific proposals. Request IDs let a receiver recognize retries. A separately authorized assistant can retrieve an existing task without inheriting another assistant’s approval.

The local experiment uses a fixed public request independent of private inputs. The result is a bounded JSON table, and a local evaluator checks every band before calculating. This is a data-minimization convention. It does not provide anonymity, general private computation, or a cryptographic proof of a result.

## Run it locally

Requirements are Node.js 20+ and Python 3.10+ with `python3` on the path. No packages, keys, model accounts or internet access are required for the reference programs.

```sh
cd reference
node demo.mjs
node handoff.mjs
node --test test.mjs context.test.mjs compare.mjs private.test.mjs local-check.mjs
python3 -B test_server.py
```

The demo starts a temporary loopback HTTP server and prints its exchanges. Only an explicit interactive confirmation can create a temporary note in the demonstration. Noninteractive runs cancel. The handoff example starts with a JavaScript client and cancels a pending proposal from a separate Python client under the same simulated user.

An optional server exposes the documentation, note and pricing examples.

```sh
python3 -B server.py --port 8787
```

Visit [http://127.0.0.1:8787/](http://127.0.0.1:8787/) locally. The ordinary form at `/plans/form` submits the details explicitly entered. The Local rules calculator in `docs/index.html` uses the same evaluator as the tests and keeps its fictional inputs in that page.

The server understands only scripted goals. Documentation accepts “What can you do?”, “Summarize” or “Explain how this website works.” Notes accept “What can you do?” in read mode and “Write a note”, “Draft a note for me”, “Prepare a note for review” or “Prepare a draft” in propose mode. Pricing accepts “Which plan fits our team?” and the public rule request above. Unknown goals return a failed snapshot.

## Repository contents

| Path | Purpose |
|---|---|
| `spec/SPEC.md` | HTTP wire draft, discovery, task states, consent, retries and trust |
| `spec/LOCAL.md` | Experimental public-rule evaluation and optional context disclosure |
| `reference/` | Standard-library Python receiver, JavaScript client, limited Python handoff client, fixtures and tests |
| `reference/vectors.json` | 16 language-independent examples of valid and invalid snapshots |
| `docs/index.html` | Responsive, self-contained landing page |
| `docs/playground.html` | Offline task lifecycle playground |
| `docs/local-demo.html` | Original local pricing calculator, retained as an example |
| `site/` | Landing page source and locally bundled brand and font assets |
| `scripts/build_site.py` | Rebuild the self-contained landing page |
| `SECURITY.md` | Prototype boundary and responsible review |

The generated landing page contains no remote scripts, analytics or fonts. To edit it, change `site/template.html`, `site/style.css` or `site/demo.js`. With Python and an existing Pandoc installation, rebuild from the repository root using `python3 -B scripts/build_site.py`. The prebuilt page needs neither tool.

## Evidence and limitations

The test suite exercises local state transitions, approval and retry behavior, concurrent retries, cancellation, task handoff and malformed input. It also compares all 50 fictional team sizes with server-side quotes, using synthetic inputs for that separate comparison run. The public-rule evaluation itself requires no further requests during calculation.

The reference server is deliberately loopback-only, has one mock user and stores state in memory. The two client implementations exercise a limited shared task exchange, with the Python client supporting read/cancel handoff only. This is functional prototype evidence. Independent production implementations, cross-provider authorization, commercial adoption and interoperability have yet to be demonstrated.

Publishing a rule is useful only where the business can expose sufficient safe, current information. The local rule format supports one bounded pricing table in USD per month. Real-time inventory, custom terms and complex policies may need a new business request. No client should automatically disclose private inputs when a local rule is incomplete.

ASK/1 overlaps with the work of [A2A](https://a2a-protocol.org/latest/specification/), [Poppy](https://personalagentprotocol.org/docs/1.0/spec) and [MCP](https://modelcontextprotocol.io/specification/latest/server/tools). The design hypothesis is that a small task exchange and optional local-rule convention are useful across existing interfaces. The right next test is independent implementation against multiple unrelated services, compared with ordinary web forms and existing protocols. ASK/1 could become a profile or extension if that achieves the same benefit.

## Draft stewardship and publication

enso is the initiator. The protocol design does not require a central service. No project-wide reuse license has been selected for the specification or reference code. The official enso brand assets identify the project's initiator and are separately attributed in [NOTICE.md](NOTICE.md). The included DM Sans and DM Mono font licenses are in `site/assets/`.

This repository contains an experimental protocol draft and local reference prototype. The relation and extension URIs are provisional format identifiers. They do not imply live endpoints. No production deployment or standards-body endorsement is claimed.
