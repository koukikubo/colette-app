export type BookingAvailability = {
  first_date: string;
  last_date: string;
  max_guests: number;
  times: string[];
  // Webでの取り消しを店舗が受け付けているか。
  cancelable: boolean;
};

export type BookingReceipt = {
  reference: string;
};

export type BookingLookup = {
  date: string;
  time: string;
  guest_count: number;
  state: "cancelable" | "canceled" | "closed";
};
