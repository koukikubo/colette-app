class AddLockVersionsToStandardCodes < ActiveRecord::Migration[8.1]
  def change
    add_column :standard_masters, :lock_version, :integer, null: false, default: 0
    add_column :standard_list_masters, :lock_version, :integer, null: false, default: 0
  end
end
