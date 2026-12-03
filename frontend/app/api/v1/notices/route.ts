import { proxyRequest } from "@/lib/api/proxy-request";
export function GET(request: Request) {
  return proxyRequest(request, `/api/v1/notices${new URL(request.url).search}`);
}
export function POST(request: Request) {
  return proxyRequest(request, "/api/v1/notices");
}
