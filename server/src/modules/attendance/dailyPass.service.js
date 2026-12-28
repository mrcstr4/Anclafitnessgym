import mongoose from "mongoose";
import { DailyPassSale } from "../../models/DailyPassSale.js";
import { Payment } from "../../models/Payment.js";
import { PaymentMethod } from "../../models/PaymentMethod.js";
import { User } from "../../models/User.js";
import { postOperationalRevenue } from "../accounting/revenuePosting.service.js";

export class DailyPassError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function createDailyPassSale({
  memberId,
  walkInName,
  guestCount,
  amountCents,
  paymentMethodId,
  transactionReference,
  adminId,
  now = new Date()
}) {
  const session = await DailyPassSale.startSession();
  const saleId = new mongoose.Types.ObjectId();
  let sale;

  try {
    await session.withTransaction(async () => {
      const paymentMethod = await PaymentMethod.findOne({
        _id: paymentMethodId,
        isActive: true
      }).session(session);
      if (!paymentMethod) {
        throw new DailyPassError(404, "PAYMENT_METHOD_NOT_AVAILABLE", "That payment method is not active.");
      }

      let member = null;
      if (memberId) {
        member = await User.findOne({
          _id: memberId,
          role: "member",
          status: "active"
        }).session(session);
        if (!member) {
          throw new DailyPassError(404, "MEMBER_NOT_AVAILABLE", "That member account is unavailable.");
        }
      }

      if (transactionReference) {
        const [existingPayment, existingDailyPass] = await Promise.all([
          Payment.exists({ transactionReference }).session(session),
          DailyPassSale.exists({ transactionReference }).session(session)
        ]);
        if (existingPayment || existingDailyPass) {
          throw new DailyPassError(409, "DUPLICATE_TRANSACTION_REFERENCE", "That transaction reference has already been recorded.");
        }
      }

      const journalEntry = await postOperationalRevenue({
        amountCents,
        entryDate: now,
        methodName: paymentMethod.name,
        memo: `${guestCount} daily pass admission${guestCount === 1 ? "" : "s"}`,
        recordedBy: adminId,
        source: "daily_pass",
        sourceKey: `daily-pass:${saleId}`,
        session
      });
      const [createdSale] = await DailyPassSale.create([{
        _id: saleId,
        memberId: member?._id || null,
        walkInName: member ? null : walkInName,
        guestCount,
        amountCents,
        paymentMethodId: paymentMethod._id,
        paymentMethodName: paymentMethod.name,
        transactionReference,
        soldAt: now,
        recordedBy: adminId,
        journalEntryId: journalEntry._id
      }], { session });
      sale = createdSale;
    });
  } finally {
    await session.endSession();
  }

  return sale;
}
