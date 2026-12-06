class RestaurantMasterCreationRequest < ApplicationRecord
  belongs_to :staff
  belongs_to :restaurant_master
end
