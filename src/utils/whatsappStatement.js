import { APP_NAME, SYSTEM_WHATSAPP_DISPLAY, SYSTEM_WHATSAPP_E164 } from '../branding';
import { formatOrderDateTime, formatStatementDateTime } from './customerStatementData';

const RECENT_ORDERS_LIMIT = 8;

/**
 * يحوّل رقماً محلياً أو دولياً إلى صيغة واتساب بدون + (مثل 9705xxxxxxxx).
 * @returns {string|null}
 */
export function toWhatsAppDigits(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);

  if (digits.startsWith('970') || digits.startsWith('972')) {
    return digits.length >= 11 && digits.length <= 15 ? digits : null;
  }

  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    digits = `970${digits.slice(1)}`;
  }

  if (digits.length < 11 || digits.length > 15) return null;
  return digits;
}

/**
 * إنشاء رسالة مطالبة مالية مختصرة بالعربية
 */
function buildProfessionalArabicStatement({
  customer,
  orders = [],
  business,
  fmtMoney,
  totals,
  legacyDebtTotal = 0,
}) {
  const businessName = business?.businessName || APP_NAME;
  const customerName = customer?.name || 'العميل المحترم';
  const balance = Number(customer?.balance || 0);

  const lines = [];

  // التحية المباشرة
  lines.push(`السيد/ ${customerName} المحترم،`);
  lines.push('');
  lines.push(`نود تذكيركم بأن الرصيد المستحق عليكم لدى ${businessName} هو:`);
  lines.push('');
  lines.push(`**${fmtMoney(balance)}**`);
  lines.push('');
  lines.push('نرجو التكرم بتسوية المبلغ المستحق.');
  lines.push('');
  lines.push('شكراً لثقتكم وتعاونكم.');
  lines.push('');
  lines.push(businessName);

  return lines.join('\n');
}

/**
 * إنشاء رسالة مطالبة مالية مختصرة بالإنجليزية
 */
function buildProfessionalEnglishStatement({
  customer,
  orders = [],
  business,
  fmtMoney,
  totals,
  legacyDebtTotal = 0,
}) {
  const businessName = business?.businessName || APP_NAME;
  const customerName = customer?.name || 'Valued Customer';
  const balance = Number(customer?.balance || 0);

  const lines = [];

  // Direct greeting
  lines.push(`Dear ${customerName},`);
  lines.push('');
  lines.push(`This is a reminder that your outstanding balance with ${businessName} is:`);
  lines.push('');
  lines.push(`**${fmtMoney(balance)}**`);
  lines.push('');
  lines.push('Please settle the outstanding amount at your earliest convenience.');
  lines.push('');
  lines.push('Thank you for your trust and cooperation.');
  lines.push('');
  lines.push(businessName);

  return lines.join('\n');
}

/**
 * إنشاء رسالة كشف حساب احترافية (دعم العربية والإنجليزية)
 *
 * @param {Object} params - معاملات الدالة
 * @param {Object} params.customer - بيانات العميل (الاسم، الرصيد، إلخ)
 * @param {Array} params.orders - قائمة الطلبات
 * @param {Object} params.business - بيانات الشركة (اسم الشركة)
 * @param {Function} params.fmtMoney - دالة تنسيق المال
 * @param {Object} params.totals - الإجماليات (totalPurchases, totalCash, totalDiscounts, إلخ)
 * @param {number} params.legacyDebtTotal - الدين القديم
 * @param {string} params.language - اللغة ('ar' للعربية، 'en' للإنجليزية) - الافتراضي 'ar'
 *
 * @returns {string} نص الرسالة المُجهّز للإرسال عبر واتساب
 *
 * @example
 * const text = buildCustomerStatementWhatsAppText({
 *   customer: { name: 'محمد أحمد', balance: 196 },
 *   orders: [...],
 *   business: { businessName: 'ليالي كافيه' },
 *   fmtMoney: (amount) => `${amount} ₪`,
 *   totals: { totalPurchases: 500, totalCash: 304, totalDiscounts: 0 },
 *   legacyDebtTotal: 0,
 *   language: 'ar'
 * });
 */
export function buildCustomerStatementWhatsAppText({
  customer,
  orders = [],
  business,
  fmtMoney,
  totals,
  legacyDebtTotal = 0,
  language = 'ar', // 'ar' for Arabic, 'en' for English
}) {
  // استخدام الرسالة الاحترافية الجديدة
  if (language === 'en') {
    return buildProfessionalEnglishStatement({
      customer,
      orders,
      business,
      fmtMoney,
      totals,
      legacyDebtTotal,
    });
  }

  // الافتراضي: العربية
  return buildProfessionalArabicStatement({
    customer,
    orders,
    business,
    fmtMoney,
    totals,
    legacyDebtTotal,
  });
}

/**
 * الرسالة القديمة البسيطة (للتوافق مع الكود القديم - يمكن إزالتها لاحقاً)
 * @deprecated استخدم buildCustomerStatementWhatsAppText بدلاً منها
 */
export function buildSimpleCustomerStatementWhatsAppText({
  customer,
  orders = [],
  business,
  fmtMoney,
  totals,
  legacyDebtTotal = 0,
}) {
  const businessName = business?.businessName || APP_NAME;
  const balance = Number(customer?.balance || 0);
  const lines = [
    `كشف حساب — ${businessName}`,
    `العميل: ${customer?.name || '—'}`,
    `التاريخ: ${formatStatementDateTime(new Date())}`,
    '',
    `الرصيد المستحق: ${fmtMoney(balance)}`,
  ];

  if (legacyDebtTotal > 0) {
    lines.push(`منها دين قديم: ${fmtMoney(legacyDebtTotal)}`);
  }

  if (totals) {
    lines.push(`عدد الطلبات: ${totals.orderCount}`);
    lines.push(`إجمالي المشتريات: ${fmtMoney(totals.totalPurchases || 0)}`);
    if (Number(totals.totalDiscounts) > 0) {
      lines.push(`إجمالي الخصومات: ${fmtMoney(totals.totalDiscounts)}`);
    }
  }

  const recent = orders.slice(0, RECENT_ORDERS_LIMIT);
  if (recent.length) {
    lines.push('', 'آخر الطلبات:');
    for (const order of recent) {
      const debt = Number(order.debtAmount || 0);
      const debtNote = debt > 0 ? ` · دين ${fmtMoney(debt)}` : '';
      lines.push(
        `• #${order.orderNumber || '—'} · ${formatOrderDateTime(order)} · ${fmtMoney(order.total || 0)}${debtNote}`
      );
    }
    if (orders.length > recent.length) {
      lines.push(`… و${orders.length - recent.length} طلبات أقدم في السجل`);
    }
  }

  lines.push('', `للاستفسار أو السداد: واتساب ${SYSTEM_WHATSAPP_DISPLAY}`);
  return lines.join('\n');
}

export function buildCustomerStatementWhatsAppUrl(customerPhone, text) {
  const digits = toWhatsAppDigits(customerPhone);
  if (!digits || !text) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function systemWhatsAppChatUrl(text) {
  const body = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${SYSTEM_WHATSAPP_E164}${body}`;
}
