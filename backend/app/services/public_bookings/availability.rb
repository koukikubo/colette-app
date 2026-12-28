module PublicBookings
  class Availability
    def initialize(rules, guest_count)
      @rules = rules
      @guest_count = guest_count
    end

    # 予約に割り当てる実席を返す。1卓で収まる席を優先し、収まらない人数だけ登録済みの組み合わせを使う。
    def tables_at(starts_at)
      ends_at = starts_at + @rules.duration_minutes.minutes
      # 未割当の電話予約がある枠は、実席が確定するまでWebに出さない。
      unassigned = Reservation.active.where(completed_at: nil)
        .where("starts_at < ? AND ends_at > ?", ends_at, starts_at)
        .where.missing(:reservation_tables)
      return if unassigned.exists?

      unavailable = Reservations::UnavailableRestaurantMasterIdsQuery.call(starts_at: starts_at, ends_at: ends_at)
      free_tables = RestaurantMaster.active
        .joins(restaurant_master_type: :standard_master)
        .where(standard_list_masters: { active: true }, standard_masters: { active: true })
        .where(code: @rules.table_codes)
        .where.not(id: unavailable)
        .to_a

      single = free_tables.select { |table| table.capacity >= @guest_count }.min_by { |table| [ table.capacity, table.position, table.id ] }
      return [ single ] if single

      combination_from(free_tables.index_by(&:code))
    end

    private

    def combination_from(free_tables_by_code)
      candidates = @rules.table_combinations.filter_map do |combination|
        tables = combination[:codes].map { |code| free_tables_by_code[code] }
        next unless tables.all?
        next unless combination[:max_guests] >= @guest_count && tables.sum(&:capacity) >= @guest_count
        # 席種が異なる卓は希望席種を一つに決められないため組み合わせない。
        next unless tables.map(&:restaurant_master_type_id).uniq.one?

        [ [ combination[:max_guests], tables.sum(&:capacity), tables.map(&:position).sort ], tables ]
      end
      candidates.min_by(&:first)&.last&.sort_by { |table| [ table.position, table.id ] }
    end
  end
end
