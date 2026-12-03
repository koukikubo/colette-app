"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import { NoticeForm } from "./NoticeForm";
export function NewNoticePage() {
  const router = useRouter(),
    params = useSearchParams();
  const date = params.get("date") ?? "";
  return (
    <section className="colette-page">
      <PermissionGate
        resource="notices"
        fallback={<p>お知らせを登録する権限がありません。</p>}
      >
        <NoticeForm
          eventDate={/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ""}
          onSaved={(notice) => router.replace(`/notices/${notice.id}?saved=1`)}
          onCancel={() => router.push("/notices")}
        />
      </PermissionGate>
    </section>
  );
}
