import type { Pagination } from "@/lib/api/pagination";

export type StandardListCode = {
  // T/C等の読み取り専用の業務コード。追加の希望条件などでは未設定。
  code?: string | null;
  id: number;
  lock_version?: number;
  display_code: string;
  label: string;
  description: string | null;
  position: number;
  active: boolean;
  display_color: string | null;
  default_display_color?: string;
};

export type StandardCodeUsagePlace = {
  id: number;
  key: string;
  name: string;
  description: string | null;
};

export type StandardCode = {
  id: number;
  lock_version?: number;
  // 利用者が追加した分類には、固定の業務キーを割り当てない。
  system_key: string | null;
  usage_place_id?: number | null;
  usage_place?: StandardCodeUsagePlace | null;
  input_type?: "single" | "multiple";
  input_group?: string | null;
  customer_detail_mode?: "none" | "single" | "multiple";
  customer_detail_group?: string | null;
  display_code: string;
  name: string;
  description: string | null;
  position: number;
  active: boolean;
  items?: StandardListCode[];
};

export type StandardCodeFormValues = {
  usage_place_id: number | null;
  input_type: "single" | "multiple";
  input_group: string | null;
  name: string;
  description: string | null;
  active: boolean;
};

export type StandardListCodeFormValues = {
  label: string;
  description: string | null;
  active: boolean;
};

export type StandardListCodeUpdateValues =
  Partial<StandardListCodeFormValues> & {
    lock_version: number;
    display_color?: string | null;
  };

export type CodeActiveFilter = "active" | "inactive" | "all";

// 管理画面の一覧の検索条件。
export type CodeListConditions = {
  query: string;
  active: CodeActiveFilter;
  page: number;
  perPage: number;
};

// 顧客管理の一覧と同じ表示件数。
export const CODE_PAGE_SIZES: readonly number[] = [20, 50, 100];

export const DEFAULT_CODE_CONDITIONS: CodeListConditions = {
  query: "",
  active: "active",
  page: 1,
  perPage: 20,
};

export type CodePage<T> = {
  rows: T[];
  pagination: Pagination;
};
