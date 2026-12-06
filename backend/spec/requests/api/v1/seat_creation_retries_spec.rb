require "rails_helper"
RSpec.describe "席登録の再送", type: :request do
  include_context "authenticated request"
  let(:key) { SecureRandom.uuid }
  let(:seat_type) { create(:standard_list_master, standard_master: create(:standard_master, system_key: "restaurant_master_type"), code: "T") }
  let(:attributes) { { restaurant_master_type_id: seat_type.id, name: "再送席", capacity: 2, active: true } }
  before { login_staff.staff_master.update!(role_code: "owner"); login! }
  def submit(input = attributes, token = key)
    post "/api/v1/restaurant_masters", params: { restaurant_master: input }, headers: authenticated_headers.merge("Idempotency-Key" => token), as: :json
  end
  it "同一操作は同じ席IDとコードを返す" do
    submit
    expect(response).to have_http_status(:created)
    original = response.parsed_body.dig("data", "restaurant_master").slice("id", "code")
    expect { submit }.not_to change(RestaurantMaster, :count)
    expect(response).to have_http_status(:created)
    expect(response.parsed_body.dig("data", "restaurant_master").slice("id", "code")).to eq(original)
  end
  it "異なる入力の再送は409" do
    submit
    expect { submit(attributes.merge(name: "別席")) }.not_to change(RestaurantMaster, :count)
    expect(response).to have_http_status(:conflict)
  end
  it "同名の別操作は別の番号を採番する" do
    submit
    submit(attributes, SecureRandom.uuid)
    expect(response.parsed_body.dig("data", "restaurant_master", "code")).to eq("T02")
  end
  it "キー未指定では登録しない" do
    expect { submit(attributes, nil) }.not_to change(RestaurantMaster, :count)
    expect(response).to have_http_status(:bad_request)
  end
  it "受付保存の失敗は採番済みの席ごと取り消す" do
    allow(RestaurantMasterCreationRequest).to receive(:create!).and_raise("receipt failed")
    expect { submit }.to raise_error("receipt failed").and change(RestaurantMaster, :count).by(0)
    expect(RestaurantMasterCreationRequest.count).to eq(0)
  end

  it "画面表示後に席種が停止した場合は修正可能な項目エラーを返す" do
    attributes
    seat_type.update!(active: false)
    expect { submit }.not_to change(RestaurantMaster, :count)
    expect(response).to have_http_status(:unprocessable_content)
    expect(response.parsed_body["code"]).to eq("seat_type_unavailable")
    expect(RestaurantMasterCreationRequest.count).to eq(0)
  end
end
