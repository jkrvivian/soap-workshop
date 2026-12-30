/** Decided by the backend, so every screen agrees. */
export type StockStatus = "out" | "low" | "ok";

export interface Material {
  id: number;
  name: string;
  category: string;
  unit: string;
  /** "kg" or "L" to show it that way. Amounts stay in `unit`. */
  display_unit: string | null;
  current_stock: number;
  low_stock_alert: number | null;
  stock_status: StockStatus;
  /** NT$ per unit. Empty until a purchase has a cost. */
  avg_unit_cost: number | null;
  note: string | null;
  created_at: string;
}

export interface Product {
  id: number;
  name: string;
  category: string;
  unit: string;
  current_stock: number;
  low_stock_alert: number | null;
  stock_status: StockStatus;
  price: number | null;
  /** Promised to open orders. */
  reserved: number;
  note: string | null;
  created_at: string;
}

export interface Movement {
  id: number;
  item_id: number;
  item_name: string;
  item_type: "material" | "product";
  item_unit: string;
  item_display_unit: string | null;
  change_amount: number;
  action_type: MovementActionType;
  reason: MovementReason | null;
  batch_no: string | null;
  order_id: number | null;
  supplier_id: number | null;
  supplier_name: string | null;
  total_cost: number | null;
  /** The day given for a purchase, a delivery or the start of a batch. */
  happened_on: string | null;
  is_undone: boolean;
  can_undo: boolean;
  note: string | null;
  created_at: string;
}

export const MOVEMENT_ACTIONS = {
  in: {
    key: "in",
    label: "入庫",
  },
  out: {
    key: "out",
    label: "出庫",
  },
  adj: {
    key: "adj",
    label: "校準",
  },
} as const;

export type MovementActionType = keyof typeof MOVEMENT_ACTIONS;
export const MOVEMENT_ACTION_LIST = ["in", "out", "adj"] as const;

export const MOVEMENT_REASONS = {
  opening: "初始庫存",
  purchase: "進貨",
  production: "生產",
  sale: "銷售",
  gift: "贈送",
  waste: "報廢",
  correction: "盤點修正",
  other: "其他",
} as const;
export type MovementReason = keyof typeof MOVEMENT_REASONS;

export interface Purchase {
  supplier_id: number | null;
  total_cost: number | null;
  received_on: string;
  expires_on: string | null;
}

export interface NewMovement {
  item_id: number;
  item_type: "material" | "product";
  change_amount: number;
  action_type: MovementActionType;
  reason: MovementReason;
  note: string | null;
  purchase: Purchase | null;
}

export const MATERIAL_UNIT_LIST = [
  "g",
  "kg",
  "mL",
  "L",
  "個",
  "張",
  "捲",
] as const;
export const PRODUCT_UNIT_LIST = ["個", "盒", "組", "瓶"] as const;

const MEASURED_UNITS = ["g", "mL"];
/** Weighed or poured. Every other unit, also one the user added, is counted. */
export const isMeasured = (unit: string) => MEASURED_UNITS.includes(unit);

/** Measured units allow decimals; counted units are whole numbers. */
export const quantityStep = (unit: string) => (isMeasured(unit) ? "any" : "1");

export interface BackupStatus {
  last_backup: string | null;
  second_folder: string | null;
  warning: string | null;
}

/** When an ingredient is deducted. */
export const STAGES = {
  start: "開始製作時",
  finish: "完成包裝時",
} as const;
export type Stage = keyof typeof STAGES;

export interface Ingredient {
  material_id: number;
  stage: Stage;
  quantity: number;
}

export interface RecipeItem extends Ingredient {
  material_name: string;
  category: string;
  unit: string;
  current_stock: number;
  avg_unit_cost: number | null;
}

export interface Recipe {
  id: number;
  product_id: number;
  product_name: string;
  product_unit: string;
  name: string;
  version: number;
  yield_qty: number;
  cure_days: number;
  note: string | null;
  items: RecipeItem[];
}

export interface NewRecipe {
  product_id: number;
  name: string;
  yield_qty: number;
  cure_days: number;
  note: string | null;
  items: Ingredient[];
}

export const BATCH_STATUS = {
  planned: "計畫中",
  curing: "熟成中",
  finished: "已入庫",
  failed: "失敗",
  cancelled: "已取消",
} as const;

export interface BatchItem {
  material_id: number;
  material_name: string;
  unit: string;
  current_stock: number;
  stage: Stage;
  planned_qty: number;
  actual_qty: number | null;
}

export interface Batch {
  id: number;
  batch_no: string | null;
  recipe_name: string;
  recipe_version: number;
  product_name: string;
  product_unit: string;
  status: keyof typeof BATCH_STATUS;
  planned_qty: number;
  actual_qty: number | null;
  cure_days: number;
  started_on: string | null;
  ready_on: string | null;
  end_reason: string | null;
  note: string | null;
  /** Known material cost so far. */
  cost: number;
  is_cost_complete: boolean;
  items: BatchItem[];
}

export interface NewBatch {
  recipe_id: number;
  planned_qty: number;
  items: Ingredient[];
  note: string | null;
  started_on: string | null;
}

export interface NewCustomer {
  name: string;
  phone: string | null;
  email: string | null;
  note: string | null;
}

export interface Customer extends NewCustomer {
  id: number;
  archived_at: string | null;
  order_count: number;
  total: number;
  owed: number;
  last_order_on: string | null;
}

export const ORDER_STATUS = {
  open: "未交貨",
  delivered: "已交貨",
  cancelled: "已取消",
} as const;

export interface NewOrder {
  customer_id: number | null;
  order_date: string;
  channel: string | null;
  note: string | null;
  items: { product_id: number; quantity: number; unit_price: number }[];
}

export interface NewPayment {
  order_id: number;
  paid_on: string;
  amount: number;
  method: string | null;
  note: string | null;
}

export interface Order {
  id: number;
  customer_id: number | null;
  customer_name: string | null;
  status: keyof typeof ORDER_STATUS;
  order_date: string;
  delivered_on: string | null;
  channel: string | null;
  note: string | null;
  total: number;
  paid: number;
  /** Still to be paid. Negative when a cancelled order needs a refund. */
  balance: number;
  items: {
    id: number;
    product_id: number;
    product_name: string;
    quantity: number;
    unit_price: number;
  }[];
  payments: {
    id: number;
    paid_on: string;
    amount: number;
    method: string | null;
    note: string | null;
  }[];
}

export interface NewSupplier {
  name: string;
  contact: string | null;
  phone: string | null;
  email: string | null;
  note: string | null;
}

export interface Supplier extends NewSupplier {
  id: number;
  archived_at: string | null;
}

/** What is left of one purchase. */
export interface Lot {
  id: number;
  material_id: number;
  material_name: string;
  unit: string;
  display_unit: string | null;
  supplier_name: string | null;
  received_on: string;
  expires_on: string | null;
  qty_received: number;
  qty_remaining: number;
  total_cost: number | null;
}

export interface DeletedItem {
  item_type: "material" | "product";
  id: number;
  name: string;
  unit: string;
  display_unit: string | null;
  current_stock: number;
  deleted_at: string;
}

export interface ProductResult {
  name: string;
  unit: string;
  made: number;
  sold: number;
  revenue: number;
  unit_cost: number | null;
}

export interface Report {
  first_year: number;
  months: {
    month: number;
    finished: number;
    failed: number;
    made: number;
    sold: number;
    revenue: number;
    purchases: number;
  }[];
  products: ProductResult[];
  materials: {
    name: string;
    unit: string;
    display_unit: string | null;
    used: number;
    wasted: number;
    avg_unit_cost: number | null;
  }[];
}

export type UpdateMaterial = Pick<
  Material,
  "name" | "category" | "display_unit" | "low_stock_alert" | "note"
>;
export type NewMaterial = UpdateMaterial &
  Pick<Material, "unit" | "current_stock">;

export type UpdateProduct = Pick<
  Product,
  "name" | "category" | "low_stock_alert" | "price" | "note"
>;
export type NewProduct = UpdateProduct &
  Pick<Product, "unit" | "current_stock">;
