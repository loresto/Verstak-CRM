const ONES_M = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const ONES_F = ["", "одна", "две", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const TEENS = [
  "десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать",
  "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать",
];
const TENS = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
const HUNDREDS = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];

function plural(n: number, forms: [string, string, string]) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
  return forms[2];
}

function triad(n: number, feminine: boolean) {
  const out: string[] = [];
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const o = n % 10;
  if (h) out.push(HUNDREDS[h]);
  if (t === 1) out.push(TEENS[o]);
  else {
    if (t) out.push(TENS[t]);
    if (o) out.push((feminine ? ONES_F : ONES_M)[o]);
  }
  return out.join(" ");
}

export function rublesInWords(value: number) {
  const total = Math.max(0, Math.round(Number(value) * 100));
  const rub = Math.floor(total / 100);
  const kop = total % 100;

  const groups: { n: number; feminine: boolean; forms: [string, string, string] }[] = [
    { n: Math.floor(rub / 1_000_000_000) % 1000, feminine: false, forms: ["миллиард", "миллиарда", "миллиардов"] },
    { n: Math.floor(rub / 1_000_000) % 1000, feminine: false, forms: ["миллион", "миллиона", "миллионов"] },
    { n: Math.floor(rub / 1000) % 1000, feminine: true, forms: ["тысяча", "тысячи", "тысяч"] },
    { n: rub % 1000, feminine: false, forms: ["рубль", "рубля", "рублей"] },
  ];

  const parts: string[] = [];
  for (const g of groups) {
    if (!g.n) continue;
    parts.push(`${triad(g.n, g.feminine)} ${plural(g.n, g.forms)}`.trim());
  }
  if (parts.length === 0) parts.push("ноль рублей");

  const words = parts.join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1) + ` ${String(kop).padStart(2, "0")} копеек`;
}
