/** Общие helpers для прайса: группировка услуг по категории и подкатегории. */

export type ServiceLike = {
  id: number;
  name: string;
  price: number;
  category: string;
  subcategory?: string | null;
};

export type ServiceGroup<T extends ServiceLike> = { label: string; items: T[] };

/**
 * «Шиномонтаж · Легковые автомобили R15–R16» — подпись для optgroup и заголовков в прайсе.
 * Если подкатегории нет, остаётся только категория.
 */
export function serviceGroupLabel(s: Pick<ServiceLike, "category" | "subcategory">) {
  const sub = (s.subcategory || "").trim();
  return sub ? `${s.category} · ${sub}` : s.category;
}

/** Привычный порядок шиномонтажа: легковые → кроссоверы → джип → газель, внутри — по размеру. */
const CLASS_RANK: [RegExp, number][] = [
  [/^Легковые/i, 0],
  [/^Кроссоверы/i, 1],
  [/^Джип/i, 2],
  [/^Газель/i, 3],
  [/^Комплекты/i, 8],
  [/^Дополнительные/i, 9],
];

export function subcategoryRank(label: string) {
  const name = label.split(" · ").pop() || label;
  const cls = CLASS_RANK.find(([re]) => re.test(name))?.[1] ?? 5;
  const size = Number(name.match(/R(\d+)/)?.[1] ?? 0);
  return cls * 1000 + (size || 0);
}

/** Порядок групп: категории в исходном порядке, подкатегории — по классу и размеру. */
export function groupServices<T extends ServiceLike>(list: T[]): ServiceGroup<T>[] {
  const map = new Map<string, ServiceGroup<T>>();
  const catOrder = new Map<string, number>();
  for (const item of list) {
    const label = serviceGroupLabel(item);
    let g = map.get(label);
    if (!g) {
      g = { label, items: [] };
      map.set(label, g);
    }
    if (!catOrder.has(item.category)) catOrder.set(item.category, catOrder.size);
    g.items.push(item);
  }
  return [...map.values()].sort((a, b) => {
    const ca = catOrder.get(a.items[0].category) ?? 0;
    const cb = catOrder.get(b.items[0].category) ?? 0;
    return ca - cb || subcategoryRank(a.label) - subcategoryRank(b.label);
  });
}

/** Подкатегории внутри одной категории: класс и размер, а не алфавит. */
export function subcategoriesOf<T extends ServiceLike>(list: T[], category: string): string[] {
  const out: string[] = [];
  for (const s of list) {
    if (s.category !== category) continue;
    const sub = (s.subcategory || "").trim();
    if (sub && !out.includes(sub)) out.push(sub);
  }
  return out.sort((a, b) => subcategoryRank(a) - subcategoryRank(b));
}
