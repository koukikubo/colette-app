export type BookingAvailability = {
  first_date: string;
  last_date: string;
  max_guests: number;
  times: string[];
};

export type BookingReceipt = {
  reference: string;
};
