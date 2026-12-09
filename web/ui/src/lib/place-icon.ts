import { Bike, Car, Flower2, Landmark, Pill, Scissors, ShoppingBag, Stethoscope, Utensils, Wrench, BedDouble, type LucideIcon } from "lucide-react";

/** One icon style (Lucide, 2px stroke) picked by the kind of place in the call title. No match: first letter. */
const RULES: [RegExp, LucideIcon][] = [
  [/парикмахер|барбер|стриж|салон красот/i, Scissors],
  [/ресторан|кафе|бар\b|пицц|кофейн|столик|доставк/i, Utensils],
  [/аптек/i, Pill],
  [/стоматолог|клиник|врач|больниц|поликлиник|терапевт|медцентр/i, Stethoscope],
  [/отел|гостиниц|хостел|отель|апартамент/i, BedDouble],
  [/спа\b|массаж|\bspa\b/i, Flower2],
  [/байк|мото|велосипед/i, Bike],
  [/такси|каршеринг|прокат авто/i, Car],
  [/автосервис|сервис|ремонт|мастерск|протечк|сантехник/i, Wrench],
  [/магазин|маркет|супермаркет|дикси/i, ShoppingBag],
  [/банк|страхов/i, Landmark],
];

export function placeIcon(title: string): LucideIcon | null {
  return RULES.find(([re]) => re.test(title))?.[1] ?? null;
}

/** First letter of the place: «Звонок: Хонсен, …» / «Звоним в «Хонсен»…» -> Х. */
export function placeInitial(title: string): string {
  const t = title.replace(/^(Звонок|Тест):\s*/i, "").replace(/^Звоним(\s+в)?\s*/i, "").replace(/^["«“]/, "");
  return (t.match(/\p{L}/u)?.[0] ?? "•").toUpperCase();
}
