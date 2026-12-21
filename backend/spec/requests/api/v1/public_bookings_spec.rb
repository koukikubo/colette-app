require "rails_helper"

RSpec.describe "公式HP予約", type: :request do
  include_context "authenticated request"
  let(:start_date) { Time.zone.today.next_day }
  let(:proxy_secret) { "synthetic-spec-proxy-secret-32-characters" }
  let(:proxy_headers) { { "X-Booking-Client-IP" => "192.0.2.1", "X-Booking-Proxy-Secret" => proxy_secret } }
  let(:key) { SecureRandom.uuid }
  let(:headers) { proxy_headers.merge("Idempotency-Key" => key) }
  let(:booking) { { date: start_date.iso8601, time: "18:00", guest_count: 2, name: "公開予約テスト", phone: "090-0000-0000" } }
  let(:route) { "/api/v1/public_booking" }
  let(:type) { create(:standard_list_master, standard_master: create(:standard_master, system_key: "restaurant_master_type")) }
  let(:table) { create(:restaurant_master, restaurant_master_type: type, capacity: 4) }
  let(:rules) do
    { weekdays: [ start_date.wday ], start_times: %w[18:00 20:00], duration_minutes: 90, max_guests: 4,
      lead_minutes: 30, advance_days: 30, closed_dates: [], table_codes: [ table.code ] }.to_json
  end

  before do
    create(:standard_list_master, standard_master: create(:standard_master, system_key: "reservation_status"), code: "confirmed")
    create(:standard_list_master, standard_master: create(:standard_master, system_key: "reservation_route"), code: "website", label: "公式HP")
    allow(ENV).to receive(:[]).and_call_original
    allow(ENV).to receive(:[]).with("PUBLIC_BOOKING_PROXY_SECRET").and_return(proxy_secret)
    allow(ENV).to receive(:[]).with("PUBLIC_BOOKING_RULES").and_return(rules)
  end

  def book(details = booking)
    post route, params: { booking: details }, headers: headers, as: :json
  end

  it "公開された枠と受付番号だけを返し、同じ席の再照会と再送を正しく処理する" do
    get route, params: { date: start_date.iso8601, guest_count: "2" }, headers: proxy_headers
    expect(response).to have_http_status(:ok), response.body
    expect(response.parsed_body.fetch("data")).to eq(
      "first_date" => Time.zone.today.iso8601, "last_date" => (Time.zone.today + 30).iso8601,
      "max_guests" => 4, "times" => %w[18:00 20:00]
    )
    expect { book }.to change(Reservation, :count).by(1)
    expect(response).to have_http_status(:created), response.body
    receipt = response.parsed_body.fetch("data")
    expect(receipt.keys).to eq([ "reference" ])
    expect(receipt.fetch("reference")).to match(/\A[0-9A-F]{16}\z/)
    expect(response.headers["Cache-Control"]).to eq("no-store")
    expect(response.headers["Set-Cookie"]).to be_nil
    reservation = Reservation.find_by!(public_booking_reference: receipt.fetch("reference"))
    expect(reservation.reservation_route.label).to eq("公式HP")
    expect(reservation.reservation_status.code).to eq("confirmed")
    expect(reservation.restaurant_masters).to eq([ table ])
    expect(reservation.created_by_staff).to be_nil
    expect(reservation.updated_by_staff).to be_nil
    expect(reservation.reservation_phone_number).to eq("09000000000")

    expect { book }.not_to change(Reservation, :count)
    expect(response.parsed_body.fetch("data")).to eq(receipt)
    book(booking.merge(name: "異なるお名前"))
    expect(response).to have_http_status(:conflict)
    expect(response.parsed_body["code"]).to eq("key_conflict")

    get route, params: { date: start_date.iso8601, guest_count: "2" }, headers: proxy_headers
    expect(response.parsed_body.dig("data", "times")).to eq([ "20:00" ])
    post route, params: { booking: booking.merge(phone: "090-1111-2222") },
      headers: headers.merge("Idempotency-Key" => SecureRandom.uuid), as: :json
    expect(response).to have_http_status(:conflict)
    expect(response.parsed_body["code"]).to eq("slot_unavailable")

    login!
    get "/api/v1/reservations/#{reservation.id}"
    expect(response).to have_http_status(:ok), response.body
    staff_detail = response.parsed_body.dig("data", "reservation")
    expect(staff_detail["public_booking_reference"]).to eq(receipt["reference"])
    expect(staff_detail.keys).not_to include("public_booking_key_digest", "public_booking_request_digest")
  end

  context "再読込や別タブで再送キーが変わった場合" do
    let!(:second_table) { create(:restaurant_master, restaurant_master_type: type, capacity: 4) }
    let(:rules) do
      { weekdays: [ start_date.wday ], start_times: %w[18:00 20:00], duration_minutes: 90, max_guests: 4,
        lead_minutes: 30, advance_days: 30, closed_dates: [], table_codes: [ table.code, second_table.code ] }.to_json
    end

    def book_with_new_key(details = booking)
      post route, params: { booking: details }, headers: headers.merge("Idempotency-Key" => SecureRandom.uuid), as: :json
    end

    it "空席が残っていても同じ電話番号の重なる予約を二重に確保しない" do
      expect { book }.to change(Reservation, :count).by(1)
      expect { book_with_new_key }.not_to change(Reservation, :count)
      expect(response).to have_http_status(:conflict)
      expect(response.parsed_body["code"]).to eq("already_booked")
      expect(response.parsed_body["message"]).not_to include(booking[:name])

      expect { book_with_new_key(booking.merge(time: "20:00")) }.to change(Reservation, :count).by(1)
      expect(response).to have_http_status(:created), response.body
    end

    it "区切り文字付きで登録された電話予約とも重複を判定する" do
      create(:reservation, requested_restaurant_master_type: type, reservation_phone_number: "090-0000-0000",
        reservation_status: StandardListMaster.find_by!(code: "confirmed"),
        starts_at: start_date.beginning_of_day + 18.hours + 30.minutes, ends_at: start_date.beginning_of_day + 20.hours)
      expect { book }.not_to change(Reservation, :count)
      expect(response.parsed_body["code"]).to eq("already_booked")
    end
  end

  it "取り消された予約への再送を成立済みとして返さない" do
    book
    expect(response).to have_http_status(:created), response.body
    reservation = Reservation.find_by!(public_booking_reference: response.parsed_body.dig("data", "reference"))
    reservation.update_columns(canceled_at: Time.current, cancellation_kind: "regular")

    expect { book }.not_to change(Reservation, :count)
    expect(response).to have_http_status(:conflict)
    expect(response.parsed_body["code"]).to eq("booking_canceled")
    expect(response.parsed_body["data"]).to be_nil
  end

  it "プロキシ認証なしのアクセスと既存のスタッフ用予約一覧を公開しない" do
    get route
    expect(response).to have_http_status(:not_found)
    post route, params: { booking: booking }, as: :json
    expect(response).to have_http_status(:not_found)
    get "/api/v1/reservations", headers: proxy_headers
    expect(response).to have_http_status(:unauthorized)
  end

  it "受付条件が未設定の場合の新規作成を拒否する" do
    allow(ENV).to receive(:[]).with("PUBLIC_BOOKING_RULES").and_return(nil)
    expect { book }.not_to change(Reservation, :count)
    expect(response).to have_http_status(:service_unavailable)
    expect(response.parsed_body["code"]).to eq("booking_closed")
  end

  it "受付停止日と電話による未割当予約を空き枠から除外する" do
    closed_rules = JSON.parse(rules).merge("closed_dates" => [ start_date.iso8601 ]).to_json
    allow(ENV).to receive(:[]).with("PUBLIC_BOOKING_RULES").and_return(closed_rules)
    get route, params: { date: start_date.iso8601, guest_count: "2" }, headers: proxy_headers
    expect(response.parsed_body.dig("data", "times")).to eq([])

    allow(ENV).to receive(:[]).with("PUBLIC_BOOKING_RULES").and_return(rules)
    create(:reservation, requested_restaurant_master_type: type,
      reservation_status: StandardListMaster.find_by!(code: "confirmed"),
      starts_at: start_date.beginning_of_day + 18.hours, ends_at: start_date.beginning_of_day + 19.hours)
    get route, params: { date: start_date.iso8601, guest_count: "2" }, headers: proxy_headers
    expect(response.parsed_body.dig("data", "times")).to eq([ "20:00" ])
  end

  it "不正な連絡先を拒否し書き込み回数を制限する" do
    5.times do
      book(booking.merge(phone: "invalid"))
      expect(response).to have_http_status(:bad_request)
    end
    expect { book }.not_to change(Reservation, :count)
    expect(response).to have_http_status(:too_many_requests)
    expect(response.headers["Retry-After"]).to eq("60")
  end
end
