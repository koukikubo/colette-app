require "rails_helper"

RSpec.describe "画面用の軽量読取", type: :request do
  include_context "authenticated request"
  include ActiveSupport::Testing::TimeHelpers

  before { travel_to Time.zone.local(2026, 11, 13, 21) }
  after { travel_back }

  def booking_attributes
    type = create(:standard_list_master, standard_master: create(:standard_master, system_key: "restaurant_master_type"))
    status = create(:standard_list_master, standard_master: create(:standard_master, system_key: "reservation_status"))
    { requested_restaurant_master_type: type, reservation_status: status, created_by_staff: login_staff, updated_by_staff: login_staff }
  end

  it "ダッシュボードのsummaryは従来と同じ数値だけを返し予約本文やRFを読まない" do
    login!
    create(:reservation, **booking_attributes, internal_memo: "合成メモ" * 100)
    get "/api/v1/dashboard"
    original_bytes = response.body.bytesize
    original = response.parsed_body.fetch("data")
    # summary経路が不要な関連取得に依存すると失敗する。
    expect(Api::V1::ReservationSerializer).not_to receive(:collection)
    expect(RfSetting).not_to receive(:first)
    get "/api/v1/dashboard", params: { view: "summary" }
    expect(response).to have_http_status(:ok)
    data = response.parsed_body.fetch("data")
    expect(data.fetch("summary")).to eq(original.fetch("summary"))
    expect(data.keys).to match_array(%w[date as_of summary])
    expect(response.body.bytesize).to be < original_bytes
    puts "dashboard bytes: legacy=#{original_bytes}, summary=#{response.body.bytesize}"
  end

  it "summaryは予約の集計を一つのSELECTで取得する" do
    sql = []
    ActiveSupport::Notifications.subscribed(->(_name, _start, _finish, _id, event) {
      sql << event[:sql] if event[:sql].match?(/SELECT.*FROM "reservations"/m) && !event[:cached]
    }, "sql.active_record") { Dashboard::DailySummary.call }
    expect(sql.size).to eq(1)
    expect(Dashboard::DailySummary.call.values).to all(eq(0))
  end

  it "予約のtimelineは取消件数を追加し、既定のレスポンスは維持する" do
    login!
    create(:reservation, :canceled, **booking_attributes)
    get "/api/v1/reservations", params: { date: "2026-11-13", view: "timeline" }
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("data", "summary", "canceled_count")).to eq(1)
    expect(response.parsed_body.dig("data", "reservations")).to eq([])
    get "/api/v1/reservations", params: { date: "2026-11-13" }
    expect(response.parsed_body.fetch("data")).not_to have_key("summary")
    get "/api/v1/reservations", params: { view: "timeline", state: "canceled" }
    expect(response).to have_http_status(:bad_request)
  end
end
