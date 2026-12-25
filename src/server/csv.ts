/** Quoted fields, doubled quotes, CRLF and Excel's byte-order mark. */
export function parseCsv(input: string): Record<string, string>[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  const s = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i], row = rows[rows.length - 1];
    if (c === '"' && quoted && s[i + 1] === '"') { row[row.length - 1] += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) row.push("");
    else if ((c === "\n" || c === "\r") && !quoted) { if (c === "\r" && s[i + 1] === "\n") i++; rows.push([""]); }
    else row[row.length - 1] += c;
  }
  const [head, ...body] = rows.filter((r) => r.some((v) => v.trim()));
  return body.map((r) => Object.fromEntries((head ?? []).map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}
