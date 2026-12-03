import { proxyRequest } from "@/lib/api/proxy-request";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyRequest(
    request,
    `/api/v1/notices/${encodeURIComponent(id)}/restore`,
  );
}
