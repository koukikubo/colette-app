class CreateRestaurantMasterCreationRequests < ActiveRecord::Migration[8.1]
  def change
    create_table :restaurant_master_creation_requests do |t|
      t.references :staff, null: false, foreign_key: { to_table: :staffs }
      t.references :restaurant_master, null: false, foreign_key: true
      t.string :key_digest, null: false
      t.string :request_digest, null: false
      t.timestamps
    end
    add_index :restaurant_master_creation_requests, [ :staff_id, :key_digest ], unique: true, name: "idx_seat_creation_staff_key"
  end
end
