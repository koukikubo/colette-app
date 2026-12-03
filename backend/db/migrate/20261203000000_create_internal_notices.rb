class CreateInternalNotices < ActiveRecord::Migration[8.1]
  def change
    create_table :notices do |t|
      t.string :title, null: false, limit: 120
      t.text :body, null: false
      t.date :event_on
      t.datetime :remind_at
      t.datetime :canceled_at
      t.integer :lock_version, null: false, default: 0
      t.references :created_by_staff, null: false, foreign_key: { to_table: :staffs }
      t.references :updated_by_staff, null: false, foreign_key: { to_table: :staffs }
      t.timestamps
    end
    add_index :notices, [ :canceled_at, :created_at ]
    add_index :notices, :event_on
    add_check_constraint :notices, "lock_version >= 0 AND char_length(btrim(title)) > 0 AND char_length(btrim(body)) BETWEEN 1 AND 10000", name: "notice_content_valid"
    create_table :notice_reads do |t|
      t.references :notice, null: false, foreign_key: true
      t.references :staff, null: false, foreign_key: true
      t.integer :read_version, null: false
      t.datetime :read_at, null: false
      t.timestamps
    end
    add_index :notice_reads, [ :notice_id, :staff_id ], unique: true
    add_check_constraint :notice_reads, "read_version >= 0", name: "notice_read_version_valid"
    # 監査と送信キーを同じトランザクションに保存し、応答喪失後の再送でも履歴を増やさない。
    create_table :notice_changes do |t|
      t.references :notice, null: false, foreign_key: true
      t.references :staff, null: false, foreign_key: true
      t.string :operation, null: false
      t.string :key_digest, null: false, limit: 64
      t.string :request_digest, null: false, limit: 64
      t.jsonb :before_state, null: false, default: {}
      t.jsonb :after_state, null: false, default: {}
      t.datetime :created_at, null: false
    end
    add_index :notice_changes, [ :staff_id, :key_digest ], unique: true
    add_check_constraint :notice_changes, "operation IN ('create', 'update', 'cancel', 'restore')", name: "notice_change_operation_valid"
  end
end
