export const title = "Website chat: the Router, Flags and the clarify line";
export const state = (v) => {
  if (v.status === "ended") return v.handler === "team" ? "Chat ended (team had it)" : "Chat ended";
  if (v.handler === "team") return v.fixedRows > 0 ? "Team has the chat after a Fixed reply" : "Team has the chat";
  if (v.pending === 0) return v.clarifyRows > 0 ? "AI waiting, clarify line sent" : "AI waiting for the customer";
  const job = v.job[v.pending];
  if (job === "routing") return "Router reading the chat";
  if (job === "calling") return "Expert answering";
  return "AI answering";
};
export const step = (a) => ({
  CustomerMessage: "the customer sends a message",
  JobCheck: "the reply job starts",
  RouterFails: "the Router fails (refusal, timeout, bad output)",
  RouterAnswers: "the Router answers",
  ExpertReplies: "the Expert's reply is stored or discarded",
  ExpertHandsOff: "the Expert fails or hands off",
  ExpertClaims: "the Checker finds a health claim: the health Fixed reply",
  HandOffWriteFails: "the job's own Handoff write fails (left for the stale sweep)",
  JobKilled: "the reply job dies",
  JobRerun: "the same message's job runs again",
  TeamReply: "the team replies in Telegram",
  End: "the chat ends",
  StaleSweep: "a poll, leave or the daily job finds the reply stale",
  Done: "nothing more happens",
}[a] ?? a);
export const group = (v) => (v.handler === "ai" ? "ai" : "team");
export const colors = { ai: "blue", team: "teal" };
