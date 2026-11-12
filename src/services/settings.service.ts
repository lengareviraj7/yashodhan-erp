import { dbConnect } from "@/lib/db";
import { getShopSettings, type IShopSettings } from "@/models/ShopSettings";

export async function fetchShopSettings(): Promise<IShopSettings> {
  await dbConnect();
  return getShopSettings();
}

export const fetchCompanySettings = fetchShopSettings;
