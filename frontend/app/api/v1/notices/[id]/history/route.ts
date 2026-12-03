import { proxyRequest } from "@/lib/api/proxy-request";
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyRequest(
    request,
    `/api/v1/notices/${encodeURIComponent(id)}/history${new URL(request.url).search}`,
  );
}
