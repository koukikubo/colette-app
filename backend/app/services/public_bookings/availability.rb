module PublicBookings
  class Availability
    def initialize(rules, guest_count)
      @rules = rules
      @guest_count = guest_count
    end

    def table_at(starts_at)
      ends_at = starts_at + @rules.duration_minutes.minutes
      # 未割当の電話予約がある枠は、実席が確定するまでWebに出さない。
      unassigned = Reservation.active.where(completed_at: nil)
        .where("starts_at < ? AND ends_at > ?", ends_at, starts_at)
        .where.missing(:reservation_tables)
      return if unassigned.exists?

      unavailable = Reservations::UnavailableRestaurantMasterIdsQuery.call(starts_at: starts_at, ends_at: ends_at)
      RestaurantMaster.active
        .joins(restaurant_master_type: :standard_master)
        .where(standard_list_masters: { active: true }, standard_masters: { active: true })
        .where(code: @rules.table_codes, capacity: @guest_count..)
        .where.not(id: unavailable)
        .order(:capacity, :position, :id)
        .first
    end
  end
end
