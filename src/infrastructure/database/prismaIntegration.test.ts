import { describe, it, expect, beforeAll, afterAll } from "vitest";
import prisma, { disconnectDatabase } from "./prisma.js";
import { PrismaStudentRepository } from "./PrismaStudentRepository.js";
import { PrismaInvoiceRepository } from "./PrismaInvoiceRepository.js";
import { PrismaTransactionRepository } from "./PrismaTransactionRepository.js";
import { PrismaPaymentOrderRepository } from "./PrismaPaymentOrderRepository.js";
import { parseWibDateRange } from "../../domain/services/WibDateHelper.js";
import {
  CategoryType,
  InvoiceStatus,
  InvoiceType,
  PaymentMethod,
  PaymentOrderStatus,
} from "../../domain/enums/index.js";

const INTEGRATION_URL = process.env["INTEGRATION_DATABASE_URL"]?.trim();

function assertSafeLocalDatabaseUrl(url: string): void {
  const parsed = new URL(url);
  const allowedHosts = new Set(["localhost", "127.0.0.1", "postgres"]);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error(
      `REFUSING to run integration tests against non-local host "${parsed.hostname}". Only localhost/127.0.0.1/postgres is allowed.`
    );
  }
}

describe.runIf(Boolean(INTEGRATION_URL))("PostgreSQL 17 Repository Integration Tests", () => {
  const studentRepo = new PrismaStudentRepository();
  const invoiceRepo = new PrismaInvoiceRepository();
  const transactionRepo = new PrismaTransactionRepository();
  const paymentOrderRepo = new PrismaPaymentOrderRepository();

  let unitSdId: number;
  let adminUserId: number;
  let incomeCategoryId: number;
  let studentActiveId: number;

  beforeAll(async () => {
    assertSafeLocalDatabaseUrl(INTEGRATION_URL!);
    if (process.env["DATABASE_URL"]) {
      assertSafeLocalDatabaseUrl(process.env["DATABASE_URL"]);
    }

    // Seed isolated test fixtures
    const unit = await prisma.schoolUnit.create({
      data: { name: "SD Integration Test" },
    });
    unitSdId = unit.id;

    const admin = await prisma.user.create({
      data: {
        name: "Admin Integration",
        email: "admin-int@test.local",
        phoneNumber: "0890000001",
        password: "hashed-password-never-leak",
        role: "SUPER_ADMIN",
      },
    });
    adminUserId = admin.id;

    const cat = await prisma.category.create({
      data: {
        name: "SPP Integration",
        type: "INCOME",
        schoolUnitId: null,
      },
    });
    incomeCategoryId = cat.id;
  });

  afterAll(async () => {
    if (INTEGRATION_URL) {
      await prisma.paymentOrderItem.deleteMany({});
      await prisma.paymentOrder.deleteMany({});
      await prisma.transaction.deleteMany({});
      await prisma.invoice.deleteMany({});
      await prisma.student.deleteMany({});
      await prisma.category.deleteMany({});
      await prisma.user.deleteMany({});
      await prisma.schoolUnit.deleteMany({});
    }
    await disconnectDatabase();
  });

  it("PrismaStudentRepository excludes PPDB case-insensitively without PrismaClientValidationError", async () => {
    const active = await studentRepo.create(
      {
        studentNumber: "INT-SD-001",
        name: "Siswa Aktif",
        className: "1A",
        schoolUnitId: unitSdId,
        enrollmentYear: 2026,
        discountAmount: 0,
        discountEquipment: 0,
        discountExtracurricular: 0,
        registrationStatus: "BARU",
        isFullday: false,
        status: "ACTIVE",
      },
      {
        name: "Wali Aktif",
        email: "wali-aktif@test.local",
        phoneNumber: "0890000101",
        passwordHash: "secret_bcrypt_hash_1",
      }
    );
    studentActiveId = active.id;

    await studentRepo.create(
      {
        studentNumber: "INT-PPDB-001",
        name: "Calon PPDB Upper",
        className: "PPDB",
        schoolUnitId: unitSdId,
        enrollmentYear: 2026,
        discountAmount: 0,
        discountEquipment: 0,
        discountExtracurricular: 0,
        registrationStatus: "BARU",
        isFullday: false,
        status: "ACTIVE",
      },
      {
        name: "Wali PPDB 1",
        email: "wali-ppdb1@test.local",
        phoneNumber: "0890000102",
        passwordHash: "secret_bcrypt_hash_2",
      }
    );

    await studentRepo.create(
      {
        studentNumber: "INT-PPDB-002",
        name: "Calon PPDB Lower",
        className: "ppdb",
        schoolUnitId: unitSdId,
        enrollmentYear: 2026,
        discountAmount: 0,
        discountEquipment: 0,
        discountExtracurricular: 0,
        registrationStatus: "BARU",
        isFullday: false,
        status: "ACTIVE",
      },
      {
        name: "Wali PPDB 2",
        email: "wali-ppdb2@test.local",
        phoneNumber: "0890000103",
        passwordHash: "secret_bcrypt_hash_3",
      }
    );

    const nonPpdbList = await studentRepo.findAll({ schoolUnitId: unitSdId, excludePpdb: true });
    expect(nonPpdbList.map((s) => s.studentNumber)).toEqual(["INT-SD-001"]);

    const detailsNonPpdb = await studentRepo.findStudentsWithDetails({
      schoolUnitId: unitSdId,
      notClassName: "PPDB",
      status: "ACTIVE",
    });
    expect(detailsNonPpdb.map((s) => s.studentNumber)).toEqual(["INT-SD-001"]);
  });

  it("PrismaTransactionRepository handles BigInt (> 2.14B) sums and WIB half-open date intervals", async () => {
    // 2026-07-01 00:30 WIB == 2026-06-30T17:30:00Z (INSIDE July WIB)
    await prisma.transaction.create({
      data: {
        date: new Date("2026-06-30T17:30:00.000Z"),
        type: "INCOME",
        categoryId: incomeCategoryId,
        paymentMethod: "TRANSFER",
        amount: BigInt(1_500_000_000),
        description: "Early July WIB BigInt",
        schoolUnitId: unitSdId,
        recordedById: adminUserId,
      },
    });

    // 2026-07-31 23:30 WIB == 2026-07-31T16:30:00Z (INSIDE July WIB)
    await prisma.transaction.create({
      data: {
        date: new Date("2026-07-31T16:30:00.000Z"),
        type: "INCOME",
        categoryId: incomeCategoryId,
        paymentMethod: "CASH",
        amount: BigInt(1_500_000_000),
        description: "Late July WIB BigInt",
        schoolUnitId: unitSdId,
        recordedById: adminUserId,
      },
    });

    // 2026-08-01 00:30 WIB == 2026-07-31T17:30:00Z (OUTSIDE July WIB)
    await prisma.transaction.create({
      data: {
        date: new Date("2026-07-31T17:30:00.000Z"),
        type: "INCOME",
        categoryId: incomeCategoryId,
        paymentMethod: "CASH",
        amount: BigInt(500_000),
        description: "August WIB",
        schoolUnitId: unitSdId,
        recordedById: adminUserId,
      },
    });

    const range = parseWibDateRange("2026-07-01", "2026-07-31");
    const julyRows = await transactionRepo.findAll({
      schoolUnitId: unitSdId,
      startDate: range.startDate,
      endDateExclusive: range.endDateExclusive,
    });
    const julySummary = await transactionRepo.getSummary({
      schoolUnitId: unitSdId,
      startDate: range.startDate,
      endDateExclusive: range.endDateExclusive,
    });

    expect(julyRows).toHaveLength(2);
    expect(julySummary.totalIncome).toBe(3_000_000_000);
    expect(julySummary.totalExpense).toBe(0);
  });

  it("PrismaInvoiceRepository handles atomic installments, caps overpayment, prevents PAID deletion, and hides parent password", async () => {
    // 1. Partial installment: Rp 80,000 of Rp 200,000
    const part1 = await invoiceRepo.createOfflinePayment(
      {
        studentId: studentActiveId,
        invoiceType: InvoiceType.SPP,
        month: 7,
        year: 2026,
        baseAmount: 200000,
        discountApplied: 0,
        amount: 200000,
        status: InvoiceStatus.PENDING,
      },
      {
        type: CategoryType.INCOME,
        paymentMethod: PaymentMethod.CASH,
        amount: 80000,
        description: "Cicilan 1",
        schoolUnitId: unitSdId,
        recordedById: adminUserId,
      }
    );
    expect(part1.invoice.status).toBe(InvoiceStatus.PENDING);
    expect(await invoiceRepo.getPaidAmount(part1.invoice.id)).toBe(80000);

    // 2. Second payment with overpay Rp 500,000 -> capped to remaining Rp 120,000 and marks PAID
    const part2 = await invoiceRepo.createOfflinePayment(
      {
        studentId: studentActiveId,
        invoiceType: InvoiceType.SPP,
        month: 7,
        year: 2026,
        baseAmount: 200000,
        discountApplied: 0,
        amount: 200000,
        status: InvoiceStatus.PAID,
      },
      {
        type: CategoryType.INCOME,
        paymentMethod: PaymentMethod.TRANSFER,
        amount: 500000,
        description: "Pelunasan",
        schoolUnitId: unitSdId,
        recordedById: adminUserId,
      },
      part1.invoice.id
    );
    expect(part2.invoice.status).toBe(InvoiceStatus.PAID);
    expect(part2.transaction.amount).toBe(120000);
    expect(await invoiceRepo.getPaidAmount(part1.invoice.id)).toBe(200000);

    // 3. findAll must NOT expose parent password hash
    const listed = await invoiceRepo.findAll({ schoolUnitId: unitSdId });
    expect(listed.invoices.length).toBeGreaterThanOrEqual(1);
    const firstParent = listed.invoices[0]?.student?.parent as Record<string, unknown> | undefined;
    expect(firstParent).toBeDefined();
    expect("password" in (firstParent || {})).toBe(false);

    // 4. Deleting PAID invoice must fail; resetting to PENDING clears txs then delete succeeds
    await expect(invoiceRepo.delete(part1.invoice.id)).rejects.toThrow();

    await invoiceRepo.updateStatus(part1.invoice.id, InvoiceStatus.PENDING);
    expect(await invoiceRepo.getPaidAmount(part1.invoice.id)).toBe(0);

    await invoiceRepo.delete(part1.invoice.id);
    expect(await invoiceRepo.findById(part1.invoice.id)).toBeNull();
  });

  it("PrismaPaymentOrderRepository settles DOKU PaymentOrder idempotently without duplicate transactions", async () => {
    const order = await paymentOrderRepo.createOrderWithPendingInvoices({
      orderId: "DOKU-INT-2026-001",
      provider: "DOKU",
      studentId: studentActiveId,
      paymentMethod: "QRIS",
      expectedAmount: 200000,
      paymentUrl: "https://sandbox.doku.com/pay/test",
      items: [
        {
          month: 8,
          year: 2026,
          invoiceType: InvoiceType.SPP,
          baseAmount: 200000,
          discountApplied: 0,
          netInvoiceAmount: 200000,
          amountToPay: 200000,
        },
      ],
    });
    expect(order.status).toBe(PaymentOrderStatus.PENDING);
    expect(order.items).toHaveLength(1);

    const firstSettle = await paymentOrderRepo.settleOrderPaid({
      orderId: "DOKU-INT-2026-001",
      verifiedPaidAmount: 200000,
      gatewayRefId: "DOKU-REF-1",
      source: "Webhook",
    });
    expect(firstSettle.alreadyPaid).toBe(false);
    expect(firstSettle.order.status).toBe(PaymentOrderStatus.PAID);

    // Replay settlement must be idempotent (no duplicate income transaction!)
    const secondSettle = await paymentOrderRepo.settleOrderPaid({
      orderId: "DOKU-INT-2026-001",
      verifiedPaidAmount: 200000,
      gatewayRefId: "DOKU-REF-1",
      source: "StatusCheck",
    });
    expect(secondSettle.alreadyPaid).toBe(true);

    const invoiceId = order.items[0]!.invoiceId;
    const paidSum = await invoiceRepo.getPaidAmount(invoiceId);
    expect(paidSum).toBe(200000);

    const txRows = await prisma.transaction.findMany({ where: { invoiceId } });
    expect(txRows).toHaveLength(1);
    expect(txRows[0]?.paymentMethod).toBe("DOKU");
  });
});
