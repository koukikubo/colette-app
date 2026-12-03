import { notFound } from "next/navigation";
import { NoticeDetailPage } from "@/features/notices/components/NoticeDetailPage";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  return <NoticeDetailPage id={Number(id)} />;
}
