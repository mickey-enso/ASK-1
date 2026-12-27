# ASK/1 prototype verification report

Verification performed 27 December 2026.

**Scope.** ASK/1 combines the earlier protocol and Local rules prototypes, with enso attribution and original wordmark/icon assets from enso.bot. The project includes the core specification and experimental extensions, a responsive offline landing page, local reference implementations, demos, test sources and a GitHub Actions test workflow. The reported verification was performed locally and does not establish production deployment.

**Protocol review.** The local receiver now fails unknown goals honestly. The client rejects non-string controls, requires a newer revision for action responses and verifies cancellation and approval outcomes. Expired proposals cannot commit and can still be canceled. The local server's concurrency backlog was adjusted and the demo displays the exact proposed effect and recipient before requesting confirmation. Regression checks were added for these behaviors.

**Verification.** The combined Node test command passed 37 tests, including the 50-price server comparison and JavaScript-to-Python handoff. The Python expiry and cancellation unittest also passed. Chromium 141 rendered the landing page at widths of 1440, 390 and 320 pixels. Screenshots were inspected and an issue hiding the mobile brand was fixed and rechecked. The controls, public-rule view, specification drawer, 6,050 pricing/budget combinations and page bounds were checked. No JavaScript errors or network requests were observed in that offline preview. Later documentation and landing-page copy revisions did not change the executable logic. Checks were capped at 30 seconds each.

**Secrets.** A scanner requiring external credential verification was excluded from the reported results. An entirely offline file and pattern inspection checked common secret formats, credential-bearing URLs, private keys, sensitive filenames and high-entropy strings. Embedded images and fonts were matched against the local source assets. No candidates were found. This is a limited scan, with no live credential validation or guarantee that all possible secrets are absent.

**Verification tooling.** Chromium was used for local visual checks. Temporary QA tools were kept outside the project and removed after verification. None are needed to run the reference programs or open the generated HTML.

**Release status.** ASK/1 remains an editor's draft with scripted behavior. The prototype has one mock identity, volatile storage, no real provider support and no production security review. Local tests do not establish independent interoperability, adoption, conversion improvement or competitive superiority. No project-wide reuse license has been selected for the specification or reference code. Existing protocol identifiers are provisional. Original enso brand assets and third-party font license notices are preserved.
