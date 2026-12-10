# إضافة خيار اللغة لرسائل واتساب

## نظرة عامة
هذا الدليل يوضح كيفية إضافة خيار لاختيار اللغة (العربية/الإنجليزية) عند إرسال كشف الحساب عبر واتساب.

## الخطوات

### 1. إضافة متغير حالة للغة
في مكون `CustomersView.js`، أضف متغير حالة لتخزين اللغة المختارة:

```javascript
const [statementLanguage, setStatementLanguage] = useState('ar'); // 'ar' or 'en'
```

### 2. إضافة زر لاختيار اللغة
أضف أزرار أو قائمة منسدلة لاختيار اللغة بجانب زر "إرسال عبر واتساب":

```jsx
<div className="flex gap-2">
  <button
    type="button"
    onClick={() => setStatementLanguage('ar')}
    className={`px-3 py-2 rounded-xl text-xs font-medium ${
      statementLanguage === 'ar'
        ? 'bg-primary text-white'
        : 'bg-gray-100 text-gray-600'
    }`}
  >
    عربي
  </button>
  <button
    type="button"
    onClick={() => setStatementLanguage('en')}
    className={`px-3 py-2 rounded-xl text-xs font-medium ${
      statementLanguage === 'en'
        ? 'bg-primary text-white'
        : 'bg-gray-100 text-gray-600'
    }`}
  >
    English
  </button>
</div>
```

### 3. تمرير اللغة إلى دالة إنشاء الرسالة
عدّل دالة `handleSendStatementWhatsApp` لتمرير معامل `language`:

```javascript
const handleSendStatementWhatsApp = () => {
  if (!detailCustomer) return;
  const phone = String(detailCustomer.phone || '').trim();
  if (!phone) {
    alert('أضف رقم جوال العميل أولاً حتى يُرسل الكشف على واتسابه.');
    return;
  }
  const text = buildCustomerStatementWhatsAppText({
    customer: detailCustomer,
    orders: customerOrders,
    business: businessProfile,
    fmtMoney,
    totals: statementTotals,
    legacyDebtTotal,
    language: statementLanguage, // أضف هذا السطر
  });
  const url = buildCustomerStatementWhatsAppUrl(phone, text);
  if (!url) {
    alert('رقم جوال العميل غير صالح. اكتبه مثل 059xxxxxxx');
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
};
```

### 4. الحفاظ على تفضيل اللغة (اختياري)
لحفظ تفضيل اللغة في localStorage:

```javascript
useEffect(() => {
  const savedLang = localStorage.getItem('statementLanguage');
  if (savedLang) {
    setStatementLanguage(savedLang);
  }
}, []);

useEffect(() => {
  localStorage.setItem('statementLanguage', statementLanguage);
}, [statementLanguage]);
```

## مثال كامل

```jsx
// في دالة render، بجانب زر إرسال واتساب
<div className="flex items-center gap-2">
  <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
    <button
      type="button"
      onClick={() => setStatementLanguage('ar')}
      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
        statementLanguage === 'ar'
          ? 'bg-white shadow text-primary'
          : 'text-gray-500'
      }`}
    >
      عربي
    </button>
    <button
      type="button"
      onClick={() => setStatementLanguage('en')}
      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
        statementLanguage === 'en'
          ? 'bg-white shadow text-primary'
          : 'text-gray-500'
      }`}
    >
      EN
    </button>
  </div>
  <button
    type="button"
    onClick={handleSendStatementWhatsApp}
    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-white text-xs font-medium hover:opacity-90"
    style={{ backgroundColor: '#128C7E', fontFamily: FONT_UI }}
  >
    <MessageCircle size={14} />
    إرسال عبر واتساب
  </button>
</div>
```

## ملاحظات
- اللغة الافتراضية هي العربية (`'ar'`)
- إذا لم يتم تمرير معامل `language`، ستستخدم الدالة العربية تلقائياً
- هذا التعديل اختياري - النظام يعمل بدون هذه الإضافة
