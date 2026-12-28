import mongoose from "mongoose";

const paymentMethodSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80
  },
  instructions: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: ""
  },
  requiresTransactionReference: {
    type: Boolean,
    default: false
  },
  requiresProofImage: {
    type: Boolean,
    default: undefined
  },
  isActive: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

paymentMethodSchema.index({ isActive: 1, name: 1 });

export const PaymentMethod = mongoose.model("PaymentMethod", paymentMethodSchema);
