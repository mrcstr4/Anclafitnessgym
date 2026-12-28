import mongoose from "mongoose";

const proofImageSchema = new mongoose.Schema({
  contentType: {
    type: String,
    enum: ["image/jpeg", "image/png", "image/webp"],
    required: true
  },
  data: {
    type: Buffer,
    required: true
  }
}, { _id: false });

const paymentSchema = new mongoose.Schema({
  memberId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  subscriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Subscription",
    required: true,
    index: true
  },
  journalEntryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "JournalEntry",
    default: null
  },
  amountCents: {
    type: Number,
    required: true,
    min: 0,
    validate: Number.isSafeInteger
  },
  paymentMethodId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PaymentMethod",
    required: true
  },
  paymentMethodName: {
    type: String,
    required: true
  },
  transactionReference: {
    type: String,
    trim: true,
    maxlength: 120,
    default: null
  },
  proofImage: {
    type: proofImageSchema,
    default: null
  },
  status: {
    type: String,
    enum: ["pending_verification", "paid", "rejected", "failed", "refunded", "voided"],
    default: "pending_verification",
    required: true
  },
  verifiedAt: {
    type: Date,
    default: null
  },
  verifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  },
  verificationNote: {
    type: String,
    trim: true,
    maxlength: 500,
    default: ""
  }
}, {
  timestamps: true
});

paymentSchema.index(
  { transactionReference: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionReference: { $type: "string" } }
  }
);
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ status: 1, verifiedAt: -1 });

export const Payment = mongoose.model("Payment", paymentSchema);
