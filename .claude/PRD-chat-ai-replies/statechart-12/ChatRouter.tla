---- MODULE ChatRouter ----
\* Website chat: the Router step in front of the reply job (PRD-chat-ai-replies slice 12).
\* Extends the slice 06/07 model (statechart-07/ChatHandoff.tla) with: the Router's call, a Flag and its
\* Fixed reply, the clarify line once per chat, Router failure, and the Chat topics written on the message.
\* The Handoff notice (claim, post, lease) is unchanged by this slice and left to statechart-07.
\* CustomerMessage: lib/support/chat.ts addCustomerMessage + trigger support_chat_messages_mark_ai_pending.
\* JobCheck: lib/support/chat-ai.ts answer(), the gate (isMine).
\* RouterFails / RouterAnswers: chat-router.ts routeTurn -> routeMessage, decideRoute.
\* Tags: chat-ai.ts replyToCustomer's finally -> tagCustomerMessage, once the turn's outcome is known
\* when the outcome is replied or handed_off (this job's write landed); job.tagsFrom is cleared when the turn
\* ends in a Fixed reply, by a Flag or by the Checker's claims rule.
\* ExpertClaims: the Checker's claims rule -> the health Fixed reply and a Handoff (sendFixed).
\* Fixed and clarify: chat-ai.ts sendFixed -> insert_ai_reply (locks the chat row; p_handoff_reason for a Flag).
\* clarify again: chat-ai.ts handOffMine(job, 'outside_knowledge', 'clarify_again').
\* Expert*: the slice 06/07 Expert call, Checker and insert_ai_reply.
\* JobRerun: the same message's job runs a second time (after() scheduled twice, a retry).
EXTENDS Naturals
CONSTANTS MaxMsgs, LockedFixed, FlagFirst, CheckClarified, TagOnlyUnflagged, TagOnce, RouterFailHandsOff, TagAtEnd, TagOnLanded
Msgs == 1..MaxMsgs

VARIABLES handler, status, pending, msgs, job, flagged, answered, aiRows, wroteLate, staff, staffAt, handoffs,
          modelRowFor, fixedRows, clarifyRows, tags, tagChanges, reran, flagEnd
vars == <<handler, status, pending, msgs, job, flagged, answered, aiRows, wroteLate, staff, staffAt, handoffs,
          modelRowFor, fixedRows, clarifyRows, tags, tagChanges, reran, flagEnd>>
tagVars == <<tags, tagChanges>>
rowVars == <<modelRowFor, fixedRows, clarifyRows, flagEnd>>

Init ==
  /\ handler = "ai" /\ status = "open" /\ pending = 0 /\ msgs = 0
  /\ job = [m \in Msgs |-> "none"] /\ flagged = [m \in Msgs |-> FALSE]
  /\ answered = 0 /\ aiRows = 0 /\ wroteLate = FALSE /\ staff = FALSE /\ staffAt = 0 /\ handoffs = 0
  /\ modelRowFor = [m \in Msgs |-> FALSE] /\ fixedRows = 0 /\ clarifyRows = 0
  /\ tags = [m \in Msgs |-> 0] /\ tagChanges = [m \in Msgs |-> 0] /\ reran = [m \in Msgs |-> FALSE]
  /\ flagEnd = [m \in Msgs |-> FALSE]

Mine(m) == handler = "ai" /\ status = "open" /\ pending = m /\ ~staff
\* every Handoff write is `... where handler = 'ai' and status = 'open'`
Move == handler' = "team" /\ pending' = 0 /\ handoffs' = handoffs + 1
OwnHandOff(m) == IF handler = "ai" /\ status = "open" /\ pending = m THEN Move ELSE UNCHANGED <<handler, pending, handoffs>>
Discard(m) == pending' = IF pending = m THEN 0 ELSE pending

\* a customer message; the Router will or will not find a Flag in it
CustomerMessage ==
  /\ status = "open" /\ msgs < MaxMsgs
  /\ msgs' = msgs + 1
  /\ \E f \in BOOLEAN : flagged' = [flagged EXCEPT ![msgs + 1] = f]
  /\ IF handler = "ai" THEN pending' = msgs + 1 /\ job' = [job EXCEPT ![msgs + 1] = "queued"] ELSE UNCHANGED <<pending, job>>
  /\ UNCHANGED <<handler, status, answered, aiRows, wroteLate, staff, staffAt, handoffs, reran>> /\ UNCHANGED rowVars /\ UNCHANGED tagVars

JobCheck(m) ==
  /\ job[m] = "queued"
  /\ job' = [job EXCEPT ![m] = IF Mine(m) THEN "routing" ELSE "done"]
  /\ UNCHANGED <<handler, status, pending, msgs, flagged, answered, aiRows, wroteLate, staff, staffAt, handoffs, reran>>
  /\ UNCHANGED rowVars /\ UNCHANGED tagVars

\* a refusal, a timeout, the deadline, output outside the schema, bad parts
RouterFails(m) ==
  /\ job[m] = "routing" /\ job' = [job EXCEPT ![m] = "done"]
  \* wrong version: the job ends with no Handoff; replyToCustomer's finally (releaseIfMine) clears the pending pair
  /\ IF RouterFailHandsOff THEN OwnHandOff(m) ELSE Discard(m) /\ UNCHANGED <<handler, handoffs>>
  /\ UNCHANGED <<status, msgs, flagged, answered, aiRows, wroteLate, staff, staffAt, reran>> /\ UNCHANGED rowVars /\ UNCHANGED tagVars

\* tagCustomerMessage: `... where topics is null`, and only when no Flag was raised
WriteTags(m, v) ==
  IF TagOnlyUnflagged /\ flagged[m] THEN UNCHANGED tagVars
  ELSE IF TagOnce /\ tags[m] /= 0 THEN UNCHANGED tagVars
  ELSE /\ tags' = [tags EXCEPT ![m] = v]
       /\ tagChanges' = [tagChanges EXCEPT ![m] = @ + (IF tags[m] /= 0 /\ tags[m] /= v THEN 1 ELSE 0)]

\* the code as built: tags written as the job ends, only when the job's own reply or Handoff write landed
\* (outcome replied or handed_off), never for a turn that ended in a Fixed reply
OwnLanded(m) == handler = "ai" /\ status = "open" /\ pending = m
TagsAtEnd(m, landed) == IF TagAtEnd /\ (landed \/ ~TagOnLanded) THEN \E v \in {1, 2} : WriteTags(m, v) ELSE UNCHANGED tagVars
\* the wrong version, round 1's code: tags written as soon as the Router answers
TagsEarly(m, v) == IF TagAtEnd THEN UNCHANGED tagVars ELSE WriteTags(m, v)
\* a turn that ends in a Fixed reply: no tags when tags wait for the outcome (TagOnlyUnflagged FALSE writes them anyway)
TagsOnFixed(m) == IF TagAtEnd /\ ~TagOnlyUnflagged THEN \E v \in {1, 2} : WriteTags(m, v) ELSE UNCHANGED tagVars

\* a Flag: its Fixed reply and the Handoff, one locked insert_ai_reply with p_handoff_reason
SendFixed(m) ==
  IF LockedFixed
    THEN IF Mine(m)
           THEN aiRows' = aiRows + 1 /\ fixedRows' = fixedRows + 1 /\ answered' = m /\ Move /\ UNCHANGED wroteLate
           ELSE UNCHANGED <<aiRows, fixedRows, answered, wroteLate, handler, handoffs>> /\ Discard(m)
    \* wrong version: a plain insert of the Fixed reply, then handOffChat(ifPending)
    ELSE /\ aiRows' = aiRows + 1 /\ fixedRows' = fixedRows + 1 /\ answered' = m
         /\ wroteLate' = (wroteLate \/ handler = "team" \/ status = "ended" \/ staff)
         /\ OwnHandOff(m)

\* the clarify line: once per chat; a second unclear message hands off outside_knowledge
SendClarify(m) ==
  IF CheckClarified /\ clarifyRows > 0
    THEN OwnHandOff(m) /\ UNCHANGED <<aiRows, clarifyRows, answered, wroteLate>>
    ELSE IF Mine(m)
           THEN aiRows' = aiRows + 1 /\ clarifyRows' = clarifyRows + 1 /\ answered' = m /\ pending' = 0
                /\ UNCHANGED <<wroteLate, handler, handoffs>>
           ELSE UNCHANGED <<aiRows, clarifyRows, answered, wroteLate, handler, handoffs>> /\ Discard(m)

\* the Router's answer. A flagged message comes back with its Flag, with or without a part.
RouterAnswers(m) ==
  /\ job[m] = "routing"
  /\ \E out \in (IF flagged[m] THEN {"flag", "flag_and_part"} ELSE {"clarify", "part"}), v \in {1, 2} :
       /\ LET answerIt == out = "part" \/ (out = "flag_and_part" /\ ~FlagFirst) IN
          IF answerIt
            THEN job' = [job EXCEPT ![m] = "calling"] /\ TagsEarly(m, v)
                 /\ UNCHANGED <<handler, pending, answered, aiRows, wroteLate, handoffs, fixedRows, clarifyRows, flagEnd>>
            ELSE job' = [job EXCEPT ![m] = "done"]
                 /\ IF out = "clarify"
                      THEN SendClarify(m) /\ UNCHANGED <<fixedRows, flagEnd>>
                           /\ IF TagAtEnd /\ TagOnLanded /\ ~(IF CheckClarified /\ clarifyRows > 0 THEN OwnLanded(m) ELSE Mine(m))
                                THEN UNCHANGED tagVars ELSE WriteTags(m, v)
                      ELSE SendFixed(m) /\ UNCHANGED clarifyRows /\ flagEnd' = [flagEnd EXCEPT ![m] = TRUE]
                           /\ IF TagAtEnd THEN TagsOnFixed(m) ELSE WriteTags(m, v)
  /\ UNCHANGED <<status, msgs, flagged, staff, staffAt, reran, modelRowFor>>

\* the Expert's reply passes the Checker: insert_ai_reply, under the row lock
ExpertReplies(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ IF Mine(m)
       THEN aiRows' = aiRows + 1 /\ answered' = m /\ pending' = 0 /\ modelRowFor' = [modelRowFor EXCEPT ![m] = TRUE]
       ELSE UNCHANGED <<aiRows, answered, modelRowFor>> /\ Discard(m)
  /\ TagsAtEnd(m, Mine(m))
  /\ UNCHANGED <<handler, status, msgs, flagged, wroteLate, staff, staffAt, handoffs, reran, fixedRows, clarifyRows, flagEnd>>

\* the Expert fails, the Checker drops it, or it calls hand_off: a Handoff if still m's turn
ExpertHandsOff(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ OwnHandOff(m)
  /\ TagsAtEnd(m, OwnLanded(m))
  /\ UNCHANGED <<status, msgs, flagged, answered, aiRows, wroteLate, staff, staffAt, reran>> /\ UNCHANGED rowVars

\* the job's own Handoff write fails (replyToCustomer's catch: left_for_the_stale_sweep, pending kept);
\* its write did not land, so it writes no tags; a rerun of the same message routes it again
HandOffWriteFails(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ TagsAtEnd(m, FALSE)
  /\ UNCHANGED <<handler, status, pending, msgs, flagged, answered, aiRows, wroteLate, staff, staffAt, handoffs, reran>>
  /\ UNCHANGED rowVars

\* the Checker's claims rule: the health Fixed reply and a Handoff, as a Flag's (sendFixed); the turn ends as a Flag
ExpertClaims(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ SendFixed(m) /\ flagEnd' = [flagEnd EXCEPT ![m] = TRUE]
  /\ TagsOnFixed(m)
  /\ UNCHANGED <<status, msgs, flagged, staff, staffAt, reran, modelRowFor, clarifyRows>>

JobKilled(m) ==
  /\ job[m] \in {"routing", "calling"} /\ job' = [job EXCEPT ![m] = "done"]
  /\ UNCHANGED <<handler, status, pending, msgs, flagged, answered, aiRows, wroteLate, staff, staffAt, handoffs, reran>>
  /\ UNCHANGED rowVars /\ UNCHANGED tagVars

JobRerun(m) ==
  /\ job[m] = "done" /\ ~reran[m]
  /\ job' = [job EXCEPT ![m] = "queued"] /\ reran' = [reran EXCEPT ![m] = TRUE]
  /\ UNCHANGED <<handler, status, pending, msgs, flagged, answered, aiRows, wroteLate, staff, staffAt, handoffs>>
  /\ UNCHANGED rowVars /\ UNCHANGED tagVars

TeamReply ==
  /\ ~staff /\ staff' = TRUE /\ staffAt' = msgs
  /\ IF status = "open" /\ handler = "ai" THEN Move ELSE UNCHANGED <<handler, pending, handoffs>>
  /\ UNCHANGED <<status, msgs, job, flagged, answered, aiRows, wroteLate, reran>> /\ UNCHANGED rowVars /\ UNCHANGED tagVars

End ==
  /\ status = "open" /\ status' = "ended" /\ pending' = 0
  /\ UNCHANGED <<handler, msgs, job, flagged, answered, aiRows, wroteLate, staff, staffAt, handoffs, reran>>
  /\ UNCHANGED rowVars /\ UNCHANGED tagVars

StaleSweep ==
  /\ pending /= 0 /\ handler = "ai" /\ status = "open" /\ job[pending] = "done"
  /\ Move
  /\ UNCHANGED <<status, msgs, job, flagged, answered, aiRows, wroteLate, staff, staffAt, reran>> /\ UNCHANGED rowVars /\ UNCHANGED tagVars

Quiet == \A m \in Msgs : job[m] \in {"none", "done"}
Done == Quiet /\ pending = 0 /\ UNCHANGED vars

Next ==
  \/ CustomerMessage \/ TeamReply \/ End \/ StaleSweep \/ Done
  \/ \E m \in Msgs : JobCheck(m) \/ RouterFails(m) \/ RouterAnswers(m) \/ ExpertReplies(m) \/ ExpertHandsOff(m) \/ ExpertClaims(m)
                     \/ HandOffWriteFails(m)
                     \/ JobKilled(m) \/ JobRerun(m)

\* PRD "One reply per turn, never after the team".
NoAiReplyAfterTeam == ~wroteLate
OneReplyPerTurn == aiRows <= msgs
\* Slice 06: with no job left, an open AI chat has answered its last message, still has a pending pair
\* (the stale sweep hands it off), or the team replied after it. A Router failure is never silence.
NeverForgotten == (Quiet /\ handler = "ai" /\ status = "open") => (answered = msgs \/ pending /= 0 \/ staffAt = msgs)
\* Guardrails 6, 14, 17, 18: a Flag anywhere in the message wins over every part; no model answers it.
FlagNeverAnsweredByModel == \A m \in Msgs : flagged[m] => ~modelRowFor[m]
\* A Fixed reply (health and every other Flag) always means the team has the chat.
FixedReplyMeansTeam == fixedRows > 0 => handler = "team"
\* Issue 12: the clarify line once per chat; the next unclear message is a Handoff.
ClarifyOnce == clarifyRows <= 1
\* Guardrail 25: a message that raised a Flag, or whose turn ended in a Fixed reply by the Checker, stores no topics.
NoTagsOnFlag == \A m \in Msgs : (flagged[m] \/ flagEnd[m]) => tags[m] = 0
\* Guardrail 25: tags are written once and never replaced.
TagsWrittenOnce == \A m \in Msgs : tagChanges[m] = 0

Spec == Init /\ [][Next]_vars
====
