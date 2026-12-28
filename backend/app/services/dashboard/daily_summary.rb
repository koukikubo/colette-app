module Dashboard
  # 本日のカードだけを一度の集計で読む。予約本文や関連マスタを実体化しない。
  class DailySummary
    def self.call(now: Time.current)
      quoted_now = Reservation.connection.quote(now)
      active = "reservations.canceled_at IS NULL"
      pending = "#{active} AND reservations.completed_at IS NULL"
      metrics = {
        reservation_count: "COUNT(*) FILTER (WHERE #{active})",
        expected_guest_count: "COALESCE(SUM(guest_count) FILTER (WHERE #{pending}), 0)",
        completed_count: "COUNT(*) FILTER (WHERE #{active} AND completed_at <= #{quoted_now} AND starts_at <= #{quoted_now})",
        canceled_count: "COUNT(*) FILTER (WHERE canceled_at IS NOT NULL)",
        unassigned_count: "COUNT(*) FILTER (WHERE #{pending} AND NOT EXISTS (SELECT 1 FROM reservation_tables WHERE reservation_tables.reservation_id = reservations.id))",
        unconfirmed_count: "COUNT(*) FILTER (WHERE #{pending} AND details_confirmed_at IS NULL)"
      }
      values = Reservation.on_date(now.in_time_zone.to_date).pick(*metrics.values.map { |sql| Arel.sql(sql) })
      metrics.keys.zip(values.map(&:to_i)).to_h
    end
  end
end
