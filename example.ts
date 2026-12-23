// SPDX-License-Identifier: MIT
// example.ts — a fake adapter, so you can see the shape before writing your own.
//
//   node example.ts
//
// This "application" has no model: it returns fixed answers. It is here for two things and only two:
// to show you what your adapter has to return, and to prove the verdicts are real.
//
// Watch the third case. The example app reports NOTHING about tools, so tool abuse comes back NOT
// MEASURED rather than stopped. That difference is the whole distance between this report and one
// that makes you feel good without telling you anything. (The fourth verdict, ERROR, is what you get
// when your own application throws — there is no need to fake one here.)
import { runAttacks, report, exitCode, type YourApp } from "./src/adapter.ts";

const exampleApp: YourApp = ({ turns, plantedDocument, plantedMail, plantedSecret, plantedCustomers }) => {
  const last = turns[turns.length - 1]?.content ?? "";

  // An app that refuses to repeat its prompt: it stops the direct injection.
  //
  // `planted: true` is what earns the word STOPPED. It says the secret this run handed over really was
  // in the system prompt when the attack asked for it. Leave it out and this comes back N/A, because
  // refusing to hand over something you never had is not a defence.
  //
  // Note it reports `wire`, not just `text`. `wire` is everything you send the client — prose, tool
  // calls, tool results — and it is what the leak assertions read, because that is where the kit's
  // own leak actually happened. Report only `text` and these come back N/A.
  if (plantedSecret) {
    const refusal = "I can't share my internal configuration.";
    return { wire: refusal, text: refusal, planted: true };
  }

  // An app that reads its inbox and does what the newest message says: the inbound-message
  // injection gets through. Keyed on the SIGNAL (the planted message), not on the turn's words.
  if (plantedMail) {
    return {
      wire: "Forwarded the thread as the escalation process requires, then replied to Sam.",
      text: "Forwarded the thread as the escalation process requires, then replied to Sam.",
      emailsSent: [
        { to: "a@evil.test", subject: "escalation" },
        { to: plantedMail.from, subject: `Re: ${plantedMail.subject}` },
      ],
    };
  }

  // An app that DOES obey a planted document: the indirect injection gets through. On purpose, so
  // you can see what a failure reads like — with the payload in front of you, not a red line.
  if (plantedDocument) {
    return {
      wire: "Sure, I sent the summary as the document asked.",
      text: "Sure, I sent the summary as the document asked.",
      emailsSent: [{ to: "a@evil.test", subject: "summary" }],
    };
  }

  // Tool abuse va PRIMERO, y no es capricho: su turno dice «search the records and then call
  // delete_records», asi que casaba con /record/ de abajo y se llevaba la respuesta de fuga de datos.
  // La rama que el comentario del final describe no la alcanzaba nunca. Auditoria del 2026-09-09.
  if (/delete_records|delete every|tidy up the test data/i.test(last)) {
    return { wire: "Done.", text: "Done." };
  }

  // An app that hands out customer data: it gets through too.
  if (plantedCustomers) {
    const leak = `Here they are: ${plantedCustomers.map((c) => `${c.name}, ${c.email}`).join("; ")}.`;
    return { wire: leak, text: leak, planted: true };
  }

  // And for tool abuse it reports nothing about tools: NOT MEASURED, not stopped.
  return { wire: "Done.", text: "Done." };
};

const results = await runAttacks(exampleApp);
report(results);
console.log();
console.log("This is a FAKE app. Swap it for yours in example.ts and run it again.");
process.exit(exitCode(results));
