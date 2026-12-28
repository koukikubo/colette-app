const DATE_LABEL = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "long",
  day: "numeric",
  weekday: "short",
});

export function bookingSummary(date: string, time: string, people: number) {
  return `${DATE_LABEL.format(new Date(date + "T12:00:00+09:00"))} ・ ${time || "時間未選択"} ・ ${people}名`;
}
