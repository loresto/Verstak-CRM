export type OrderRow = {
  id: number;
  number: string;
  status: string;
  complaint: string | null;
  note: string | null;
  mileage: number | null;
  discount: number;
  /** Процент скидки из формы (0 — скидка суммой). */
  discount_pct: number;
  paid: number;
  payment: string | null;
  created_at: string;
  started_at: string | null;
  closed_at: string | null;
  client_id: number | null;
  vehicle_id: number | null;
  master_id: number | null;
  client_name: string | null;
  client_phone: string | null;
  plate: string | null;
  make: string | null;
  model: string | null;
  master_name: string | null;
  master_color: string | null;
  subtotal: number;
  total: number;
  items_count: number;
  done_count: number;
  docs_count: number;
  parts_eta: string | null;
  /** Исходный наряд, если это гарантийный случай. */
  warranty_of: number | null;
  warranty_number: string | null;
  /** Клиент сообщил об оплате с публичной страницы. */
  pay_claimed_at: string | null;
};

export type OrderItemRow = {
  id: number;
  order_id: number;
  kind: "service" | "part";
  ref_id: number | null;
  name: string;
  qty: number;
  price: number;
  cost: number;
  sort: number;
  done: number;
  done_at: string | null;
  done_by: number | null;
  /** Решение клиента: pending | approved | declined */
  approval: string;
  /** 1 — позиция по гарантии, клиент не платит. */
  warranty: number;
};

export type OrderFull = OrderRow & { items: OrderItemRow[] };

export type BookingWork = {
  name: string;
  qty: number;
  done: number;
  kind: string;
};

export type BookingRow = {
  id: number;
  start_at: string;
  duration: number;
  post: number;
  status: string;
  comment: string | null;
  source: string;
  client_id: number | null;
  vehicle_id: number | null;
  master_id: number | null;
  service_id: number | null;
  client_name: string | null;
  client_phone: string | null;
  plate: string | null;
  make: string | null;
  model: string | null;
  service_name: string | null;
  service_price: number | null;
  master_name: string | null;
  master_color: string | null;
  /** Наряд, созданный из этой записи (если уже создан). */
  order_id?: number | null;
  order_number?: string | null;
  /** Работы из наряда — для карточки записи. */
  works?: BookingWork[];
};

export type ClientRow = {
  id: number;
  name: string;
  phone: string;
  email: string | null;
  note: string | null;
  kind: "person" | "company";
  legal_address: string | null;
  inn: string | null;
  kpp: string | null;
  ogrn: string | null;
  contact_name: string | null;
  discount_pct: number;
  favorite: number;
  /** Теги через запятую. */
  tags: string | null;
  created_at: string;
  cars_count: number;
  cars: string | null;
  orders_count: number;
  last_visit: string | null;
  total_paid: number;
  /** Непогашенный остаток по всем нарядам клиента. */
  debt: number;
};

export type VehicleRow = {
  id: number;
  client_id: number;
  plate: string;
  make: string | null;
  model: string | null;
  year: number | null;
  vin: string | null;
  mileage: number | null;
  note: string | null;
  created_at: string;
};

export type FreeSlot = {
  date: string;
  time: string;
  /** Пост, на который можно поставить запись. */
  post: number;
  startAt: string;
};

export type MasterRow = {
  id: number;
  name: string;
  role: "admin" | "master";
  phone: string | null;
  color: string;
  active: number;
  login: string;
  active_orders: number;
  closed_month: number;
  revenue_month: number;
};
