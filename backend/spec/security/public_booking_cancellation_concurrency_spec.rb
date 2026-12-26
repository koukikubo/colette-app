require "rails_helper"

RSpec.describe "Web取り消しの並行操作", type: :model do
  include_context "independent integrity connections"

  it "同時に送っても履歴は1件だけ残る" do
    staff, _type, attributes = booking_setup
    reservation = Reservation.create!(**attributes, created_by_staff: staff, updated_by_staff: staff,
      public_booking_reference: SecureRandom.hex(8).upcase, public_booking_key_digest: SecureRandom.hex(32),
      public_booking_request_digest: SecureRandom.hex(32))
    rules = instance_double(PublicBookings::Rules, cancel_lead_minutes: 0)

    states = concurrently do
      PublicBookings::Cancellation.new(rules: rules, attributes: {
        reference: reservation.public_booking_reference, phone: "090-1111-2222",
        lock_version: reservation.lock_version
      }).call[:state]
    end

    expect(states).to eq(%w[canceled canceled])
    expect(ReservationResultChange.where(reservation: reservation).count).to eq(1)
  end
end
