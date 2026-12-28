import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AccountingValidationError } from "../src/modules/accounting/accounting.validation.js";
import {
  validateCapitalContributionInput,
  validateFixedAssetInput,
  validateLiabilityTransactionInput,
  validateOpeningBalancesInput
} from "../src/modules/accounting/finance.validation.js";
import {
  liabilityBalanceDateFilter,
  normalBalanceCents
} from "../src/modules/accounting/finance.service.js";

test("capital contributions and fixed assets validate positive amounts and account IDs", () => {
  const assetAccountId = new mongoose.Types.ObjectId().toString();
  const creditAccountId = new mongoose.Types.ObjectId().toString();
  const contribution = validateCapitalContributionInput({
    entryDate: "2026-12-16",
    description: "Owner funding",
    amountCents: 50000000,
    assetAccountId
  });
  assert.equal(contribution.entryDate.toISOString(), "2026-12-15T16:00:00.000Z");
  assert.equal(contribution.amountCents, 50000000);

  const fixedAsset = validateFixedAssetInput({
    purchaseDate: "2026-12-01",
    name: "Treadmill",
    costCents: 12500000,
    assetAccountId,
    creditAccountId
  });
  assert.equal(fixedAsset.name, "Treadmill");
  assert.equal(fixedAsset.description, "");
  assert.throws(
    () => validateCapitalContributionInput({
      entryDate: "2026-12-16",
      description: "Invalid",
      amountCents: 0,
      assetAccountId
    }),
    AccountingValidationError
  );
});

test("liability transactions accept only proceeds or repayments", () => {
  const transaction = validateLiabilityTransactionInput({
    entryDate: "2026-12-16",
    transactionType: "repayment",
    description: "Loan installment",
    amountCents: 250000,
    liabilityAccountId: new mongoose.Types.ObjectId().toString(),
    assetAccountId: new mongoose.Types.ObjectId().toString()
  });
  assert.equal(transaction.transactionType, "repayment");
  assert.throws(
    () => validateLiabilityTransactionInput({
      entryDate: "2026-12-16",
      transactionType: "writeoff",
      description: "Invalid",
      amountCents: 100,
      liabilityAccountId: new mongoose.Types.ObjectId().toString(),
      assetAccountId: new mongoose.Types.ObjectId().toString()
    }),
    /proceeds or repayment/
  );
});

test("liability balance date filter includes the full Manila transaction date", () => {
  const filter = liabilityBalanceDateFilter(new Date("2026-12-15T16:00:00.000Z"));
  assert.deepEqual(filter, { $lt: new Date("2026-12-16T16:00:00.000Z") });
});

test("opening balances require a strictly balanced journal using valid account IDs", () => {
  const assetAccountId = new mongoose.Types.ObjectId().toString();
  const equityAccountId = new mongoose.Types.ObjectId().toString();
  const opening = validateOpeningBalancesInput({
    entryDate: "2026-01-01",
    lines: [
      { accountId: assetAccountId, debitCents: 50000000 },
      { accountId: equityAccountId, creditCents: 50000000 }
    ]
  });

  assert.equal(opening.lines.length, 2);
  assert.throws(
    () => validateOpeningBalancesInput({
      entryDate: "2026-01-01",
      lines: [
        { accountId: assetAccountId, debitCents: 50000000 },
        { accountId: equityAccountId, creditCents: 49999999 }
      ]
    }),
    /must balance/
  );
});

test("balance-sheet account totals use debit-normal assets and credit-normal liabilities and equity", () => {
  assert.equal(normalBalanceCents({ type: "asset" }, { debitCents: 50000, creditCents: 12000 }), 38000);
  assert.equal(normalBalanceCents({ type: "liability" }, { debitCents: 10000, creditCents: 30000 }), 20000);
  assert.equal(normalBalanceCents({ type: "equity" }, { debitCents: 5000, creditCents: 40000 }), 35000);
});
