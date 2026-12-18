export const title = "Website chat: AI replies, Handoff and its notice";
export const state = (v) => {
  if (v.status === "ended") return v.handler === "team" ? "Chat ended (team had it)" : "Chat ended";
  if (v.handler === "ai") return v.pending !== 0 ? "AI answering" : "AI waiting for the customer";
  if (!v.owed) return "Team took over by replying";
  return v.posted ? "Team has the chat, notice posted" : "Team has the chat, notice not posted yet";
};
export const step = (a) => ({
  CustomerMessage: "the customer sends a message",
  CustomerAsks: "the customer taps Talk to the team",
  JobLost: "the reply job never starts",
  JobCheck: "the reply job starts",
  JobInsert: "the AI reply is stored or discarded",
  JobFails: "the reply fails (Handoff if still its turn)",
  JobKilled: "the reply job dies",
  JobHandOffWithText: "the AI hands off with a short reply",
  JobHandOffNoText: "the AI hands off",
  TeamReply: "the team replies in Telegram",
  End: "the chat ends",
  StaleSweep: "a poll, leave or the daily job finds the reply stale",
  Claim: "a poll claims the notice",
  Post: "Telegram accepts the notice",
  PostFails: "Telegram fails twice",
  Die: "the poster dies mid-post",
  LeaseExpires: "the claim's lease runs out",
  Done: "nothing more happens",
}[a] ?? a);
export const group = (v) => (v.handler === "ai" ? "ai" : "team");
export const colors = { ai: "blue", team: "teal" };
