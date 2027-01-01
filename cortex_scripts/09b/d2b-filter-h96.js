const parseDateMs = (v) => {
  if (!v) return 0;
  let s = String(v).trim().replace(' ', 'T');
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
};

const list = $input.first().json.list || [];
const now = Date.now();
return list
  .filter((r) => r.Token_Exp && (parseDateMs(r.Token_Exp) + 24 * 3600 * 1000) < now)
  .map((r) => ({ json: { Id: r.Id } }));