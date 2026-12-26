require "rails_helper"
RSpec.describe "席登録の独立接続再送" do
  include_context "independent integrity connections"
  after do
    seats = RestaurantMaster.where(name: @marker)
    RestaurantMasterCreationRequest.where(restaurant_master: seats).delete_all
    seats.delete_all
  end
  it "同じキーは同じ席、別キーは異なる連番になる" do
    staff = tracked(:staff, staff_master: tracked(:staff_master, role_code: "owner"))
    type = tracked(:standard_list_master, code: "T", standard_master: tracked(:standard_master, system_key: "restaurant_master_type"))
    attributes = { restaurant_master_type_id: type.id, name: @marker, capacity: 2 }
    key = SecureRandom.uuid
    ids = concurrently { RestaurantMasters::IdempotentCreator.call(attributes: attributes, current_staff: staff, key: key).id }
    expect(ids.uniq.size).to eq(1)
    codes = concurrently { RestaurantMasters::IdempotentCreator.call(attributes: attributes, current_staff: staff, key: SecureRandom.uuid).code }
    expect(codes).to contain_exactly("T02", "T03")
  end
end
