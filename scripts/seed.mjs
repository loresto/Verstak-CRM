import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import path from "node:path";

const db = new Database(path.join(process.cwd(), "data", "crm3.db"));
db.pragma("foreign_keys = ON");

const hasUsers = db.prepare("SELECT COUNT(*) c FROM users").get().c > 0;

if (!hasUsers) {
  const hash = bcrypt.hashSync("admin", 10);
  db.prepare(
    "INSERT INTO users (login, password_hash, name, role, phone, color) VALUES (?,?,?,?,?,?)"
  ).run("admin", hash, "Администратор", "admin", "", "#5b5bd6");
  db.prepare(
    "INSERT INTO users (login, password_hash, name, role, phone, color) VALUES (?,?,?,?,?,?)"
  ).run("ivan", bcrypt.hashSync("ivan", 10), "Иван Петров", "master", "+7 900 111-22-33", "#0ea5e9");
  db.prepare(
    "INSERT INTO users (login, password_hash, name, role, phone, color) VALUES (?,?,?,?,?,?)"
  ).run("sergey", bcrypt.hashSync("sergey", 10), "Сергей Волков", "master", "+7 900 444-55-66", "#16a34a");
  console.log("пользователи: admin/admin, ivan/ivan, sergey/sergey");
}

if (db.prepare("SELECT COUNT(*) c FROM services").get().c === 0) {
  const stmt = db.prepare("INSERT INTO services (name, category, price, duration) VALUES (?,?,?,?)");
  const rows = [
    ["Замена моторного масла", "ТО", 800, 40],
    ["Замена масляного фильтра", "ТО", 300, 15],
    ["Замена воздушного фильтра", "ТО", 350, 15],
    ["Компьютерная диагностика", "Диагностика", 1200, 45],
    ["Диагностика ходовой части", "Диагностика", 900, 40],
    ["Шиномонтаж, комплект R16", "Шины", 3200, 90],
    ["Балансировка колеса", "Шины", 450, 20],
    ["Замена тормозных колодок (ось)", "Тормоза", 1600, 60],
    ["Замена тормозной жидкости", "Тормоза", 1100, 45],
    ["Замена свечей зажигания", "Двигатель", 1400, 50],
    ["Замена ремня ГРМ", "Двигатель", 6500, 240],
    ["Развал-схождение", "Подвеска", 2400, 60],
    ["Замена амортизатора (1 шт.)", "Подвеска", 1800, 60],
    ["Заправка кондиционера", "Климат", 2500, 60],
    ["Мойка кузова", "Мойка", 500, 30],
  ];
  db.transaction(() => rows.forEach((r) => stmt.run(...r)))();
}

if (db.prepare("SELECT COUNT(*) c FROM parts").get().c === 0) {
  const stmt = db.prepare("INSERT INTO parts (name, sku, price, cost, stock) VALUES (?,?,?,?,?)");
  const rows = [
    ["Масло моторное 5W-40, 4 л", "OIL-5W40", 3200, 2200, 12],
    ["Масляный фильтр", "OF-101", 550, 320, 20],
    ["Воздушный фильтр", "AF-202", 750, 430, 14],
    ["Тормозные колодки передние", "BP-311", 2800, 1900, 6],
    ["Свеча зажигания", "SP-77", 480, 280, 32],
    ["Амортизатор передний", "SH-450", 5400, 3900, 4],
    ["Жидкость тормозная DOT-4, 1 л", "BR-1L", 690, 400, 9],
  ];
  db.transaction(() => rows.forEach((r) => stmt.run(...r)))();
}

if (db.prepare("SELECT COUNT(*) c FROM clients").get().c === 0) {
  const client = db.prepare("INSERT INTO clients (name, phone, email, note) VALUES (?,?,?,?)");
  const car = db.prepare(
    "INSERT INTO vehicles (client_id, plate, make, model, year, vin, mileage) VALUES (?,?,?,?,?,?,?)"
  );
  const people = [
    ["Алексей Смирнов", "9001234567", "a.smirnov@mail.ru", "Постоянный клиент", "А123ВС77", "Toyota", "Camry", 2019, "XW7BF4FK0K1234567", 84500],
    ["Мария Кузнецова", "9007654321", "", "", "В456ЕК50", "Kia", "Rio", 2021, "Z94CB41A0MR123456", 32100],
    ["Дмитрий Орлов", "9005551122", "", "Просит звонить заранее", "С789МН99", "Hyundai", "Tucson", 2018, "TMAJ3815AJJ123456", 112400],
    ["Ольга Белова", "9002223344", "", "", "Е321ОР77", "Volkswagen", "Polo", 2020, "XW8ZZZ61ZLG123456", 54800],
    ["Павел Никитин", "9009998877", "", "", "К654ТУ50", "Ford", "Focus", 2017, "X9FHXXEEDH1234567", 168900],
  ];
  db.transaction(() => {
    for (const [name, phone, email, note, plate, make, model, year, vin, mileage] of people) {
      const r = client.run(name, phone, email || null, note || null);
      car.run(r.lastInsertRowid, plate, make, model, year, vin, mileage);
    }
  })();
}

if (db.prepare("SELECT COUNT(*) c FROM bookings").get().c === 0) {
  const masters = db.prepare("SELECT id FROM users WHERE role='master' ORDER BY id").all();
  const clients = db.prepare("SELECT id FROM clients ORDER BY id").all();
  const vehicles = db.prepare("SELECT id, client_id FROM vehicles ORDER BY id").all();
  const services = db.prepare("SELECT id, duration FROM services ORDER BY id").all();
  const pad = (n) => String(n).padStart(2, "0");
  const mk = (day, h, m) => {
    const d = new Date();
    d.setDate(d.getDate() + day);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:${pad(m)}`;
  };
  const stmt = db.prepare(
    "INSERT INTO bookings (client_id, vehicle_id, master_id, service_id, start_at, duration, status, comment, source) VALUES (?,?,?,?,?,?,?,?,?)"
  );
  const plan = [
    [0, 9, 0, 0, 0, "new", "Просил проверить стук спереди", "phone"],
    [0, 11, 0, 1, 1, "confirmed", "", "manual"],
    [0, 13, 30, 2, 3, "confirmed", "Диагностика перед покупкой", "max"],
    [0, 16, 0, 3, 5, "new", "", "manual"],
    [1, 10, 0, 4, 6, "confirmed", "Комплект летних шин", "phone"],
    [1, 14, 0, 1, 7, "new", "", "online"],
    [2, 9, 30, 2, 8, "confirmed", "", "manual"],
  ];
  db.transaction(() => {
    for (const [day, h, m, ci, si, status, comment, source] of plan) {
      const c = clients[ci % clients.length];
      const v = vehicles[ci % vehicles.length];
      const sv = services[si % services.length];
      stmt.run(c.id, v.id, masters[ci % masters.length].id, sv.id, mk(day, h, m), sv.duration, status, comment, source);
    }
  })();
}

if (db.prepare("SELECT COUNT(*) c FROM orders").get().c === 0) {
  const masters = db.prepare("SELECT id FROM users WHERE role='master' ORDER BY id").all();
  const vehicles = db.prepare("SELECT id, client_id FROM vehicles ORDER BY id").all();
  const services = db.prepare("SELECT id, name, price FROM services ORDER BY id").all();
  const parts = db.prepare("SELECT id, name, price, cost FROM parts ORDER BY id").all();
  const year = new Date().getFullYear();

  const insOrder = db.prepare(
    `INSERT INTO orders (number, client_id, vehicle_id, master_id, status, complaint, note, mileage, discount, paid, payment, created_at, started_at, closed_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  );
  const insItem = db.prepare(
    "INSERT INTO order_items (order_id, kind, ref_id, name, qty, price, cost, sort) VALUES (?,?,?,?,?,?,?,?)"
  );

  const daysAgo = (n) => {
    const d = new Date(Date.now() - n * 86400000);
    const p = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };

  db.transaction(() => {
    const list = [
      { st: "in_progress", ci: 0, items: [[0, 0], [1, 1]], discount: 0, paid: 0 },
      { st: "ready", ci: 1, items: [[4, 0], [0, 1], [1, 1]], discount: 300, paid: 0 },
      { st: "closed", ci: 2, items: [[7, 0], [3, 2]], discount: 0, paid: 4500, payment: "card" },
      { st: "new", ci: 4, items: [[3, 0]], discount: 0, paid: 0 },
    ];
    list.forEach((o, i) => {
      const v = vehicles[o.ci];
      const num = `${year}-${String(i + 1).padStart(4, "0")}`;
      const created = daysAgo(i + 1);
      const r = insOrder.run(
        num, v.client_id, v.id, masters[i % masters.length].id, o.st,
        i === 0 ? "Стук в передней подвеске" : i === 1 ? "Плановое ТО" : i === 2 ? "Скрип при торможении" : "Не работает кондиционер",
        "", 80000 + i * 1200, o.discount, o.paid, o.payment || null,
        created, created, o.st === "closed" ? created : null
      );
      const id = r.lastInsertRowid;
      o.items.forEach(([si, pi], idx) => {
        const s = services[si];
        const p = parts[pi];
        insItem.run(id, "service", s.id, s.name, 1, s.price, 0, idx);
        insItem.run(id, "part", p.id, p.name, 1, p.price, p.cost, idx + 100);
      });
    });
  })();
}

db.prepare(
  "INSERT INTO settings (key, value) VALUES ('org_name','Автосервис «Мотор»') ON CONFLICT(key) DO NOTHING"
).run();

console.log("Сиды применены");
db.close();
