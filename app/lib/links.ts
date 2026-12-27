// Links that fill in the institution, so nobody has to remember its short name.
// Everything is after "#", which the browser never sends to the server.
export const signInLink = (school: string) => `${location.origin}/#school=${school}`;
export const activationLink = (school: string, code: string) => `${signInLink(school)}&code=${code}`;

export function readLink(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  return { school: params.get("school") ?? "", code: params.get("code") ?? "" };
}

// The last institution used on this device.
export const rememberedSchool = () => { try { return localStorage.getItem("school") ?? ""; } catch { return ""; } };
export const rememberSchool = (school: string) => { try { localStorage.setItem("school", school); } catch { /* private window */ } };
