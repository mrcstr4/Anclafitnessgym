import mongoose from "mongoose";

const dailyPassSaleSchema = new mongoose.Schema({
  memberId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
    index: true
  },
  walkInName: {
    type: String,
    trim: true,
    maxlength: 120,
    default: null
  },
  guestCount: {
    type: Number,
    required: true,
    default: 1,
    min: 1,
    max: 50,
    validate: Number.isSafeInteger
  },
  amountCents: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isSafeInteger
  },
  paymentMethodId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PaymentMethod",
    required: true
  },
  paymentMethodName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80
  },
  transactionReference: {
    type: String,
    trim: true,
    maxlength: 120,
    default: null
  },
  soldAt: {
    type: Date,
    required: true,
    index: true
  },
  recordedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  journalEntryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "JournalEntry",
    required: true
  }
}, {
  timestamps: true
});

dailyPassSaleSchema.index({ soldAt: -1, paymentMethodName: 1 });
dailyPassSaleSchema.index({ memberId: 1, soldAt: -1 });
dailyPassSaleSchema.index(
  { transactionReference: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionReference: { $type: "string" } }
  }
);

export const DailyPassSale = mongoose.model("DailyPassSale", dailyPassSaleSchema);
