/** Calls the server. A body makes it a POST. Failures throw a message fit to show the user. */
export async function api(path: string, body?: object): Promise<any> {
  const res = await fetch(path, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? (res.status === 429
    ? "Too many attempts. Wait a minute, then try again." : "The server could not be reached. Try again."));
  return data;
}
