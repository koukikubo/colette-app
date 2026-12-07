require "rails_helper"

RSpec.describe "顧客登録の再送", type: :request do
  include_context "authenticated request"
  let(:key) { SecureRandom.uuid }
  let(:attributes) { { customer_kind: "individual", name: "再送対象", kana: "サイソウタイショウ" } }
  before { login! }

  def submit(input = attributes, token = key)
    post "/api/v1/customers", params: { customer: input },
      headers: authenticated_headers.merge("Idempotency-Key" => token), as: :json
  end

  it "応答喪失後の再送でも同じ顧客を返す" do
    submit
    expect(response).to have_http_status(:created)
    id = response.parsed_body.dig("data", "customer", "id")
    expect { submit }.not_to change(Customer, :count)
    expect(response).to have_http_status(:created)
    expect(response.parsed_body.dig("data", "customer", "id")).to eq(id)
  end

  it "同じキーの異なる内容は409で拒否する" do
    submit
    expect { submit(attributes.merge(name: "別の入力")) }.not_to change(Customer, :count)
    expect(response).to have_http_status(:conflict)
    expect(response.parsed_body["code"]).to eq("idempotency_conflict")
  end

  it "同姓同名も別キーなら正当に登録できる" do
    submit
    expect { submit(attributes, SecureRandom.uuid) }.to change(Customer, :count).by(1)
    expect(response).to have_http_status(:created)
  end

  it "未指定・不正なキーで登録しない" do
    [ nil, "", "invalid", "x" * 129 ].each do |token|
      expect { submit(attributes, token) }.not_to change(Customer, :count)
      expect(response).to have_http_status(:bad_request)
    end
  end
  it "受付の保存失敗では顧客もロールバックする" do
    allow(CustomerCreationRequest).to receive(:create!).and_raise("receipt failed")
    expect { submit }.to raise_error("receipt failed").and change(Customer, :count).by(0)
    expect(CustomerCreationRequest.count).to eq(0)
  end

  it "項目エラーの後は同じキーで修正できる" do
    submit(attributes.merge(kana: "ひらがな"))
    expect(response).to have_http_status(:unprocessable_content)
    expect(CustomerCreationRequest.count).to eq(0)
    submit
    expect(response).to have_http_status(:created)
  end
end
