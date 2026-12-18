module PublicBookings
  class Rules
    KEYS = %w[weekdays start_times duration_minutes max_guests lead_minutes advance_days closed_dates table_codes].freeze

    def self.load(raw = ENV["PUBLIC_BOOKING_RULES"])
      config = JSON.parse(raw.to_s)
      return unless config.is_a?(Hash) && config.keys.sort == KEYS.sort

      rules = new(config)
      rules if rules.valid?
    rescue JSON::ParserError
      nil
    end

    def self.parse_date(value)
      Date.iso8601(value) if value.is_a?(String) && /\A\d{4}-\d{2}-\d{2}\z/.match?(value)
    rescue Date::Error
      nil
    end

    def initialize(config)
      @config = config
    end

    def valid?
      array_of?("weekdays") { |day| day.is_a?(Integer) && (0..6).cover?(day) } &&
        array_of?("start_times") { |time| time.is_a?(String) && /\A(?:1[7-9]|20):[0-5]\d\z|\A21:00\z/.match?(time) } &&
        array_of?("closed_dates", allow_empty: true) { |date| self.class.parse_date(date) } &&
        array_of?("table_codes") { |code| code.is_a?(String) && RestaurantMaster::CODE_FORMAT.match?(code) && code.size <= 20 } &&
        integer_in?("duration_minutes", 15..420) &&
        integer_in?("max_guests", 1..30) &&
        integer_in?("lead_minutes", 0..10_080) &&
        integer_in?("advance_days", 1..365) &&
        @config["start_times"].all? { |value| minutes(value) + duration_minutes <= 1440 }
    end

    def max_guests = @config.fetch("max_guests")
    def duration_minutes = @config.fetch("duration_minutes")
    def table_codes = @config.fetch("table_codes")

    def date_range
      today = Time.zone.today
      today..(today + @config.fetch("advance_days"))
    end

    def slots(date)
      return [] unless date_range.cover?(date) && @config.fetch("weekdays").include?(date.wday)
      return [] if @config.fetch("closed_dates").include?(date.iso8601)

      cutoff = Time.current + @config.fetch("lead_minutes").minutes
      @config.fetch("start_times").sort.filter_map do |value|
        at = date.beginning_of_day + minutes(value).minutes
        at if at > cutoff
      end
    end

    private

    def minutes(value)
      hours, minutes = value.split(":").map(&:to_i)
      hours * 60 + minutes
    end

    def integer_in?(key, range)
      value = @config[key]
      value.is_a?(Integer) && range.cover?(value)
    end

    def array_of?(key, allow_empty: false, &predicate)
      values = @config[key]
      values.is_a?(Array) && (allow_empty || values.any?) && values.uniq == values && values.all?(&predicate)
    end
  end
end
