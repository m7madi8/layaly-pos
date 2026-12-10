import { toWhatsAppDigits, buildCustomerStatementWhatsAppUrl, buildCustomerStatementWhatsAppText } from './whatsappStatement';

describe('toWhatsAppDigits', () => {
  test('normalizes a local Palestinian mobile', () => {
    expect(toWhatsAppDigits('0595360982')).toBe('970595360982');
    expect(toWhatsAppDigits('+970 59 536 0982')).toBe('970595360982');
    expect(toWhatsAppDigits('00970595360982')).toBe('970595360982');
  });

  test('rejects empty or too-short numbers', () => {
    expect(toWhatsAppDigits('')).toBeNull();
    expect(toWhatsAppDigits('123')).toBeNull();
  });
});

describe('buildCustomerStatementWhatsAppUrl', () => {
  test('opens a chat with the customer and the text', () => {
    const url = buildCustomerStatementWhatsAppUrl('0591111111', 'كشف حساب');
    expect(url).toBe('https://wa.me/970591111111?text=%D9%83%D8%B4%D9%81%20%D8%AD%D8%B3%D8%A7%D8%A8');
  });
});

describe('buildCustomerStatementWhatsAppText', () => {
  test('generates concise Arabic statement', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'محمد زوم', balance: 2097.30 },
      orders: [],
      business: { businessName: 'Layaly Cafe' },
      fmtMoney: (amount) => `${amount.toFixed(2)} ₪`,
      totals: { totalPurchases: 500, totalCash: 304, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).toContain('السيد/ محمد زوم المحترم');
    expect(text).toContain('نود تذكيركم بأن الرصيد المستحق عليكم');
    expect(text).toContain('Layaly Cafe');
    expect(text).toContain('2097.30 ₪');
    expect(text).toContain('نرجو التكرم بتسوية المبلغ المستحق');
    expect(text).toContain('شكراً لثقتكم وتعاونكم');
  });

  test('generates concise English statement', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'John Doe', balance: 2097.30 },
      orders: [],
      business: { businessName: 'Layali Cafe' },
      fmtMoney: (amount) => `$${amount.toFixed(2)}`,
      totals: { totalPurchases: 500, totalCash: 304, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'en',
    });

    expect(text).toContain('Dear John Doe');
    expect(text).toContain('outstanding balance');
    expect(text).toContain('Layali Cafe');
    expect(text).toContain('$2097.30');
    expect(text).toContain('settle the outstanding amount');
    expect(text).toContain('Thank you for your trust');
  });

  test('handles customer with zero balance', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'فاطمة حسن', balance: 0 },
      orders: [],
      business: { businessName: 'ليالي كافيه' },
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 0, totalCash: 0, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).toContain('السيد/ فاطمة حسن المحترم');
    expect(text).toContain('0 ₪');
  });

  test('handles customer with completely different name', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'شركة الأفق للتجارة', balance: 1500 },
      orders: [],
      business: { businessName: 'مؤسسة النور' },
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 1500, totalCash: 400, totalDiscounts: 200 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).toContain('السيد/ شركة الأفق للتجارة المحترم');
    expect(text).toContain('مؤسسة النور');
    expect(text).toContain('1500 ₪');
  });

  test('does not include purchase details', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'أحمد محمد', balance: 300 },
      orders: [],
      business: { businessName: 'ليالي كافيه' },
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 300, totalCash: 0, totalDiscounts: 0 },
      legacyDebtTotal: 100,
      language: 'ar',
    });

    expect(text).not.toContain('إجمالي المشتريات');
    expect(text).not.toContain('إجمالي المدفوعات');
    expect(text).not.toContain('الدين القديم');
  });

  test('does not include recent orders', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'خالد علي', balance: 100 },
      orders: [
        { orderNumber: '1001', total: 50, debtAmount: 50, timestamp: new Date() },
        { orderNumber: '1002', total: 100, debtAmount: 50, timestamp: new Date() },
      ],
      business: { businessName: 'ليالي كافيه' },
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 150, totalCash: 50, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).not.toContain('آخر الطلبات');
    expect(text).not.toContain('طلب #1001');
    expect(text).not.toContain('طلب #1002');
  });

  test('does not include date or time', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'سعيد إبراهيم', balance: 50 },
      orders: [],
      business: { businessName: 'مطعم الشيف' },
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 50, totalCash: 0, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).not.toContain('التاريخ');
    expect(text).not.toContain('حتى تاريخ');
  });

  test('does not include WhatsApp number', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'علي محمد', balance: 100 },
      orders: [],
      business: { businessName: 'ليالي كافيه' },
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 100, totalCash: 0, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).not.toContain('واتساب');
    expect(text).not.toContain('WhatsApp');
  });

  test('handles missing customer name gracefully', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { balance: 100 },
      orders: [],
      business: { businessName: 'ليالي كافيه' },
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 100, totalCash: 0, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).toContain('السيد/ العميل المحترم');
  });

  test('handles missing business name gracefully', () => {
    const text = buildCustomerStatementWhatsAppText({
      customer: { name: 'علي محمد', balance: 100 },
      orders: [],
      business: {},
      fmtMoney: (amount) => `${amount} ₪`,
      totals: { totalPurchases: 100, totalCash: 0, totalDiscounts: 0 },
      legacyDebtTotal: 0,
      language: 'ar',
    });

    expect(text).toContain('ليالي كافيه'); // APP_NAME fallback
  });
});
