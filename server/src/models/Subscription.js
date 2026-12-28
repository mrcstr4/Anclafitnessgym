import mongoose from "mongoose";

const planSnapshotSchema = new mongoose.Schema({
  planId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "MembershipPlan",
    required: true
  },
  name: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: ["daily", "weekly", "monthly", "yearly"],
    required: true
  },
  durationCount: {
    type: Number,
    required: true,
    min: 1
  },
  priceCents: {
    type: Number,
    required: true,
    min: 0,
    validate: Number.isSafeInteger
  }
}, { _id: false });

const subscriptionSchema = new mongoose.Schema({
  memberId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  planSnapshot: {
    type: planSnapshotSchema,
    required: true
  },
  status: {
    type: String,
    enum: ["pending_verification", "active", "expired", "suspended", "cancelled"],
    default: "pending_verification",
    required: true
  },
  startsAt: {
    type: Date,
    default: null
  },
  expiresAt: {
    type: Date,
    default: null
  },
  renewalOf: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Subscription",
    default: null
  }
}, {
  timestamps: true
});

subscriptionSchema.index({ memberId: 1, status: 1, startsAt: 1, expiresAt: -1 });

export const Subscription = mongoose.model("Subscription", subscriptionSchema);
