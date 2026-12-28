require "rails_helper"

RSpec.describe "基本コードのページ分割・検索・番号上限", type: :request do
  include_context "authenticated request"

  before do
    login_staff.staff_master.update!(role_code: "owner")
    login!
  end

  def body = JSON.parse(response.body).fetch("data")
  def rows(key) = body.fetch(key)

  shared_examples "管理画面用の一覧" do
    it "番号順に20件ずつ返し、重複や抜けがない" do
      ids = Array.new(41) { |n| add("コード", position: 1000 - n).id }

      pages = (1..3).map do |page|
        get path, params: { page: page, query: "コード" }
        expect(response).to have_http_status(:ok)
        rows(key).pluck("id")
      end

      expect(pages.map(&:size)).to eq([ 20, 20, 1 ])
      expect(pages.flatten).to eq(ids.sort)
      expect(body.fetch("pagination")).to eq(
        "current_page" => 3, "per_page" => 20, "total_pages" => 3, "total_count" => 41
      )
    end

    it "番号・名称・説明で検索し、有効・無効と組み合わせられる" do
      on = add("Wine好み", position: 501)
      off = add("別名", position: 502, description: "wineの説明", active: false)
      add("対象外", position: 503)

      get path, params: { page: 1, query: "WINE" }
      expect(rows(key).pluck("id")).to eq([ on.id, off.id ])
      get path, params: { page: 1, query: "wine", active: "true" }
      expect(rows(key).pluck("id")).to eq([ on.id ])
      get path, params: { page: 1, query: "wine", active: "false" }
      expect(rows(key).pluck("id")).to eq([ off.id ])
      get path, params: { page: 1, query: on.display_code }
      expect(rows(key).pluck("id")).to eq([ on.id ])
    end

    it "%と_を普通の文字として検索する" do
      percent = add("10%引き", position: 501)
      add("100円引き", position: 502)

      get path, params: { page: 1, query: "0%" }
      expect(rows(key).pluck("id")).to eq([ percent.id ])
      get path, params: { page: 1, query: "_" }
      expect(rows(key)).to eq([])
    end

    it "不正なページ指定を拒否する" do
      [ { page: 0 }, { page: "x" }, { page: 1, per_page: 101 } ].each do |params|
        get path, params: params
        expect(response).to have_http_status(:bad_request)
      end
    end

    it "99,999番は登録でき、次は保存しない" do
      last = add("最後", position: 501, id: 99_999)
      expect(last.display_code).to eq("99999")

      expect { add("超過", position: 502, id: 100_000) }
        .to raise_error(ActiveRecord::RecordInvalid) { |error|
          expect(error.record.errors.full_messages.join).to include("登録できる番号の上限（99,999）に達しました")
        }
      expect(last.class.exists?(100_000)).to be(false)
    end
  end

  context "基本コード" do
    let(:path) { "/api/v1/standard_masters" }
    let(:key) { "standard_masters" }

    def add(name, **attributes) = create(:standard_master, name: name, **attributes)

    it_behaves_like "管理画面用の一覧"

    it "ページ指定時は選択肢を省き、使用場所を返す" do
      create(:standard_list_master, standard_master: add("親", position: 501))
      get path, params: { page: 1 }
      expect(rows(key).first).not_to have_key("items")
      expect(body).to have_key("usage_places")

      get path
      expect(rows(key).first.fetch("items").size).to eq(1)
      expect(body).not_to have_key("pagination")
    end

    it "上限を超えた登録をAPIでも422で返し、データを残さない" do
      stub_const("StandardCodeNumbering::MAX_NUMBER", 0)
      expect do
        post path, params: { standard_master: { name: "超過", active: true } }, headers: csrf_headers, as: :json
      end.not_to change(StandardMaster, :count)
      expect(response).to have_http_status(:unprocessable_content)
      expect(response.body).to include("登録できる番号の上限（99,999）に達しました")
    end
  end

  context "選択肢コード" do
    let(:master) { create(:standard_master, position: 900) }
    let(:path) { "/api/v1/standard_masters/#{master.id}/items" }
    let(:key) { "standard_list_masters" }

    def add(label, **attributes) = create(:standard_list_master, standard_master: master, label: label, **attributes)

    it_behaves_like "管理画面用の一覧"

    it "他の基本コードの選択肢を混ぜず、ページ指定なしは全件を返す" do
      create(:standard_list_master, label: "コード他")
      21.times { |n| add("コード#{n}", position: n + 1) }

      get path, params: { page: 1 }
      expect(body.dig("pagination", "total_count")).to eq(21)
      get path
      expect(rows(key).size).to eq(21)
      expect(body).not_to have_key("pagination")
    end

    it "上限を超えた登録をAPIでも422で返し、データを残さない" do
      path
      stub_const("StandardCodeNumbering::MAX_NUMBER", 0)
      expect do
        post path, params: { standard_list_master: { label: "超過", active: true } }, headers: csrf_headers, as: :json
      end.not_to change(StandardListMaster, :count)
      expect(response).to have_http_status(:unprocessable_content)
      expect(response.body).to include("登録できる番号の上限（99,999）に達しました")
    end
  end
end
