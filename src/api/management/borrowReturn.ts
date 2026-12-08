import type { BorrowInput, BorrowRecord } from "../../types";
import { MAX_BORROWED_BOOKS } from "../../utils/constants";
import { copy, database, findBook, findStudent, wait } from "./store";
import { booksApi } from "./books";
import { studentsApi } from "./students";
import { FINE_RULES } from "../../utils/constants";

/** Borrowing and returning API methods. */
export const borrowReturnApi = {
  getStudents: studentsApi.getAll,
  getBooks: booksApi.getAll,

  async getRecords(): Promise<BorrowRecord[]> {
    return wait(database.borrowRecords.map(copy));
  },

  async borrow(input: BorrowInput): Promise<BorrowRecord> {
    if (input.numberOfBooks <= 0) throw new Error("Number of books must be greater than 0");
    findStudent(input.studentId);
    const book = findBook(input.bookId);
    if (book.availableQuantity < input.numberOfBooks) throw new Error("Insufficient available quantity");

    const currentCount = database.borrowRecords
      .filter((record) => record.studentId === input.studentId && record.returnDate === null)
      .reduce((total, record) => total + record.numberOfBooks, 0);
    if (currentCount + input.numberOfBooks > MAX_BORROWED_BOOKS) {
      throw new Error(`Student cannot borrow more than ${MAX_BORROWED_BOOKS} books`);
    }

    book.availableQuantity -= input.numberOfBooks;
    const record: BorrowRecord = {
      borrowRecordId: Math.max(0, ...database.borrowRecords.map((item) => item.borrowRecordId)) + 1,
      borrowDate: input.borrowDate ?? new Date().toISOString().slice(0, 10),
      dueDate: input.dueDate ?? null,
      returnDate: null,
      overdueDays: 0,
      fineAmount: 0,
      numberOfBooks: input.numberOfBooks,
      studentId: input.studentId,
      bookId: input.bookId,
    };
    database.borrowRecords.push(record);
    return wait(copy(record));
  },

  async return(input: BorrowInput): Promise<BorrowRecord> {
    if (input.numberOfBooks <= 0) throw new Error("Number of books must be greater than 0");
    findStudent(input.studentId);
    const book = findBook(input.bookId);
    const record = database.borrowRecords.find(
      (item) => item.studentId === input.studentId && item.bookId === input.bookId && item.returnDate === null && item.numberOfBooks > 0,
    );
    if (!record) throw new Error("No active borrow record found for this book");
    if (input.numberOfBooks > record.numberOfBooks) throw new Error("Return quantity exceeds currently borrowed quantity");

    const returnDate = input.returnDate ?? new Date().toISOString().slice(0, 10);
    const overdueDays = record.dueDate
      ? Math.max(0, Math.floor((new Date(`${returnDate}T00:00:00`).getTime() - new Date(`${record.dueDate}T00:00:00`).getTime()) / 86_400_000))
      : 0;
    const fineRule = FINE_RULES.find(({ min, max }) => overdueDays >= min && overdueDays <= max);
    const assessedFine = (fineRule?.amount ?? 0) * input.numberOfBooks;
    record.numberOfBooks -= input.numberOfBooks;
    book.availableQuantity += input.numberOfBooks;
    record.overdueDays = Math.max(record.overdueDays ?? 0, overdueDays);
    record.fineAmount = (record.fineAmount ?? 0) + assessedFine;
    record.outstandingFineAmount = (record.outstandingFineAmount ?? 0) + (input.finePaymentStatus === "UNPAID" ? assessedFine : 0);
    record.paymentStatus = assessedFine === 0 ? "NONE" : input.finePaymentStatus ?? "UNPAID";
    const student = findStudent(input.studentId);
    student.fineAmount += assessedFine;
    if (input.finePaymentStatus === "UNPAID") student.outstandingFineAmount += assessedFine;
    if (input.finePaymentStatus === "PAID" && assessedFine > 0) {
      database.payments.push({
        paymentId: Math.max(0, ...database.payments.map((payment) => payment.paymentId)) + 1,
        studentId: student.studentId,
        amount: assessedFine,
        paymentDate: returnDate,
        note: `Paid during return of borrow record #${record.borrowRecordId}`,
      });
    }
    if (record.numberOfBooks === 0) {
      record.returnDate = returnDate;
    }
    return wait(copy(record));
  },
};
