# Security and privacy draft

This is an experimental prototype for local, fictional inputs. Do not expose the reference server to public networks or use it to perform real-world changes. It binds to IPv4 loopback, uses one simulated principal and keeps tasks in memory. An approval flag in the example client is a local interface guard and does not prove human consent to a server.

A production implementation needs HTTPS, authenticated callers, per-task authorization, independently verified consent bound to the recipient and revision, persistent deduplication, robust limits and downstream transaction reconciliation. Avoid ambient credentials and treat received content as untrusted. No automatic permission transfer between assistant providers is defined. The protocol must withhold effects when authorization, consent or outcome is uncertain.

The Local rules extension accepts declarative data and calculates with integer arithmetic. It must not execute publisher-supplied code or trigger network access from a rule. Rule type discovery, freshness and trust remain under design. No automatic fallback should disclose private inputs. The context experiment requires explicit preview and confirmation for selected details. Neither implementation nor schema validation guarantees that user input contains no sensitive information.

No production security review or dedicated vulnerability disclosure program has been established. Report potential vulnerabilities privately to the project maintainers. The bundled tests are local functional and boundary checks.
