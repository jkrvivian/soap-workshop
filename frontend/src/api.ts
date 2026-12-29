import { invoke } from "@tauri-apps/api/core";
import {
  Batch,
  Ingredient,
  Material,
  NewBatch,
  NewMovement,
  NewRecipe,
  Product,
  Recipe,
} from "./types/type";

/** Backend commands, with their names and types in one place. */
export const api = {
  listMaterials: () => invoke<Material[]>("list_materials"),
  listProducts: () => invoke<Product[]>("list_products"),
  addMovement: (req: NewMovement) => invoke("add_inventory", { req }),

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
};
