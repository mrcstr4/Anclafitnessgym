import mongoose from "mongoose";

const accountingPeriodSchema = new mongoose.Schema({
  year: {
    type: Number,
    required: true,
    min: 2000,
    max: 9999
  },
  month: {
    type: Number,
    required: true,
    min: 1,
    max: 12
  },
  status: {
    type: String,
    enum: ["open", "closed"],
    default: "open",
    required: true
  },
  closedAt: {
    type: Date,
    default: null
  },
  closedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  },
  lockVersion: {
    type: Number,
    default: 0,
    min: 0
  }
}, {
  timestamps: true
});

accountingPeriodSchema.index({ year: 1, month: 1 }, { unique: true });
accountingPeriodSchema.index({ status: 1, year: -1, month: -1 });

export const AccountingPeriod = mongoose.model("AccountingPeriod", accountingPeriodSchema);
