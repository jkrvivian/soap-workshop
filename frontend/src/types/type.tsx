/** Decided by the backend, so every screen agrees. */
export type StockStatus = "out" | "low" | "ok";

export interface Material {
  id: number;
  name: string;
  category: string;
  unit: string;
  current_stock: number;
  low_stock_alert: number | null;
  stock_status: StockStatus;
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
  note: string | null;
  created_at: string;
}

export interface Movement {
  id: number;
  item_id: number;
  item_name: string;
  item_type: "material" | "product";
  item_unit: string;
  change_amount: number;
  action_type: MovementActionType;
  reason: MovementReason | null;
  batch_no: string | null;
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

export interface NewMovement {
  item_id: number;
  item_type: "material" | "product";
  change_amount: number;
  action_type: MovementActionType;
  reason: MovementReason;
  note: string | null;
}

export type ViewMode = "list" | "add" | "edit" | "movement";

export const MATERIAL_UNIT_LIST = ["g", "mL", "個", "張", "捲"] as const;
export const PRODUCT_UNIT_LIST = ["個", "盒", "組", "瓶"] as const;

const MEASURED_UNITS = ["g", "mL"];

/** Measured units allow decimals; counted units are whole numbers. */
export const quantityStep = (unit: string) =>
  MEASURED_UNITS.includes(unit) ? "any" : "1";

export interface BackupStatus {
  last_backup: string | null;
  second_folder: string | null;
  warning: string | null;
}

/** When an ingredient is deducted. */
export const STAGES = { start: "製作時", finish: "包裝時" } as const;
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
  items: BatchItem[];
}

export interface NewBatch {
  recipe_id: number;
  planned_qty: number;
  items: Ingredient[];
  note: string | null;
  started_on: string | null;
}
