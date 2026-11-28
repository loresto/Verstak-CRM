import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import path from "node:path";

const db = new Database(path.join(process.cwd(), "data", "crm3.db"));
db.pragma("foreign_keys = ON");

const count = (table) => db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c;
const pad = (n, size = 2) => String(n).padStart(size, "0");
const stamp = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
  `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
const daysAgo = (n) => stamp(new Date(Date.now() - n * 86_400_000));
const daysAhead = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
};

// --- Сотрудники: администратор, два мастера и тестовый исполнитель ---------
if (count("users") === 0) {
  const insUser = db.prepare(
    `INSERT INTO users (login, password_hash, name, role, phone, color, pay_percent)
     VALUES (?,?,?,?,?,?,?)`
  );
  const people = [
    ["admin", "admin", "Администратор", "admin", "", "#5b5bd6", 0],
    ["ivan", "ivan", "Иван Петров", "master", "+7 900 111-22-33", "#0ea5e9", 40],
    ["sergey", "sergey", "Сергей Волков", "master", "+7 900 444-55-66", "#16a34a", 35],
    ["test", "test", "Тестовый исполнитель", "master", "+7 900 777-88-99", "#d97706", 30],
  ];
  for (const [login, password, name, role, phone, color, pay] of people) {
    insUser.run(login, bcrypt.hashSync(password, 10), name, role, phone, color, pay);
  }
  console.log("пользователи: admin/admin, ivan/ivan, sergey/sergey, test/test");
}

// --- Каталог работ ---------------------------------------------------------
if (count("services") === 0) {
  const stmt = db.prepare(
    "INSERT INTO services (name, category, price, duration, subcategory) VALUES (?,?,?,?,?)"
  );
  const rows = [
    ["Замена моторного масла", "ТО", 800, 40, "Двигатель"],
    ["Замена масляного фильтра", "ТО", 300, 15, "Двигатель"],
    ["Замена воздушного фильтра", "ТО", 350, 15, "Двигатель"],
    ["Компьютерная диагностика", "Диагностика", 1200, 45, "Электрика"],
    ["Диагностика ходовой части", "Диагностика", 900, 40, "Подвеска"],
    ["Шиномонтаж, комплект R16", "Шины", 3200, 90, "Шины"],
    ["Балансировка колеса", "Шины", 450, 20, "Шины"],
    ["Замена тормозных колодок (ось)", "Тормоза", 1600, 60, "Тормозная система"],
    ["Замена тормозной жидкости", "Тормоза", 1100, 45, "Тормозная система"],
    ["Замена свечей зажигания", "Двигатель", 1400, 50, "Двигатель"],
    ["Замена ремня ГРМ", "Двигатель", 6500, 240, "Двигатель"],
    ["Развал-схождение", "Подвеска", 2400, 60, "Подвеска"],
    ["Замена амортизатора (1 шт.)", "Подвеска", 1800, 60, "Подвеска"],
    ["Заправка кондиционера", "Климат", 2500, 60, "Климат"],
    ["Мойка кузова", "Мойка", 500, 30, "Мойка"],
  ];
  db.transaction(() => rows.forEach((r) => stmt.run(...r)))();
}

// --- Склад ----------------------------------------------------------------
if (count("parts") === 0) {
  const stmt = db.prepare(
    "INSERT INTO parts (name, sku, price, cost, stock, min_qty, supplier) VALUES (?,?,?,?,?,?,?)"
  );
  const rows = [
    ["Масло моторное 5W-40, 4 л", "OIL-5W40", 3200, 2200, 12, 4, "АвтоМасла"],
    ["Масляный фильтр", "OF-101", 550, 320, 20, 6, "АвтоМасла"],
    ["Воздушный фильтр", "AF-202", 750, 430, 14, 4, "АвтоМасла"],
    ["Тормозные колодки передние", "BP-311", 2800, 1900, 6, 4, "ТормозаОпт"],
    ["Свеча зажигания", "SP-77", 480, 280, 32, 8, "Искра"],
    ["Амортизатор передний", "SH-450", 5400, 3900, 4, 2, "ПодвескаПлюс"],
    ["Жидкость тормозная DOT-4, 1 л", "BR-1L", 690, 400, 9, 3, "ТормозаОпт"],
  ];
  db.transaction(() => rows.forEach((r) => stmt.run(...r)))();
}

// --- Клиенты и автомобили -------------------------------------------------
if (count("clients") === 0) {
  const insClient = db.prepare(
    `INSERT INTO clients (name, phone, email, note, kind, discount_pct, favorite, created_at)
     VALUES (?,?,?,?,?,?,?,?)`
  );
  const insCar = db.prepare(
    "INSERT INTO vehicles (client_id, plate, make, model, year, vin, mileage) VALUES (?,?,?,?,?,?,?)"
  );

  // [имя, телефон, e-mail, заметка, вид, скидка %, избранный, авто[]]
  const people = [
    ["Алексей Смирнов", "9001234567", "a.smirnov@mail.ru", "Постоянный клиент", "person", 5, 1,
      [["А123ВС77", "Toyota", "Camry", 2019, "XW7BF4FK0K1234567", 84500]]],
    ["Мария Кузнецова", "9007654321", "", "", "person", 0, 0,
      [["В456ЕК50", "Kia", "Rio", 2021, "Z94CB41A0MR123456", 32100]]],
    ["Дмитрий Орлов", "9005551122", "orlov@inbox.ru", "Просит звонить заранее", "person", 0, 0,
      [["С789МН99", "Hyundai", "Tucson", 2018, "TMAJ3815AJJ123456", 112400],
       ["Н234ХС77", "Lada", "Granta", 2015, "XTA219050M0123456", 158900]]],
    ["Ольга Белова", "9002223344", "", "", "person", 0, 1,
      [["Е321ОР77", "Volkswagen", "Polo", 2020, "XW8ZZZ61ZLG123456", 54800]]],
    ["Павел Никитин", "9009998877", "", "Машина на гарантии", "person", 0, 0,
      [["К654ТУ50", "Ford", "Focus", 2017, "X9FHXXEEDH1234567", 168900]]],
    ["Екатерина Соколова", "9003334455", "sokolova@mail.ru", "", "person", 0, 0,
      [["М741АВ77", "Skoda", "Octavia", 2019, "TMBJJ7NE0K0123456", 73400]]],
    ["Игорь Лебедев", "9004445566", "", "Постоянный клиент", "person", 3, 1,
      [["Н852ВС50", "Renault", "Logan", 2016, "VF1LZBA04G0123456", 203100]]],
    ["Анна Морозова", "9001112233", "", "", "person", 0, 0,
      [["О963ЕК99", "Nissan", "Qashqai", 2020, "SJNFAAJ11U0123456", 41200]]],
    ["Сергей Новиков", "9007778899", "", "", "person", 0, 0,
      [["Р174МН197", "Lada", "Vesta", 2022, "XTAGFL110M0123456", 38700]]],
    ["Юлия Павлова", "9006667788", "", "Просит присылать фото работ", "person", 0, 0,
      [["Т285УХ777", "Mazda", "6", 2018, "JMZGH1234J0123456", 96100]]],
    ["ООО «Такси Плюс»", "9005550099", "fleet@taxiplus.ru", "Корпоративный клиент, 2 машины", "legal", 10, 1,
      [["У111ВВ77", "Hyundai", "Solaris", 2020, "Z94K241BBLR123456", 145600],
       ["У222ГГ77", "Hyundai", "Solaris", 2021, "Z94K241BBMR123456", 121300]]],
  ];

  db.transaction(() => {
    const start = new Date();
    people.forEach(([name, phone, email, note, kind, discount, favorite, cars], index) => {
      // Чем выше в списке, тем раньше клиент появился — история визитов выглядит правдоподобно.
      const createdAt = stamp(new Date(start.getTime() - (400 - index * 20) * 86_400_000));
      const r = insClient.run(name, phone, email || null, note || null, kind, discount, favorite, createdAt);
      for (const [plate, make, model, year, vin, mileage] of cars) {
        insCar.run(r.lastInsertRowid, plate, make, model, year, vin, mileage);
      }
    });
  })();
}

// --- Записи на приём ------------------------------------------------------
if (count("bookings") === 0) {
  const masterByName = new Map(
    db.prepare("SELECT id, name FROM users WHERE role = 'master'").all().map((u) => [u.name, u.id])
  );
  const clientByName = new Map(
    db.prepare("SELECT id, name FROM clients").all().map((c) => [c.name, c.id])
  );
  const carByPlate = new Map(
    db.prepare("SELECT id, plate FROM vehicles").all().map((v) => [v.plate, v.id])
  );
  const serviceByName = new Map(
    db.prepare("SELECT id, name, duration FROM services").all().map((s) => [s.name, s])
  );

  const ins = db.prepare(
    `INSERT INTO bookings (client_id, vehicle_id, master_id, service_id, start_at, duration,
                           status, comment, source, post, confirmed)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  );

  // Посты 1–2, статусы как в жизни: новые, подтверждённые, выполненные.
  const plan = [
    [0, 9, 0, "Иван Петров", "Алексей Смирнов", "А123ВС77", "Замена моторного масла", "new", "Просил проверить стук спереди", "phone", 1, 0],
    [0, 11, 0, "Сергей Волков", "Анна Морозова", "О963ЕК99", "Компьютерная диагностика", "confirmed", "Горит «чек»", "max", 2, 1],
    [0, 13, 30, "Тестовый исполнитель", "Дмитрий Орлов", "С789МН99", "Диагностика ходовой части", "confirmed", "Диагностика перед покупкой", "manual", 1, 1],
    [0, 16, 0, "Иван Петров", "Ольга Белова", "Е321ОР77", "Шиномонтаж, комплект R16", "new", "", "manual", 2, 0],
    [1, 10, 0, "Сергей Волков", "Павел Никитин", "К654ТУ50", "Замена масляного фильтра", "confirmed", "Комплект летних шин", "phone", 1, 1],
    [1, 14, 0, "Тестовый исполнитель", "Юлия Павлова", "Т285УХ777", "Развал-схождение", "new", "", "online", 2, 0],
    [2, 9, 30, "Иван Петров", "Сергей Новиков", "Р174МН197", "Замена свечей зажигания", "confirmed", "", "manual", 1, 1],
    [2, 15, 0, "Сергей Волков", "ООО «Такси Плюс»", "У111ВВ77", "Замена тормозных колодок (ось)", "new", "Корпоративная заявка", "phone", 2, 0],
  ];

  db.transaction(() => {
    for (const [day, hour, minute, master, client, plate, service, status, comment, source, post, confirmed] of plan) {
      const d = daysAhead(day);
      d.setHours(hour, minute, 0, 0);
      const sv = serviceByName.get(service);
      ins.run(
        clientByName.get(client),
        carByPlate.get(plate),
        masterByName.get(master),
        sv.id,
        stamp(d),
        sv.duration,
        status,
        comment || null,
        source,
        post,
        confirmed
      );
    }
  })();
}

// --- Заказ-наряды: все статусы, работы, запчасти, оплаты -------------------
if (count("orders") === 0) {
  const masterByName = new Map(
    db.prepare("SELECT id, name FROM users WHERE role = 'master'").all().map((u) => [u.name, u.id])
  );
  const clientByName = new Map(
    db.prepare("SELECT id, name FROM clients").all().map((c) => [c.name, c.id])
  );
  const carByPlate = new Map(
    db.prepare("SELECT id, plate, client_id, mileage FROM vehicles").all().map((v) => [v.plate, v])
  );
  const serviceByName = new Map(
    db.prepare("SELECT id, name, price FROM services").all().map((s) => [s.name, s])
  );
  const partByName = new Map(
    db.prepare("SELECT id, name, price, cost FROM parts").all().map((p) => [p.name, p])
  );

  const insOrder = db.prepare(
    `INSERT INTO orders (number, client_id, vehicle_id, master_id, status, complaint, note, mileage,
                         discount, discount_pct, paid, payment, created_at, started_at, closed_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  );
  const insItem = db.prepare(
    "INSERT INTO order_items (order_id, kind, ref_id, name, qty, price, cost, sort, done, done_at, done_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  );
  const insPayment = db.prepare(
    "INSERT INTO payments (order_id, client_id, amount, method, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)"
  );

  const year = new Date().getFullYear();

  // [статус, дни назад, мастер, клиент, номер, жалоба, работы[], запчасти[], скидка, способ оплаты]
  const list = [
    ["new", 0, "Иван Петров", "Алексей Смирнов", "А123ВС77", "Плановое ТО",
      ["Замена моторного масла", "Замена масляного фильтра"], [], 0, null],
    ["new", 1, "Сергей Волков", "Анна Морозова", "О963ЕК99", "Горит «чек» на приборке",
      ["Компьютерная диагностика"], [], 0, null],
    ["in_progress", 2, "Иван Петров", "Мария Кузнецова", "В456ЕК50", "Скрип при торможении",
      ["Замена тормозных колодок (ось)"], ["Тормозные колодки передние"], 300, null],
    ["in_progress", 3, "Тестовый исполнитель", "Дмитрий Орлов", "С789МН99", "Стук в передней подвеске",
      ["Диагностика ходовой части", "Замена амортизатора (1 шт.)"], ["Амортизатор передний"], 0, null],
    ["in_progress", 4, "Сергей Волков", "Ольга Белова", "Е321ОР77", "Шиномонтаж",
      ["Шиномонтаж, комплект R16", "Балансировка колеса"], [], 0, null],
    ["ready", 5, "Иван Петров", "Павел Никитин", "К654ТУ50", "Плановое ТО",
      ["Замена моторного масла", "Замена воздушного фильтра"], ["Масло моторное 5W-40, 4 л", "Воздушный фильтр"], 0, null],
    ["ready", 6, "Тестовый исполнитель", "Екатерина Соколова", "М741АВ77", "Не работает кондиционер",
      ["Заправка кондиционера"], [], 0, null],
    ["closed", 12, "Сергей Волков", "Игорь Лебедев", "Н852ВС50", "Замена ремня ГРМ",
      ["Замена ремня ГРМ"], [], 0, "card"],
    ["closed", 18, "Иван Петров", "Сергей Новиков", "Р174МН197", "Троит двигатель",
      ["Замена свечей зажигания"], ["Свеча зажигания"], 0, "cash"],
    ["closed", 25, "Тестовый исполнитель", "Юлия Павлова", "Т285УХ777", "Уводит в сторону",
      ["Развал-схождение"], [], 0, "transfer"],
    ["closed", 33, "Иван Петров", "Алексей Смирнов", "А123ВС77", "Замена масла перед поездкой",
      ["Замена моторного масла"], ["Масло моторное 5W-40, 4 л", "Масляный фильтр"], 5, "card"],
    ["closed", 41, "Сергей Волков", "ООО «Такси Плюс»", "У222ГГ77", "ТО перед сменой",
      ["Диагностика ходовой части", "Замена масляного фильтра"], ["Масляный фильтр"], 10, "transfer"],
  ];

  db.transaction(() => {
    list.forEach((row, index) => {
      const [status, ago, master, client, plate, complaint, works, parts, discountPct, method] = row;
      const car = carByPlate.get(plate);
      const closed = status === "closed";
      const createdAt = daysAgo(ago);
      const startedAt = status === "new" ? null : createdAt;
      const closedAt = closed ? daysAgo(Math.max(0, ago - 1)) : null;

      const lines = works.map((name) => serviceByName.get(name)).filter(Boolean);
      const stock = parts.map((name) => partByName.get(name)).filter(Boolean);
      const subtotal =
        lines.reduce((sum, s) => sum + s.price, 0) + stock.reduce((sum, p) => sum + p.price, 0);
      const discount = Math.round((subtotal * discountPct) / 100);
      const total = subtotal - discount;

      const orderId = Number(
        insOrder.run(
          `${year}-${pad(index + 1, 4)}`,
          clientByName.get(client),
          car.id,
          masterByName.get(master),
          status,
          complaint,
          discountPct ? `Скидка ${discountPct}% по карте клиента` : null,
          car.mileage,
          discount,
          discountPct,
          closed ? total : 0,
          closed ? method : null,
          createdAt,
          startedAt,
          closedAt
        ).lastInsertRowid
      );

      let sort = 0;
      for (const s of lines) {
        insItem.run(orderId, "service", s.id, s.name, 1, s.price, 0, sort++, closed ? 1 : 0,
          closed ? closedAt : null, masterByName.get(master));
      }
      for (const p of stock) {
        insItem.run(orderId, "part", p.id, p.name, 1, p.price, p.cost, sort++, closed ? 1 : 0,
          closed ? closedAt : null, masterByName.get(master));
      }

      if (closed) {
        // Строка в кассе: без неё выручка и наряд расходятся.
        insPayment.run(
          orderId,
          clientByName.get(client),
          total,
          method,
          `Оплата по наряду ${year}-${pad(index + 1, 4)}`,
          masterByName.get(master),
          closedAt
        );
      }
    });
  })();
}

db.prepare(
  "INSERT INTO settings (key, value) VALUES ('org_name','Автосервис «Верстак»') ON CONFLICT(key) DO NOTHING"
).run();

console.log(
  "Сиды применены: клиентов %d, автомобилей %d, нарядов %d, записей %d, сотрудников %d",
  count("clients"),
  count("vehicles"),
  count("orders"),
  count("bookings"),
  count("users")
);
db.close();
