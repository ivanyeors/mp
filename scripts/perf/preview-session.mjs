/** The cookies that sign a browser in as a fixture user of the preview's stand-in database. */
export async function signedInCookies(db, email) {
  const session = await (await fetch(`${db}/__preview/session?email=${email}`)).json();
  const name = `sb-${new URL(db).hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  if (value.length <= 3180) return [{ name, value }];
  return value.match(/.{1,3180}/g).map((part, i) => ({ name: `${name}.${i}`, value: part }));
}
