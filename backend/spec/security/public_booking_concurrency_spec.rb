require "rails_helper"

RSpec.describe "電話とWeb予約の並行登録", type: :model do
  include_context "independent integrity connections"

  # phone_table_index の席を電話で、web_guests 名をWebで同時に予約し、両者の結果を返す。
  def compete(table_count:, web_guests:, phone_table_index: 0)
    staff = tracked(:staff, staff_master: tracked(:staff_master))
    type = tracked(:standard_list_master, standard_master: tracked(:standard_master, system_key: "restaurant_master_type"))
    status = tracked(:standard_list_master, standard_master: tracked(:standard_master, system_key: "reservation_status"), code: "confirmed")
    tracked(:standard_list_master, standard_master: tracked(:standard_master, system_key: "reservation_route"), code: "website")
    tables = Array.new(table_count) do
      tracked(:restaurant_master, restaurant_master_type: type, created_by_staff: staff, updated_by_staff: staff, capacity: 4)
    end
    codes = tables.map(&:code)
    date = Time.zone.today.next_day
    start = date.beginning_of_day + 18.hours
    rules = PublicBookings::Rules.load({
      weekdays: [ date.wday ], start_times: [ "18:00" ], duration_minutes: 90, max_guests: 8,
      lead_minutes: 30, advance_days: 30, closed_dates: [], table_codes: codes,
      table_combinations: table_count > 1 ? [ { codes: codes, max_guests: 8 } ] : []
    }.to_json)
    concurrently do |index|
      if index.zero?
        Reservations::CreateService.call(current_staff: staff, attributes: {
          starts_at: start, ends_at: start + 90.minutes, guest_count: 2, reservation_name: @marker,
          reservation_phone_number: "09000000000", requested_restaurant_master_type_id: type.id,
          reservation_status_id: status.id, restaurant_master_ids: [ tables[phone_table_index].id ]
        })
      else
        PublicBookings::Create.new(rules: rules, key: SecureRandom.uuid,
          # 別のお客様として席だけを取り合う。同じ電話番号の重複は public_bookings_spec で確認する。
          attributes: { date: date.iso8601, time: "18:00", guest_count: web_guests, name: @marker, phone: "09011112222" }).call
      end
      :created
    rescue ActiveRecord::RecordInvalid, PublicBookings::Create::SlotUnavailable
      :occupied
    end
  end

  it "最後の1席を取り合った場合は片方だけが成立する" do
    expect(compete(table_count: 1, web_guests: 2).sort).to eq([ :created, :occupied ])
    expect(Reservation.where(reservation_name: @marker).count).to eq(1)
  end

  it "組み合わせ席の片方を電話と取り合った場合も片方だけが成立する" do
    expect(compete(table_count: 2, web_guests: 5, phone_table_index: 1).sort).to eq([ :created, :occupied ])
    expect(Reservation.where(reservation_name: @marker).count).to eq(1)
  end
end
