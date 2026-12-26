import { postCancellation } from "@/features/public-booking/server";

export function POST(request: Request) {
  return postCancellation(request, "/lookup");
}
