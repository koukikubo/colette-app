import type { Metadata } from "next";
import { BookingForm } from "@/features/public-booking/BookingForm";

export const metadata: Metadata = {
  title: "おおさか料理 淺井｜Web予約",
  description: "おおさか料理 淺井のWeb予約ページです。",
};

export default function Page() {
  return <BookingForm />;
}
