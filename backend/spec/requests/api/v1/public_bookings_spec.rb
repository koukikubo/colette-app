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
      "max_guests" => 4, "times" => %w[18:00 20:00], "cancelable" => false
    )
    expect { book }.to change(Reservation, :count).by(1)
    expect(response).to have_http_status(:created), response.body
    receipt = response.parsed_body.fetch("data")
    expect(receipt.except("reference")).to eq("date" => start_date.iso8601, "time" => "18:00", "guest_count" => 2)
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

  it "応答を失った後にスタッフが変更した予約は、再送に現在の内容を返す" do
    book
    reference = response.parsed_body.dig("data", "reference")
    reservation = Reservation.find_by!(public_booking_reference: reference)
    reservation.update!(guest_count: 3, starts_at: reservation.starts_at + 2.hours, ends_at: reservation.ends_at + 2.hours)

    expect { book }.not_to change(Reservation, :count)
    expect(response).to have_http_status(:created), response.body
    expect(response.parsed_body["data"]).to eq(
      "reference" => reference, "date" => start_date.iso8601, "time" => "20:00", "guest_count" => 3
    )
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

  context "隣り合う席の組み合わせを登録した場合" do
    let(:neighbor) { create(:restaurant_master, restaurant_master_type: type, capacity: 4) }
    let(:combination) { { codes: [ table.code, neighbor.code ], max_guests: 6 } }
    let(:table_codes) { [ table.code, neighbor.code ] }
    let(:rules) do
      { weekdays: [ start_date.wday ], start_times: %w[18:00 20:00], duration_minutes: 90, max_guests: 8,
        lead_minutes: 30, advance_days: 30, closed_dates: [], table_codes: table_codes,
        table_combinations: [ combination ] }.to_json
    end

    def times_for(guest_count)
      get route, params: { date: start_date.iso8601, guest_count: guest_count.to_s }, headers: proxy_headers
      expect(response).to have_http_status(:ok), response.body
      response.parsed_body.dig("data", "times")
    end

    def booked_tables
      expect(response).to have_http_status(:created), response.body
      Reservation.find_by!(public_booking_reference: response.parsed_body.dig("data", "reference")).restaurant_masters
    end

    it "1卓に収まらない人数を組み合わせで確保し、両方の席を埋める" do
      expect(times_for(5)).to eq(%w[18:00 20:00])
      book(booking.merge(guest_count: 5))
      expect(booked_tables).to contain_exactly(table, neighbor)
      expect(times_for(2)).to eq([ "20:00" ])
      expect(times_for(5)).to eq([ "20:00" ])
    end

    it "1卓に収まる人数では組み合わせを使わない" do
      book(booking.merge(guest_count: 4))
      expect(booked_tables).to eq([ table ])
    end

    context "1卓で収まる大きい席もある場合" do
      let(:room) { create(:restaurant_master, restaurant_master_type: type, capacity: 8) }
      let(:table_codes) { [ table.code, neighbor.code, room.code ] }

      it "組み合わせより1卓を優先する" do
        book(booking.merge(guest_count: 5))
        expect(booked_tables).to eq([ room ])
      end
    end

    it "組み合わせの片方が埋まっている時間帯を出さず、保存も拒否する" do
      create(:reservation, requested_restaurant_master_type: type, restaurant_masters: [ neighbor ],
        reservation_status: StandardListMaster.find_by!(code: "confirmed"),
        starts_at: start_date.beginning_of_day + 18.hours, ends_at: start_date.beginning_of_day + 19.hours)
      expect(times_for(5)).to eq([ "20:00" ])
      expect(times_for(4)).to eq(%w[18:00 20:00])
      expect { book(booking.merge(guest_count: 5)) }.not_to change(Reservation, :count)
      expect(response.parsed_body["code"]).to eq("slot_unavailable")
    end

    it "席定員の合計に収まっても、組み合わせの定員を超える人数は受け付けない" do
      expect(times_for(6)).to eq(%w[18:00 20:00])
      expect(times_for(7)).to eq([])
    end

    it "組み合わせの定員が席定員の合計より大きくても、合計を超えて受け付けない" do
      neighbor.update!(capacity: 1)
      expect(times_for(5)).to eq(%w[18:00 20:00])
      expect(times_for(6)).to eq([])
    end

    context "席種が異なる席を登録した場合" do
      let(:other_type) { create(:standard_list_master, standard_master: type.standard_master) }
      let(:neighbor) { create(:restaurant_master, restaurant_master_type: other_type, capacity: 4) }

      it "組み合わせない" do
        expect(times_for(4)).to eq(%w[18:00 20:00])
        expect(times_for(5)).to eq([])
      end
    end
  end

  describe "お客様によるWeb取り消し" do
    include ActiveSupport::Testing::TimeHelpers

    let(:cancel_lead_minutes) { 60 }
    let(:cancel_rules) { JSON.parse(rules).merge("cancel_lead_minutes" => cancel_lead_minutes).to_json }
    let(:reservation) { Reservation.find_by!(public_booking_reference: @reference) }

    before do
      allow(ENV).to receive(:[]).with("PUBLIC_BOOKING_RULES").and_return(cancel_rules)
      book
      expect(response).to have_http_status(:created), response.body
      @reference = response.parsed_body.dig("data", "reference")
    end

    def send_cancellation(action, reference: @reference, phone: "09000000000", lock_version: reservation.lock_version)
      post "#{route}/#{action}", params: { cancellation: { reference: reference, phone: phone, lock_version: lock_version } },
        headers: proxy_headers, as: :json
    end

    def times_for(guest_count)
      get route, params: { date: start_date.iso8601, guest_count: guest_count.to_s }, headers: proxy_headers
      response.parsed_body.dig("data", "times")
    end

    it "照会して取り消すと席が空き、同じ内容で取り直せる" do
      details = { "date" => start_date.iso8601, "time" => "18:00", "guest_count" => 2 }
      expect(times_for(2)).to eq([ "20:00" ])
      expect { send_cancellation("lookup", reference: @reference.downcase, phone: "090-0000-0000") }
        .not_to change { reservation.reload.canceled_at }
      expect(response).to have_http_status(:ok), response.body
      expect(response.parsed_body["data"]).to eq(details.merge("state" => "cancelable", "lock_version" => 0))

      send_cancellation("cancel")
      expect(response).to have_http_status(:ok), response.body
      expect(response.parsed_body["data"]).to eq(details.merge("state" => "canceled", "lock_version" => 1))
      expect(response.headers["Cache-Control"]).to eq("no-store")
      expect(reservation.reload).to have_attributes(visit_result: "canceled", cancellation_kind: "regular")
      expect(times_for(2)).to eq(%w[18:00 20:00])

      expect do
        post route, params: { booking: booking }, headers: headers.merge("Idempotency-Key" => SecureRandom.uuid), as: :json
      end.to change(Reservation, :count).by(1)
      expect(response).to have_http_status(:created), response.body
    end

    it "照会後にスタッフが変更した予約は、もう一度確認するまで取り消さない" do
      send_cancellation("lookup")
      shown = response.parsed_body.dig("data", "lock_version")
      reservation.update!(guest_count: 3)

      [ shown, nil, shown.to_s ].each do |version|
        send_cancellation("cancel", lock_version: version)
        expect(response).to have_http_status(:conflict)
        expect(response.parsed_body["code"]).to eq("booking_changed")
      end
      expect(reservation.reload.canceled_at).to be_nil
      expect(ReservationResultChange.where(reservation: reservation)).to be_empty

      send_cancellation("lookup")
      expect(response.parsed_body["data"]).to include("guest_count" => 3, "state" => "cancelable")
      send_cancellation("cancel", lock_version: response.parsed_body.dig("data", "lock_version"))
      expect(response.parsed_body.dig("data", "state")).to eq("canceled")
    end

    it "再送しても履歴を増やさず、スタッフにはお客様の操作として示す" do
      2.times do
        # 応答を失った再送は、取り消し前の版のまま届く。
        send_cancellation("cancel", lock_version: 0)
        expect(response.parsed_body.dig("data", "state")).to eq("canceled")
      end
      login!
      get "/api/v1/reservations/#{reservation.id}/result_changes"
      expect(response).to have_http_status(:ok), response.body
      changes = response.parsed_body.dig("data", "changes")
      expect(changes.size).to eq(1)
      expect(changes.first).to include("operation" => "web_cancel", "staff_name" => "お客様（Web）")
      expect(changes.first.dig("before_state", "canceled_at")).to be_nil
      expect(changes.first.dig("after_state", "canceled_at")).to be_present
    end

    it "予約番号と電話番号のどちらが違っても同じ応答で断る" do
      responses = [ { phone: "09099999999" }, { reference: "0" * 16 }, { reference: "invalid" } ].map do |wrong|
        send_cancellation("cancel", **wrong)
        [ response.status, response.parsed_body ]
      end
      expect(responses.uniq.size).to eq(1)
      expect(responses.first.first).to eq(404)
      expect(reservation.canceled_at).to be_nil
    end

    it "スタッフが登録した予約はWebから照会できない" do
      other = create(:reservation, requested_restaurant_master_type: type, reservation_phone_number: "09000000000",
        reservation_status: StandardListMaster.find_by!(code: "confirmed"),
        starts_at: start_date.beginning_of_day + 20.hours, ends_at: start_date.beginning_of_day + 21.hours)
      send_cancellation("lookup", reference: other.id.to_s.rjust(16, "0"))
      expect(response).to have_http_status(:not_found)
    end

    it "予約直後を除き、締切を過ぎた予約は取り消せない" do
      travel_to(reservation.starts_at - 60.minutes) do
        send_cancellation("lookup")
        expect(response.parsed_body.dig("data", "state")).to eq("cancelable")
      end
      travel_to(reservation.starts_at - 59.minutes) do
        send_cancellation("lookup")
        expect(response.parsed_body.dig("data", "state")).to eq("closed")
        send_cancellation("cancel")
        expect(response).to have_http_status(:conflict)
        expect(response.parsed_body["code"]).to eq("cancel_refused")

        reservation.update_columns(created_at: 30.minutes.ago)
        send_cancellation("cancel")
        expect(response.parsed_body.dig("data", "state")).to eq("canceled")
      end
    end

    it "来店時刻を過ぎた予約と退店済みの予約は取り消せない" do
      travel_to(reservation.starts_at) do
        reservation.update_columns(created_at: 5.minutes.ago)
        send_cancellation("cancel")
        expect(response.parsed_body["code"]).to eq("cancel_refused")
      end
      reservation.update_columns(completed_at: Time.current)
      send_cancellation("cancel")
      expect(response.parsed_body["code"]).to eq("cancel_refused")
      expect(reservation.reload.canceled_at).to be_nil
    end

    it "締切が未設定ならWeb取り消しを受け付けない" do
      allow(ENV).to receive(:[]).with("PUBLIC_BOOKING_RULES").and_return(rules)
      send_cancellation("cancel")
      expect(response.parsed_body["code"]).to eq("cancel_refused")
      expect(reservation.canceled_at).to be_nil
    end

    it "照会の回数を制限し、プロキシ認証なしでは存在を示さない" do
      post "#{route}/cancel", params: { cancellation: { reference: @reference, phone: "09000000000" } }, as: :json
      expect(response.parsed_body["code"]).to eq("unavailable")
      6.times { send_cancellation("lookup", phone: "09099999999") }
      expect(response).to have_http_status(:too_many_requests)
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
