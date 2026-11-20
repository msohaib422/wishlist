const mongoose = require('mongoose');

const BODY_TYPES = ['Hatchback', 'Sedan', 'SUV', 'MUV', 'Coupe', 'Convertible', 'Pickup', 'Van'];
const FUEL_TYPES = ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'];
const TRANSMISSIONS = ['Manual', 'Automatic', 'AMT'];

const vehicleSchema = new mongoose.Schema(
  {
    manufacturer: { type: mongoose.Schema.Types.ObjectId, ref: 'Manufacturer', required: true },
    model: { type: String, required: true, trim: true, maxlength: 80 },
    variant: { type: String, required: true, trim: true, maxlength: 120 },
    year: { type: Number, required: true, min: 1990, max: 2100 },
    bodyType: { type: String, enum: BODY_TYPES, required: true },
    fuelType: { type: String, enum: FUEL_TYPES, required: true },
    transmission: { type: String, enum: TRANSMISSIONS, required: true },
    exShowroomPrice: { type: Number, required: true, min: 0 },
    seats: { type: Number, default: 5, min: 1, max: 12 },
    engine: { type: String, default: '', maxlength: 80 },
    mileage: { type: String, default: '', maxlength: 60 },
    power: { type: String, default: '', maxlength: 60 },
    colors: [{ type: String, trim: true, maxlength: 40 }],
    features: [{ type: String, trim: true, maxlength: 120 }],
    images: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: '' },
      },
    ],
    isFeatured: { type: Boolean, default: false },
    isPopular: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

vehicleSchema.index({ manufacturer: 1, model: 1, variant: 1, year: 1 }, { unique: true });
vehicleSchema.index({ bodyType: 1, fuelType: 1 });
vehicleSchema.index({ exShowroomPrice: 1 });
vehicleSchema.index({ isActive: 1, isFeatured: -1 });
vehicleSchema.index({ model: 'text', variant: 'text' });

module.exports = mongoose.model('Vehicle', vehicleSchema);
module.exports.BODY_TYPES = BODY_TYPES;
module.exports.FUEL_TYPES = FUEL_TYPES;
module.exports.TRANSMISSIONS = TRANSMISSIONS;
