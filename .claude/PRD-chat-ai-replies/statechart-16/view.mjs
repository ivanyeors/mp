export const title = "Website chat: a two-part message, two Experts and the Composer";
export const state = (v) => {
  if (v.status === "ended") return v.handler === "team" ? "Chat ended (team had it)" : "Chat ended";
  if (v.handler === "team") return v.fixedRows > 0 ? "Team has the chat after a Fixed reply" : "Team has the chat";
  if (v.pending === 0) return "AI waiting for the customer";
  const m = v.pending;
  const job = v.job[m];
  if (job === "routing") return "Router reading the chat";
  if (job === "parts") {
    const running = [v.partA[m], v.partB[m]].filter((p) => p === "running").length;
    const timedOut = v.late[m] ? ", past the deadline" : "";
    return running === 2 ? "Both Experts answering" : running === 1 ? `One Expert still answering${timedOut}` : `Both parts checked${timedOut}`;
  }
  if (job === "composing") return v.late[m] ? "Composer merging, past the deadline" : "Composer merging the two answers";
  return "Reply job queued";
};
export const step = (a) =>
  ({
    CustomerMessage: "the customer sends a message",
    JobCheck: "the reply job starts",
    RouterFails: "the Router fails",
    RouterFlag: "the Router raises a Flag: its Fixed reply",
    RouterTwo: "the Router finds two parts",
    PartEnds: "an Expert's answer is checked",
    Deadline: "30 seconds pass",
    Settle: "code decides what to send",
    ComposeEnds: "the merged reply (or the two answers) is stored",
    TeamReply: "the team replies in Telegram",
    End: "the chat ends",
    StaleSweep: "a poll finds the reply stale",
    Done: "nothing more happens",
  })[a] ?? a;
export const group = (v) => (v.handler === "ai" ? "ai" : "team");
export const colors = { ai: "blue", team: "teal" };
