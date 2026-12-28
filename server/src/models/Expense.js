import mongoose from "mongoose";

const receiptSchema = new mongoose.Schema({
  contentType: {
    type: String,
    enum: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    required: true
  },
  data: {
    type: Buffer,
    required: true
  }
}, { _id: false });

const expenseSchema = new mongoose.Schema({
  expenseDate: {
    type: Date,
    required: true,
    index: true
  },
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
  journalEntryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "JournalEntry",
    required: true,
    unique: true
  },
  recurringScheduleId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "RecurringExpenseSchedule",
    default: null
  },
  scheduledMonth: {
    type: String,
    match: /^\d{4}-(0[1-9]|1[0-2])$/,
    default: null
  },
  receipt: {
    type: receiptSchema,
    default: null
  }
}, {
  timestamps: true
});

expenseSchema.index({ expenseDate: -1, createdAt: -1 });
expenseSchema.index(
  { recurringScheduleId: 1, scheduledMonth: 1 },
  {
    unique: true,
    partialFilterExpression: {
      recurringScheduleId: { $type: "objectId" },
      scheduledMonth: { $type: "string" }
    }
  }
);

export const Expense = mongoose.model("Expense", expenseSchema);
