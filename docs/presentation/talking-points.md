# Business pitch · talking points

About 15 minutes. Slow down on slides 4 to 6.

## 1 · Docs go stale

- Analysts ask developers questions every day. A new developer takes weeks to get up to speed.
- You wrote the docs twice. Both failed for the same reason: the code changed and the docs didn't.
- Proposal: when a developer changes a feature, the AI updates its doc in the same change. Nobody has to remember.

## 2 · Ghostfolio · Watchlist

- Demo app: Ghostfolio, an open-source investment tracker. Feature: the watchlist, a table plus an add form.
- The developers' only setup: one small file that says where the feature's code is.
- After that it runs by itself on every code change.

## 3 · Inside the analyst doc

- Sections: summary, main flows, fields and form rules, business rules, what's out of scope.
- Open questions: things the AI couldn't settle from the code, listed for your analyst to confirm.
- A developer submits a change, and the doc arrives with it.

## 4 · The analyst doc

- A snippet: the main flow and the one field.
- Each flow step names a rule. Each rule and field points to the code it came from.
- Anyone can check a line. Developers click through to the code.
- Don't say "guaranteed correct". Slide 8 shows why.

## 5 · A developer adds two fields

- A developer adds a target price and a note to the form. Both also show in the table.
- The developer touched only code, not the doc.

## 6 · The doc follows

- Same change: the flow updates (steps 4 to 7) and the field list goes from 1 to 3.
- Nobody asked for this. That's the point.
- Reviewed together with the code, in the same pull request.
- 93 cents.
- Step 7 is the mistake on slide 8, so you can point at it now.

## 7 · Cost

- If a change doesn't touch a documented feature, a quick check stops the process. Cost: zero.
- Updating a doc: 15 to 93 cents. Writing one from scratch: 33 to 43 cents.
- Compare: one analyst question interrupts a developer for about 15 minutes, roughly £15. That figure assumes £60 an hour, so ask them for their real rate.

## 8 · It makes mistakes. They're checkable.

- Example from step 7: "the list shows each note". Half true, because the note hides behind an icon you have to hover.
- Every rule links to its code. A script checks that every quoted line really exists in that code.
- If the AI is unsure, it asks a question instead of guessing.
- The script proves the code exists. Whether the sentence reads that code correctly is a person's job, and that's why the doc is reviewed in the same change.

## 9 · Safe, and still a proof of concept

- Only source code goes to Anthropic. No customer data.
- The access key is stored as a secret. Outside contributors can't trigger it.
- If their developers already use an AI coding tool, say "same terms as today". Ask first.
- Tested on 1 feature, 2 changes. Error rate not measured yet.
- No automated reviewer in this version.
- The developer doc needs more testing.

## Close

- "Your analyst reads the doc instead of asking a developer. The doc stays right because it changes with the code."
- Optional ask: try it on one of their features. Your call.
