---- MODULE ChatHandoff ----
\* Website chat: AI replies, Handoff, its Telegram notice and takeover (PRD-chat-ai-replies slices 06 and 07).
\* Extends the slice 06 model (ChatAiReply) with: the customer asks for the team, the AI's hand_off tool,
\* the Handoff notice (claim, post, Telegram failure, retry by two pollers) and a Team reply that posts no notice.
\* CustomerMessage: lib/support/chat.ts addCustomerMessage + trigger support_chat_messages_mark_ai_pending.
\* Job*: lib/support/chat-ai.ts answer()/replyToCustomer. Insert*: insert_ai_reply (locks the chat row).
\* CustomerAsks: app/api/support/chat/[id]/handoff/route.ts -> handOffChat(id, 'customer_asked').
\* JobHandOff*: chat-ai.ts, the hand_off tool branch (text through insert_ai_reply with p_handoff_reason, or handOffChat ifPending).
\* Claim/Post/PostFails/Die/LeaseExpires: chat.ts claimHandoffNotice / postHandoffNotice (touchChat, leave, daily job).
\* TeamReply*: chat.ts recordStaffReply -> handOffChat(id, 'staff_replied'), which owes no notice.
EXTENDS Naturals
CONSTANTS MaxMsgs, Conditional, UseClaim, LockedToolText
Msgs == 1..MaxMsgs
Posters == {1, 2}

VARIABLES handler, status, pending, msgs, job, answered, aiRows, wroteLate, staff, staffAt,
          owed, posted, notices, claimHolder, poster, handoffs
vars == <<handler, status, pending, msgs, job, answered, aiRows, wroteLate, staff, staffAt,
          owed, posted, notices, claimHolder, poster, handoffs>>
noticeVars == <<owed, posted, notices, claimHolder, poster>>

Init ==
  /\ handler = "ai" /\ status = "open" /\ pending = 0 /\ msgs = 0
  /\ job = [m \in Msgs |-> "none"]
  /\ answered = 0 /\ aiRows = 0 /\ wroteLate = FALSE /\ staff = FALSE /\ staffAt = 0
  /\ owed = FALSE /\ posted = FALSE /\ notices = 0 /\ claimHolder = 0
  /\ poster = [p \in Posters |-> "idle"] /\ handoffs = 0

\* every Handoff write is `... where handler = 'ai' and status = 'open'`
Move == handler' = "team" /\ pending' = 0 /\ handoffs' = handoffs + 1

DoCustomerMessage ==
  /\ status = "open" /\ msgs < MaxMsgs
  /\ msgs' = msgs + 1
  /\ IF handler = "ai" THEN pending' = msgs + 1 /\ job' = [job EXCEPT ![msgs + 1] = "queued"] ELSE UNCHANGED <<pending, job>>
  /\ UNCHANGED <<handler, status, answered, aiRows, wroteLate, staff, staffAt, handoffs>>

DoJobLost(m) ==
  /\ job[m] = "queued" /\ job' = [job EXCEPT ![m] = "done"]
  /\ UNCHANGED <<handler, status, pending, msgs, answered, aiRows, wroteLate, staff, staffAt, handoffs>>

OwnFailure(m) == IF handler = "ai" /\ status = "open" /\ pending = m THEN Move ELSE UNCHANGED <<handler, pending, handoffs>>

DoJobCheck(m) ==
  /\ job[m] = "queued"
  /\ IF handler = "ai" /\ status = "open" /\ pending = m
       THEN job' = [job EXCEPT ![m] = "calling"]
       ELSE job' = [job EXCEPT ![m] = "done"]
  /\ UNCHANGED <<handler, status, pending, msgs, answered, aiRows, wroteLate, staff, staffAt, handoffs>>

\* insert_ai_reply: under the row lock, only into an open AI chat still waiting for m, with no Team reply
DoJobInsert(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ IF handler = "ai" /\ status = "open" /\ pending = m /\ ~staff
       THEN aiRows' = aiRows + 1 /\ answered' = m /\ pending' = 0 /\ UNCHANGED wroteLate
       ELSE UNCHANGED <<aiRows, answered, wroteLate>> /\ pending' = IF pending = m THEN 0 ELSE pending
  /\ UNCHANGED <<handler, status, msgs, staff, staffAt, handoffs>>

\* model error, refusal, deadline, Checker: a failed Handoff, if still m's turn
DoJobFails(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ OwnFailure(m)
  /\ UNCHANGED <<status, msgs, answered, aiRows, wroteLate, staff, staffAt>>

\* hand_off with text that passes the Checker: insert_ai_reply with p_handoff_reason, one locked write
DoJobHandOffWithText(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ IF LockedToolText
       THEN IF handler = "ai" /\ status = "open" /\ pending = m /\ ~staff
              THEN aiRows' = aiRows + 1 /\ answered' = m /\ Move /\ UNCHANGED wroteLate
              ELSE UNCHANGED <<aiRows, answered, wroteLate, handler, handoffs>> /\ pending' = IF pending = m THEN 0 ELSE pending
       \* wrong version: a plain insert of the text, then handOffChat
       ELSE /\ aiRows' = aiRows + 1 /\ answered' = m
            /\ wroteLate' = (wroteLate \/ handler = "team" \/ status = "ended" \/ staff)
            /\ OwnFailure(m)
  /\ UNCHANGED <<status, msgs, staff, staffAt>>

\* hand_off with no text, or a text the Checker drops: handOffChat(reason, { ifPending: m })
DoJobHandOffNoText(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ OwnFailure(m)
  /\ UNCHANGED <<status, msgs, answered, aiRows, wroteLate, staff, staffAt>>

DoJobKilled(m) ==
  /\ job[m] = "calling" /\ job' = [job EXCEPT ![m] = "done"]
  /\ UNCHANGED <<handler, status, pending, msgs, answered, aiRows, wroteLate, staff, staffAt, handoffs>>

\* "Talk to the team": handOffChat(id, 'customer_asked'), pressed any number of times
DoCustomerAsks ==
  /\ status = "open" /\ handoffs < 2
  /\ IF handler = "ai" \/ ~Conditional THEN Move ELSE FALSE
  /\ UNCHANGED <<status, msgs, job, answered, aiRows, wroteLate, staff, staffAt>>

\* a Team reply: handOffChat(id, 'staff_replied'), no notice; then the staff row
DoTeamReply ==
  /\ staff' = TRUE /\ staffAt' = msgs
  /\ IF status = "open" /\ handler = "ai" THEN Move ELSE UNCHANGED <<handler, pending, handoffs>>
  /\ UNCHANGED <<status, msgs, job, answered, aiRows, wroteLate>>

DoEnd ==
  /\ status = "open" /\ status' = "ended" /\ pending' = 0
  /\ UNCHANGED <<handler, msgs, job, answered, aiRows, wroteLate, staff, staffAt, handoffs>>

DoStaleSweep ==
  /\ pending /= 0 /\ handler = "ai" /\ status = "open" /\ job[pending] = "done"
  /\ Move
  /\ UNCHANGED <<status, msgs, job, answered, aiRows, wroteLate, staff, staffAt>>

\* The notice. A poller (the job, a poll, the leave beacon, the daily job) claims it, then posts.
DoClaim(p) ==
  /\ poster[p] = "idle" /\ owed /\ ~posted
  /\ IF UseClaim THEN claimHolder = 0 /\ claimHolder' = p ELSE UNCHANGED claimHolder
  /\ poster' = [poster EXCEPT ![p] = "posting"]
  /\ UNCHANGED <<owed, posted, notices>>

DoPost(p) ==
  /\ poster[p] = "posting"
  /\ posted' = TRUE /\ notices' = notices + 1
  /\ poster' = [poster EXCEPT ![p] = "idle"]
  /\ claimHolder' = IF claimHolder = p THEN 0 ELSE claimHolder
  /\ UNCHANGED owed

\* Telegram fails both tries: handoff_posted_at stays null, the claim is released for the next poll
DoPostFails(p) ==
  /\ poster[p] = "posting"
  /\ poster' = [poster EXCEPT ![p] = "idle"]
  /\ claimHolder' = IF claimHolder = p THEN 0 ELSE claimHolder
  /\ UNCHANGED <<owed, posted, notices>>

\* the poster's function dies mid-post: the claim stays until its lease runs out
DoDie(p) ==
  /\ poster[p] = "posting" /\ poster' = [poster EXCEPT ![p] = "idle"]
  /\ UNCHANGED <<owed, posted, notices, claimHolder>>

DoLeaseExpires ==
  /\ claimHolder /= 0 /\ poster[claimHolder] = "idle" /\ claimHolder' = 0
  /\ UNCHANGED <<owed, posted, notices, poster>>

Quiet == (\A m \in Msgs : job[m] \in {"none", "done"}) /\ (\A p \in Posters : poster[p] = "idle")
Done == Quiet /\ pending = 0 /\ UNCHANGED vars

Track == owed' = (owed \/ (handler = "ai" /\ handler' = "team")) /\ UNCHANGED <<posted, notices, claimHolder, poster>>
ChatFrame == UNCHANGED <<handler, status, pending, msgs, job, answered, aiRows, wroteLate, staff, staffAt, handoffs>>

CustomerMessage == DoCustomerMessage /\ Track
JobLost(m) == DoJobLost(m) /\ Track
JobCheck(m) == DoJobCheck(m) /\ Track
JobInsert(m) == DoJobInsert(m) /\ Track
JobFails(m) == DoJobFails(m) /\ Track
JobHandOffWithText(m) == DoJobHandOffWithText(m) /\ Track
JobHandOffNoText(m) == DoJobHandOffNoText(m) /\ Track
JobKilled(m) == DoJobKilled(m) /\ Track
CustomerAsks == DoCustomerAsks /\ Track
End == DoEnd /\ Track
StaleSweep == DoStaleSweep /\ Track
TeamReply == DoTeamReply /\ UNCHANGED noticeVars
Claim(p) == DoClaim(p) /\ ChatFrame
Post(p) == DoPost(p) /\ ChatFrame
PostFails(p) == DoPostFails(p) /\ ChatFrame
Die(p) == DoDie(p) /\ ChatFrame
LeaseExpires == DoLeaseExpires /\ ChatFrame

Next ==
  \/ CustomerMessage \/ CustomerAsks \/ End \/ StaleSweep \/ TeamReply \/ LeaseExpires \/ Done
  \/ \E m \in Msgs : JobLost(m) \/ JobCheck(m) \/ JobInsert(m) \/ JobFails(m) \/ JobKilled(m)
                     \/ JobHandOffWithText(m) \/ JobHandOffNoText(m)
  \/ \E p \in Posters : Claim(p) \/ Post(p) \/ PostFails(p) \/ Die(p)

\* PRD "One reply per turn, never after the team": no AI row once the team has the chat or replied in it, or it ended.
NoAiReplyAfterTeam == ~wroteLate
\* Issue 07: one Handoff notice per chat.
OneHandoffNotice == notices <= 1
\* Issue 07: two Handoffs keep the first reason (one Handoff write moves the chat).
FirstReasonKept == handoffs <= 1
\* A Team reply posts no 🙋 notice: a notice only for a Handoff the AI side made.
NoticeOnlyWhenOwed == posted => owed
\* Slice 06: with no job left, an open AI chat has answered its last message, still has a pending pair, or the team replied after it.
NeverForgotten == (Quiet /\ handler = "ai" /\ status = "open") => (answered = msgs \/ pending /= 0 \/ staffAt = msgs)
OneReplyPerTurn == aiRows <= msgs

Spec == Init /\ [][Next]_vars
====
