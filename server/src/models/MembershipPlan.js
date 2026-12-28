import mongoose from "mongoose";

const membershipPlanSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500,
    default: ""
  },
  type: {
    type: String,
    required: true,
    enum: ["daily", "weekly", "monthly", "yearly"]
  },
  durationCount: {
    type: Number,
    required: true,
    min: 1,
    max: 365,
    validate: {
      validator: Number.isSafeInteger,
      message: "Duration count must be a whole number."
    }
  },
  priceCents: {
    type: Number,
    min: 0,
    default: null,
    validate: {
      validator: (value) => value === null || Number.isSafeInteger(value),
      message: "Price must be stored as whole centavos."
    }
  },
  status: {
    type: String,
    enum: ["draft", "active", "inactive"],
    default: "draft"
  }
}, {
  timestamps: true
});

membershipPlanSchema.pre("validate", function validatePublishedPrice() {
  if (this.status === "active" && this.priceCents === null) {
    this.invalidate("priceCents", "Set a price before publishing this plan.");
  }
});

membershipPlanSchema.index({ status: 1, type: 1 });

export const MembershipPlan = mongoose.model("MembershipPlan", membershipPlanSchema);
