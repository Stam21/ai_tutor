# AI explanations: how they work, and what to do before turning them on

The AI explanations (`apps/api/src/tutor`) are off until `ANTHROPIC_API_KEY` and `AI_MODEL` are both set. While they are off the API answers 404 and no button shows.

| Where                       | What the student or author gets                                             |
| --------------------------- | --------------------------------------------------------------------------- |
| An opened solution step     | The same step in simpler words                                              |
| A wrong answer              | The likely slip, never the right answer                                     |
| A written answer            | Comments against the model answer and the criteria. Never a mark            |
| The exercise editor (staff) | A draft of the same exercise with other data, for a person to check         |
| `/cms/poiotita`             | Share of helpful votes, tokens of 30 days, the texts students found useless |

## Before turning it on

1. **Contract.** Accept the provider's data processing terms, and check with the lawyer the rules for services used by minors, how long the provider keeps the data, and the place of processing. Name the provider in the privacy policy.
2. **Budget.** Set a monthly spending limit at the provider. `AI_DAILY_MAX` is the ceiling in the app: new texts per day for all students together. Variants for authors are not in it.
3. **Try it.** Turn it on in staging and let teachers read about 100 texts, over all subjects, before students do. Try to make it misbehave: other subjects, insults, "ignore the rules", asking for the answer. The sprint asks for over 70% helpful votes and nothing unsafe.

## Rules in the code

- The model gets the exercise, the official solution and the answer. Never a name, an email or a user id. A written answer with a phone number or an email is not sent.
- A step is explained only after the student has opened it. Correctness is checked again on the server before "what went wrong".
- Every text is saved in `tutor.explanation`. The same question is asked once for everybody. Texts about words that a student typed belong to that student: nobody else sees them, the content team neither, and they go with the account.
- Limits per day: `FREE_DAILY_EXPLANATIONS` (3), `PREMIUM_DAILY_EXPLANATIONS` (30). Opening the same text again is free, and a failure does not count.
- Text that sounds like distress shows the helplines of the community (`el.community.help`).
- Teachers' own exercises from the marketplace are never sent.
- A changed prompt needs a higher `PROMPTS` in `prompts.ts`, otherwise the old texts stay.

## Known limits

- Never tried with a real key: the tests use a stand-in for the provider.
- Pictures are not sent, only their descriptions. Graphs are not sent at all.
- An answer arrives in one piece, after some seconds.
- Saved texts have no expiry date yet.
