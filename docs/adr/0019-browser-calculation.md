# ADR-0019: Calculate changes in the browser and check them on the server

Status: Accepted, 2026-12-29.

## Context

An employee tries different months, prices, decisions and scenarios. The engine is pure and gives the same canonical result for the same inputs, so it can run on either side. The server has to stay the authority (INV-09), and any difference between the two must be visible (INV-02).

## Options

1. Calculate only on the server and load each result.
2. Calculate in the browser and trust it.
3. Calculate in the browser, show the result at once, and compare its hash with the server's.

## Decision

Option 3.

- The engine runs in a web worker, so the page keeps responding. It receives the same plan snapshot and the same facts about the employee that the API uses, as exact JSON in which amounts stay integers.
- `packages/rules/present` turns an engine result into the text and amounts that people see. The API and the browser both use it, so a display cannot differ when the hashes agree.
- The browser sends the choices and its hash to the web server. The web server asks the API to calculate the choices, and compares. The API never receives the browser's hash.
- A difference is logged with both hashes, and the server's result replaces the browser's.

The snapshot is public plan data. The employee's facts go to that employee only, and responses are not stored by the browser's cache.

## Consequences

- Each change costs one calculation on the server as well. The browser does not reduce the server's work; it proves that both give the same answer.
- On this project's development machine, with 190 plan variants and 8 scenarios, a change was shown and confirmed in about 0.9 seconds, and a page from the server took 0.4 to 0.5 seconds. The browser is therefore not faster here. The gain is the check, and a result that stays available for a moment when the server does not answer.
- The snapshot is downloaded once for each month.
- A deployment that changes the engine while a page is open produces a difference until the page is loaded again. The page shows the server's result in that case.

## Revisit when

- The snapshot grows beyond one county.
- The double calculation costs more than the check is worth.
