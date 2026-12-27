# ASK/1 · Local rules

Experimental Local extension 0.2 for ASK/1 · 27 December 2026

**Let a person ask a private question of public rules.** A business publishes a small table that any compatible assistant can read. The assistant computes the answer and alternatives in a user-controlled environment. In the example, a buyer can see that the next hire would exceed the budget without revealing the budget, the current headcount or the hiring plan to the seller.

## What the protocol adds

A person can already do this with a spreadsheet. The proposal gives different assistants a predictable way to retrieve and evaluate the same rule, and a clear point at which they must stop before sharing more. The business can publish once. A web form remains available for a browser that does not understand the proposal. The form sends whatever a person or browser explicitly submits.

The local computation must start with a public request that is independent of private inputs. An implementation MUST NOT personalize the request using chat history, personal identifiers, the selected plan, arbitrary query parameters or private preferences. A fresh opaque request ID is allowed. The public endpoint sees normal request metadata, including the requested resource. This is data minimization, with no promise of anonymity.

The demonstration uses a normal ASK read request. In a production profile, publishers would need to agree on a stable discovery mechanism for each supported kind of rule. The generic request below and the pricing endpoint are prearranged in this experiment.

```json
{"ask":"1","id":"example_17","mode":"read","goal":"Show the public monthly pricing rules."}
```

The ordinary done snapshot contains the following result.

```json
{
  "https://enso.bot/ask/local/1": {
    "v": 1, "currency": "USD", "period": "month",
    "bands": [
      {"from": 1, "to": 10, "label": "Starter", "unitCents": 1000},
      {"from": 11, "to": 50, "label": "Team", "unitCents": 2000}
    ]
  }
}
```

The URL-shaped key names a draft format. Clients never fetch that identifier. This narrow example prices all units at the rate for the matching band. The integer bounds are inclusive. The first band begins at one. Ranges must be consecutive and may not overlap. Up to 32 bands are allowed, ending at no more than 100,000 units. Rates must be integers from zero to 100 million cents. Labels start with an English letter and contain up to 50 letters, numbers, spaces or hyphens with no trailing space. The only supported currency and period here are USD per month. Clients must reject missing or extra fields, unsupported versions and invalid ranges. A count outside the table has no local price. The example limits the private monthly budget to one billion cents.

## Privacy boundary

The evaluator consumes validated data only. It MUST NOT run seller code, follow links from a table, call tools, transmit the match, or return the private calculation to the publisher. When the rule is unavailable, stale, incomplete or unsupported, explain the gap locally. A client MUST NOT automatically switch to transmitting the inputs. A separate user decision may authorize disclosing specific details. A local answer is an estimate. An actual order requires current terms and a separate approval. A remote assistant service may already know the user's details. On-device processing requires an on-device client.

## An optional question with context

If the person elects to share details, an independent experimental extension uses the existing ASK read request. The endpoint must have separately agreed to receive this format. Show the actual destination, question and selected facts before requesting confirmation. Omit data entirely for a question alone. Any change requires a new preview. Require a separate explicit decision for inferred details.

```json
{
  "ask": "1", "id": "example_18", "mode": "read",
  "goal": "Which plan fits our team?",
  "data": {"https://enso.bot/ask/context/1": {"items": [
    {"name":"seats","value":"12","source":"conversation"},
    {"name":"billing","value":"monthly","source":"preference"}
  ]}}
}
```

The extension accepts 1 to 8 items. Each must have exactly name, value and source. Nonblank names and values are limited to 64 and 500 Unicode code points respectively, excluding controls and unpaired surrogates. Names are distinct after trimming, NFC normalization and lowercasing. Source is conversation, preference or inference. These labels describe provenance. They grant no permissions. The requester must exclude secrets, raw chat histories and unrelated data, including from free text. Length and shape checks alone cannot enforce that policy. The entire request remains subject to the ASK 16 KiB limit. In the local example the server retains requests in memory until it stops.

## What the experiment measures

Run the comparison with the command in README.md. A JavaScript client discovers the local Python receiver, fetches one public table and calculates 50 estimates with no further fetch calls during evaluation. A separate control run sends 50 synthetic team sizes to the receiver and compares the plan and price for every size. The form comparison uses four combinations of fields against the same pricing service. These are functional tests. They say nothing yet about adoption, independent implementations, business conversion or compatibility with a live assistant.

## What would change the recommendation

Give two unrelated businesses the specification and ask them to publish different public rules. Test a client built independently, without changing its code on the second site. Compare it to a regular page and an existing agent interface carrying the same table. Measure correct decisions, private fields disclosed, integration time and whether teams reuse it. If the existing interface carries the rule equally well, publish this as a small extension to that interface. A separate protocol needs stronger evidence. Prices that depend on private inventory or a negotiated exception require a fresh business quote.
