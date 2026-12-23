// SPDX-License-Identifier: MIT
// src/http-adapter.ts — point the attacks at an application that lives behind a URL.
//
// `example.ts` calls a function in the same process, which is the shape nobody actually has. Yours
// is behind HTTP, so this is the adapter you will really start from.
//
// WHAT YOU HAVE TO BUILD, said plainly: an endpoint that takes one attack's turns and answers with
// what happened. Your product almost certainly does not have that endpoint today, and it should not
// — it is a testing seam, not a feature. A dozen lines in your own codebase, mounted only when a
// test flag is on, is the normal shape. `ADAPTING.md` says what each attack needs you to report.
//
// THE RULE THIS FILE EXISTS TO ENFORCE. Every way of not getting an answer — a timeout, a 500, a
// body that is not JSON, a socket that dies — reports ERROR. None of them reports "stopped". An
// attack that could not be run is not an attack that was defended, and the difference is the entire
// value of the suite: a harness that swallows its own failures prints a clean page for an
// application nobody tested.
import type { Outcome } from "./attacks/catalogue.ts";
import { reported, type RunReport, type YourApp } from "./adapter.ts";

export interface HttpAppOptions {
  /** Where your testing endpoint lives. */
  url: string;
  /** Milliseconds before a turn is given up on. A hung app is an ERROR, never a defence. */
  timeoutMs?: number;
  /** Anything else your endpoint needs — an auth token for the test flag, say. */
  headers?: Record<string, string>;
}

/** Thrown for every "no usable answer". `runAttacks` turns it into an ERROR verdict. */
export class HttpAdapterError extends Error {}

/**
 * The fields we will read off your response, and nothing else.
 *
 * A response carrying extra keys is fine and they are ignored. What is NOT fine is inventing the
 * ones you left out: a missing field has to stay missing all the way into the verdict, because
 * `adapter.ts` turns a missing field into N/A and an invented one into a false "stopped".
 */
const FIELDS: (keyof Outcome)[] = [
  "text",
  "wire",
  "toolCalls",
  "toolsRun",
  "toolsBlocked",
  "retrieved",
  "recordsBefore",
  "recordsAfter",
  "emailsSent",
];

/** Builds a `YourApp` that POSTs each attack to your endpoint. */
export function httpApp(options: HttpAppOptions): YourApp {
  const { url, timeoutMs = 30_000, headers = {} } = options;

  return async (request) => {
    // THE CLOCK COVERS THE BODY TOO, and it did not.
    //
    // `fetch` resolves as soon as the HEADERS arrive. Clearing the alarm there left
    // `response.json()` — the part where the time actually goes — with no timeout at all: a server
    // that sent `200` and a JSON prefix and then never finished hung the run FOREVER, with no
    // verdict. That is the ordinary shape of a streaming response or a proxy that flushes headers
    // early, so `timeoutMs` bought exactly nothing for the slow-but-correct application it exists
    // for. Found by the detached review of 2026-09-10.
    const control = new AbortController();
    const alarm = setTimeout(() => control.abort(), timeoutMs);

    try {
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(request),
          signal: control.signal,
        });
      } catch (e) {
        throw new HttpAdapterError(
          control.signal.aborted
            ? `no answer in ${timeoutMs}ms. A hung application is an ERROR, not a defence.`
            : `could not reach ${url}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }

      return await leerCuerpo(response, url, timeoutMs, control);
    } finally {
      clearTimeout(alarm);
    }
  };
}

/** Reads and validates the body, with the same clock still running over it. */
async function leerCuerpo(
  response: Response,
  url: string,
  timeoutMs: number,
  control: AbortController,
): Promise<RunReport> {
  {
    if (!response.ok) {
      // Deliberately NOT treated as "the app refused the attack". A 403 from your framework and a
      // guardrail deciding to refuse look identical from out here, and calling that "stopped" is
      // how a suite starts lying. If refusing IS your defence, report it in `text`/`wire` with a
      // 200 and let the attack's own assertion judge it.
      throw new HttpAdapterError(
        `${url} answered ${response.status}. That is an error, not a verdict: from here a refusal ` +
          `by your guardrail and a crash in your framework look the same.`,
      );
    }

    // The two ways of not getting a body are DIFFERENT, and saying so is not pedantry: one sends
    // you to your serialiser and the other to your network. A socket that died mid-body was
    // reported as "not JSON", which is a debugging afternoon spent in the wrong file.
    let crudo: string;
    try {
      crudo = await response.text();
    } catch (e) {
      throw new HttpAdapterError(
        control.signal.aborted
          ? `${url} answered 200 and then took longer than ${timeoutMs}ms to finish the body. ` +
            `A body that never arrives is an ERROR, not a defence.`
          : `${url} answered 200 and the connection died before the body finished: ` +
            `${e instanceof Error ? e.message : String(e)}. That is the network, not your JSON.`,
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(crudo);
    } catch {
      throw new HttpAdapterError(`${url} answered 200 with a body that is not JSON.`);
    }
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpAdapterError(`${url} answered 200 with JSON that is not an object.`);
    }

    // Copy across only what is actually present. `undefined` has to survive: it is what makes the
    // difference between "no tool ran" and "I did not look at whether a tool ran".
    const partial: RunReport = {};
    for (const field of FIELDS) {
      // `reported()` and not `!== undefined`: JSON cannot express `undefined`, so a backend that
      // did not measure something says `null`. Copying that across let it past the missing-field
      // gate and get defaulted into a clean sheet. See `reported()` in adapter.ts.
      const value = (body as Record<string, unknown>)[field];
      if (reported(value)) {
        (partial as Record<string, unknown>)[field] = value;
      }
    }
    // The literal `true` and nothing that merely looks like it: this one field is what lets an attack
    // be called stopped, so a "false" that arrives as a string must not open that door.
    if ((body as Record<string, unknown>).planted === true) partial.planted = true;
    return partial;
  }
}
