import mongoose from 'mongoose';

const cardSchema = new mongoose.Schema(
  {
    imagePath: { type: String, required: true },
    filename: { type: String, required: true },

    fullName: { type: String, default: '' },
    designation: { type: String, default: '' },
    company: { type: String, default: '' },
    phones: { type: [String], default: [] },
    emails: { type: [String], default: [] },
    website: { type: String, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },

    rawText: { type: String, default: '' },

    extracted: { type: Boolean, default: false },
    extractionError: { type: String, default: '' },
    emailStatus: {
      type: String,
      enum: ['pending', 'sent', 'skipped', 'failed'],
      default: 'pending',
    },
  },
  { timestamps: true }
);

export default mongoose.model('Card', cardSchema);
