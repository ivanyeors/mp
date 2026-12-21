import { runLive } from "../star-catch-round.check";

import { e2e } from "./star-catch-e2e.check";

runLive([(b) => e2e(b, { width: 390, height: 844, phone: true, label: "e2e phone" })]).catch((err) => {
  console.error(err);
  process.exit(1);
});
