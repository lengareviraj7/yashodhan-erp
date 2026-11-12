export interface InventoryModuleStatus {
  module: "finished-inventory";
  ready: boolean;
}

export const INVENTORY_MODULE_STATUS: InventoryModuleStatus = {
  module: "finished-inventory",
  ready: false,
};
