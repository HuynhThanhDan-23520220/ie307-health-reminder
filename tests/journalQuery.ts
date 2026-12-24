// Mô phỏng truy vấn nhật ký có hai khóa sắp xếp và phân trang.
export function journalQuery(range: (from: number, to: number) => Promise<unknown>) {
  return {
    gte: () => ({
      lt: () => ({
        order: () => ({ order: () => ({ range }) }),
      }),
    }),
  };
}
