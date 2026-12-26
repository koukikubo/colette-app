require "rails_helper"

RSpec.describe "必要な基本コードの選択肢取得", type: :request do
  include_context "authenticated request"
  let!(:rank) { create(:standard_master, system_key: "customer_rank", active: false) }
  let!(:old_option) { create(:standard_list_master, standard_master: rank, active: false) }
  let!(:other) { create(:standard_master, system_key: "reservation_status") }
  before { login! }
  around { |example| Rails.logger.silence { example.run } }

  it "未指定の全件契約と無効な既存値を保持する" do
    get "/api/v1/standard_masters"
    expect(response.parsed_body.dig("data", "standard_masters").pluck("id")).to contain_exactly(rank.id, other.id)
    get "/api/v1/standard_masters", params: { system_keys: [ "customer_rank" ] }
    expect(response).to have_http_status(:ok)
    rows = response.parsed_body.dig("data", "standard_masters")
    expect(rows.pluck("id")).to eq([ rank.id ])
    expect(rows.first["items"].first).to include("id" => old_option.id, "active" => false)
  end

  it "不正な配列を拒否し、存在しないキーを全件へ戻さない" do
    [ "customer_rank", [ "" ], [ "../customer_rank" ], Array.new(21, "customer_rank") ].each do |value|
      get "/api/v1/standard_masters", params: { system_keys: value }
      expect(response).to have_http_status(:bad_request)
    end
    get "/api/v1/standard_masters", params: { system_keys: [ "unavailable_custom_key" ] }
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("data", "standard_masters")).to eq([])
  end

  # 通常DBへ負荷をかけず、合成データで転送量と実測時間を比較する。
  it "3000個の独自項目が増えても予約等には必要なカテゴリだけを送る" do
    start = StandardMaster.maximum(:position).to_i + 1
    inserted = StandardMaster.insert_all!(3000.times.map { |i| { name: "性能検証#{i}", position: start + i, system_key: nil } }, returning: %w[id])
    StandardListMaster.insert_all!(inserted.rows.flat_map { |row| 8.times.map { |i| { standard_master_id: row.first, label: "独自選択#{i}", position: i } } })
    measurements = [ nil, [ "customer_rank" ] ].map do |keys|
      queries = 0
      token = ActiveSupport::Notifications.subscribe("sql.active_record") { |_name, _start, _finish, _id, payload| queries += 1 unless payload[:name] == "SCHEMA" }
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      get "/api/v1/standard_masters", params: keys ? { system_keys: keys } : {}
      expect(response).to have_http_status(:ok)
      { bytes: response.body.bytesize, rows: response.parsed_body.dig("data", "standard_masters").size, ms: ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000).round(1), queries: queries }
    ensure
      ActiveSupport::Notifications.unsubscribe(token) if token
    end
    puts "MASTER_OPTIONS_BENCH all=#{measurements[0].inspect} scoped=#{measurements[1].inspect}"
    expect(measurements[0][:rows]).to eq(3002)
    expect(measurements[1][:rows]).to eq(1)
    expect(measurements[1][:bytes]).to be < measurements[0][:bytes] / 100
  end
end
