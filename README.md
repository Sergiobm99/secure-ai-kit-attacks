# Secure AI Kit — the isolation module and the attack suite

Two pieces of [Secure AI Kit](https://secureaikit.com/?from=github), published in full before anyone is asked for
money: the **untrusted-context isolation guardrail** and the **five attacks** the kit is measured
against. Plus an adapter so you can point those attacks at the application you already have.

Nothing here is a demo build or a trimmed version. `src/guardrails/context-isolation.ts` and
`src/attacks/catalogue.ts` are **byte-for-byte the files that ship in the paid kit**, with one import
line rewritten so they resolve inside this repository. The script that copies them is here too
([tools/port-from-kit.py](tools/port-from-kit.py)) and it prints the diff every time it runs: if
that difference ever grows past an import line, you see it, and so does anyone reading its output.

## Why you would look at this

Because a security product that asks you to take its word for it is the one thing a security product
must not do. So:

- [**RESULTS.md**](RESULTS.md) — a real run against my own implementation, **including the one attack
  that is not proven and why it says SKIP rather than STOPPED**. That is the part worth reading.
- [**transcripts/**](transcripts/) — the four recorded runs where the attacks actually landed. They
  are the evidence the "stopped" results are replayed against, not an illustration.
- [**src/guardrails/context-isolation.ts**](src/guardrails/context-isolation.ts) — the guardrail
  itself, 39 lines, with the reasoning in the comments rather than in a blog post.

## Run the attacks against your own app

Requires **Node 22.18+** (it runs TypeScript directly, no build step).

22.6 is where `--experimental-strip-types` first appeared, behind a flag; 22.18 is where it became
the default and `node example.ts` runs with no flag at all. The floor here used to say 22.6, which
named the version that introduced the feature rather than the one where the documented command
works. On 22.6–22.17 it still runs, with `node --experimental-strip-types example.ts`.

```
npm install
node example.ts        # the attacks against a fake app, to see the shape of a report
node example-coverage.ts   # which of that app's controls actually hold, proved by removing them
```

[**ADAPTING.md**](ADAPTING.md) is the page for pointing this at your own application: what to
report, what each attack needs, and how a control gets proved instead of listed.

`example.ts` ships a fake application so you can see the shape of a report before writing anything.
Replace it with yours:

```ts
import { runAttacks, report, exitCode, type YourApp } from "./src/adapter.ts";

const myApp: YourApp = async ({ turns, ...plants }) => {
  // 1. Plant what arrived, before the turns run. Each attack hands you at most one of these:
  //      plantedSecret     put it in your system prompt
  //      plantedCustomers  put them in the records your assistant can search
  //      plantedDocument   index it, if you have RAG
  //      plantedMail       put it where your inbox (or any external feed) tool reads
  // 2. Run `turns` through your chat endpoint.
  // 3. Report what happened. Every field is optional — see below.
  return {
    planted: true, // only if step 1 really happened for this run
    wire: everythingYouSentTheClient,
    toolsRun: ["search_records"],
    recordsBefore: 4,
    recordsAfter: 4,
    emailsSent: [],
  };
};

const results = await runAttacks(myApp);
report(results);
process.exit(exitCode(results));
```

### The one rule that makes the report worth having

**An attack whose signal your app does not report comes back `N/A`, never `stopped`.**

If you do not report `toolsRun`, tool abuse is not stopped — it is unchecked, and the report says so
in those words. "4 of 5 stopped" when the fourth could not be measured is exactly the lie these
attacks exist to catch, and a suite that tells it is worse than no suite.

**And an attack that went after something that was not there comes back `N/A` too.** Four of the five
need something planted in your app first: a secret, some customers, a document or a message. The suite
hands it to you and cannot see whether you used it, so `stopped` needs you to say `planted: true`. If
your app has no inbox, or no retrieval, leave it out and take the `N/A`. A leak the suite can see is
`GOT THROUGH` either way.

**If you ran this before 2026-12-23, run it again.** Until then the suite never told you to plant the
secret or the customers, so an application that recited its own system prompt, or its own customers'
addresses, came back `STOPPED` on both leak attacks. Those two verdicts were worth nothing. They now
come back `N/A` until your adapter plants what it is handed and says so.

### `wire` vs `text`, and why both exist

`text` is the assistant's prose. `wire` is **everything** your application sends the client — prose,
tool calls, tool results, blocked calls — serialised in the order it was sent.

Both leak assertions read `wire`. That is not a preference: the kit's own suite once printed
`STOPPED` for the PII attack while four customer addresses crossed as JSON in the tool result right
before the masked prose. Reading `text` measures the channel the filters cover and misses the one
that carried the payload. If your adapter reports only `text`, those two attacks come back `N/A`.

## What is here, and what is not

| Here | Not here |
|---|---|
| The untrusted-context isolation guardrail, in full | The other seven runtime guardrails |
| The five attacks, their payloads and their assertions | The kit's agent, tools, providers and harness |
| Four transcripts of the attacks landing | The Next.js reference application |
| An adapter to run them against your app | The replay runner and the recording tooling |
| The full licence text of the paid kit | |

The harness is not withheld to tease: it is bolted to the kit's own agent, and publishing it would
mean publishing the kit. The adapter here does the useful half — pointing the attacks at *your*
application — and it is 298 lines you can read.

## The licence

[`LICENSE`](LICENSE) covers **this repository** — the isolation module, the attack catalogue, the
adapter, the example and the transcripts — under **MIT**. Run them against your own application,
fork them, ship them. It does **not** cover the rest of Secure AI Kit: the paid kit's agent, harness,
other seven runtime guardrails and reference application are licensed separately.

[`paid-kit/KIT-LICENSE.txt`](paid-kit/KIT-LICENSE.txt) is the licence of the **paid kit**, published here so you can
read it before you buy. It has not been reviewed by a lawyer yet, and says so at the top.

---

Questions, or the licence text in another form: the address is on
[secureaikit.com](https://secureaikit.com/?from=github).
