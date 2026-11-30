# Doc template

The sections of a feature's two docs, one for analysts and one for developers. Both describe what the code does today. The format, citations and quote files are in `docs/doc-rules.md`.

## Analyst doc

For readers who never open the code. No code spans or citations anywhere except the Source column of a table. Name fields by their label on screen, such as Quantity or Update Cash Balance. Name values the way the user sees them.

Sections, in this order:

1. **What this screen does.** Two to four sentences: what the user does here, and how they get here.
2. **Flow.** The main path and its branches, see below.
3. **Which fields apply.** The field matrix, see below.
4. **Rules.** Table `| ID | Rule | Source |`, one behaviour per row, IDs `ACT-NN`.
5. **Behaviour to confirm.** Table `| ID | Behaviour | Source |`, IDs `Q-NN`. Each row states what the code does today, neutrally, and what an analyst should confirm. No verdict.
6. **Not covered here.** What a reader might expect here but lives elsewhere, as a plain list.

### Flow

- One numbered main path, the most common way through the screen. Each step is one user action or one visible system response.
- Each step and branch names the rows that back it in brackets at the end: `[ACT-02, ACT-05]`. `check` fails one that names none. A step claims nothing beyond those rows. Add a row before a step claims something new.
- A step that says "as for Buy" or "the fields match Interest" names the rows of every field it means.
- Every exit in the code gets a branch: each permission, scope or missing-data check that sends the user away, per mode.
- Branches come after the main path. Each has a label `**<step><letter>. <condition>.**`, such as `**9a. The user picks Valuable.**`. The step number is the main-flow step where the branch leaves.
- A branch lists what happens differently, with its own bracketed rows, and ends with exactly one of these phrases:
  - `Continues at step N.` when it rejoins the main path later.
  - `Returns to step N.` when it goes back to an earlier step.
  - `The flow ends.` when the screen closes or the user leaves.
- Reference a branch elsewhere as `[9a]`.
- Adding or removing a main-flow step renumbers every branch label and every reference to it in the same edit.

### Field matrix

Table `| Field | Cell | Source |`, one row per field the user can see. Rows follow the order on screen. Every cell is exactly one of:

| Cell         | Meaning                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| required     | Shown, and the form can't be saved while it's empty.                                                               |
| entered      | Shown, optional, starts empty.                                                                                     |
| preset N     | Shown with N filled in, the user can change it.                                                                    |
| forced N     | Always N. The user can't change it, because it's hidden or locked.                                                 |
| from account | Set from the selected account's currency, else the user's base currency. A footnote says whether the user sees it. |
| not used     | Hidden, and its value isn't saved.                                                                                 |

N is a value or a short description of where the value comes from, such as `preset today` or `preset the asset's currency`. No other cell text is allowed. When none fits, pick the closest and say what differs in a footnote.

- Repeat the legend under the matrix.
- Cells describe create mode. Clone and update differences go in footnotes.
- A cell comes from two places in the code. Check both for every field before writing it:
  1. The starting value. It can come from the code that opens the screen, such as a host that passes defaults per mode, and from the form's initial values. A default such as today's date or the only account is a preset.
  2. Whether the template hides the field, such as a `[class.d-none]` wrapper.
- A field that gets a value and is hidden or locked is forced, never preset.
- A cell that depends on something else, such as the mode or the account, gets a footnote marker `¹` and a footnote under the matrix that states the condition.
- The Source column links the symbols that decide the visibility and the value.

## Developer doc

For the developer changing this code. Code spans are fine anywhere, and citations are links as in every doc. A code span that holds a path and a symbol fails `check`, so name a file alone, as in the Map's File column.

Sections, in this order:

1. **Map.** Table `| File | Role | Source |`: each file of the source set that holds feature logic, and what it decides. Each job a role names links the symbol that does it. Name fewer jobs rather than link one symbol for four.
2. **Lifecycle flow.** Numbered steps from the route to the request: what opens the dialog, what it gets, how the form is built, what happens on submit and on close. Each step cites its code.
3. **Invariants and gotchas.** Table `| ID | Gotcha | Source |`, IDs `DEV-NN`. Things that break when someone changes the code without knowing them: ordering, timing, values sent only in one mode, hidden controls that still validate. A method that several handlers call, such as a sync method, gets a row that names every caller.
4. **Tests.** What tests cover this feature today, by file. If there are none, say so.
