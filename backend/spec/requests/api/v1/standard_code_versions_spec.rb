require "rails_helper"

RSpec.describe "基本コードの編集版", type: :request do
  include_context "authenticated request"
  before do
    login_staff.staff_master.update!(role_code: "owner")
    login!
  end

  [ :standard_master, :standard_list_master ].each do |kind|
    context kind.to_s do
      let(:record) { create(kind) }
      let(:path) do
        kind == :standard_master ? "/api/v1/standard_masters/#{record.id}" :
          "/api/v1/standard_masters/#{record.standard_master_id}/items/#{record.id}"
      end

      it "取得した版でのみ更新でき、古い内容で名称・状態を上書きしない" do
        get path
        version = response.parsed_body.dig("data", kind.to_s, "lock_version")
        expect(version).to eq(0)
        patch path, params: { kind => { description: "最新", lock_version: version } }, headers: authenticated_headers, as: :json
        expect(response).to have_http_status(:ok)
        expect(response.parsed_body.dig("data", kind.to_s, "lock_version")).to eq(1)
        patch path, params: { kind => { description: "古い内容", active: false, lock_version: version } }, headers: authenticated_headers, as: :json
        expect(response).to have_http_status(:conflict)
        expect(record.reload.description).to eq("最新")
        expect(record.active).to be(true)
      end

      [ nil, -1, "0", 0.5, true ].each do |invalid|
        it "不正または欠落した版#{invalid.inspect}を400にする" do
          patch path, params: { kind => { description: "上書き", lock_version: invalid } }, headers: authenticated_headers, as: :json
          expect(response).to have_http_status(:bad_request)
          expect(record.reload.lock_version).to eq(0)
        end
      end
    end
  end
end
