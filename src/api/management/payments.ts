import type { PaymentInput, PaymentRecord, Student } from "../../types";
import { copy, database, findStudent, wait } from "./store";

export const paymentsApi = {
  async getOutstandingStudents(): Promise<Student[]> {
    return wait(database.students.filter((student) => student.outstandingFineAmount > 0).map(copy));
  },

  async getAll(): Promise<PaymentRecord[]> {
    return wait(database.payments.map(copy));
  },

  async pay(input: PaymentInput): Promise<PaymentRecord> {
    const student = findStudent(input.studentId);
    if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("Payment amount must be greater than zero.");
    if (input.amount > student.outstandingFineAmount) throw new Error("Payment cannot exceed the outstanding balance.");
    student.outstandingFineAmount = Math.max(0, student.outstandingFineAmount - input.amount);
    const payment: PaymentRecord = {
      paymentId: Math.max(0, ...database.payments.map((item) => item.paymentId)) + 1,
      studentId: student.studentId,
      amount: input.amount,
      paymentDate: input.paymentDate ?? new Date().toISOString().slice(0, 10),
      note: input.note,
    };
    database.payments.push(payment);
    return wait(copy(payment));
  },
};
