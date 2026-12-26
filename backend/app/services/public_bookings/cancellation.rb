module PublicBookings
  # 予約番号と電話番号の両方を知るお客様だけに、Web予約の照会と取り消しを認める。
  class Cancellation
    class InvalidInput < StandardError; end
    class NotFound < StandardError; end
    class Refused < StandardError; end
    class Changed < StandardError; end

    # 入力の間違いにすぐ気づいた場合は、店舗の締切後でも来店前なら取り消せる。
    CORRECTION_PERIOD = 30.minutes

    def initialize(rules:, attributes:)
      @rules = rules
      @attributes = attributes
    end

    def lookup
      details(find_reservation)
    end

    def call
      reference = find_reservation.public_booking_reference
      Reservation.transaction do
        # スタッフの編集・取消と同じ順序で排他し、ロック後の状態で可否を判定する。
        Reservations::WriteLock.acquire!
        reservation = Reservation.lock.find_by!(public_booking_reference: reference)
        # 応答だけを失った再送には、記録を増やさず取消済みと返す。
        next details(reservation) if state_of(reservation) == "canceled"
        raise Refused unless state_of(reservation) == "cancelable"
        # 照会後にスタッフが変更した予約を、お客様が見ていない内容のまま取り消さない。
        raise Changed unless reservation.lock_version == @attributes[:lock_version]

        cancel!(reservation)
        details(reservation)
      end
    end

    private

    def find_reservation
      reference = @attributes[:reference]
      phone = @attributes[:phone]
      raise InvalidInput unless reference.is_a?(String) && phone.is_a?(String) && phone.length <= 20

      reference = reference.delete(" -").upcase
      digits = phone.gsub(/\D/, "")
      raise InvalidInput unless /\A[0-9A-F]{16}\z/.match?(reference) && digits.length.between?(10, 15)

      reservation = Reservation.find_by(public_booking_reference: reference)
      registered = reservation&.reservation_phone_number.to_s.gsub(/\D/, "")
      # 番号と電話番号のどちらが違うかは、応答から区別できないようにする。
      raise NotFound unless reservation && ActiveSupport::SecurityUtils.secure_compare(registered, digits)

      reservation
    end

    def state_of(reservation)
      return "canceled" if reservation.visit_result == "canceled"
      return "closed" unless reservation.visit_result == "pending" && cancelable_now?(reservation)

      "cancelable"
    end

    def cancelable_now?(reservation)
      return false unless @rules&.cancel_lead_minutes

      now = Time.current
      return false unless now < reservation.starts_at

      now <= reservation.starts_at - @rules.cancel_lead_minutes.minutes ||
        now <= reservation.created_at + CORRECTION_PERIOD
    end

    def cancel!(reservation)
      before = snapshot(reservation)
      reservation.update!(canceled_at: Time.current, cancellation_kind: "regular")
      ReservationResultChange.create!(
        reservation: reservation, staff: nil, operation: ReservationResultChange::WEB_CANCEL,
        key_digest: SecureRandom.hex(32), request_digest: SecureRandom.hex(32),
        before_state: before, after_state: snapshot(reservation)
      )
    end

    def snapshot(reservation)
      reservation.attributes.slice(*Reservations::ResultChanger::SNAPSHOT_FIELDS)
        .merge("restaurant_master_ids" => reservation.restaurant_master_ids.sort)
    end

    def details(reservation)
      starts_at = reservation.starts_at.in_time_zone
      { date: starts_at.to_date.iso8601, time: starts_at.strftime("%H:%M"),
        guest_count: reservation.guest_count, state: state_of(reservation),
        lock_version: reservation.lock_version }
    end
  end
end
