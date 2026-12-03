import { proxyRequest } from "@/lib/api/proxy-request";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  return proxyRequest(request, `/api/v1/notices/${encodeURIComponent(id)}`);
}
export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  return proxyRequest(request, `/api/v1/notices/${encodeURIComponent(id)}`);
}
