require "rails_helper"

RSpec.describe "顧客登録の独立接続再送" do
  include_context "independent integrity connections"
  after do
    customers = Customer.where(name: @marker)
    CustomerCreationRequest.where(customer: customers).delete_all
    customers.delete_all
  end

  it "同じ担当者の同じキーは1件、別担当者なら別の登録として扱う" do
    staff = tracked(:staff, staff_master: tracked(:staff_master))
    other = tracked(:staff, staff_master: tracked(:staff_master))
    key = SecureRandom.uuid
    attributes = { customer_kind: "individual", name: @marker, kana: "ヘイコウトウロク" }
    ids = concurrently { Customers::IdempotentCreator.call(attributes: attributes, current_staff: staff, key: key).id }
    expect(ids.uniq.size).to eq(1)
    expect(Customer.where(name: @marker).count).to eq(1)
    other_id = Customers::IdempotentCreator.call(attributes: attributes, current_staff: other, key: key).id
    expect(other_id).not_to eq(ids.first)
  end
end
