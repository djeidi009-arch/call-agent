/** Heading that follows the form: «Звоним в парикмахерскую узнать цену». Russian accusative for the place. */
const COMMON = /^(ресторан|кафе|клиник|парикмахерск|салон|отел|гостиниц|магазин|аптек|банк|сервис|студи|бар|офис|школ|больниц|поликлиник|такси|прачечн|мастерск|автосервис|барбершоп|спа|центр)/i;

function accusative(word: string): string {
  if (/ая$/i.test(word)) return word.replace(/ая$/i, "ую");
  if (/яя$/i.test(word)) return word.replace(/яя$/i, "юю");
  if (/а$/i.test(word)) return word.replace(/а$/i, "у");
  if (/я$/i.test(word)) return word.replace(/я$/i, "ю");
  return word;
}

function place(company: string): string {
  const c = company.trim();
  if (!c) return "";
  if (/^["«“]/.test(c)) return c;
  const [first, ...rest] = c.split(/\s+/);
  if (COMMON.test(first)) return [accusative(first.toLowerCase()), ...rest].join(" ");
  return `«${c}»`;
}

export function callTitle(company: string, goal: string, fallback: string): string {
  const where = place(company);
  const g = goal.trim().split(/[.!?\n]/)[0].trim();
  if (!where && !g) return fallback;
  const what = g ? g.charAt(0).toLowerCase() + g.slice(1) : "";
  const head = where ? `Звоним в ${where}` : "Звоним";
  const joined = !what ? head : /^[а-яё]+(ть|ться|ти)(\s|$)/i.test(what) ? `${head} ${what}` : `${head}, ${what}`;
  return joined.length > 72 ? `${joined.slice(0, 71).trim()}…` : joined;
}
