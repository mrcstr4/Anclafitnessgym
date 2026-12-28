import mongoose from "mongoose";

const chartOfAccountSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    maxlength: 20
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  type: {
    type: String,
    enum: ["asset", "liability", "equity", "revenue", "expense"],
    required: true
  },
  description: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ""
  },
  isActive: {
    type: Boolean,
    default: true
  },
  dataset: {
    type: String,
    enum: ["operational", "demo"],
    default: "operational",
    required: true
  }
}, {
  timestamps: true
});

chartOfAccountSchema.index({ dataset: 1, code: 1 }, { unique: true });
chartOfAccountSchema.index({ dataset: 1, type: 1, isActive: 1 });

export const ChartOfAccount = mongoose.model("ChartOfAccount", chartOfAccountSchema);
