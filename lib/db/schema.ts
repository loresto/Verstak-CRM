import { sql } from "drizzle-orm";
import { integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const created = sql`(datetime('now','localtime'))`;

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  login: text("login").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: text("role", { enum: ["admin", "manager", "master"] }).notNull().default("master"),
  phone: text("phone"),
  color: text("color").notNull().default("#6366f1"),
  active: integer("active").notNull().default(1),
  createdAt: text("created_at").notNull().default(created),
  /** Доля мастера от стоимости выполненных работ, в % */
  payPercent: real("pay_percent").notNull().default(0),
  /** MAX user_id сотрудника: по нему бот узнаёт мастера */
  maxId: text("max_id"),
});

/** Внутренние заметки смены — видны всем сотрудникам. */
export const notes = sqliteTable("notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  text: text("text").notNull(),
  pinned: integer("pinned").notNull().default(0),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(created),
  updatedAt: text("updated_at"),
});

export const sessions = sqliteTable("sessions", {
  token: text("token").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
});

export const clients = sqliteTable("clients", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull().unique(),
  email: text("email"),
  note: text("note"),
  kind: text("kind", { enum: ["person", "company"] }).notNull().default("person"),
  legalAddress: text("legal_address"),
  inn: text("inn"),
  kpp: text("kpp"),
  ogrn: text("ogrn"),
  contactName: text("contact_name"),
  /** Персональная скидка клиента, в % */
  discountPct: real("discount_pct").notNull().default(0),
  /** Избранный клиент — постоянник или VIP, показывается первым в списке */
  favorite: integer("favorite").notNull().default(0),
  /** Теги через запятую: такси, корпоративный, только ТО. */
  tags: text("tags"),
  createdAt: text("created_at").notNull().default(created),
});

/** Отсутствия мастеров: отпуск, больничный, выходной. */
export const staffAbsences = sqliteTable("staff_absences", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  dateFrom: text("date_from").notNull(),
  dateTo: text("date_to").notNull(),
  kind: text("kind", { enum: ["vacation", "sick", "off"] }).notNull().default("vacation"),
  note: text("note"),
  createdAt: text("created_at").notNull().default(created),
});

/** Сохранённые выборки: имя и ссылка с фильтрами, общие для сотрудников. */
export const savedViews = sqliteTable("saved_views", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  href: text("href").notNull(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(created),
});

export const vehicles = sqliteTable("vehicles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clientId: integer("client_id")
    .notNull()
    .references(() => clients.id, { onDelete: "cascade" }),
  plate: text("plate").notNull().unique(),
  make: text("make"),
  model: text("model"),
  year: integer("year"),
  vin: text("vin"),
  mileage: integer("mileage"),
  note: text("note"),
  createdAt: text("created_at").notNull().default(created),
});

export const services = sqliteTable("services", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  category: text("category").notNull().default("Работы"),
  /** Подкатегория внутри категории: «Легковые R15–R16», «Дополнительные услуги» */
  subcategory: text("subcategory").notNull().default(""),
  price: real("price").notNull().default(0),
  duration: integer("duration").notNull().default(60),
  active: integer("active").notNull().default(1),
});

export const parts = sqliteTable("parts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sku: text("sku"),
  price: real("price").notNull().default(0),
  cost: real("cost").notNull().default(0),
  stock: real("stock").notNull().default(0),
  /** Минимальный остаток: ниже — предупреждение в боте */
  minQty: real("min_qty").notNull().default(0),
  supplier: text("supplier"),
  /** Когда по запчасти отправлен заказ поставщику */
  orderedAt: text("ordered_at"),
  active: integer("active").notNull().default(1),
});

/** Журнал движений склада: приход, списание, возврат, инвентаризация. */
export const stockMoves = sqliteTable("stock_moves", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  partId: integer("part_id")
    .notNull()
    .references(() => parts.id, { onDelete: "cascade" }),
  orderId: integer("order_id"),
  itemId: integer("item_id"),
  kind: text("kind", { enum: ["in", "out", "return", "inventory", "adjust"] }).notNull(),
  qty: real("qty").notNull(),
  stockAfter: real("stock_after").notNull(),
  cost: real("cost"),
  supplier: text("supplier"),
  note: text("note"),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(created),
});

export const bookings = sqliteTable("bookings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
  masterId: integer("master_id").references(() => users.id, { onDelete: "set null" }),
  serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
  startAt: text("start_at").notNull(),
  duration: integer("duration").notNull().default(60),
  post: integer("post").notNull().default(1),
  status: text("status", { enum: ["new", "confirmed", "done", "canceled", "no_show"] })
    .notNull()
    .default("new"),
  comment: text("comment"),
  source: text("source", { enum: ["manual", "max", "phone", "online"] })
    .notNull()
    .default("manual"),
  createdAt: text("created_at").notNull().default(created),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  number: text("number").notNull().unique(),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
  masterId: integer("master_id").references(() => users.id, { onDelete: "set null" }),
  bookingId: integer("booking_id").references(() => bookings.id, { onDelete: "set null" }),
  status: text("status", { enum: ["new", "in_progress", "waiting", "ready", "closed", "canceled"] })
    .notNull()
    .default("new"),
  complaint: text("complaint"),
  note: text("note"),
  mileage: integer("mileage"),
  discount: real("discount").notNull().default(0),
  /** Режим скидки «%» из формы: 0 — скидка задана суммой в ₽. */
  discountPct: real("discount_pct").notNull().default(0),
  paid: real("paid").notNull().default(0),
  payment: text("payment"),
  createdAt: text("created_at").notNull().default(created),
  startedAt: text("started_at"),
  closedAt: text("closed_at"),
  notifiedReady: integer("notified_ready").notNull().default(0),
  /** Ожидаемый срок поставки запчастей, свободный текст */
  partsEta: text("parts_eta"),
  /** Гарантийный случай: ссылка на исходный наряд. */
  warrantyOf: integer("warranty_of"),
  /** Токен публичной страницы оплаты /pay/<token>. */
  payToken: text("pay_token"),
  /** Клиент нажал «я оплатил» на странице оплаты. */
  payClaimedAt: text("pay_claimed_at"),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["service", "part"] }).notNull().default("service"),
  refId: integer("ref_id"),
  name: text("name").notNull(),
  qty: real("qty").notNull().default(1),
  price: real("price").notNull().default(0),
  cost: real("cost").notNull().default(0),
  sort: integer("sort").notNull().default(0),
  done: integer("done").notNull().default(0),
  doneAt: text("done_at"),
  doneBy: integer("done_by"),
  /** Процент мастера, зафиксированный на момент отметки о выполнении */
  donePercent: real("done_percent"),
  /** Решение клиента по работе — печатается в дефектной ведомости */
  approval: text("approval", { enum: ["pending", "approved", "declined"] })
    .notNull()
    .default("pending"),
  /** Позиция по гарантии: клиент не платит. */
  warranty: integer("warranty").notNull().default(0),
});

/** Чек-лист контроля качества перед выдачей автомобиля. */
export const orderChecklist = sqliteTable(
  "order_checklist",
  {
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    item: text("item").notNull(),
    doneAt: text("done_at").notNull().default(created),
    doneBy: integer("done_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.item] })]
);

/** Отметки повреждений на схеме автомобиля при приёмке. */
export const orderDamages = sqliteTable("order_damages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  x: real("x").notNull(),
  y: real("y").notNull(),
  kind: text("kind").notNull().default("scratch"),
  note: text("note"),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(created),
});

export const documents = sqliteTable("documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["act", "invoice", "contract", "upd", "warranty", "defect", "receipt"] })
    .notNull()
    .default("act"),
  orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
  number: text("number").notNull(),
  total: real("total").notNull().default(0),
  payload: text("payload").notNull().default("{}"),
  createdAt: text("created_at").notNull().default(created),
});

/** Очередь печати: задание создаётся в CRM, печатает агент на компьютере с принтером. */
export const printJobs = sqliteTable("print_jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  documentId: integer("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["pending", "printing", "printed", "failed"] })
    .notNull()
    .default("pending"),
  printer: text("printer"),
  error: text("error"),
  attempts: integer("attempts").notNull().default(0),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(created),
  startedAt: text("started_at"),
  finishedAt: text("finished_at"),
});

export const diagnostics = sqliteTable("diagnostics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" })
    .unique(),
  marks: text("marks").notNull().default("{}"),
  comment: text("comment"),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(created),
  updatedAt: text("updated_at").notNull().default(created),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});

export const botLinks = sqliteTable("bot_links", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  phone: text("phone").notNull().unique(),
  maxUserId: text("max_user_id").notNull().unique(),
  name: text("name"),
  createdAt: text("created_at").notNull().default(created),
});

export const botMessages = sqliteTable("bot_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  chatId: text("chat_id").notNull(),
  direction: text("direction", { enum: ["in", "out"] }).notNull(),
  text: text("text").notNull(),
  createdAt: text("created_at").notNull().default(created),
});

export const broadcasts = sqliteTable("broadcasts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Аудитория: ready / active / all / tires / inactive */
  kind: text("kind").notNull(),
  template: text("template"),
  text: text("text").notNull(),
  total: integer("total").notNull().default(0),
  sent: integer("sent").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(created),
});

export const broadcastRecipients = sqliteTable("broadcast_recipients", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  broadcastId: integer("broadcast_id")
    .notNull()
    .references(() => broadcasts.id, { onDelete: "cascade" }),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  maxUserId: text("max_user_id"),
  status: text("status").notNull(),
  error: text("error"),
  createdAt: text("created_at").notNull().default(created),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id"),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: integer("entity_id"),
  meta: text("meta"),
  createdAt: text("created_at").notNull().default(created),
});

/** Заявки с публичной страницы записи: антиспам-троптлинг и статистика. */
export const bookingRequests = sqliteTable("booking_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ip: text("ip").notNull().default(""),
  phone: text("phone").notNull().default(""),
  createdAt: text("created_at").notNull().default(created),
});

/** Токен клиентского кабинета: постоянная ссылка /my/<token> для одного клиента. */
export const clientTokens = sqliteTable("client_tokens", {
  token: text("token").primaryKey(),
  clientId: integer("client_id")
    .notNull()
    .unique()
    .references(() => clients.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull().default(created),
});

/** Неудачные попытки входа: троптлинг перебора пароля (см. lib/login-guard.ts). */
export const loginAttempts = sqliteTable("login_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Логин в нижнем регистре — как в users.login. */
  login: text("login").notNull(),
  /** IP клиента, если приложение за прокси; пусто при прямом доступе. */
  ip: text("ip").notNull().default(""),
  createdAt: text("created_at").notNull().default(created),
});
