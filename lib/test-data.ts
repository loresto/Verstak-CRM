/**
 * Тестовая база: клиенты с автомобилями и заказ-нарядами.
 * Вынесено из server action, чтобы тот же код можно было прогнать скриптом на копии базы.
 */
import type Database from "better-sqlite3";

export type TestDataOptions = { count: number; withOrders: boolean };
export type TestDataResult = { clients: number; orders: number };

const PEOPLE = [
  "Алексей Смирнов", "Мария Кузнецова", "Дмитрий Орлов", "Ольга Белова", "Павел Никитин",
  "Екатерина Соколова", "Игорь Лебедев", "Анна Морозова", "Сергей Новиков", "Татьяна Егорова",
  "Николай Зайцев", "Юлия Павлова", "Артём Козлов", "Светлана Ильина", "Роман Фёдоров",
  "Ирина Васильева", "Максим Гусев", "Наталья Крылова", "Виктор Тарасов", "Елена Миронова",
];

const CARS: [string, string, number][] = [
  ["Toyota", "Camry", 2019], ["Kia", "Rio", 2021], ["Hyundai", "Tucson", 2018],
  ["Volkswagen", "Polo", 2020], ["Ford", "Focus", 2017], ["Skoda", "Octavia", 2019],
  ["Renault", "Logan", 2016], ["Nissan", "Qashqai", 2020], ["Lada", "Vesta", 2022],
  ["BMW", "3 серии", 2015], ["Mercedes-Benz", "E-класс", 2014], ["Mazda", "6", 2018],
  ["Chevrolet", "Cruze", 2013], ["Opel", "Astra", 2012], ["Audi", "A4", 2017],
];

const COMPLAINTS = [
  "Плановое ТО", "Стук в передней подвеске", "Скрип при торможении",
  "Не работает кондиционер", "Горит «чек» на приборке", "Вибрация на скорости",
  "Замена масла перед поездкой", "Скрип ремня при запуске", "Шиномонтаж и балансировка",
];

const PLATE_LETTERS = "АВЕКМНОРСТУХ";
const PLATE_REGIONS = ["77", "50", "99", "197", "777", "150", "190"];
const PAYMENTS = ["cash", "card", "transfer"];

const randomOf = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** Госномер в привычном виде: А123ВС77. */
function randomPlate() {
  const letter = () => randomOf(PLATE_LETTERS.split(""));
  const num = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
  return `${letter()}${num}${letter()}${letter()}${randomOf(PLATE_REGIONS)}`;
}

/** Дата за N дней до сегодня в формате SQLite (местное время). */
function daysAgoStamp(days: number) {
  const d = new Date(Date.now() - days * 86_400_000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

export function generateTestData(sqlite: Database.Database, opts: TestDataOptions): TestDataResult {
  const count = Math.min(20, Math.max(1, opts.count));
  const masters = sqlite
    .prepare("SELECT id FROM users WHERE role = 'master' AND active = 1 ORDER BY id")
    .all() as { id: number }[];
  const services = sqlite
    .prepare("SELECT id, name, price FROM services WHERE active = 1 ORDER BY id")
    .all() as { id: number; name: string; price: number }[];
  const parts = sqlite
    .prepare("SELECT id, name, price, cost FROM parts WHERE active = 1 ORDER BY id")
    .all() as { id: number; name: string; price: number; cost: number }[];

  const phoneTaken = sqlite.prepare("SELECT 1 FROM clients WHERE phone = ?");
  const plateTaken = sqlite.prepare("SELECT 1 FROM vehicles WHERE plate = ?");
  const insClient = sqlite.prepare("INSERT INTO clients (name, phone, note, created_at) VALUES (?,?,?,?)");
  const insVehicle = sqlite.prepare(
    "INSERT INTO vehicles (client_id, plate, make, model, year, mileage) VALUES (?,?,?,?,?,?)"
  );
  const insOrder = sqlite.prepare(
    `INSERT INTO orders (number, client_id, vehicle_id, master_id, status, complaint, mileage,
                         discount, paid, payment, created_at, started_at, closed_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
  );
  const insItem = sqlite.prepare(
    "INSERT INTO order_items (order_id, kind, ref_id, name, qty, price, cost, sort) VALUES (?,?,?,?,?,?,?,?)"
  );
  const markDone = sqlite.prepare("UPDATE order_items SET done = 1, done_at = ? WHERE order_id = ?");
  const insPayment = sqlite.prepare(
    "INSERT INTO payments (order_id, client_id, amount, method, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)"
  );

  // Номер наряда: последний в текущем году + 1.
  const year = new Date().getFullYear();
  const lastNumber = sqlite.prepare("SELECT number FROM orders WHERE number LIKE ? ORDER BY id DESC LIMIT 1");
  const nextNumber = () => {
    const last = lastNumber.get(`${year}-%`) as { number: string } | undefined;
    const seq = last ? Number(last.number.split("-")[1]) + 1 : 1;
    return `${year}-${String(seq).padStart(4, "0")}`;
  };

  const withOrders = opts.withOrders && masters.length > 0;

  return sqlite.transaction(() => {
    let clients = 0;
    let orders = 0;

    for (let i = 0; i < count; i += 1) {
      let phone = "";
      do {
        phone = `9${String(Math.floor(Math.random() * 1_000_000_000)).padStart(9, "0")}`;
      } while (phoneTaken.get(phone));

      const clientId = Number(
        insClient.run(randomOf(PEOPLE), phone, "Тестовый клиент (сгенерирован)", daysAgoStamp(60 + i))
          .lastInsertRowid
      );
      clients += 1;

      let carPlate = "";
      do {
        carPlate = randomPlate();
      } while (plateTaken.get(carPlate));

      const [make, model, carYear] = randomOf(CARS);
      const mileage = 30_000 + Math.floor(Math.random() * 180_000);
      const vehicleId = Number(
        insVehicle.run(clientId, carPlate, make, model, carYear, mileage).lastInsertRowid
      );

      if (!withOrders) continue;

      // 1–3 работы из каталога, иногда одна запчасть.
      const lines: { id: number | null; name: string; price: number }[] = services.length
        ? [
            ...new Set(
              Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => randomOf(services))
            ),
          ]
        : [{ id: null, name: "Комплексная мойка", price: 600 }];
      const part = parts.length && Math.random() < 0.5 ? randomOf(parts) : null;
      const total = lines.reduce((s, l) => s + l.price, 0) + (part ? part.price : 0);

      const status = randomOf(["new", "in_progress", "ready", "closed", "closed"]);
      const closed = status === "closed";
      const days = 1 + Math.floor(Math.random() * 90);
      const closedAt = daysAgoStamp(Math.max(0, days - 1));
      const masterId = randomOf(masters).id;
      const method = closed ? randomOf(PAYMENTS) : null;

      const orderId = Number(
        insOrder.run(
          nextNumber(),
          clientId,
          vehicleId,
          masterId,
          status,
          randomOf(COMPLAINTS),
          mileage,
          0,
          closed ? total : 0,
          method,
          daysAgoStamp(days),
          status === "new" ? null : daysAgoStamp(days),
          closed ? closedAt : null
        ).lastInsertRowid
      );
      orders += 1;

      lines.forEach((l, idx) => insItem.run(orderId, "service", l.id, l.name, 1, l.price, 0, idx));
      if (part) insItem.run(orderId, "part", part.id, part.name, 1, part.price, part.cost, lines.length);
      if (closed) {
        markDone.run(closedAt, orderId);
        // Оплата — ещё и строкой в payments, чтобы касса и выручка сходились с нарядом.
        insPayment.run(orderId, clientId, total, method, "Оплата тестового наряда", masterId, closedAt);
      }
    }

    return { clients, orders };
  })();
}
