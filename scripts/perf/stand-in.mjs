/**
 * Proves, before a script saves anything through a configurator, that the app
 * reads the preview's stand-in database at `database`: a marker row is put
 * straight into the stand-in, and the app has to find it. Throws otherwise.
 */
import { randomUUID } from "node:crypto";

export async function mustRunOnStandIn(app, database) {
  for (const url of [app, database]) {
    if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/.test(url ?? "")) throw new Error(`${url} is not an address on this machine, and this saves Drafts`);
  }
  const status = await fetch(`${database}/__preview/status`).then((r) => (r.ok ? r.json() : null), () => null);
  if (!status?.tables) throw new Error(`no stand-in database answers at ${database}`);

  const marker = { id: randomUUID(), access_token: randomUUID(), status: null, data: {}, is_final: false };
  const table = `${database}/rest/v1/mp_config_responses`;
  const put = await fetch(table, { method: "POST", headers: { "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify(marker) });
  if (!put.ok) throw new Error(`the stand-in at ${database} did not take the marker row (${put.status})`);
  try {
    const seen = await fetch(`${app}/api/mp-config/responses/${marker.id}?token=${marker.access_token}`).then(
      async (r) => ({ status: r.status, id: (await r.json().catch(() => null))?.response?.id }),
      () => ({ status: "no answer" }),
    );
    if (seen.id !== marker.id) throw new Error(`the app at ${app} does not read the stand-in at ${database} (${seen.status}); nothing was saved`);
  } finally {
    const gone = await fetch(`${table}?id=eq.${marker.id}`, { method: "DELETE" });
    const left = await fetch(`${table}?id=eq.${marker.id}&select=id`).then((r) => r.json());
    if (!gone.ok || left.length !== 0) throw new Error(`the marker row ${marker.id} is still in the stand-in at ${database} (${gone.status})`);
  }
}
