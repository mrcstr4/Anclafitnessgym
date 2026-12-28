import mongoose from "mongoose";

const recurringExpenseScheduleSchema = new mongoose.Schema({
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  vendor: {
    type: String,
    trim: true,
    maxlength: 120,
    default: ""
  },
  amountCents: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isSafeInteger
  },
  expenseAccountId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "ChartOfAccount",
    required: true
  },
  creditAccountId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "ChartOfAccount",
    required: true
  },
  startMonth: {
    type: String,
    required: true,
    match: /^\d{4}-(0[1-9]|1[0-2])$/
  },
  dayOfMonth: {
    type: Number,
    required: true,
    min: 1,
    max: 28
  },
  isActive: {
    type: Boolean,
    default: true,
    required: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  }
}, {
  timestamps: true
});

recurringExpenseScheduleSchema.index({ isActive: 1, startMonth: 1 });

export const RecurringExpenseSchedule = mongoose.model("RecurringExpenseSchedule", recurringExpenseScheduleSchema);
