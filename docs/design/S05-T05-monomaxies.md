# S05-T05 / S05-T06 /monomaxies: quiz battles

Student, signed in, mostly on a phone. Parents and signed-out visitors get a notice; an invitation link survives sign-in and sign-up.

## Screens

| State             | Content                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| Start             | Invitation card (with `?kodikos=`), subject and chapter, find / challenge, code field, ratings, recent    |
| Queue             | Seconds until a bot steps in, cancel                                                                      |
| Friend            | 6-character code, copy link, share sheet where available, cancel                                          |
| Question          | Score of both, time bar with seconds, question, answer controls of the Λυσάρι player, "Κλείδωσε"          |
| Answer            | Verdict and points, right answer, opponent's verdict, seconds to the next question                        |
| End               | Win / loss / draw, score, rating change or why there is none, review link                                 |
| Interrupted       | "Αυτός ο αγώνας δεν μετράει. Η βαθμολογία σου δεν άλλαξε."                                                |
| `/monomaxies/:id` | Per question: right answer, both answers with time and points, solution (collapsed), link to the exercise |
| `…/katataxi`      | Subject and month, top 50 with the own row marked, own row below when outside                             |

## Decisions

- Choosing an option does not send it: arrow keys move a radio selection, so a separate button locks the answer.
- The heading takes the focus at every question and result; what the opponent does is announced politely.
- Right and wrong are words, never colour alone.
- Navigation: Μονομαχίες takes the tab of Κατάταξη, which moves into Μενού. Six tabs do not fit at 360 px.
- Opponents appear by pseudonym only; the bot is always called "Bot".
