export type InventoryItemStatus = "AVAILABLE" | "RESERVED" | "DELIVERED" | "DISABLED";

export type ProductInventoryItem = {
  id: string;
  shop_product_id: string;
  status: InventoryItemStatus;
  display_hint: string | null;
  reserved_order_id: string | null;
  reserved_at: string | null;
  delivered_order_id: string | null;
  delivered_at: string | null;
  reserved_replacement_id: string | null;
  delivered_replacement_id: string | null;
  linked_order_id: string | null;
  linked_order_code: string | null;
  linked_order_status: string | null;
  fulfillment_record_id: string | null;
  support_case_code: string | null;
  replacement_sequence: number | null;
  is_replaced: boolean;
  created_at: string;
  updated_at: string;
};

export type ProductInventoryItemDetail = ProductInventoryItem & {
  product_name: string;
};

export type ProductInventoryReveal = {
  account: string;
  password: string;
  twoFactor: string;
};

export type ProductInventoryStats = {
  available: number;
  reserved: number;
  delivered: number;
  disabled: number;
  total: number;
};

export type InventoryImportError = {
  line: number;
  message: string;
};

export type InventoryImportResult = {
  imported: number;
  errors: InventoryImportError[];
};
