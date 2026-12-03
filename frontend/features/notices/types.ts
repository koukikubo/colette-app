import type { ApiSuccessResponse } from "@/lib/api/api-client";
export type NoticeItem = {
  id: number;
  title: string;
  preview: string;
  event_on: string | null;
  remind_at: string | null;
  canceled_at: string | null;
  created_at: string;
  updated_at: string;
  author_name: string;
  updated_by_name: string;
  lock_version: number;
  unread: boolean;
  notification_reason: "new" | "updated" | "reminder" | null;
};
export type NoticeDetail = NoticeItem & {
  body: string;
  read_token: string | null;
};
export type NoticeInput = {
  title: string;
  body: string;
  event_on: string | null;
  remind_at: string | null;
  lock_version?: number;
};
export type NoticePage = {
  notices: NoticeItem[];
  pagination: {
    current_page: number;
    per_page: number;
    total_pages: number;
    total_count: number;
  };
};
export type NoticeSummary = { unread_count: number; notices: NoticeItem[] };
export type NoticeResponse = ApiSuccessResponse<{ notice: NoticeDetail }>;
export type NoticeHistory = {
  changes: {
    id: number;
    operation: string;
    staff_name: string;
    created_at: string;
    before_state: Record<string, unknown>;
    after_state: Record<string, unknown>;
  }[];
  pagination: NoticePage["pagination"];
};
