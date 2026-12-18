---- MODULE ChatTwoPart ----
\* Website chat: a two-part turn, two Experts at once and the Composer (PRD-chat-ai-replies slice 16).
\* Extends slice 12's model (statechart-12/ChatRouter.tla): the Router's answer now has two parts.
\* CustomerMessage: lib/support/chat.ts addCustomerMessage + trigger support_chat_messages_mark_ai_pending.
\* JobCheck: lib/support/chat-ai.ts answer(), the gate (isMine).
\* RouterFails / RouterFlag / RouterTwo: chat-router.ts routeTurn -> decideRoute; chat-ai.ts answer().
\* PartEnds: chat-ai.ts runPart (runToolLoop + classify), one per part, under Promise.all.
\* Deadline: chat-ai.ts answer(): the one AbortController timer (AI_REPLY_DEADLINE_MS) shared by both
\*   Experts and the Composer; a part still running ends "late" (runToolLoop -> detail "deadline").
\* Settle: chat-ai.ts settleTwo, in its order: the deadline (a part's Flag or claims keeps its reason, DeadlineKeepsFlag; round 1 checked it after the Flag and
\*   claims, DeadlineFirst FALSE), an Expert-raised Flag, the health reply (claims), an order outcome, both pass -> the Composer, one passes -> its answer + Handoff, none -> Handoff.
\* ComposeEnds: chat-ai.ts settleTwo after composeReply: deadline -> Handoff, else one locked
\*   insert_ai_reply of the merged reply or the two answers (composer_fallback), no Handoff.
\* Tags: replyToCustomer's finally -> tagCustomerMessage, only when this job's write landed and no part
\*   raised a Flag, hit claims or handed off for a Flag-like reason (job.tagsFrom = null).
EXTENDS Naturals
CONSTANTS MaxMsgs, Locked, FlagFirst, DeadlineChecked, DeadlineFirst, DeadlineKeepsFlag, OneInsert, TagsCheckParts
Msgs == 1..MaxMsgs
Results == {"pass", "fail", "upset", "flag", "claims", "order"}

VARIABLES handler, status, pending, msgs, job, partA, partB, late, answered, aiRows, rowsFor, wroteLate,
          staff, staffAt, handoffs, modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost
vars == <<handler, status, pending, msgs, job, partA, partB, late, answered, aiRows, rowsFor, wroteLate,
          staff, staffAt, handoffs, modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

Init ==
  /\ handler = "ai" /\ status = "open" /\ pending = 0 /\ msgs = 0
  /\ job = [m \in Msgs |-> "none"] /\ partA = [m \in Msgs |-> "idle"] /\ partB = [m \in Msgs |-> "idle"]
  /\ late = [m \in Msgs |-> FALSE] /\ answered = 0 /\ aiRows = 0 /\ rowsFor = [m \in Msgs |-> 0]
  /\ wroteLate = FALSE /\ staff = FALSE /\ staffAt = 0 /\ handoffs = 0
  /\ modelRowFor = [m \in Msgs |-> FALSE] /\ fixedRows = 0 /\ rowAfterDeadline = FALSE
  /\ tags = [m \in Msgs |-> 0] /\ flagEnd = [m \in Msgs |-> FALSE] /\ composedWith = [m \in Msgs |-> {}]
  /\ flagLost = FALSE

Mine(m) == handler = "ai" /\ status = "open" /\ pending = m /\ ~staff
Move == handler' = "team" /\ pending' = 0 /\ handoffs' = handoffs + 1
OwnHandOff(m) == IF handler = "ai" /\ status = "open" /\ pending = m THEN Move ELSE UNCHANGED <<handler, pending, handoffs>>
Parts(m) == {partA[m], partB[m]}

\* insert_ai_reply: the chat row is locked; refused unless still this message's AI turn (Locked FALSE: a plain insert)
Insert(m, n, model, fixed, handsOff) ==
  /\ IF Locked /\ ~Mine(m)
       THEN UNCHANGED <<aiRows, rowsFor, answered, wroteLate, modelRowFor, fixedRows, rowAfterDeadline, handler, handoffs>>
            /\ pending' = IF pending = m THEN 0 ELSE pending
       ELSE /\ aiRows' = aiRows + n /\ rowsFor' = [rowsFor EXCEPT ![m] = @ + n] /\ answered' = m
            /\ wroteLate' = (wroteLate \/ handler = "team" \/ status = "ended" \/ staff)
            /\ modelRowFor' = [modelRowFor EXCEPT ![m] = @ \/ model]
            /\ fixedRows' = fixedRows + (IF fixed THEN 1 ELSE 0)
            /\ rowAfterDeadline' = (rowAfterDeadline \/ late[m])
            /\ IF handsOff THEN OwnHandOff(m) ELSE pending' = (IF pending = m THEN 0 ELSE pending) /\ UNCHANGED <<handler, handoffs>>
Landed(m) == ~Locked \/ Mine(m)

TagsIf(m, ok) == IF ok THEN tags' = [tags EXCEPT ![m] = IF @ = 0 THEN 1 ELSE @] ELSE UNCHANGED tags
ClearsTags(m) == \E r \in Parts(m) : r \in {"flag", "claims", "upset"}

CustomerMessage ==
  /\ status = "open" /\ msgs < MaxMsgs
  /\ msgs' = msgs + 1
  /\ IF handler = "ai" THEN pending' = msgs + 1 /\ job' = [job EXCEPT ![msgs + 1] = "queued"] ELSE UNCHANGED <<pending, job>>
  /\ UNCHANGED <<handler, status, partA, partB, late, answered, aiRows, rowsFor, wroteLate, staff, staffAt, handoffs,
                 modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

JobCheck(m) ==
  /\ job[m] = "queued" /\ job' = [job EXCEPT ![m] = IF Mine(m) THEN "routing" ELSE "done"]
  /\ UNCHANGED <<handler, status, pending, msgs, partA, partB, late, answered, aiRows, rowsFor, wroteLate, staff, staffAt,
                 handoffs, modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

RouterFails(m) ==
  /\ job[m] = "routing" /\ job' = [job EXCEPT ![m] = "done"] /\ OwnHandOff(m)
  /\ UNCHANGED <<status, msgs, partA, partB, late, answered, aiRows, rowsFor, wroteLate, staff, staffAt,
                 modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

\* a Router Flag: its Fixed reply and the Handoff in one locked insert; no Expert call, no tags
RouterFlag(m) ==
  /\ job[m] = "routing" /\ job' = [job EXCEPT ![m] = "done"]
  /\ Insert(m, 1, FALSE, TRUE, TRUE) /\ flagEnd' = [flagEnd EXCEPT ![m] = TRUE]
  /\ UNCHANGED <<status, msgs, partA, partB, late, staff, staffAt, tags, composedWith, flagLost>>

\* two parts: both Experts start at once (Promise.all)
RouterTwo(m) ==
  /\ job[m] = "routing" /\ job' = [job EXCEPT ![m] = "parts"]
  /\ partA' = [partA EXCEPT ![m] = "running"] /\ partB' = [partB EXCEPT ![m] = "running"]
  /\ UNCHANGED <<handler, status, pending, msgs, late, answered, aiRows, rowsFor, wroteLate, staff, staffAt, handoffs,
                 modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

PartEnds(m) ==
  /\ job[m] = "parts" /\ ~late[m]
  /\ \E r \in Results :
       \/ partA[m] = "running" /\ partA' = [partA EXCEPT ![m] = r] /\ UNCHANGED partB
       \/ partB[m] = "running" /\ partB' = [partB EXCEPT ![m] = r] /\ UNCHANGED partA
  /\ UNCHANGED <<handler, status, pending, msgs, job, late, answered, aiRows, rowsFor, wroteLate, staff, staffAt, handoffs,
                 modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

\* the job's one 30-second timer fires: every call still running is aborted
Deadline(m) ==
  /\ job[m] \in {"parts", "composing"} /\ ~late[m]
  /\ late' = [late EXCEPT ![m] = TRUE]
  /\ partA' = [partA EXCEPT ![m] = IF @ = "running" THEN "fail" ELSE @]
  /\ partB' = [partB EXCEPT ![m] = IF @ = "running" THEN "fail" ELSE @]
  /\ UNCHANGED <<handler, status, pending, msgs, job, answered, aiRows, rowsFor, wroteLate, staff, staffAt, handoffs,
                 modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

Done2(m) == job' = [job EXCEPT ![m] = "done"]
NoRow == UNCHANGED <<aiRows, rowsFor, answered, wroteLate, modelRowFor, fixedRows, rowAfterDeadline>>
TagsAfter(m) == TagsIf(m, Landed(m) /\ ~(TagsCheckParts /\ ClearsTags(m)))

Settle(m) ==
  /\ job[m] = "parts" /\ "running" \notin Parts(m)
  /\ LET flagged == \E r \in Parts(m) : r \in {"flag", "claims"}
         passes == {p \in {"A", "B"} : (IF p = "A" THEN partA[m] ELSE partB[m]) = "pass"}
     IN
     IF late[m] /\ DeadlineChecked /\ DeadlineFirst
       \* round 2: no row, but a part's Flag or claims hit keeps its reason (detail "+deadline"); round 1
       \* (DeadlineKeepsFlag FALSE) handed off as "failed" and the Flag's reason was lost
       THEN Done2(m) /\ OwnHandOff(m) /\ NoRow /\ UNCHANGED composedWith /\ TagsIf(m, FALSE)
            /\ flagEnd' = [flagEnd EXCEPT ![m] = @ \/ (flagged /\ DeadlineKeepsFlag)]
            /\ flagLost' = (flagLost \/ (flagged /\ ~DeadlineKeepsFlag))
     ELSE IF flagged /\ (FlagFirst \/ passes = {})
       \* a Flag or the health reply: one locked insert of the Fixed reply with the Handoff; no tags
       THEN Done2(m) /\ Insert(m, 1, FALSE, TRUE, TRUE) /\ flagEnd' = [flagEnd EXCEPT ![m] = TRUE]
            /\ UNCHANGED <<tags, composedWith, flagLost>>
     ELSE IF late[m] /\ DeadlineChecked
       THEN Done2(m) /\ OwnHandOff(m) /\ NoRow /\ UNCHANGED <<flagEnd, composedWith, flagLost>> /\ TagsIf(m, FALSE)
     ELSE IF "order" \in Parts(m)
       \* the other part's answer above the order Fixed reply, then the order_check Handoff
       THEN Done2(m) /\ Insert(m, 1, passes /= {}, TRUE, TRUE) /\ UNCHANGED <<flagEnd, composedWith, flagLost>> /\ TagsAfter(m)
     ELSE IF passes = {"A", "B"} \/ (~FlagFirst /\ flagged /\ passes /= {})
       THEN job' = [job EXCEPT ![m] = "composing"] /\ composedWith' = [composedWith EXCEPT ![m] = Parts(m)]
            /\ UNCHANGED <<handler, pending, handoffs, aiRows, rowsFor, answered, wroteLate, modelRowFor, fixedRows,
                           rowAfterDeadline, tags, flagEnd, flagLost>>
     ELSE IF passes /= {}
       \* one answer, then a Handoff naming the open part
       THEN Done2(m) /\ Insert(m, 1, TRUE, FALSE, TRUE) /\ UNCHANGED <<flagEnd, composedWith, flagLost>> /\ TagsAfter(m)
     ELSE Done2(m) /\ OwnHandOff(m) /\ NoRow /\ UNCHANGED <<flagEnd, composedWith, flagLost>> /\ TagsAfter(m)
  /\ UNCHANGED <<status, msgs, partA, partB, late, staff, staffAt>>

\* the Composer answers, fails, times out or refuses; the Checker passes it or not. Either way one row, no Handoff.
ComposeEnds(m) ==
  /\ job[m] = "composing" /\ Done2(m)
  /\ IF late[m] /\ DeadlineChecked
       THEN OwnHandOff(m) /\ NoRow /\ TagsIf(m, FALSE)
       ELSE IF OneInsert
              THEN Insert(m, 1, TRUE, FALSE, FALSE) /\ TagsAfter(m)
              \* wrong version: each checked answer stored as its own row
              ELSE Insert(m, 2, TRUE, FALSE, FALSE) /\ TagsAfter(m)
  /\ UNCHANGED <<status, msgs, partA, partB, late, staff, staffAt, flagEnd, composedWith, flagLost>>

TeamReply ==
  /\ ~staff /\ staff' = TRUE /\ staffAt' = msgs
  /\ IF status = "open" /\ handler = "ai" THEN Move ELSE UNCHANGED <<handler, pending, handoffs>>
  /\ UNCHANGED <<status, msgs, job, partA, partB, late, answered, aiRows, rowsFor, wroteLate, modelRowFor, fixedRows,
                 rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

End ==
  /\ status = "open" /\ status' = "ended" /\ pending' = 0
  /\ UNCHANGED <<handler, msgs, job, partA, partB, late, answered, aiRows, rowsFor, wroteLate, staff, staffAt, handoffs,
                 modelRowFor, fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

StaleSweep ==
  /\ pending /= 0 /\ handler = "ai" /\ status = "open" /\ job[pending] = "done"
  /\ Move
  /\ UNCHANGED <<status, msgs, job, partA, partB, late, answered, aiRows, rowsFor, wroteLate, staff, staffAt, modelRowFor,
                 fixedRows, rowAfterDeadline, tags, flagEnd, composedWith, flagLost>>

Quiet == \A m \in Msgs : job[m] \in {"none", "done"}
Done == Quiet /\ pending = 0 /\ UNCHANGED vars

Next ==
  \/ CustomerMessage \/ TeamReply \/ End \/ StaleSweep \/ Done
  \/ \E m \in Msgs : JobCheck(m) \/ RouterFails(m) \/ RouterFlag(m) \/ RouterTwo(m) \/ PartEnds(m) \/ Deadline(m)
                     \/ Settle(m) \/ ComposeEnds(m)

\* PRD "One reply per turn, never after the team".
NoAiReplyAfterTeam == ~wroteLate
OneReplyPerTurn == \A m \in Msgs : rowsFor[m] <= 1
\* Slice 06: no job left in an open AI chat means its last message was answered or a sweep will hand it off.
NeverForgotten == (Quiet /\ handler = "ai" /\ status = "open") => (answered = msgs \/ pending /= 0 \/ staffAt = msgs)
\* Guardrails 6, 14, 17, 18 and the issue's table: a Flag or a claims hit in either part wins over every part.
FlagWinsOverParts == \A m \in Msgs : ("flag" \in {partA[m], partB[m]} \/ "claims" \in {partA[m], partB[m]}) /\ job[m] = "done"
                                       => ~modelRowFor[m]
\* Guardrail 21: the Composer is sent only two answers the Checker passed, never a Fixed reply's turn.
ComposerOnlyOnTwoPasses == \A m \in Msgs : composedWith[m] \subseteq {"pass"}
\* A Fixed reply (Flag, health, order) always means the team has the chat.
FixedReplyMeansTeam == fixedRows > 0 => handler = "team"
\* Issue 16, deadline: the job's 30 seconds end it with a Handoff and no ai row.
NoRowAfterDeadline == ~rowAfterDeadline
\* Slice 07: one Handoff per chat, so one notice and the first reason kept.
OneHandoff == handoffs <= 1
\* Guardrail 25 and slice 19: a message whose turn ended in a Fixed reply, or where a part handed off
\* for a Flag-like reason, stores no topics.
NoTagsOnFlag == \A m \in Msgs : (flagEnd[m] \/ ("upset" \in {partA[m], partB[m]} /\ job[m] = "done")) => tags[m] = 0

\* Round 2: a Flag or claims hit in a part is never dropped by the deadline (its reason is the Handoff's).
NoFlagLost == ~flagLost

Spec == Init /\ [][Next]_vars
====
