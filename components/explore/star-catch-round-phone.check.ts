import { fullRound, runLive } from "./star-catch-round.check";

runLive([(b) => fullRound(b, { width: 390, height: 844, phone: true, label: "phone" })]).catch((err) => {
  console.error(err);
  process.exit(1);
});
