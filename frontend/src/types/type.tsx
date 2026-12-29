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
  action_type: "in" | "out" | "adj";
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

export type ViewMode = "list" | "add" | "edit" | "movement";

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

const MEASURED_UNITS = ["g", "kg", "mL", "L"];

/** Measured units allow decimals; counted units are whole numbers. */
export const quantityStep = (unit: string) =>
  MEASURED_UNITS.includes(unit) ? "any" : "1";

export interface BackupStatus {
  last_backup: string | null;
  second_folder: string | null;
  warning: string | null;
}
