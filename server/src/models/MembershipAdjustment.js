import mongoose from "mongoose";

const membershipAdjustmentSchema = new mongoose.Schema({
  subscriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Subscription",
    required: true
  },
  memberId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  adminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  days: {
    type: Number,
    required: true,
    min: 1,
    max: 365,
    validate: Number.isSafeInteger
  },
  reason: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  previousExpiresAt: {
    type: Date,
    required: true
  },
  adjustedExpiresAt: {
    type: Date,
    required: true
  }
}, {
  timestamps: true
});

membershipAdjustmentSchema.index({ subscriptionId: 1, createdAt: -1 });

export const MembershipAdjustment = mongoose.model("MembershipAdjustment", membershipAdjustmentSchema);
