require "rails_helper"

RSpec.describe Dashboard::ReservationComparison do
  let(:seat_type) { create(:standard_list_master, standard_master: create(:standard_master, system_key: "restaurant_master_type")) }
  let(:status) { create(:standard_list_master, standard_master: create(:standard_master, system_key: "reservation_status")) }
  def reservation(day, canceled: false, kind: "regular")
    start = Time.zone.parse("#{day} 18:00")
    create(:reservation, requested_restaurant_master_type: seat_type, reservation_status: status, starts_at: start, ends_at: start + 2.hours,
      canceled_at: canceled ? Time.zone.parse("2026-12-01 12:00") : nil,
      cancellation_kind: canceled ? kind : nil)
  end

  it "予約対象日で通常・無断キャンセルを分け、未来予約と顧客未指定の予約も数える" do
    reservation("2026-11-15")
    reservation("2026-11-15", canceled: true)
    reservation("2026-11-15", canceled: true, kind: "no_show")
    reservation("2025-11-15")
    reservation("2025-11-15")
    reservation("2025-11-15", canceled: true)
    result = described_class.call(month: Date.new(2026, 11, 1))
    expect(result[:days].size).to eq(30)
    expect(result[:days][14]).to include(date: "2026-11-15", previous_date: "2025-11-15",
      reservations: 1, cancellations: 2, previous_reservations: 2, previous_cancellations: 1,
      difference: -1, percent: -50.0)
  end

  it "前年0件の比率を捏造せず、当年だけの予約は差分のみ返す" do
    reservation("2026-11-02")
    result = described_class.call(month: Date.new(2026, 11, 1))[:days]
    expect(result[0]).to include(reservations: 0, cancellations: 0, previous_reservations: 0, difference: 0, percent: nil)
    expect(result[1]).to include(reservations: 1, previous_reservations: 0, difference: 1, percent: nil)
  end

  it "前年同日がない2月29日は0件と区別する" do
    reservation("2024-02-29")
    day = described_class.call(month: Date.new(2024, 2, 1))[:days].last
    expect(day).to include(date: "2024-02-29", previous_date: nil, previous_reservations: nil,
      previous_cancellations: nil, difference: nil, percent: nil)
    expect(described_class.call(month: Date.new(2025, 2, 1))[:days].size).to eq(28)
  end

  it "JSTの月初・月末を正しく区切り、UTCの日付で集計しない" do
    # 将来の営業時間変更にも対応する日付境界の合成データ。
    [ "2026-10-31 23:59:59", "2026-11-01 00:00:00", "2026-11-30 23:59:59", "2026-12-01 00:00:00" ].each do |time|
      record = reservation("2026-11-01")
      record.update_columns(starts_at: Time.zone.parse(time), ends_at: Time.zone.parse(time) + 1.hour)
    end
    days = described_class.call(month: Date.new(2026, 11, 1))[:days]
    expect(days.first[:reservations]).to eq(1)
    expect(days.last[:reservations]).to eq(1)
    expect(days.sum { |day| day[:reservations] }).to eq(2)
  end
end
