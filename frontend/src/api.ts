import { invoke } from "@tauri-apps/api/core";
import {
  BackupStatus,
  Batch,
  Customer,
  Ingredient,
  DeletedItem,
  Lot,
  Material,
  Movement,
  NewBatch,
  NewCustomer,
  NewMaterial,
  NewMovement,
  NewOrder,
  NewPayment,
  NewProduct,
  NewRecipe,
  NewSupplier,
  Order,
  Product,
  Recipe,
  Report,
  Supplier,
  UpdateMaterial,
  UpdateProduct,
} from "./types/type";

/** Backend commands, with their names and types in one place. */
export const api = {
  listMaterials: () => invoke<Material[]>("list_materials"),
  addMaterial: (req: NewMaterial) =>
    invoke<number>("add_material", { material: req }),
  updateMaterial: (id: number, req: UpdateMaterial) =>
    invoke<null>("update_material", { id, req }),
  removeMaterial: (id: number) =>
    invoke("remove_material", { material: { id } }),

  listProducts: () => invoke<Product[]>("list_products"),
  addProduct: (req: NewProduct) =>
    invoke<number>("add_product", { product: req }),
  updateProduct: (id: number, req: UpdateProduct) =>
    invoke<null>("update_product", { id, req }),
  removeProduct: (id: number) => invoke("remove_product", { product: { id } }),

  listMovements: () => invoke<Movement[]>("list_movements"),
  listRecentMovements: () => invoke<Movement[]>("list_recent_movements"),
  listPurchases: () => invoke<Movement[]>("list_purchases"),
  addMovement: (req: NewMovement) => invoke("add_inventory", { req }),
  undoMovement: (id: number) => invoke("undo_movement", { id }),

  listDeletedItems: () => invoke<DeletedItem[]>("list_deleted_items"),
  restoreItem: (itemType: string, id: number) =>
    invoke("restore_item", { itemType, id }),

  listLots: () => invoke<Lot[]>("list_lots"),
  discardLot: (id: number) => invoke("discard_lot", { id }),

  listSuppliers: () => invoke<Supplier[]>("list_suppliers"),
  saveSupplier: (id: number | null, req: NewSupplier) =>
    invoke<number>("save_supplier", { id, req }),
  yearlyReport: (year: number) => invoke<Report>("yearly_report", { year }),

  setSupplierArchived: (id: number, archived: boolean) =>
    invoke("set_supplier_archived", { id, archived }),

  listRecipes: () => invoke<Recipe[]>("list_recipes"),
  saveRecipe: (id: number | null, req: NewRecipe) =>
    invoke<number>("save_recipe", { id, req }),
  archiveRecipe: (id: number) => invoke("archive_recipe", { id }),

  listBatches: () => invoke<Batch[]>("list_batches"),
  createBatch: (req: NewBatch) => invoke<number>("create_batch", { req }),
  startBatch: (id: number, startedOn: string, items: Ingredient[]) =>
    invoke("start_batch", { id, startedOn, items }),
  finishBatch: (id: number, actualQty: number, items: Ingredient[]) =>
    invoke("finish_batch", { id, actualQty, items }),
  failBatch: (id: number, reason: string) =>
    invoke("fail_batch", { id, reason }),
  cancelBatch: (id: number) => invoke("cancel_batch", { id }),

  listCustomers: () => invoke<Customer[]>("list_customers"),
  saveCustomer: (id: number | null, req: NewCustomer) =>
    invoke<number>("save_customer", { id, req }),
  setCustomerArchived: (id: number, archived: boolean) =>
    invoke("set_customer_archived", { id, archived }),

  listOrders: () => invoke<Order[]>("list_orders"),
  /** With `deliveredOn` the order is delivered in the same step. */
  saveOrder: (id: number | null, req: NewOrder, deliveredOn: string | null) =>
    invoke<number>("save_order", { id, req, deliveredOn }),
  deliverOrder: (id: number, deliveredOn: string) =>
    invoke("deliver_order", { id, deliveredOn }),
  cancelOrder: (id: number) => invoke("cancel_order", { id }),
  addPayment: (req: NewPayment) => invoke("add_payment", { req }),
  voidPayment: (id: number) => invoke("void_payment", { id }),

  /** Developer mode: replaces all data and restarts the app. */
  resetDatabase: (withTestData: boolean) =>
    invoke("reset_database", { withTestData }),

  /** A PNG data URL, or `null` for the default picture. */
  getLogo: () => invoke<string | null>("get_logo"),
  setLogo: (logo: string | null) => invoke<null>("set_logo", { logo }),

  getBackupStatus: () => invoke<BackupStatus>("get_backup_status"),
  exportDatabase: () => invoke("export_database"),
  exportDatabaseExcel: () => invoke("export_database_excel"),
  importDatabase: () => invoke("import_database"),
  chooseBackupFolder: () => invoke("choose_backup_folder"),
  clearBackupFolder: () => invoke("clear_backup_folder"),
  openBackupFolder: () => invoke("open_backup_folder"),
  openLogFolder: () => invoke("open_log_folder"),
};
