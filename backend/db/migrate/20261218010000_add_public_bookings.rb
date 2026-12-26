class AddPublicBookings < ActiveRecord::Migration[8.1]
  def change
    change_table :reservations, bulk: true do |table|
      table.string :public_booking_reference
      table.string :public_booking_key_digest
      table.string :public_booking_request_digest
      table.change_null :created_by_staff_id, true
      table.change_null :updated_by_staff_id, true
    end
    add_index :reservations, :public_booking_reference, unique: true
    add_index :reservations, :public_booking_key_digest, unique: true
    add_check_constraint :reservations, <<~SQL.squish, name: "reservations_public_booking_provenance"
      num_nonnulls(public_booking_reference, public_booking_key_digest, public_booking_request_digest) IN (0, 3)
      AND (public_booking_reference IS NOT NULL
           OR (created_by_staff_id IS NOT NULL AND updated_by_staff_id IS NOT NULL))
    SQL

    reversible do |direction|
      direction.up do
        execute <<~SQL
          INSERT INTO standard_list_masters (standard_master_id, code, label, position, active, created_at, updated_at)
          SELECT masters.id, 'website', '公式HP',
                 COALESCE((SELECT MAX(items.position) FROM standard_list_masters items
                           WHERE items.standard_master_id = masters.id), 0) + 1,
                 TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          FROM standard_masters masters
          WHERE masters.system_key = 'reservation_route'
          ON CONFLICT (standard_master_id, code) DO NOTHING
        SQL
      end
    end
  end
end
