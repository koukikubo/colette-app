require "ipaddr"

class Api::V1::PublicBookingsController < ActionController::API
  wrap_parameters false
  before_action { response.set_header("Cache-Control", "no-store") }
  before_action :require_booking_proxy
  before_action :limit_public_requests

  rescue_from ActionController::BadRequest, ActionController::ParameterMissing, PublicBookings::Create::InvalidInput do
    error(:bad_request, "invalid_input", "日付・人数・お名前・電話番号を確認してください。")
  end

  rescue_from PublicBookings::Create::SlotUnavailable do
    error(:conflict, "slot_unavailable", "この時間は受付できなくなりました。空き枠を選び直してください。")
  end

  rescue_from PublicBookings::Create::KeyConflict do
    error(:conflict, "key_conflict", "送信済みの予約内容と一致しません。店舗にお問い合わせください。")
  end

  rescue_from PublicBookings::Create::AlreadyBooked do
    error(:conflict, "already_booked", "同じお電話番号で、この時間帯のご予約を承っています。変更・追加は店舗にお問い合わせください。")
  end

  rescue_from PublicBookings::Create::Canceled do
    error(:conflict, "booking_canceled", "このご予約は取り消されています。詳しくは店舗にお問い合わせください。")
  end

  rescue_from PublicBookings::Create::Closed do
    error(:service_unavailable, "booking_closed", "現在Web予約を受け付けていません。")
  end

  rescue_from PublicBookings::Cancellation::InvalidInput, PublicBookings::Cancellation::NotFound do
    error(:not_found, "booking_not_found", "ご予約が見つかりません。予約番号と電話番号を確認してください。")
  end

  rescue_from PublicBookings::Cancellation::Refused do
    error(:conflict, "cancel_refused", "このご予約はWebでは取り消せません。店舗にお問い合わせください。")
  end

  rescue_from PublicBookings::Cancellation::Changed do
    error(:conflict, "booking_changed", "ご予約の内容が変更されています。もう一度確認してください。")
  end

  rescue_from ActiveRecord::RecordInvalid, ActiveRecord::RecordNotFound do
    error(:conflict, "slot_unavailable", "この時間は受付できなくなりました。空き枠を選び直してください。")
  end

  def show
    rules = PublicBookings::Rules.load || raise(PublicBookings::Create::Closed)
    range = rules.date_range
    data = { first_date: range.begin.iso8601, last_date: range.end.iso8601, max_guests: rules.max_guests, times: [],
      cancelable: !rules.cancel_lead_minutes.nil? }
    if params.key?(:date) || params.key?(:guest_count)
      date = PublicBookings::Rules.parse_date(params[:date])
      count = params[:guest_count]
      unless date && count.is_a?(String) && /\A[1-9]\d?\z/.match?(count) && count.to_i <= rules.max_guests
        raise PublicBookings::Create::InvalidInput
      end
      availability = PublicBookings::Availability.new(rules, count.to_i)
      data[:times] = rules.slots(date).select { |time| availability.tables_at(time) }.map { |time| time.strftime("%H:%M") }
    end
    render json: { status: "success", data: data }
  end

  def create
    require_json_body

    reference = PublicBookings::Create.new(
      rules: PublicBookings::Rules.load, key: request.headers["Idempotency-Key"],
      attributes: params.expect(booking: %i[date time guest_count name phone])
    ).call
    render json: { status: "success", data: { reference: reference } }, status: :created
  end

  # 電話番号をURLやログに残さないため、照会もPOSTの本文で受け取る。
  def lookup
    render json: { status: "success", data: cancellation.lookup }
  end

  def cancel
    render json: { status: "success", data: cancellation.call }
  end

  private

  def require_json_body
    return if request.media_type == "application/json" && request.query_parameters.empty?

    raise PublicBookings::Create::InvalidInput
  end

  def cancellation
    require_json_body
    PublicBookings::Cancellation.new(
      rules: PublicBookings::Rules.load, attributes: params.expect(cancellation: %i[reference phone lock_version])
    )
  end

  def require_booking_proxy
    secret = ENV["PUBLIC_BOOKING_PROXY_SECRET"].to_s
    supplied = request.headers["X-Booking-Proxy-Secret"].to_s
    return if secret.bytesize >= 32 && ActiveSupport::SecurityUtils.secure_compare(secret, supplied)

    error(:not_found, "unavailable", "ページが見つかりません。")
  end

  def limit_public_requests
    # アドレスは入口が上書きし、認証済みのNextプロキシだけが渡す。
    address = request.headers["X-Booking-Client-IP"].to_s
    IPAddr.new(address)
    write = action_name != "show"
    if LoginThrottle.allowed?("public_booking:#{action_name}:#{address}", limit: write ? 5 : 60) &&
        LoginThrottle.allowed?("public_booking:#{action_name}:global", limit: write ? 60 : 300)
      return
    end

    response.set_header("Retry-After", "60")
    error(:too_many_requests, "rate_limited", "しばらく待ってから再試行してください。")
  rescue IPAddr::InvalidAddressError
    error(:bad_request, "invalid_input", "リクエストを確認できませんでした。")
  end

  def error(status, code, message)
    render json: { status: "error", code: code, message: message, errors: [] }, status: status
  end
end
