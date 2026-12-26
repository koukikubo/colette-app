module PublicBookings
  class Create
    class InvalidInput < StandardError; end
    class SlotUnavailable < StandardError; end
    class KeyConflict < StandardError; end
    class Closed < StandardError; end
    class AlreadyBooked < StandardError; end
    class Canceled < StandardError; end

    def initialize(rules:, key:, attributes:)
      @rules = rules
      @key = key
      @attributes = attributes
    end

    def call
      date, time, guest_count, name, phone = validated_input
      key_digest = Digest::SHA256.hexdigest(@key)
      # 推測可能な個人情報の単純ハッシュを残さず、再送キーで照合用ハッシュを作る。
      request_digest = OpenSSL::HMAC.hexdigest("SHA256", @key, [ date.iso8601, time, guest_count, name, phone ].to_json)

      Reservation.transaction do
        Reservations::WriteLock.acquire!
        previous = Reservation.find_by(public_booking_key_digest: key_digest)
        if previous
          raise KeyConflict unless ActiveSupport::SecurityUtils.secure_compare(previous.public_booking_request_digest, request_digest)
          # 店舗が取り消した予約を、再送への応答で成立済みと案内しない。
          raise Canceled if previous.canceled_at

          next receipt(previous)
        end
        raise Closed unless @rules
        raise SlotUnavailable if guest_count > @rules.max_guests

        starts_at = @rules.slots(date).find { |slot| slot.strftime("%H:%M") == time }
        raise SlotUnavailable unless starts_at
        # 再読込や別タブで再送キーが変わっても、同じ連絡先の重なる予約を二重に確保しない。
        raise AlreadyBooked if overlapping_booking?(phone, starts_at)
        tables = Availability.new(@rules, guest_count).tables_at(starts_at)
        raise SlotUnavailable unless tables

        # 既存の席割当バリデーションと予約保存を共有する。来店客はスタッフとして記録しない。
        reservation = Reservations::CreateService.call(current_staff: nil, attributes: {
          reservation_name: name, reservation_phone_number: phone,
          starts_at: starts_at, ends_at: starts_at + @rules.duration_minutes.minutes,
          guest_count: guest_count, restaurant_master_ids: tables.map(&:id),
          requested_restaurant_master_type_id: tables.first.restaurant_master_type_id,
          reservation_status_id: active_code_id("reservation_status", "confirmed"),
          reservation_route_id: active_code_id("reservation_route", "website"),
          public_booking_reference: SecureRandom.hex(8).upcase,
          public_booking_key_digest: key_digest,
          public_booking_request_digest: request_digest
        })
        receipt(reservation)
      end
    end

    private

    # 再送までにスタッフが変更した場合も、送信された内容ではなく現在の予約内容を案内する。
    def receipt(reservation)
      starts_at = reservation.starts_at.in_time_zone
      { reference: reservation.public_booking_reference, date: starts_at.to_date.iso8601,
        time: starts_at.strftime("%H:%M"), guest_count: reservation.guest_count }
    end

    def validated_input
      date = Rules.parse_date(@attributes[:date])
      time = @attributes[:time]
      guests = @attributes[:guest_count]
      name = @attributes[:name]
      phone = @attributes[:phone]
      raise InvalidInput unless @key.is_a?(String) && /\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/i.match?(@key)
      raise InvalidInput unless date && time.is_a?(String) && /\A[0-2]\d:[0-5]\d\z/.match?(time)
      raise InvalidInput unless guests.is_a?(Integer) && (1..30).cover?(guests)
      raise InvalidInput unless name.is_a?(String) && name.strip.length.between?(1, 50) && !/[\p{Cc}\p{Cf}]/.match?(name)
      raise InvalidInput unless phone.is_a?(String) && phone.length <= 20 && /\A\+?[0-9 -]+\z/.match?(phone)

      phone = phone.delete(" -")
      raise InvalidInput unless /\A\+?[0-9]{10,15}\z/.match?(phone)

      [ date, time, guests, name.strip, phone ]
    end

    # スタッフ入力の電話番号は区切り文字を含みうるため、数字だけで比較する。経路を問わず電話予約とも重複させない。
    def overlapping_booking?(phone, starts_at)
      ends_at = starts_at + @rules.duration_minutes.minutes
      Reservation.active.where(completed_at: nil)
        .where("starts_at < ? AND ends_at > ?", ends_at, starts_at)
        .where("regexp_replace(reservation_phone_number, '[^0-9]', '', 'g') = ?", phone.delete("+"))
        .exists?
    end

    def active_code_id(category, code)
      id = StandardListMaster.active.joins(:standard_master)
        .where(code: code, standard_masters: { system_key: category, active: true }).pick(:id)
      id || raise(Closed)
    end
  end
end
