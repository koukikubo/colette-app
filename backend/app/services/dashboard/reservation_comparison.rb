module Dashboard
  # 予約の来店予定日で集計する。取消操作日・退店日時・RF実績とは独立した表示用集計。
  class ReservationComparison
    def self.call(month:)
      new(month.beginning_of_month).call
    end

    def initialize(month)
      @month = month
      @previous_month = month.prev_year
    end

    def call
      current = counts(@month)
      previous = counts(@previous_month)
      { month: @month.strftime("%Y-%m"), previous_month: @previous_month.strftime("%Y-%m"),
        days: (@month..@month.end_of_month).map { |date|
          prior = Date.new(date.year - 1, date.month, date.day) if Date.valid_date?(date.year - 1, date.month, date.day)
          reservations = current.fetch([ date, false ], 0)
          prior_reservations = prior ? previous.fetch([ prior, false ], 0) : nil
          difference = prior ? reservations - prior_reservations : nil
          { date: date.iso8601, previous_date: prior&.iso8601,
            reservations: reservations, cancellations: current.fetch([ date, true ], 0),
            previous_reservations: prior_reservations, previous_cancellations: prior ? previous.fetch([ prior, true ], 0) : nil,
            difference: difference,
            percent: prior_reservations&.positive? ? (difference.fdiv(prior_reservations) * 100).round(1) : nil }
        } }
    end

    private

    # 予約件数に比例する問い合わせを避け、各年を一括集計する。境界と日付化はJSTに統一。
    def counts(month)
      Reservation.where(starts_at: month.in_time_zone("Asia/Tokyo")...month.next_month.in_time_zone("Asia/Tokyo"))
        .group(Arel.sql("DATE(starts_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Tokyo')"), Arel.sql("canceled_at IS NOT NULL")).count
    end
  end
end
