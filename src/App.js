import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import { APP_NAME, APP_TAGLINE, APP_LOGO, resolveAppLogo, FONT_UI, FONT_HEADING, theme } from './branding';
import { fmtMoney, fmtMoneyPlain, orderFilterLabel, orderStatusLabel, categoryLabel, paymentMethodLabel, paymentTypeLabel, expenseCategoryLabel, expenseFilterLabel, reportFilterLabel, expensePaymentSourceLabel as fmtExpenseSource } from './i18n';
import {
  OPERATING_EXPENSE_CATEGORIES,
  PURCHASE_CATEGORY,
  resolveExpenseSection,
  parseExpenseDate,
  defaultExpenseForm,
  isSupplierPaymentForm,
  isEmployeeBenefitForm,
  isPayrollStaffLinkedCategory,
} from './expenseConfig';
import SupplierTraderDetailModal, { SupplierPaymentFields } from './components/SupplierTraderDetailModal';
import EmployeeBenefitFields from './components/EmployeeBenefitFields';
import ExpensePaymentSourceFields from './components/ExpensePaymentSourceFields';
import PayrollAdvanceExpenseFields, { PAYROLL_NEW_ACCRUAL_OPTION } from './components/PayrollAdvanceExpenseFields';
import PurchasePaymentFields from './components/PurchasePaymentFields';
import EmployeeBenefitsPanel from './components/EmployeeBenefitsPanel';
import {
  executeSupplierPayment,
  reverseSupplierPaymentInTransaction,
} from './services/supplierPaymentService';
import {
  listActiveSuppliers,
  removeSupplierProfile,
  updateSupplierProfile,
} from './services/supplierProfileService';
import { executePurchase, reversePurchaseEffectsInTransaction } from './services/purchaseService';
import { executeOperatingExpense, reverseOperatingExpenseInTransaction, resolvePaymentSourceFromExpense } from './services/operatingExpenseService';
import { withdrawFromVault } from './services/vaultService';
import {
  recordEmployeePosDebtInTransaction,
  cancelEmployeePosDebtForOrderInTransaction,
} from './services/employeeLedgerService';
import {
  resolvePaymentSourceFromForm,
  assertExpensePaymentSourceSelected,
  PAYMENT_SOURCE_DRAWER,
  legacyMethodToPaymentSource,
  paymentSourceToLegacyMethod,
} from './utils/expensePaymentSource';
import {
  PURCHASE_PAYMENT_CASH,
  PURCHASE_PAYMENT_VAULT,
  purchasePaymentMethodLabel,
  normalizePurchasePaymentMethod,
} from './utils/purchasePayment';
import { syncEmployeeBenefitExpenses } from './services/employeeBenefitService';
import { ensureDefaultStaffMembers, updateStaffBenefitLimit, uniqueStaffMembersByName } from './services/staffMembersService';
import { findDuplicateCustomer, normalizeCustomerName } from './utils/customerIdentity';
import {
  isEmployeeBenefitExpense,
  sumApprovedBenefitsUsage,
  evaluateEmployeeBenefitPreview,
  normalizeBenefitType,
  BENEFIT_TYPE_CASH,
} from './utils/employeeBenefitAccounting';
import {
  staffAllowsEmployeeAdvance,
  staffAllowsEmployeeBenefit,
} from './utils/staffPermissions';
import { getCashDayKey } from './utils/cashDayPeriod';
import { resolveDailyCashGate } from './utils/cashDayGate';
import {
  isSupplierPaymentExpense,
  roundMoney,
  sumReportExpenses,
  resolveSupplierOutstandingBalance,
  computeTotalOutstandingSupplierPayable,
  computeTotalOutstandingFromStoredBalances,
  SUPPLIER_PAYMENT_CASH,
  SUPPLIER_PAYMENT_VAULT,
  normalizeSupplierPaymentMethod,
} from './utils/supplierAccounting';
import PosProductCard from './components/PosProductCard';
import PosCart from './components/PosCart';
import { PaymentChooserSheet, CashSheet, MixedSheet, CardSheet } from './components/PosPaymentSheets';
import CustomersView from './components/CustomersView';
import OpenBillsPanel from './components/OpenBillsPanel';
import CashShiftView from './components/CashShiftView';
import VaultView from './components/VaultView';
import VaultPinScreen from './components/VaultPinScreen';
import DailyCashOpenModal from './components/DailyCashOpenModal';
import DailyArchivePanel from './components/DailyArchivePanel';
import { closeBusinessDay, recordBusinessDayAdjustment } from './services/businessDayService';
import { recordCustomerDebtPayment } from './services/customerPaymentService';
import { migrateEmployeeProfilesV1 } from './services/migrateEmployeeProfiles';
import { useShiftOverdueWarning } from './hooks/useShiftOverdueWarning';
import {
  applyInventoryLayerUpdates,
  legacyProductCogs,
  planInventoryLayersFifo,
  planInventoryLayersLifoRestore,
} from './services/inventoryLayerService';
import RemoveTestSalesModal from './components/RemoveTestSalesModal';
import RemoveOldPlaystationModal from './components/RemoveOldPlaystationModal';
import SystemResetModal from './components/SystemResetModal';
import DisasterRecoveryPanel from './components/DisasterRecoveryPanel';
import { applyPosPricingToCartItem } from './utils/employeePricing';
import { assertStaffOnDutyForShift } from './utils/shiftOnDuty';
import { openShiftNeedsOnDutyAssignment } from './utils/shiftOnDuty';
import OnDutyAssignmentModal from './components/OnDutyAssignmentModal';
import { externalHookahCartItemId, selectHookahExternalCheckoutProducts } from './utils/hookahExternalSale';
import { MENU_CATEGORIES, mergeMenuCategories, buildPosMenuTabs, classifyDrinkCategory, isSystemServiceProduct, buildSystemServiceProduct } from './productAssets';
import { ShoppingCart, Package, BarChart3, FileText, User, Search, Plus, X, DollarSign, ShoppingBag, AlertCircle, Upload, Printer, LogOut, Settings, Calendar, Clock, Trash2, TrendingDown, Users, Calculator, Pencil, Download, Eye, EyeOff, Menu, ChevronDown, ChevronUp, Bell, Truck, Wallet, Landmark, PauseCircle, Check, CreditCard } from 'lucide-react';
import { friendlyError } from './utils/friendlyError';
import { normalizeDocId, assertDocId, assertFirestoreDocRef } from './utils/firestoreIds';

import {
  auth,
  db,
  isDemoMode,
  isFirebaseConfigured,
  isCloudUnavailable,
  firebaseConnectionInfo,
  collection,
  addDoc,
  getDocs,
  getDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  where,
  limit,
  startAfter,
  serverTimestamp,
  onSnapshot,
  setDoc,
  runTransaction,
  writeBatch,
  onAuthStateChanged,
  signInWithAdminPassword,
  signInWithCashierPassword,
  signOut,
  setFirestoreMetricsPage,
  getFirestoreReadMetrics,
  getActiveSharedListenerCount,
} from './firebaseClient';
import { clearFirestoreClientSessionState } from './services/firestoreSessionCleanup';
import { Timestamp } from 'firebase/firestore';
import { sharedOnSnapshot } from './services/firestoreSharedListeners';
import {
  attachProductCatalog,
  patchProductInCatalog,
  removeProductFromCatalog,
  refreshProductsForSale,
} from './services/localFirst/productCatalogStore';
import {
  loadCustomersPage,
  searchCustomers,
  upsertCustomerLocal,
  removeCustomerLocal,
  getCustomersLocal,
  customersHasMore as customersDirectoryHasMore,
  loadAllCustomersWithPositiveBalance,
  fetchCustomerAuthoritative,
  invalidateCustomerDebtorSummary,
} from './services/localFirst/customerDirectoryStore';
import { mergeCustomerDirectoryRows } from './services/localFirst/customerDirectoryMerge';
import {
  loadSuppliersPage,
  upsertSupplierLocal,
  getSuppliersLocal,
  suppliersHasMore as suppliersDirectoryHasMore,
} from './services/localFirst/supplierDirectoryStore';
import { loadDashboardWeekSummaries, getWeeklySalesChartData } from './services/localFirst/dashboardMetricsStore';
import {
  loadDashboardTodayMetrics,
} from './services/localFirst/dashboardTodayMetricsStore';
import { fetchAllActiveOrders } from './services/localFirst/activeOrdersStore';
import {
  invalidateAfterExpenseMutation,
  invalidateAfterBusinessDayClose,
  invalidateAfterOrderMutation,
} from './services/localFirst/financialCacheInvalidation';
import {
  fetchTradersPurchaseTotalSnapshot,
  previewSupplierReconciliation,
  applySupplierBalanceCorrection,
  invalidateSupplierExpensePages,
} from './services/supplierExpenseReads';
import {
  resolveOrdersQuerySpec,
  resolveEmployeePosOpenOrdersSpec,
  mergeOrdersById,
  mapOrderSnapshot,
  ORDERS_PAGE_SIZE,
  ORDERS_DASHBOARD_LIMIT,
  ORDERS_REPORTS_LIMIT,
} from './utils/firestoreOrderQueries';
import { DAY_SUMMARY_STATE } from './utils/dashboardSummaries';
import { describeReportDataCoverage } from './utils/reportsOrdersCoverage';
import { getDashboardPeriodLabels } from './utils/dashboardPeriodLabels';
import {
  needsProductsListener,
  needsStaffListener,
  needsExpensesListener,
  needsSuppliersListener,
  needsCustomersListener,
  needsVaultListener,
  needsCashShiftsListener,
  needsEmployeeBenefitsListener,
  expensesListenerLimit,
} from './utils/firestoreViewDataPolicy';
import { fileToStoredDataUrl } from './utils/fileToDataUrl';
import {
  hasLocalDemoData,
  migrateLocalDemoToFirebase,
  wasDemoMigratedForUser,
} from './migrateDemoToFirebase';
import CloudConfigRequired from './components/CloudConfigRequired';
import { mapFirebaseAuthError } from './authErrors';
import IosInstallHint from './components/IosInstallHint';
import WeightEntryModal from './components/WeightEntryModal';
import ServicePriceModal from './components/ServicePriceModal';
import PlayStationPanel from './components/PlayStationPanel';
import ExternalAssetsPanel from './components/ExternalAssetsPanel';
import {
  createExternalAsset,
  checkoutExternalAsset,
  returnExternalAsset,
  assetMovementRef,
} from './services/externalAssetsService';
import { ensureStarterProducts, ensureStarterAssets, ensureTobaccoImage, ensurePlaystationPricing, ensureSystemServiceProduct } from './services/starterProducts';
import { ensureDrinkCategoriesSplit } from './services/drinkCategoriesMigration';
import { effectiveDebt, debtDeltasByCustomer, replaceOrderDebtEntry, diffOrders } from './utils/orderAccounting';
import {
  computeTotalOutstandingCustomerDebt,
  countCustomersWithOutstandingDebt,
} from './utils/customerAccounting';
import {
  computeTodayCashSales,
  computeTodayCardSales,
  computeTodayDebtSales,
  sumTodayCardDebtRepaymentsFromShifts,
  getLocalCalendarDayStart,
} from './utils/dashboardCashSales';
import { computeExpectedCash } from './utils/cashShiftMath';
import { computeBalanceFromTransactions } from './utils/customerStatementData';
import {
  PRODUCT_TYPES,
  TIME_ROUNDING_OPTIONS,
  getProductType,
  stockUnitsForItem,
  stockUnitsForCatalogLine,
  costFromWeight,
  amountFromWeight,
  validateWeightPricing,
  validateTimePricing,
  weightPricePerUnit,
  formatDuration,
  productPriceLabel,
  summarizePlaystationSessions,
  itemDetailLabel,
  purchaseUnitCost,
} from './utils/productPricing';
import {
  resolvePlaystationSettings,
  startPlaystationSession,
  endPlaystationSession,
  cancelPlaystationSession,
  sessionCartItem,
  playstationSessionRef,
} from './services/playstationService';
import {
  EMPLOYEE_VIEWS,
  canCreateCustomers,
  canManageOpenBills,
  canEditOrders,
  canDeleteOrders,
  canManageMerchantProfiles,
  getEmployeeLoginPassword,
  normalizeLoginPassword,
  saveSessionRole,
} from './adminAuth';
import { resolveCashierLoginEmail } from './config/authSecrets';
import {
  resolveTenantAuthContext,
  submitCashierJoinRequest,
  approveCashierJoinRequest,
  listPendingJoinRequests,
  setTenantInviteCode,
  getTenantInviteCode,
} from './services/tenantMembershipService';
import {
  restoreCartItem,
} from './services/openBillsService';
import {
  gatewaySuspendOpenBill,
  gatewayCloseOpenBill,
  gatewayCancelOpenBill,
  gatewayExecuteEmployeeBenefit,
  gatewayCancelEmployeeBenefit,
  gatewayAddVaultCapital,
  gatewayDepositVaultManual,
} from './services/operationalGateway';
import {
  gatewayCreatePayrollAccrual,
  gatewayRecordPayrollPayment,
  gatewayRecordEmployeeAdvance,
} from './services/financialGateway';
import {
  openCashShift,
  recordCashSaleInTransaction,
  recordCardSaleInTransaction,
  recordCardSaleAdjustInTransaction,
  recordCashRefundInTransaction,
  readOpenCashShiftInTransaction,
  recordCashWithdrawal,
  recordCashDeposit,
  closeCashShift,
  assignOnDutyStaffToOpenShift,
  addOnDutyStaffToOpenShift,
  removeOnDutyStaffFromOpenShift,
} from './services/cashShiftService';
import { createEmployee, updateEmployee } from './services/employeeService';
import { buildOnDutyRosterInitial } from './utils/shiftOnDutyRoster';
import { vaultDocRef } from './services/vaultService';
import { resolveVaultPin } from './config/authSecrets';
import { printReceiptViaBrowser } from './utils/printReceiptBrowser';
import { downloadBusinessReportPdf } from './utils/businessReportPdf';
import { resetSalesAndCustomerLedgers } from './services/resetSalesAndLedgers';
import { downloadCustomersLedgerPdf } from './utils/customersLedgerPdf';
import { buildTrustedCompleteOrderPayload } from './services/trustedOrderPayload';
import {
  callCancelOrder,
  callCompleteOrder,
  callCloseCashShift,
  callOpenCashShift,
  callRecordCashShiftMovement,
  isTrustedCashShiftsEnabled,
  isTrustedOrdersEnabled,
  isCloudCallableUnavailableError,
} from './services/secureFunctions';
import { newIdempotencyKey } from './utils/idempotencyKey';
import { gatewayPartialOrderReturn } from './services/financialGateway';
import OrderPartialReturnModal from './components/OrderPartialReturnModal';

const EmployeesView = lazy(() => import('./components/EmployeesView'));

const LOW_STOCK_THRESHOLD = 10;

function layoutNotificationPanel(anchor) {
  const margin = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (vw < 640) {
    return {
      sheet: true,
      style: {
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        top: 'auto',
        width: 'auto',
        maxHeight: 'min(85dvh, 36rem)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      },
    };
  }

  const width = Math.min(380, Math.max(0, vw - margin * 2));
  const rect = anchor?.getBoundingClientRect();
  let left = margin;
  let top = 76;
  let maxHeight = Math.min(448, Math.max(160, vh - margin * 2));

  if (rect) {
    left = rect.left;
    if (left + width > vw - margin) left = vw - margin - width;
    if (left < margin) left = margin;

    const below = rect.bottom + 8;
    const spaceBelow = vh - below - margin;
    if (spaceBelow >= 220) {
      top = below;
      maxHeight = Math.min(448, spaceBelow);
    } else {
      const spaceAbove = Math.max(0, rect.top - margin - 8);
      maxHeight = Math.min(448, Math.max(spaceAbove, spaceBelow));
      top = spaceAbove >= spaceBelow
        ? Math.max(margin, rect.top - 8 - maxHeight)
        : below;
    }
  }

  if (top + maxHeight > vh - margin) {
    top = Math.max(margin, vh - margin - maxHeight);
  }
  if (top + maxHeight > vh - margin) {
    maxHeight = Math.max(120, vh - margin - top);
  }

  return {
    sheet: false,
    style: {
      position: 'fixed',
      left,
      top,
      right: 'auto',
      bottom: 'auto',
      width,
      maxHeight,
    },
  };
}

const AppCore = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentView, setCurrentView] = useState('pos');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [ordersLoadMoreBusy, setOrdersLoadMoreBusy] = useState(false);
  const ordersQueryModeRef = useRef('none');
  const [settingsOrdersCount, setSettingsOrdersCount] = useState(null);
  const [, setIngredients] = useState([]);
  const [currentOrder, setCurrentOrder] = useState({ items: [], customer: '', customerId: '', notes: '', assetMovementIds: [] });
  const [activeOpenBillId, setActiveOpenBillId] = useState(null);
  const [openBills, setOpenBills] = useState([]);
  const [showOpenBillsPanel, setShowOpenBillsPanel] = useState(false);
  const [openBillBusy, setOpenBillBusy] = useState(false);
  const [showCancelOpenBillConfirm, setShowCancelOpenBillConfirm] = useState(false);
  const [pendingOpenBill, setPendingOpenBill] = useState(null);
  const [suspendFeedback, setSuspendFeedback] = useState('');
  const [posSection, setPosSection] = useState('menu'); // menu | playstation | hookah
  const [lastAddedCartId, setLastAddedCartId] = useState(null);
  const [mobileCartPulse, setMobileCartPulse] = useState(false);
  const cartFlashTimerRef = useRef(null);
  const addToOrderRef = useRef(null);
  const [cashShifts, setCashShifts] = useState([]);
  const [cashMovements, setCashMovements] = useState([]);
  const [cashBusy, setCashBusy] = useState(false);
  const [onDutyAssignBusy, setOnDutyAssignBusy] = useState(false);
  const [onDutyAssignDismissed, setOnDutyAssignDismissed] = useState(false);
  const [staffFormBusy, setStaffFormBusy] = useState(false);
  const [vaultSummary, setVaultSummary] = useState(null);
  const [vaultMovements, setVaultMovements] = useState([]);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultPinUnlocked, setVaultPinUnlocked] = useState(false);
  const [showQuickCustomerModal, setShowQuickCustomerModal] = useState(false);
  const [quickCustomerForm, setQuickCustomerForm] = useState({ name: '', phone: '', address: '', notes: '' });
  const [quickCustomerSaving, setQuickCustomerSaving] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [customersHasMore, setCustomersHasMore] = useState(true);
  const [customersDirectoryLoading, setCustomersDirectoryLoading] = useState(false);
  const [customersDirectoryError, setCustomersDirectoryError] = useState(null);
  const [customersLoadMoreBusy, setCustomersLoadMoreBusy] = useState(false);
  const [customerDebtors, setCustomerDebtors] = useState([]);
  const [customerDebtSummary, setCustomerDebtSummary] = useState({
    total: 0,
    count: 0,
    loading: false,
    error: null,
    complete: true,
  });
  const [suppliersHasMore, setSuppliersHasMore] = useState(true);
  const [dashboardWeekSummaries, setDashboardWeekSummaries] = useState([]);
  const [tradersPurchaseTotal, setTradersPurchaseTotal] = useState(0);
  const [tradersPurchasePartial, setTradersPurchasePartial] = useState(false);
  const employeePosOpenOrdersRef = useRef([]);
  const [activeOrdersMeta, setActiveOrdersMeta] = useState({ complete: true, truncated: false, count: 0 });
  const [dashboardTodayMetrics, setDashboardTodayMetrics] = useState(null);
  const [dashboardTodayMetricsLoading, setDashboardTodayMetricsLoading] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [discountType, setDiscountType] = useState('amount'); // new invoices use ₪ only; 'percentage' kept for old orders
  const [posEmployeeStaffId, setPosEmployeeStaffId] = useState('');

  useEffect(() => {
    setCurrentOrder((prev) => {
      if (!prev.items.length) return prev;
      const nextItems = prev.items.map((item) => {
        const product = products.find((p) => p.id === item.id);
        return applyPosPricingToCartItem(item, product, posEmployeeStaffId || null);
      });
      const unchanged = nextItems.every(
        (line, idx) =>
          line.price === prev.items[idx].price &&
          line.pricingMode === prev.items[idx].pricingMode &&
          line.employeeSaleStaffId === prev.items[idx].employeeSaleStaffId
      );
      if (unchanged) return prev;
      return { ...prev, items: nextItems };
    });
  }, [posEmployeeStaffId, products]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [showProductModal, setShowProductModal] = useState(false);
  const [productModalFromPurchase, setProductModalFromPurchase] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [tenantId, setTenantId] = useState(null);
  const [tenantAuthLoading, setTenantAuthLoading] = useState(false);
  const [needsCashierJoin, setNeedsCashierJoin] = useState(false);
  const [tenantAuthError, setTenantAuthError] = useState('');
  const employeeLegacyLoginRef = useRef(false);
  const useLegacyEmployeeLogin = !resolveCashierLoginEmail();
  const [joinTenantCode, setJoinTenantCode] = useState('');
  const [joinInviteCode, setJoinInviteCode] = useState('');
  const [pendingJoinRequests, setPendingJoinRequests] = useState([]);
  const [tenantInviteCode, setTenantInviteCodeState] = useState('');
  const dataUid = tenantId || null;
  const [userRole, setUserRole] = useState(null);
  const [loginType, setLoginType] = useState('employee');
  const [productForm, setProductForm] = useState({ name: '', category: '', price: '', stock: '', cost: '', addOns: [] });
  const [editingProductId, setEditingProductId] = useState(null);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(false);
  const [reportPdfLoading, setReportPdfLoading] = useState(false);
  const [customersLedgerPdfLoading, setCustomersLedgerPdfLoading] = useState(false);
  const [businessProfile, setBusinessProfile] = useState(null);
  const [showProfileSetup, setShowProfileSetup] = useState(false);
  const [profileForm, setProfileForm] = useState({
    businessName: '',
    businessType: '',
    address: '',
    phone: '',
    email: '',
    ownerName: ''
  });
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [orderFilter, setOrderFilter] = useState('all');
  const [customDateRange, setCustomDateRange] = useState({ start: '', end: '' });
  const [inventorySearchTerm, setInventorySearchTerm] = useState('');
  const [productIngredients, setProductIngredients] = useState([]);
  const [showIngredientModal, setShowIngredientModal] = useState(false);
  const [expenses, setExpenses] = useState([]);
  const [staffMembers, setStaffMembers] = useState([]);
  const [employeeBenefits, setEmployeeBenefits] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [expenseForm, setExpenseForm] = useState(() => defaultExpenseForm('operating'));
  const [expenseReceiptFile, setExpenseReceiptFile] = useState(null);
  const [supplierForm, setSupplierForm] = useState({ name: '', contactPerson: '', phone: '', email: '', address: '' });
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState(null);
  const supplierPaymentIdemRef = useRef(null);
  const employeeBenefitIdemRef = useRef(null);
  const operatingExpenseIdemRef = useRef(null);
  const vaultWithdrawIdemRef = useRef(null);
  const employeeBenefitExpenseSyncRef = useRef(false);
  const completeOrderLockRef = useRef(false);
  const customerSaveInFlightRef = useRef(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showRemoveTestSalesModal, setShowRemoveTestSalesModal] = useState(false);
  const [showSystemResetModal, setShowSystemResetModal] = useState(false);
  const [showRemoveOldPlaystationModal, setShowRemoveOldPlaystationModal] = useState(false);
  const [appSettings, setAppSettings] = useState({
    tax: 0,
    serviceCharge: 0,
    receiptHeader: '',
    receiptFooter: '',
    receiptQrCode: '',
    paymentMethods: { cash: true, qris: true, debit: true, credit: true },
    rounding: false,
    playstation: resolvePlaystationSettings(null),
  });
  const [reportFilter, setReportFilter] = useState('today');
  const [reportCustomDates, setReportCustomDates] = useState({ start: '', end: '' });
  const [showAddonModal, setShowAddonModal] = useState(false);
  const [pendingAddonProduct, setPendingAddonProduct] = useState(null);
  const [addonSelections, setAddonSelections] = useState({});
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [, setPaymentCustomPrice] = useState('');
  const [finalTotalForPayment, setFinalTotalForPayment] = useState(0);

  const [weightEntryProduct, setWeightEntryProduct] = useState(null);
  const [serviceEntryProduct, setServiceEntryProduct] = useState(null);
  const [playstationSessions, setPlaystationSessions] = useState([]);
  const [playstationBusy, setPlaystationBusy] = useState(false);
  const playstationPanelRef = useRef(null);
  const [externalAssets, setExternalAssets] = useState([]);
  const [assetMovements, setAssetMovements] = useState([]);
  const [assetsBusy, setAssetsBusy] = useState(false);

  const [selectedInventoryCategory, setSelectedInventoryCategory] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');

  const [showCashModal, setShowCashModal] = useState(false);
  const [showCardModal, setShowCardModal] = useState(false);
  const [cashGiven, setCashGiven] = useState('');
  const [showMixedPaymentModal, setShowMixedPaymentModal] = useState(false);
  const [mixedCashAmount, setMixedCashAmount] = useState('');
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [expandedOrderIds, setExpandedOrderIds] = useState([]);
  const [partialReturnOrder, setPartialReturnOrder] = useState(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [bluetoothDevice, setBluetoothDevice] = useState(null);
  const [printCharacteristic, setPrintCharacteristic] = useState(null);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationLayout, setNotificationLayout] = useState(null);
  const [lowStockExpanded, setLowStockExpanded] = useState(false);
  const notificationButtonRef = useRef(null);
  const [expenseFilter, setExpenseFilter] = useState('all');
  const [expenseCustomDateRange, setExpenseCustomDateRange] = useState({ start: '', end: '' });

  // Inject Fonts
  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
    return () => document.head.removeChild(link);
  }, []);

  useEffect(() => {
    if (!showNotifications) return undefined;

    const update = () => {
      setNotificationLayout(layoutNotificationPanel(notificationButtonRef.current));
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setShowNotifications(false);
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('keydown', onKey);
    };
  }, [showNotifications]);

  useEffect(() => {
    setFirestoreMetricsPage(currentView || 'app');
  }, [currentView]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        clearFirestoreClientSessionState();
        setTenantId(null);
        setUserRole(null);
        setNeedsCashierJoin(false);
      }
      setUser(currentUser);
      if (!currentUser) {
        setLoading(false);
        setTenantAuthLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // Tenant membership (authoritative role — not localStorage)
  useEffect(() => {
    if (!user?.uid) {
      setTenantAuthLoading(false);
      return undefined;
    }
    let cancelled = false;
    setTenantAuthLoading(true);
    setTenantAuthError('');
    resolveTenantAuthContext(user.uid)
      .then((ctx) => {
        if (cancelled) return;
        if (!ctx) {
          const cashierEmail = resolveCashierLoginEmail();
          const isCashierAccount =
            Boolean(cashierEmail) &&
            String(user.email || '').toLowerCase() === cashierEmail.toLowerCase();
          if (isCashierAccount) {
            setTenantId(null);
            setUserRole(null);
            setNeedsCashierJoin(true);
            setLoading(false);
            return;
          }
          return getDoc(doc(db, 'users', user.uid))
            .then((profileSnap) => {
              if (cancelled) return;
              if (profileSnap.exists()) {
                setNeedsCashierJoin(false);
                setTenantId(user.uid);
                const role =
                  useLegacyEmployeeLogin && employeeLegacyLoginRef.current ? 'employee' : 'admin';
                employeeLegacyLoginRef.current = false;
                setUserRole(role);
                setTenantAuthError(
                  'وضع استعادة: البيانات على users/' +
                    user.uid +
                    '. انشر القواعد القديمة في Firebase إن ظهرت أخطاء صلاحيات — راجع docs/DATA_RECOVERY_YESTERDAY.md'
                );
                setCurrentView(role === 'admin' ? 'dashboard' : 'pos');
                return;
              }
              setTenantId(null);
              setUserRole(null);
              setNeedsCashierJoin(false);
              setTenantAuthError(
                'تعذّر ربط حساب المقهى. راجع docs/DATA_RECOVERY_YESTERDAY.md'
              );
            })
            .catch(() => {
              if (cancelled) return;
              setTenantId(null);
              setUserRole(null);
              setTenantAuthError('تعذّر قراءة ملف المقهى — انشر القواعد القديمة في Firebase Console.');
            })
            .finally(() => {
              if (!cancelled) setLoading(false);
            });
        }
        setNeedsCashierJoin(false);
        setTenantId(ctx.tenantId);
        const uiRole =
          useLegacyEmployeeLogin && employeeLegacyLoginRef.current ? 'employee' : ctx.uiRole;
        employeeLegacyLoginRef.current = false;
        setUserRole(uiRole);
        setCurrentView((prev) => {
          if (prev && prev !== 'login') return prev;
          return ctx.uiRole === 'admin' ? 'dashboard' : 'pos';
        });
      })
      .catch((e) => {
        console.error('Tenant auth:', e);
        if (!cancelled) {
          setTenantId(null);
          setUserRole(null);
          const cashierEmail = resolveCashierLoginEmail();
          const isCashierAccount =
            Boolean(cashierEmail) &&
            String(user.email || '').toLowerCase() === cashierEmail.toLowerCase();
          setNeedsCashierJoin(isCashierAccount);
          setTenantAuthError(
            isCashierAccount
              ? ''
              : `تعذّر ربط الحساب (${e?.code || 'auth'}). انشر قواعد Firestore ثم أعد التحميل.`
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setTenantAuthLoading(false);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bootstrap on auth uid only
  }, [user?.uid]);

  // Profile listener
  useEffect(() => {
    if (user && dataUid) {
      const profileRef = doc(db, 'users', dataUid);
      const unsubProfile = onSnapshot(profileRef, (doc) => {
        if (doc.exists()) {
          const data = doc.data();
          setBusinessProfile(data);
          setAppSettings({
            tax: 0,
            serviceCharge: 0,
            receiptHeader: data.receiptHeader || '',
            receiptFooter: data.receiptFooter || '',
            receiptQrCode: data.receiptQrCode || '',
            paymentMethods: data.paymentMethods || { cash: true, qris: true, debit: true, credit: true },
            rounding: data.rounding || false,
            playstation: resolvePlaystationSettings(data),
          });
          setProfileForm(prev => ({ ...prev, ...data }));
        } else {
          setShowProfileSetup(true);
        }
        setLoading(false);
      }, (error) => {
        console.error("Error loading profile:", error);
        // If profile fails to load (e.g. permission error), show setup to allow retry
        setShowProfileSetup(true);
        setLoading(false);
      });
      return () => unsubProfile();
    }
  }, [user, dataUid]);

  useEffect(() => {
    if (!dataUid || userRole !== 'admin' || currentView !== 'settings') return undefined;
    let cancelled = false;
    Promise.all([getTenantInviteCode(dataUid), listPendingJoinRequests(dataUid)])
      .then(([code, rows]) => {
        if (cancelled) return;
        setTenantInviteCodeState(code || '');
        setPendingJoinRequests(rows || []);
      })
      .catch((e) => console.error('Tenant security settings:', e));
    return () => {
      cancelled = true;
    };
  }, [dataUid, userRole, currentView]);

  const productsListenerActive = Boolean(dataUid && userRole && needsProductsListener(userRole, currentView));
  const expensesListenerActive = Boolean(dataUid && userRole && needsExpensesListener(userRole, currentView));
  const expenseSnapshotLimit = expensesListenerActive ? expensesListenerLimit(currentView) : 0;
  const suppliersListenerActive = Boolean(dataUid && userRole && needsSuppliersListener(userRole, currentView));
  const staffListenerActive = Boolean(dataUid && needsStaffListener(userRole, currentView));
  const customersDirectoryActive = Boolean(dataUid && needsCustomersListener(currentView));
  const customerDebtSummaryActive = Boolean(
    dataUid && userRole === 'admin' && ['dashboard', 'reports', 'customers'].includes(currentView)
  );
  const dashboardMetricsActive = Boolean(dataUid && userRole === 'admin' && currentView === 'dashboard');
  const tradersSnapshotActive = Boolean(
    dataUid && (userRole === 'admin' || userRole === 'employee') && currentView === 'traders'
  );
  const cashShiftsListenerActive = Boolean(dataUid && userRole && needsCashShiftsListener(userRole, currentView));
  const vaultListenerActive = Boolean(dataUid && userRole && needsVaultListener(userRole, currentView));
  const employeeBenefitsListenerActive = Boolean(dataUid && userRole && needsEmployeeBenefitsListener(userRole, currentView));

  // Products — local-first catalog (REALTIME_CRITICAL while POS/inventory active)
  useEffect(() => {
    if (!dataUid || !productsListenerActive) {
      return undefined;
    }
    return attachProductCatalog(dataUid, setProducts);
  }, [dataUid, productsListenerActive]);

  // Load orders (scoped queries — dashboard today-only, paginated list, etc.)
  useEffect(() => {
    if (!dataUid || !userRole) return undefined;

    const spec = resolveOrdersQuerySpec({
      uid: dataUid,
      userRole,
      currentView,
      orderFilter,
      reportFilter,
      reportCustomDates,
      customDateRange,
      Timestamp,
      collection,
      query,
      orderBy,
      where,
      limit,
      db,
    });

    if (!spec) {
      ordersQueryModeRef.current = 'none';
      setOrdersHasMore(false);
      return undefined;
    }

    ordersQueryModeRef.current = spec.mode;

    const unsubscribe = onSnapshot(
      spec.q,
      (snapshot) => {
        const pageModes = new Set(['orders-page', 'orders-custom-open']);
        const next = mapOrderSnapshot(snapshot);
        setOrders((prev) => {
          if (spec.mode === 'employee-pos-today') {
            return mergeOrdersById(next, employeePosOpenOrdersRef.current);
          }
          if (!pageModes.has(spec.mode)) return next;
          const headIds = new Set(next.map((o) => o.id));
          const tail = prev.filter((o) => !headIds.has(o.id));
          return [...next, ...tail];
        });
        setOrdersHasMore(
          (pageModes.has(spec.mode) && snapshot.size >= ORDERS_PAGE_SIZE) ||
            (String(spec.mode || '').startsWith('reports-') && snapshot.size >= ORDERS_REPORTS_LIMIT)
        );
      },
      (error) => {
        console.error("Error loading orders:", error);
      }
    );

    return () => unsubscribe();
  }, [
    dataUid,
    userRole,
    currentView,
    orderFilter,
    customDateRange,
    reportFilter,
    reportCustomDates,
  ]);

  // Employee POS: keep unpaid/partial bills from prior days (small dedicated listener).
  useEffect(() => {
    if (!dataUid || !userRole) return undefined;

    const openSpec = resolveEmployeePosOpenOrdersSpec({
      uid: dataUid,
      userRole,
      currentView,
      Timestamp,
      collection,
      query,
      orderBy,
      where,
      limit,
      db,
    });

    if (!openSpec) {
      employeePosOpenOrdersRef.current = [];
      return undefined;
    }

    const unsubscribe = onSnapshot(
      openSpec.q,
      (snapshot) => {
        const open = mapOrderSnapshot(snapshot);
        employeePosOpenOrdersRef.current = open;
        setOrders((prev) => mergeOrdersById(prev, open));
      },
      (error) => console.error('Error loading open POS orders:', error)
    );

    return () => {
      employeePosOpenOrdersRef.current = [];
      unsubscribe();
    };
  }, [dataUid, userRole, currentView]);

  useEffect(() => {
    const onPos = userRole === 'employee' && currentView === 'pos';
    if (!dataUid || !onPos) {
      setActiveOrdersMeta({ complete: true, truncated: false, count: 0 });
      return undefined;
    }
    let cancelled = false;
    fetchAllActiveOrders(dataUid, { force: true })
      .then((result) => {
        if (cancelled) return;
        employeePosOpenOrdersRef.current = result.orders || [];
        setActiveOrdersMeta({
          complete: result.complete,
          truncated: result.truncated,
          count: (result.orders || []).length,
        });
        setOrders((prev) => mergeOrdersById(prev, result.orders || []));
      })
      .catch((e) => console.error('Active orders backfill:', e));
    return () => {
      cancelled = true;
    };
  }, [dataUid, userRole, currentView]);

  useEffect(() => {
    if (!dataUid || currentView !== 'settings' || userRole !== 'admin') {
      setSettingsOrdersCount(null);
      return undefined;
    }
    let cancelled = false;
    getDoc(doc(db, 'users', dataUid, 'counters', 'orders'))
      .then((snap) => {
        if (cancelled) return;
        setSettingsOrdersCount(snap.exists() ? Number(snap.data()?.count) || 0 : orders.length);
      })
      .catch(() => {
        if (!cancelled) setSettingsOrdersCount(orders.length);
      });
    return () => {
      cancelled = true;
    };
  }, [dataUid, currentView, userRole, orders.length]);

  // Load ingredients
  useEffect(() => {
    if (!dataUid || !user || userRole !== 'admin' || currentView !== 'inventory') return;
    const unsubscribe = onSnapshot(
      collection(db, 'users', dataUid, 'ingredients'),
      (snapshot) => {
        setIngredients(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      }
    );
    return () => unsubscribe();
  }, [dataUid, user, userRole, currentView]);

  // Load expenses
  useEffect(() => {
    if (!dataUid || !expensesListenerActive || !expenseSnapshotLimit) return undefined;
    const q = query(
      collection(db, 'users', dataUid, 'expenses'),
      orderBy('date', 'desc'),
      limit(expenseSnapshotLimit)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setExpenses(snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })));
      },
      (error) => {
        console.error('Error loading expenses:', error);
      }
    );
    return () => unsubscribe();
  }, [dataUid, expensesListenerActive, expenseSnapshotLimit]);

  useEffect(() => {
    if (currentView !== 'expenses' || !dataUid || userRole !== 'admin') return;
    if (employeeBenefitExpenseSyncRef.current) return;
    const dayKey = getCashDayKey(new Date());
    const syncFlagKey = `layali_benefit_expense_sync_${dataUid}_${dayKey}`;
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(syncFlagKey)) return;
    employeeBenefitExpenseSyncRef.current = true;
    const syncTimer = setTimeout(() => {
      syncEmployeeBenefitExpenses(dataUid)
        .then((r) => {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(syncFlagKey, String(Date.now()));
          }
          if (r.created > 0) {
            console.info(`مزامنة استفادة الموظفين: ${r.created} مصروف(ات) في Firestore`);
          }
        })
        .catch((e) => console.error('Employee benefit expense sync failed:', e));
    }, 8000);
    return () => clearTimeout(syncTimer);
  }, [currentView, dataUid, userRole]);

  useEffect(() => {
    if (!dataUid || userRole !== 'admin' || currentView !== 'employees') return;
    migrateEmployeeProfilesV1(dataUid).catch((e) => console.error('Employee profile migration:', e));
  }, [dataUid, userRole, currentView]);

  useEffect(() => {
    if (!dataUid || !staffListenerActive) return undefined;
    let cancelled = false;
    ensureDefaultStaffMembers(dataUid).catch((e) => console.error('Staff seed failed:', e));
    const q = query(collection(db, 'users', dataUid, 'staffMembers'), orderBy('name', 'asc'));
    const unsubShared = sharedOnSnapshot(
      `staff:${dataUid}`,
      (deliver, onError) =>
        onSnapshot(
          q,
          (snapshot) => {
            const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
            deliver(uniqueStaffMembersByName(list));
          },
          onError
        ),
      null,
      (list) => {
        if (!cancelled) setStaffMembers(list);
      },
      (error) => console.error('Error loading staff:', error)
    );
    return () => {
      cancelled = true;
      unsubShared();
    };
  }, [dataUid, staffListenerActive]);

  useEffect(() => {
    if (!dataUid || !employeeBenefitsListenerActive) return undefined;
    const q = query(
      collection(db, 'users', dataUid, 'employeeBenefits'),
      orderBy('createdAtMs', 'desc'),
      limit(250)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        setEmployeeBenefits(list);
      },
      (error) => console.error('Error loading employee benefits:', error)
    );
    return () => unsubscribe();
  }, [dataUid, employeeBenefitsListenerActive]);

  // Suppliers — paginated CACHE_FIRST
  useEffect(() => {
    if (!dataUid || !suppliersListenerActive) return undefined;
    let cancelled = false;
    const local = getSuppliersLocal(dataUid);
    if (local.length) setSuppliers(local);
    setSuppliersHasMore(suppliersDirectoryHasMore(dataUid));
    loadSuppliersPage(dataUid, { pageSize: 25 })
      .then((r) => {
        if (cancelled) return;
        setSuppliers(r.items);
        setSuppliersHasMore(r.hasMore);
      })
      .catch((e) => console.error('Error loading suppliers:', e));
    return () => {
      cancelled = true;
    };
  }, [dataUid, suppliersListenerActive]);

  // Load PlayStation sessions
  useEffect(() => {
    if (!dataUid || !user || currentView !== 'pos') return;
    const q = query(collection(db, 'users', dataUid, 'playstationSessions'), orderBy('startedAtMs', 'desc'), limit(80));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => setPlaystationSessions(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error('Error loading PlayStation sessions:', error)
    );
    return () => unsubscribe();
  }, [dataUid, user, currentView]);

  // Load external assets (hookahs taken outside) and their movements
  useEffect(() => {
    if (!dataUid || !user || currentView !== 'pos') return;
    const unsubAssets = onSnapshot(
      query(collection(db, 'users', dataUid, 'externalAssets'), limit(60)),
      (snapshot) => setExternalAssets(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error('Error loading external assets:', error)
    );
    const unsubMovements = onSnapshot(
      query(collection(db, 'users', dataUid, 'assetMovements'), orderBy('checkoutAtMs', 'desc'), limit(100)),
      (snapshot) => setAssetMovements(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error('Error loading asset movements:', error)
    );
    return () => {
      unsubAssets();
      unsubMovements();
    };
  }, [dataUid, user, currentView]);

  const starterSeededRef = useRef(false);
  useEffect(() => {
    if (!dataUid || !user || !businessProfile || !userRole || starterSeededRef.current) return;
    starterSeededRef.current = true;
    Promise.all([
      ensureStarterProducts(dataUid, businessProfile)
        .then(() => ensureTobaccoImage(dataUid, businessProfile))
        .then(() => ensurePlaystationPricing(dataUid, businessProfile))
        .then(() => ensureDrinkCategoriesSplit(dataUid, businessProfile)),
      ensureStarterAssets(dataUid, businessProfile),
      ensureSystemServiceProduct(dataUid),
    ]).catch((error) => {
      starterSeededRef.current = false;
      console.error('Error adding starter products:', error);
    });
  }, [dataUid, user, businessProfile, userRole]);

  useEffect(() => {
    if (!dataUid) return;
    ensureSystemServiceProduct(dataUid).catch((e) =>
      console.error('System service product seed failed:', e)
    );
  }, [dataUid]);

  useEffect(() => {
    if (!dataUid || currentView !== 'pos') return;
    ensureSystemServiceProduct(dataUid).catch((e) =>
      console.error('System service product (POS) failed:', e)
    );
  }, [dataUid, currentView]);

  // Customers — paginated CACHE_FIRST (no full-collection realtime listener)
  useEffect(() => {
    if (!dataUid || !customersDirectoryActive) return undefined;
    let cancelled = false;
    setCustomersDirectoryLoading(true);
    setCustomersDirectoryError(null);
    const local = getCustomersLocal(dataUid);
    if (local.length) {
      setCustomers((prev) => mergeCustomerDirectoryRows(prev, local));
    }
    setCustomersHasMore(customersDirectoryHasMore(dataUid));
    loadCustomersPage(dataUid, { pageSize: 25 })
      .then((r) => {
        if (cancelled) return;
        if (r.error) {
          setCustomersDirectoryError(r.error.message || String(r.error));
        }
        setCustomers((prev) => mergeCustomerDirectoryRows(prev, r.items));
        setCustomersHasMore(r.hasMore);
      })
      .catch((e) => {
        if (!cancelled) setCustomersDirectoryError(e.message || 'فشل تحميل العملاء');
        console.error('Error loading customers:', e);
      })
      .finally(() => {
        if (!cancelled) setCustomersDirectoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dataUid, customersDirectoryActive]);

  useEffect(() => {
    if (!dataUid || !customerDebtSummaryActive) return undefined;
    let cancelled = false;
    setCustomerDebtSummary((s) => ({ ...s, loading: true, error: null }));
    loadAllCustomersWithPositiveBalance(dataUid)
      .then((summary) => {
        if (cancelled) return;
        if (summary.error) {
          console.error('Customer debt summary:', summary.error);
        }
        setCustomerDebtors(summary.customers || []);
        setCustomerDebtSummary({
          total: summary.total,
          count: summary.count,
          loading: false,
          error: summary.error ? summary.error.message || String(summary.error) : null,
          complete: Boolean(summary.complete),
        });
        if (customersDirectoryActive) {
          setCustomers((prev) => mergeCustomerDirectoryRows(prev, summary.customers || []));
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setCustomerDebtSummary((s) => ({
            ...s,
            loading: false,
            error: e.message || 'فشل تحميل ملخص الديون',
          }));
        }
        console.error('Customer debt summary:', e);
      });
    return () => {
      cancelled = true;
    };
  }, [dataUid, customerDebtSummaryActive, customersDirectoryActive]);

  useEffect(() => {
    if (!dashboardMetricsActive) return undefined;
    let cancelled = false;
    loadDashboardWeekSummaries(dataUid, { max: 14 })
      .then((rows) => {
        if (!cancelled) setDashboardWeekSummaries(rows);
      })
      .catch((e) => console.error('Dashboard summaries:', e));
    return () => {
      cancelled = true;
    };
  }, [dataUid, dashboardMetricsActive]);

  useEffect(() => {
    if (!dashboardMetricsActive || !dataUid) {
      setDashboardTodayMetrics(null);
      return undefined;
    }
    let cancelled = false;
    setDashboardTodayMetricsLoading(true);
    loadDashboardTodayMetrics(dataUid)
      .then((payload) => {
        if (!cancelled) setDashboardTodayMetrics(payload);
      })
      .catch((e) => console.error('Dashboard today metrics:', e))
      .finally(() => {
        if (!cancelled) setDashboardTodayMetricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dataUid, dashboardMetricsActive, orders.length]);

  useEffect(() => {
    if (!tradersSnapshotActive) return undefined;
    let cancelled = false;
    fetchTradersPurchaseTotalSnapshot(dataUid)
      .then((snap) => {
        if (cancelled) return;
        const row = typeof snap === 'number' ? { total: snap, isPartial: false } : snap;
        setTradersPurchaseTotal(row?.total ?? 0);
        setTradersPurchasePartial(Boolean(row?.isPartial));
      })
      .catch((e) => console.error('Traders purchase snapshot:', e));
    return () => {
      cancelled = true;
    };
  }, [dataUid, tradersSnapshotActive]);

  // Open bills (parked tabs — not orders)
  useEffect(() => {
    if (!dataUid || !user) return;
    if (!['pos', 'customers'].includes(currentView)) return;
    const unsubscribe = onSnapshot(
      query(collection(db, 'users', dataUid, 'openBills'), orderBy('updatedAtMs', 'desc'), limit(50)),
      (snapshot) => setOpenBills(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error('Error loading open bills:', error)
    );
    return () => unsubscribe();
  }, [dataUid, user, currentView]);

  // Cash shifts (خفيف) + حركات الصندوق فقط على شاشة الكاش
  useEffect(() => {
    if (!dataUid || !cashShiftsListenerActive) return undefined;

    const unsubShifts = onSnapshot(
      query(collection(db, 'users', dataUid, 'cashShifts'), orderBy('openedAtMs', 'desc'), limit(30)),
      (snapshot) => setCashShifts(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error('Error loading cash shifts:', error)
    );
    return () => unsubShifts();
  }, [dataUid, cashShiftsListenerActive]);

  useEffect(() => {
    if (!dataUid || !user || currentView !== 'cash') return;
    const unsubMovements = onSnapshot(
      query(collection(db, 'users', dataUid, 'cashMovements'), orderBy('createdAtMs', 'desc'), limit(200)),
      (snapshot) => setCashMovements(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error('Error loading cash movements:', error)
    );
    return () => unsubMovements();
  }, [dataUid, user, currentView]);

  useEffect(() => {
    if (!dataUid || !vaultListenerActive) return undefined;
    const unsubVault = onSnapshot(
      vaultDocRef(dataUid),
      (snap) => setVaultSummary(snap.exists() ? { id: snap.id, ...snap.data() } : { balance: 0, totalCapitalIn: 0 }),
      (error) => console.error('Error loading vault:', error)
    );
    return () => unsubVault();
  }, [dataUid, vaultListenerActive]);

  useEffect(() => {
    if (!dataUid || !user || userRole !== 'admin' || currentView !== 'vault') return;
    const unsubVaultMoves = onSnapshot(
      query(collection(db, 'users', dataUid, 'vaultMovements'), orderBy('createdAtMs', 'desc'), limit(200)),
      (snapshot) => setVaultMovements(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error('Error loading vault movements:', error)
    );
    return () => unsubVaultMoves();
  }, [dataUid, user, userRole, currentView]);

  useEffect(() => {
    if (currentView !== 'vault') {
      setVaultPinUnlocked(false);
    }
  }, [currentView]);

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    const password = normalizeLoginPassword(adminPassword);
    if (!password) return;
    setUploadProgress(true);
    try {
      await signInWithAdminPassword(auth, password);
      setAdminPassword('');
      setShowPassword(false);
    } catch (error) {
      alert(mapFirebaseAuthError(error));
    } finally {
      setUploadProgress(false);
    }
  };

  const handleEmployeeLogin = async (e) => {
    e.preventDefault();
    const password = normalizeLoginPassword(adminPassword);
    if (!password) return;
    setUploadProgress(true);
    try {
      if (useLegacyEmployeeLogin) {
        const expected = getEmployeeLoginPassword();
        if (!expected || password !== expected) {
          alert('كلمة مرور الموظف غير صحيحة');
          return;
        }
        employeeLegacyLoginRef.current = true;
        if (!user) {
          await signInWithAdminPassword(auth, password);
        } else {
          const ctx = await resolveTenantAuthContext(user.uid);
          if (!ctx) {
            alert('تعذّر فتح نقطة البيع — تأكد من دخول المدير أو انشر قواعد Firestore.');
            employeeLegacyLoginRef.current = false;
            return;
          }
          setNeedsCashierJoin(false);
          setTenantId(ctx.tenantId);
          setUserRole('employee');
          setCurrentView('pos');
          setLoading(false);
        }
      } else {
        await signInWithCashierPassword(auth, password);
      }
      setAdminPassword('');
      setShowPassword(false);
    } catch (error) {
      employeeLegacyLoginRef.current = false;
      alert(mapFirebaseAuthError(error));
    } finally {
      setUploadProgress(false);
    }
  };

  const handleCashierJoinSubmit = async (e) => {
    e.preventDefault();
    if (!user?.uid || !joinTenantCode || !joinInviteCode) return;
    setUploadProgress(true);
    try {
      await submitCashierJoinRequest(joinTenantCode.trim(), user.uid, {
        inviteCode: joinInviteCode,
        email: user.email || '',
      });
      alert('تم إرسال طلب الانضمام — انتظر موافقة المدير.');
    } catch (err) {
      alert(err?.message || 'تعذّر إرسال الطلب');
    } finally {
      setUploadProgress(false);
    }
  };

  const handleApproveJoinRequest = async (cashierAuthUid) => {
    if (!dataUid || !user?.uid || userRole !== 'admin') return;
    try {
      await approveCashierJoinRequest(dataUid, cashierAuthUid, user.uid);
      const rows = await listPendingJoinRequests(dataUid);
      setPendingJoinRequests(rows);
      alert('تم تفعيل حساب الكاشير');
    } catch (err) {
      alert(err?.message || 'تعذّر الموافقة');
    }
  };

  const handleLogout = async () => {
    saveSessionRole(null);
    setTenantId(null);
    setUserRole(null);
    setNeedsCashierJoin(false);
    clearFirestoreClientSessionState();
    setLoginType('employee');
    try {
      await signOut(auth);
    } catch (error) {
      console.error(error);
    }
  };

  const handleDisconnectDevice = async () => {
    if (!window.confirm('فصل هذا الجهاز عن حساب المقهى؟ بعدها لازم المدير يدخل من جديد قبل ما يقدر الموظف يدخل.')) return;
    try {
      saveSessionRole(null);
      setUserRole(null);
      await signOut(auth);
      clearFirestoreClientSessionState();
    } catch (error) {
      alert(error.message);
    }
  };

  // Profile setup
  const handleProfileUpdate = async (e) => {
    e.preventDefault();
    setUploadProgress(true);
    
    try {
      const profileData = {
        ...profileForm,
        logoUrl: APP_LOGO,
        updatedAt: serverTimestamp(),
      };
      
      await setDoc(doc(db, 'users', dataUid), profileData, { merge: true });
      setBusinessProfile(prev => ({ ...prev, ...profileData }));
      setShowProfileSetup(false);
      setShowAccountModal(false);
    } catch (error) {
      alert(error.message);
    } finally {
      setUploadProgress(false);
    }
  };

  // Expense and Supplier Handlers
  const openExpenseModalForSection = (section) => {
    setExpenseForm(defaultExpenseForm(section));
    setEditingExpenseId(null);
    setExpenseReceiptFile(null);
    setShowExpenseModal(true);
  };

  const handleSupplierPaymentSubmit = async (payload) => {
    setUploadProgress(true);
    supplierPaymentIdemRef.current = payload.idempotencyKey || newIdempotencyKey('sup_pay');
    try {
      const openShift = cashShifts.find((s) => s.status === 'open');
      const result = await executeSupplierPayment(
        dataUid,
        {
          ...payload,
          suppliers,
          shiftId: openShift?.id || null,
          expensesSnapshot: expenses,
        },
        { actor: sessionActor(), idempotencyKey: supplierPaymentIdemRef.current }
      );
      if (!result.duplicate) {
        const pm = normalizeSupplierPaymentMethod(payload.paymentMethod);
        if (pm === SUPPLIER_PAYMENT_CASH && !result.cashRecorded) {
          alert('تم تسجيل الدفعة على حساب التاجر، لكن لم تُسجَّل في وردية الكاش (لا توجد وردية مفتوحة).');
        }
      }
      return result;
    } catch (error) {
      alert(error.message || 'تعذّر تسجيل الدفعة');
      return null;
    } finally {
      setUploadProgress(false);
      supplierPaymentIdemRef.current = null;
    }
  };

  const handlePreviewSupplierReconciliation = useCallback(
    async (supplierId) => {
      if (!dataUid || !supplierId) return null;
      try {
        return await previewSupplierReconciliation(dataUid, supplierId);
      } catch (e) {
        console.error('Supplier reconciliation preview failed:', e);
        return null;
      }
    },
    [dataUid]
  );

  const handleApplySupplierBalanceCorrection = useCallback(
    async (supplierId, { balance, reason, actorLabel = 'admin' }) => {
      if (!dataUid || !supplierId || userRole !== 'admin') return null;
      try {
        const result = await applySupplierBalanceCorrection(dataUid, supplierId, {
          balance,
          actorLabel,
          reason,
        });
        invalidateSupplierExpensePages(dataUid, supplierId);
        upsertSupplierLocal(dataUid, { id: supplierId, balance: result.balance });
        setSuppliers(getSuppliersLocal(dataUid));
        return result;
      } catch (e) {
        alert(e?.message || 'تعذّر تطبيق تصحيح الرصيد');
        return null;
      }
    },
    [dataUid, userRole]
  );

  const handleCancelEmployeeBenefit = async (benefitId, reason) => {
    if (!dataUid || uploadProgress) return;
    setUploadProgress(true);
    try {
      const result = await gatewayCancelEmployeeBenefit(
        dataUid,
        benefitId,
        { actor: sessionActor(), reason },
        businessProfile
      );
      if (result.cashReversed === false && result.cancelled) {
        alert('تم الإلغاء. لم تُعاد حركة الكاش (لا توجد وردية مفتوحة أو العملية أصناف فقط).');
      } else {
        alert('تم إلغاء عملية الاستفادة بنجاح');
      }
    } catch (error) {
      alert(error.message || 'تعذّر الإلغاء');
    } finally {
      setUploadProgress(false);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    const section = expenseForm.section || resolveExpenseSection(expenseForm);

    if (isEmployeeBenefitForm(expenseForm)) {
      if (editingExpenseId) {
        alert('لا يمكن تعديل استفادة موظف — استخدم الإلغاء من السجل ثم سجّل من جديد إن لزم.');
        return;
      }
      if (!expenseForm.staffMemberId) {
        alert('اختر الموظف');
        return;
      }
      const staffMember = staffMembers.find((s) => s.id === expenseForm.staffMemberId);
      if (!staffMember) {
        alert('الموظف غير موجود');
        return;
      }
      if (!staffAllowsEmployeeBenefit(staffMember)) {
        alert('تسجيل الاستفادة معطّل لهذا الموظف — راجع صلاحياته من قسم الموظفين.');
        return;
      }
      const openShiftForBenefit = cashShifts.find((s) => s.status === 'open');
      if (!openShiftForBenefit) {
        alert('افتح وردية صندوق من شاشة الكاش قبل تسجيل الاستفادة (مطلوبة لتسجيل المداومين).');
        return;
      }
      if (normalizeBenefitType(expenseForm.benefitType) === BENEFIT_TYPE_CASH) {
        try {
          assertExpensePaymentSourceSelected(resolvePaymentSourceFromForm(expenseForm));
        } catch (srcErr) {
          alert(srcErr.message);
          return;
        }
      }
      try {
        assertStaffOnDutyForShift(openShiftForBenefit, staffMember.id);
      } catch (dutyErr) {
        alert(dutyErr.message || 'الموظف غير مداوم في الشفت الحالي');
        return;
      }
      const cashDayKey = getCashDayKey();
      const usedToday = sumApprovedBenefitsUsage(employeeBenefits, staffMember.id, cashDayKey);
      const productsById = Object.fromEntries(products.map((p) => [p.id, p]));
      const benefitPreview = evaluateEmployeeBenefitPreview({
        benefitType: expenseForm.benefitType,
        cashAmount: expenseForm.amount,
        inventoryLines: expenseForm.inventoryLines || [],
        productsById,
        usedToday,
        staffMember,
        openShift: openShiftForBenefit,
        isAdmin: userRole === 'admin',
        override: Boolean(expenseForm.override),
        overrideReason: expenseForm.overrideReason,
      });
      if (!benefitPreview.ok) {
        alert(benefitPreview.error || 'تحقق من بيانات الاستفادة');
        return;
      }
      setUploadProgress(true);
      const idem = employeeBenefitIdemRef.current || newIdempotencyKey('emp_ben');
      employeeBenefitIdemRef.current = idem;
      try {
        const result = await gatewayExecuteEmployeeBenefit(
          dataUid,
          {
            staffMember,
            benefitType: normalizeBenefitType(expenseForm.benefitType),
            cashAmount: expenseForm.amount,
            inventoryLines: expenseForm.inventoryLines || [],
            date: expenseForm.date,
            notes: expenseForm.notes || expenseForm.description,
            shiftId: openShiftForBenefit.id,
            usedToday,
            override: Boolean(expenseForm.override),
            overrideReason: expenseForm.overrideReason,
            productsById,
            paymentSource: resolvePaymentSourceFromForm(expenseForm),
          },
          { actor: sessionActor(), idempotencyKey: idem },
          businessProfile
        );
        if (!result.duplicate) {
          alert(`تم تسجيل استفادة الموظف بنجاح.\nرقم العملية: ${result.benefitRef}`);
        }
        setShowExpenseModal(false);
        setExpenseForm(defaultExpenseForm('operating'));
        setExpenseReceiptFile(null);
      } catch (error) {
        alert(error.message || 'تعذّر حفظ الاستفادة');
      } finally {
        setUploadProgress(false);
        employeeBenefitIdemRef.current = null;
      }
      return;
    }

    if (isSupplierPaymentForm(expenseForm)) {
      if (editingExpenseId) {
        alert('لا يمكن تعديل دفعة تاجر من هنا — احذف السجل وأعد الإدخال إن لزم.');
        return;
      }
      if (!expenseForm.supplierId) {
        alert('يرجى اختيار التاجر');
        return;
      }
      setUploadProgress(true);
      const idem = supplierPaymentIdemRef.current || newIdempotencyKey('sup_pay');
      supplierPaymentIdemRef.current = idem;
      try {
        const openShift = cashShifts.find((s) => s.status === 'open');
        const pmNorm = normalizeSupplierPaymentMethod(expenseForm.paymentMethod);
        if (pmNorm === SUPPLIER_PAYMENT_CASH || pmNorm === SUPPLIER_PAYMENT_VAULT) {
          assertExpensePaymentSourceSelected(resolvePaymentSourceFromForm(expenseForm));
        }
        const payMethod =
          pmNorm === SUPPLIER_PAYMENT_CASH || pmNorm === SUPPLIER_PAYMENT_VAULT
            ? paymentSourceToLegacyMethod(resolvePaymentSourceFromForm(expenseForm))
            : expenseForm.paymentMethod;
        const result = await executeSupplierPayment(
          dataUid,
          {
            amount: expenseForm.amount,
            supplierId: expenseForm.supplierId,
            suppliers,
            date: expenseForm.date,
            paymentMethod: payMethod || SUPPLIER_PAYMENT_CASH,
            notes: expenseForm.notes || expenseForm.description,
            shiftId: openShift?.id || null,
            expensesSnapshot: expenses,
          },
          { actor: sessionActor(), idempotencyKey: idem }
        );
        if (!result.duplicate) {
          const pm = normalizeSupplierPaymentMethod(expenseForm.paymentMethod);
          if (pm === SUPPLIER_PAYMENT_CASH && !result.cashRecorded) {
            alert('تم تسجيل الدفعة. لم تُسجَّل في وردية الكاش — لا توجد وردية مفتوحة.');
          } else {
            alert(`تم تسجيل صرف للتاجر بنجاح.\nرقم السند: ${result.paymentRef}`);
          }
        }
        setShowExpenseModal(false);
        setExpenseForm(defaultExpenseForm('operating'));
        setExpenseReceiptFile(null);
        invalidateAfterExpenseMutation(dataUid, {
          supplierId: expenseForm.supplierId,
          section: 'supplier_payment',
        });
      } catch (error) {
        alert(error.message || 'تعذّر حفظ الدفعة');
      } finally {
        setUploadProgress(false);
        supplierPaymentIdemRef.current = null;
      }
      return;
    }

    if (isPayrollStaffLinkedCategory(expenseForm.category)) {
      if (editingExpenseId) {
        alert('لا يمكن تعديل سلفة أو راتب مربوط بسجل موظف من هنا — راجع قسم الموظفين أو احذف السجل.');
        return;
      }
      if (!expenseForm.staffMemberId) {
        alert('اختر الموظف');
        return;
      }
      const staffMember = staffMembers.find((s) => s.id === expenseForm.staffMemberId);
      if (!staffMember) {
        alert('الموظف غير موجود');
        return;
      }
      if (expenseForm.category === 'Advance' && !staffAllowsEmployeeAdvance(staffMember)) {
        alert('تسجيل السلف معطّل لهذا الموظف — راجع صلاحياته من قسم الموظفين.');
        return;
      }
      const payAmount = parseFloat(expenseForm.amount);
      if (!(payAmount > 0)) {
        alert('أدخل المبلغ');
        return;
      }
      let paySource;
      try {
        paySource = resolvePaymentSourceFromForm(expenseForm);
        assertExpensePaymentSourceSelected(paySource);
      } catch (srcErr) {
        alert(srcErr.message);
        return;
      }
      const openShift = cashShifts.find((s) => s.status === 'open');
      if (paySource === PAYMENT_SOURCE_DRAWER && !openShift) {
        alert('لا توجد وردية كاش مفتوحة — افتح الصندوق أو اختر الخزنة كمصدر للصرف.');
        return;
      }
      const paymentMethod = paymentSourceToLegacyMethod(paySource);
      setUploadProgress(true);
      try {
        const note = String(expenseForm.notes || expenseForm.description || '').trim();
        if (expenseForm.category === 'Advance') {
          const result = await gatewayRecordEmployeeAdvance(
            dataUid,
            {
              staffMemberId: staffMember.id,
              staffName: staffMember.name,
              amount: payAmount,
              note,
              paymentMethod,
              shiftId: openShift?.id || null,
            },
            { actor: sessionActor(), idempotencyKey: newIdempotencyKey('exp_adv') },
            businessProfile
          );
          if (paymentMethod === 'Cash' && result && !result.cashRecorded) {
            alert('تم تسجيل السلفة في ملف الموظف لكن لم تُخصم من الصندوق — لا توجد وردية كاش مفتوحة.');
          } else {
            alert(`تم تسجيل السلفة وربطها بسجل ${staffMember.name}`);
          }
        } else {
          let accrualId = expenseForm.payrollAccrualId;
          if (accrualId === PAYROLL_NEW_ACCRUAL_OPTION) {
            accrualId = await gatewayCreatePayrollAccrual(
              dataUid,
              {
                staffMemberId: staffMember.id,
                staffName: staffMember.name,
                amount: payAmount,
                periodLabel: expenseForm.periodLabel || 'راتب',
              },
              businessProfile
            );
          }
          if (!accrualId) {
            alert('اختر مستحق راتب أو «صرف راتب جديد»');
            return;
          }
          await gatewayRecordPayrollPayment(
            dataUid,
            {
              accrualId,
              amount: payAmount,
              note,
              paymentMethod,
              shiftId: openShift?.id || null,
            },
            { actor: sessionActor(), idempotencyKey: newIdempotencyKey('exp_pay') },
            businessProfile
          );
          alert(`تم تسجيل دفعة الراتب وربطها بسجل ${staffMember.name}`);
        }
        setShowExpenseModal(false);
        setExpenseForm(defaultExpenseForm('operating'));
        setExpenseReceiptFile(null);
      } catch (error) {
        alert(error.message || 'تعذّر حفظ العملية');
      } finally {
        setUploadProgress(false);
      }
      return;
    }

    if (section === 'purchase' && !expenseForm.supplierId) {
      alert('يرجى اختيار التاجر للمشتريات');
      return;
    }
    setUploadProgress(true);
    try {
      let receiptUrl = expenseForm.receiptUrl || '';
      if (expenseReceiptFile) {
        receiptUrl = await fileToStoredDataUrl(expenseReceiptFile);
      }

      const category =
        section === 'purchase' ? PURCHASE_CATEGORY : expenseForm.category;

      const linkedProduct =
        section === 'purchase' && expenseForm.linkedProductId
          ? products.find((p) => p.id === expenseForm.linkedProductId)
          : null;
      const quantityBought = parseFloat(expenseForm.quantityBought) || 0;
      if (linkedProduct && !editingExpenseId && !(quantityBought > 0)) {
        throw new Error(`أدخل الكمية المشتراة من «${linkedProduct.name}»`);
      }
      const productUnit = linkedProduct && getProductType(linkedProduct) === 'weight' ? 'غ' : '';

      const expenseData = {
        amount: parseFloat(expenseForm.amount),
        date: new Date(expenseForm.date),
        section,
        category,
        description:
          expenseForm.description ||
          (linkedProduct ? `${linkedProduct.name} — ${quantityBought}${productUnit ? ` ${productUnit}` : ''}` : ''),
        supplierId: section === 'purchase' ? expenseForm.supplierId : expenseForm.supplierId || '',
        linkedIngredientId: expenseForm.linkedIngredientId || null,
        linkedProductId: linkedProduct ? linkedProduct.id : null,
        linkedProductName: linkedProduct ? linkedProduct.name : '',
        quantityBought,
        receiptUrl,
        userId: dataUid,
        updatedAt: serverTimestamp()
      };

      if (editingExpenseId) {
        await updateDoc(doc(db, 'users', dataUid, 'expenses', editingExpenseId), expenseData);
      } else if (section === 'purchase') {
        const pm = normalizePurchasePaymentMethod(expenseForm.paymentMethod);
        if (pm === PURCHASE_PAYMENT_CASH || pm === PURCHASE_PAYMENT_VAULT) {
          assertExpensePaymentSourceSelected(resolvePaymentSourceFromForm(expenseForm));
          expenseForm.paymentMethod = paymentSourceToLegacyMethod(resolvePaymentSourceFromForm(expenseForm));
        }
        const supplier = suppliers.find((s) => s.id === expenseForm.supplierId);
        const openShift = cashShifts.find((s) => s.status === 'open');
        const result = await executePurchase(
          dataUid,
          {
            amount: expenseData.amount,
            date: expenseForm.date,
            category,
            description: expenseData.description,
            supplierId: expenseData.supplierId,
            supplierName: supplier?.name || '',
            paymentMethod: expenseForm.paymentMethod,
            notes: expenseForm.notes,
            linkedIngredientId: expenseData.linkedIngredientId,
            linkedProductId: expenseData.linkedProductId,
            linkedProductName: expenseData.linkedProductName,
            quantityBought: expenseData.quantityBought,
            receiptUrl,
            expensesSnapshot: expenses,
          },
          { actor: sessionActor(), shiftId: openShift?.id || null }
        );
        if (result.paymentMethod === PURCHASE_PAYMENT_CASH && !result.cashRecorded) {
          alert('تم حفظ المشتريات. لم يُسجَّل سحب من الصندوق — لا توجد وردية مفتوحة.');
        }
      } else {
        const paySource = resolvePaymentSourceFromForm(expenseForm);
        assertExpensePaymentSourceSelected(paySource);
        const openShift = cashShifts.find((s) => s.status === 'open');
        if (paySource === PAYMENT_SOURCE_DRAWER && !openShift) {
          throw new Error('لا توجد وردية كاش مفتوحة — افتح الصندوق أو اختر الخزنة');
        }
        const idem = operatingExpenseIdemRef.current || newIdempotencyKey('op_exp');
        operatingExpenseIdemRef.current = idem;
        try {
          await executeOperatingExpense(
            dataUid,
            {
              amount: expenseData.amount,
              date: expenseForm.date,
              category,
              description: expenseData.description,
              notes: expenseForm.notes,
              receiptUrl,
              paymentSource: paySource,
            },
            { actor: sessionActor(), shiftId: openShift?.id || null, idempotencyKey: idem }
          );
        } finally {
          operatingExpenseIdemRef.current = null;
        }
      }

      setShowExpenseModal(false);
      setExpenseForm(defaultExpenseForm(currentView === 'purchases' ? 'purchase' : 'operating'));
      setExpenseReceiptFile(null);
      setEditingExpenseId(null);
      invalidateAfterExpenseMutation(dataUid, {
        supplierId: section === 'purchase' ? expenseForm.supplierId : expenseForm.supplierId || null,
        section,
      });
    } catch (error) {
      alert(error.message);
    } finally {
      setUploadProgress(false);
    }
  };

  const handleEditExpense = (expense) => {
    const dateStr = expense.date && expense.date.toDate 
      ? expense.date.toDate().toISOString().split('T')[0] 
      : new Date(expense.date).toISOString().split('T')[0];

    const section = resolveExpenseSection(expense);
    setExpenseForm({
      amount: expense.amount,
      date: dateStr,
      section,
      category: section === 'purchase' ? PURCHASE_CATEGORY : expense.category,
      description: expense.description,
      supplierId: expense.supplierId || '',
      receiptUrl: expense.receiptUrl,
      linkedIngredientId: expense.linkedIngredientId || '',
      linkedProductId: expense.linkedProductId || '',
      quantityBought: expense.quantityBought || 0,
      paymentMethod: expense.paymentMethod || 'Debt',
      paymentSource:
        expense.paymentSource || legacyMethodToPaymentSource(expense.paymentMethod) || '',
      notes: expense.notes || '',
    });
    setCurrentView(section === 'purchase' ? 'purchases' : 'expenses');
    setEditingExpenseId(expense.id);
    setShowExpenseModal(true);
  };

  const handleDeleteExpense = async (expenseId) => {
    const expense = expenses.find((e) => e.id === expenseId);
    if (isEmployeeBenefitExpense(expense)) {
      if (expense.benefitId) {
        const reason = window.prompt('استخدم إلغاء الاستفادة من السجل مع سبب. أدخل سبب الإلغاء:');
        if (!reason?.trim()) return;
        await handleCancelEmployeeBenefit(expense.benefitId, reason.trim());
      } else {
        alert('لا يمكن حذف سجل استفادة موظف مباشرة.');
      }
      return;
    }
    const reversesStock = Boolean(expense?.linkedProductId && Number(expense.quantityBought) > 0);
    const isSupplierPay = isSupplierPaymentExpense(expense);
    const isPurchase = resolveExpenseSection(expense) === 'purchase';
    let message = 'هل تريد حذف هذه العملية؟';
    if (reversesStock) {
      message = `هل تريد حذف هذه العملية؟ سيتم خصم ${expense.quantityBought} من مخزون «${expense.linkedProductName || 'الصنف'}».`;
    } else if (isSupplierPay) {
      message = 'حذف دفعة التاجر؟ سيتم استرجاع الرصيد المستحق وإلغاء تأثيرها على الصندوق أو الخزنة إن وُجد.';
    } else if (isPurchase && expense.supplierId) {
      message = 'حذف المشتريات؟ سيتم عكس تأثيرها على التاجر والصندوق أو الخزنة إن وُجد.';
    } else if (
      resolveExpenseSection(expense) === 'operating' &&
      (expense.cashRecorded || expense.vaultRecorded || resolvePaymentSourceFromExpense(expense))
    ) {
      message = 'حذف المصروف؟ سيتم استرجاع المبلغ إلى مصدر الصرف (الصندوق أو الخزنة) إن وُجد.';
    }
    if (window.confirm(message)) {
      try {
        const expenseRef = doc(db, 'users', dataUid, 'expenses', expenseId);
        const needsOperatingReverse =
          resolveExpenseSection(expense) === 'operating' &&
          !isEmployeeBenefitExpense(expense) &&
          !isSupplierPaymentExpense(expense) &&
          !isPayrollStaffLinkedCategory(expense.category) &&
          (expense.cashRecorded || expense.vaultRecorded || resolvePaymentSourceFromExpense(expense));

        if (reversesStock || isSupplierPay || (isPurchase && expense.supplierId)) {
          await runTransaction(db, async (transaction) => {
            let productRef = null;
            let productDoc = null;
            if (reversesStock) {
              productRef = doc(db, 'users', dataUid, 'products', expense.linkedProductId);
              productDoc = await transaction.get(productRef);
            }
            let supplierDocRef = null;
            let sSnap = null;
            if (expense.supplierId && (isSupplierPay || isPurchase)) {
              supplierDocRef = doc(db, 'users', dataUid, 'suppliers', expense.supplierId);
              sSnap = await transaction.get(supplierDocRef);
            }

            transaction.delete(expenseRef);
            if (reversesStock && productDoc?.exists()) {
              const stock = Number(productDoc.data().stock) || 0;
              transaction.update(productRef, { stock: Math.max(0, stock - Number(expense.quantityBought)) });
            }
            if (isPurchase) {
              const openShift = cashShifts.find((s) => s.status === 'open');
              await reversePurchaseEffectsInTransaction(transaction, dataUid, expense, {
                actor: sessionActor(),
                supplierDocRef,
                supplierSnap: sSnap,
                shiftId: openShift?.id || null,
              });
            } else if (supplierDocRef && sSnap?.exists() && isSupplierPay) {
              const prev = roundMoney(sSnap.data().balance);
              transaction.update(supplierDocRef, {
                balance: roundMoney(prev + roundMoney(expense.amount)),
                updatedAt: serverTimestamp(),
              });
              const openShift = cashShifts.find((s) => s.status === 'open');
              await reverseSupplierPaymentInTransaction(transaction, dataUid, expense, {
                actor: sessionActor(),
                shiftId: openShift?.id || null,
              });
            }
          });
          if (isPurchase && expense.paymentMethod === PURCHASE_PAYMENT_CASH) {
            const openShift = cashShifts.find((s) => s.status === 'open');
            if (!openShift) {
              alert('تم حذف المشتريات. لم يُرجَع المبلغ للصندوق — لا توجد وردية مفتوحة.');
            }
          }
          if (isSupplierPay) {
            const pm = normalizeSupplierPaymentMethod(expense.paymentMethod);
            const openShift = cashShifts.find((s) => s.status === 'open');
            if (pm === SUPPLIER_PAYMENT_CASH && !openShift) {
              alert('تم حذف الدفعة. لم يُرجَع المبلغ للصندوق — لا توجد وردية مفتوحة.');
            }
          }
        } else if (needsOperatingReverse) {
          await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(expenseRef);
            if (!snap.exists()) return;
            const row = { id: expenseId, ...snap.data() };
            const openShift = cashShifts.find((s) => s.status === 'open');
            await reverseOperatingExpenseInTransaction(transaction, dataUid, row, {
              actor: sessionActor(),
              shiftId: row.shiftId || openShift?.id || null,
            });
            transaction.delete(expenseRef);
          });
        } else {
          await deleteDoc(expenseRef);
        }
      } catch (error) {
        console.error("Error deleting expense:", error);
        alert("تعذّر حذف المصروف");
      }
    }
  };

  const handleAddSupplier = async (e) => {
    e.preventDefault();
    if (!canManageMerchantProfiles(userRole)) {
      alert('لا تملك صلاحية إدارة ملفات التجار.');
      return;
    }
    setUploadProgress(true);
    try {
      const supplierRef = await addDoc(collection(db, 'users', dataUid, 'suppliers'), {
        ...supplierForm,
        balance: 0,
        userId: dataUid,
        createdAt: serverTimestamp(),
      });
      upsertSupplierLocal(dataUid, { id: supplierRef.id, ...supplierForm, balance: 0 });
      setSuppliers(getSuppliersLocal(dataUid));
      setShowSupplierModal(false);
      setSupplierForm({ name: '', contactPerson: '', phone: '', email: '', address: '' });
    } catch (error) {
      alert(error.message);
    } finally {
      setUploadProgress(false);
    }
  };

  const handleUpdateSupplierProfile = async (supplierId, patch) => {
    if (!canManageMerchantProfiles(userRole)) {
      throw new Error('لا تملك صلاحية تعديل ملفات التجار.');
    }
    await updateSupplierProfile(dataUid, supplierId, patch, { actor: sessionActor() });
  };

  const handleRemoveSupplierProfile = async (supplier) => {
    if (!canManageMerchantProfiles(userRole)) {
      throw new Error('لا تملك صلاحية حذف ملفات التجار.');
    }
    return removeSupplierProfile(dataUid, supplier, expenses, { actor: sessionActor() });
  };

  const activeSuppliers = useMemo(() => listActiveSuppliers(suppliers), [suppliers]);

  const totalOutstandingSupplierPayable = useMemo(() => {
    if (currentView === 'traders' || expenses.length === 0) {
      return computeTotalOutstandingFromStoredBalances(activeSuppliers);
    }
    return computeTotalOutstandingSupplierPayable(activeSuppliers, expenses);
  }, [activeSuppliers, expenses, currentView]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const ps = appSettings.playstation || resolvePlaystationSettings(null);
    const stations = (ps.stations || []).map((s) => ({ id: s.id, name: String(s.name || '').trim() }));
    if (stations.length === 0 || stations.some((s) => !s.name)) {
      alert('أدخل اسماً لكل جهاز بلايستيشن (جهاز واحد على الأقل).');
      return;
    }
    const rate = Number(ps.electricityCostPerHour);
    if (!Number.isFinite(rate) || rate < 0) {
      alert('تكلفة الكهرباء للساعة يجب أن تكون رقماً صفراً أو أكثر.');
      return;
    }
    const keptIds = new Set(stations.map((s) => s.id));
    const busyRemoved = playstationSessions.find((s) => s.status === 'active' && !keptIds.has(s.stationId));
    if (busyRemoved) {
      alert(`لا يمكن حذف «${busyRemoved.stationName}» وعليه جلسة شغالة. أنهِ الجلسة أولاً.`);
      return;
    }
    setUploadProgress(true);
    try {
      await updateDoc(doc(db, 'users', dataUid), {
        tax: 0,
        serviceCharge: 0,
        receiptHeader: appSettings.receiptHeader,
        receiptFooter: appSettings.receiptFooter,
        receiptQrCode: appSettings.receiptQrCode,
        rounding: appSettings.rounding,
        playstation: { electricityCostPerHour: rate, stations },
        updatedAt: serverTimestamp()
      });
      setShowSettingsModal(false);
      alert('تم حفظ إعدادات المتجر بنجاح!');
    } catch (error) {
      alert(error.message);
    } finally {
      setUploadProgress(false);
    }
  };

  // Product handlers
  const handleImageChange = (e) => {
    if (e.target.files[0]) {
      setImageFile(e.target.files[0]);
    }
  };

  const productImagePreview = useMemo(() => {
    if (imageFile) return URL.createObjectURL(imageFile);
    return productForm.image || '';
  }, [imageFile, productForm.image]);

  useEffect(() => {
    if (!imageFile || !productImagePreview.startsWith('blob:')) return undefined;
    return () => URL.revokeObjectURL(productImagePreview);
  }, [imageFile, productImagePreview]);

  const openAddProductModal = () => {
    setProductForm({
      name: '',
      category: MENU_CATEGORIES[0] || '',
      price: '',
      stock: '',
      cost: '',
      addOns: [],
      image: '',
      productType: 'standard',
      weightPricing: { baseWeight: '', basePrice: '' },
      timePricing: { billingMinutes: '', billingPrice: '', rounding: 'up' },
    });
    setProductIngredients([]);
    setImageFile(null);
    setEditingProductId(null);
    setShowProductModal(true);
  };

  const openProductModalFromPurchase = () => {
    openAddProductModal();
    setProductForm((prev) => ({ ...prev, stock: '0' }));
    setProductModalFromPurchase(true);
  };

  const productFormType = getProductType(productForm);
  const productFormPricingError =
    productFormType === 'weight'
      ? validateWeightPricing(productForm.weightPricing)
      : productFormType === 'time'
        ? validateTimePricing(productForm.timePricing)
        : null;
  const isProductFormValid =
    Boolean(productForm.name?.trim()) &&
    Boolean(productForm.category?.trim()) &&
    (productFormType !== 'standard' ||
      (productForm.price !== '' && !Number.isNaN(parseFloat(productForm.price)) && parseFloat(productForm.price) >= 0)) &&
    !productFormPricingError &&
    (productFormType === 'time' ||
      (productForm.stock !== '' && !Number.isNaN(parseFloat(productForm.stock)) && parseFloat(productForm.stock) >= 0));

  const updateProductPricing = (key, field, value) =>
    setProductForm((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), [field]: value } }));

  // Add-on Management Handlers
  const addAddonGroup = () => {
    setProductForm(prev => ({
      ...prev,
      addOns: [...(prev.addOns || []), { id: Date.now(), name: '', type: 'single', options: [] }]
    }));
  };

  const updateAddonGroup = (index, field, value) => {
    const newAddons = [...(productForm.addOns || [])];
    newAddons[index] = { ...newAddons[index], [field]: value };
    setProductForm(prev => ({ ...prev, addOns: newAddons }));
  };

  const removeAddonGroup = (index) => {
    const newAddons = [...(productForm.addOns || [])];
    newAddons.splice(index, 1);
    setProductForm(prev => ({ ...prev, addOns: newAddons }));
  };

  const addAddonOption = (groupIndex) => {
    const newAddons = [...(productForm.addOns || [])];
    newAddons[groupIndex].options.push({ name: '', price: '', cost: '', batchPrice: '', batchQty: '', usageQty: '' });
    setProductForm(prev => ({ ...prev, addOns: newAddons }));
  };

  const updateAddonOption = (groupIndex, optionIndex, field, value) => {
    const newAddons = [...(productForm.addOns || [])];
    const option = { ...newAddons[groupIndex].options[optionIndex] };
    
    if (['price', 'cost', 'batchPrice', 'batchQty', 'usageQty'].includes(field)) {
      option[field] = value === '' ? '' : parseFloat(value);
    } else {
      option[field] = value;
    }

    if (['batchPrice', 'batchQty', 'usageQty'].includes(field)) {
      const batchPrice = parseFloat(field === 'batchPrice' ? value : option.batchPrice) || 0;
      const batchQty = parseFloat(field === 'batchQty' ? value : option.batchQty) || 1;
      const usageQty = parseFloat(field === 'usageQty' ? value : option.usageQty) || 0;
      
      if (batchPrice > 0 && usageQty > 0) {
        option.cost = Math.round((batchPrice / batchQty) * usageQty);
      }
    }

    newAddons[groupIndex].options[optionIndex] = option;
    setProductForm(prev => ({ ...prev, addOns: newAddons }));
  };

  const removeAddonOption = (groupIndex, optionIndex) => {
    const newAddons = [...(productForm.addOns || [])];
    newAddons[groupIndex].options.splice(optionIndex, 1);
    setProductForm(prev => ({ ...prev, addOns: newAddons }));
  };

  // Ingredient handlers
  const handleAddIngredient = () => {
    setProductIngredients([...productIngredients, { id: Date.now(), name: '', batchPrice: '', batchQty: '', usageQty: '' }]);
  };

  const handleIngredientChange = (id, field, value) => {
    setProductIngredients(productIngredients.map(ing => 
      ing.id === id ? { ...ing, [field]: value } : ing
    ));
  };

  const handleRemoveIngredient = (id) => {
    setProductIngredients(productIngredients.filter(ing => ing.id !== id));
  };

  const handleSaveIngredientCost = () => {
    const totalCost = productIngredients.reduce((sum, ing) => {
      const batchPrice = parseFloat(ing.batchPrice) || 0;
      const batchQty = parseFloat(ing.batchQty) || 1;
      const usageQty = parseFloat(ing.usageQty) || 0;
      return sum + Math.round((batchPrice / batchQty) * usageQty);
    }, 0);
    setProductForm(prev => ({ ...prev, cost: totalCost }));
    setShowIngredientModal(false);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setUploadProgress(true);
    
    try {
      let imageUrl = productForm.image || '';
      
      if (imageFile) {
        imageUrl = await fileToStoredDataUrl(imageFile);
      }
      
      const type = getProductType(productForm);
      if (productFormPricingError) throw new Error(productFormPricingError);
      const productData = {
        name: productForm.name.trim(),
        category: productForm.category.trim(),
        productType: type,
        price: parseFloat(productForm.price),
        cost: parseFloat(productForm.cost || 0),
        stock: parseFloat(productForm.stock),
        image: imageUrl,
        addOns: productForm.addOns || [],
        ingredients: productIngredients || [], // Recipe ingredients
        userId: dataUid,
        updatedAt: serverTimestamp()
      };
      if (type === 'weight') {
        const baseWeight = parseFloat(productForm.weightPricing.baseWeight);
        const basePrice = parseFloat(productForm.weightPricing.basePrice);
        Object.assign(productData, {
          weightPricing: { unit: 'g', baseWeight, basePrice, pricePerUnit: basePrice / baseWeight },
          price: basePrice,
          addOns: [],
        });
      } else if (type === 'time') {
        const billingMinutes = parseFloat(productForm.timePricing.billingMinutes);
        const billingPrice = parseFloat(productForm.timePricing.billingPrice);
        Object.assign(productData, {
          timePricing: { billingMinutes, billingPrice, rounding: productForm.timePricing.rounding === 'exact' ? 'exact' : 'up' },
          price: billingPrice,
          stock: null,
          addOns: [],
          ingredients: [],
        });
      } else if (type === 'service') {
        Object.assign(productData, {
          price: 0,
          cost: 0,
          stock: null,
          addOns: [],
          ingredients: [],
        });
      }

      if (editingProductId) {
        await updateDoc(doc(db, 'users', dataUid, 'products', editingProductId), productData);
        patchProductInCatalog(dataUid, editingProductId, productData);
      } else {
        productData.createdAt = serverTimestamp();
        const newRef = await addDoc(collection(db, 'users', dataUid, 'products'), productData);
        patchProductInCatalog(dataUid, newRef.id, { ...productData, id: newRef.id });
        if (productModalFromPurchase && type !== 'time') {
          setExpenseForm((prev) => ({ ...prev, linkedProductId: newRef.id, quantityBought: '' }));
        }
      }
      
      setProductModalFromPurchase(false);
      setShowProductModal(false);
      setProductForm({ name: '', category: '', price: '', stock: '', cost: '', addOns: [] });
      setProductIngredients([]);
      setImageFile(null);
      setEditingProductId(null);
    } catch (error) {
      alert(error.message);
    } finally {
      setUploadProgress(false);
    }
  };

  const handleEditProduct = (product) => {
    setProductForm({
      name: product.name,
      category: product.category,
      price: product.price,
      stock: product.stock,
      cost: product.cost || 0,
      image: product.image,
      addOns: product.addOns || [],
      productType: getProductType(product),
      weightPricing: {
        baseWeight: product.weightPricing?.baseWeight ?? '',
        basePrice: product.weightPricing?.basePrice ?? '',
      },
      timePricing: {
        billingMinutes: product.timePricing?.billingMinutes ?? '',
        billingPrice: product.timePricing?.billingPrice ?? '',
        rounding: product.timePricing?.rounding || 'up',
      },
    });
    setProductIngredients(product.ingredients || []); // Load recipe
    setEditingProductId(product.id);
    setShowProductModal(true);
  };

  const handleDeleteProduct = async (productId) => {
    if (window.confirm('هل تريد حذف هذا الصنف؟')) {
      try {
        await deleteDoc(doc(db, 'users', dataUid, 'products', productId));
        removeProductFromCatalog(dataUid, productId);
      } catch (error) {
        console.error("Error deleting product:", error);
        alert("تعذّر حذف الصنف");
      }
    }
  };

  const handleDeleteOrder = async (orderId) => {
    if (!canDeleteOrders(userRole)) {
      alert('حذف الفاتورة غير مسموح — استخدم «إلغاء» لاسترجاع المخزون أو «تعديل» لتصحيحها.');
      return;
    }
    if (
      !window.confirm(
        'حذف هذا الطلب من السجل؟ لا يُسترجَع المخزون أو الكاش تلقائياً — يُفضّل الإلغاء بدلاً من الحذف.'
      )
    ) {
      return;
    }
    setLoading(true);
    try {
      await deleteDoc(doc(db, 'users', dataUid, 'orders', orderId));
      alert('تم حذف الطلب. لم يُسترجَع المخزون تلقائياً.');
    } catch (error) {
      console.error('Error deleting order:', error);
      alert('تعذّر حذف الطلب');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMoreReportsOrders = async () => {
    if (!dataUid || ordersLoadMoreBusy || !ordersHasMore || currentView !== 'reports') return;
    const last = orders[orders.length - 1];
    if (!last?.timestamp) return;
    setOrdersLoadMoreBusy(true);
    try {
      const col = collection(db, 'users', dataUid, 'orders');
      const q = query(col, orderBy('timestamp', 'desc'), startAfter(last.timestamp), limit(ORDERS_REPORTS_LIMIT));
      const snap = await getDocs(q);
      const more = mapOrderSnapshot(snap);
      setOrders((prev) => {
        const seen = new Set(prev.map((o) => o.id));
        const merged = [...prev];
        more.forEach((o) => {
          if (!seen.has(o.id)) merged.push(o);
        });
        return merged;
      });
      setOrdersHasMore(snap.size >= ORDERS_REPORTS_LIMIT);
    } catch (error) {
      console.error('Load more report orders failed:', error);
      alert('تعذّر تحميل المزيد من الطلبات للتقرير');
    } finally {
      setOrdersLoadMoreBusy(false);
    }
  };

  const handleLoadMoreOrders = async () => {
    if (!dataUid || ordersLoadMoreBusy || !ordersHasMore) return;
    const last = orders[orders.length - 1];
    if (!last?.timestamp) return;
    setOrdersLoadMoreBusy(true);
    try {
      const col = collection(db, 'users', dataUid, 'orders');
      const q = query(col, orderBy('timestamp', 'desc'), startAfter(last.timestamp), limit(ORDERS_PAGE_SIZE));
      const snap = await getDocs(q);
      const more = mapOrderSnapshot(snap);
      setOrders((prev) => {
        const seen = new Set(prev.map((o) => o.id));
        const merged = [...prev];
        more.forEach((o) => {
          if (!seen.has(o.id)) merged.push(o);
        });
        return merged;
      });
      setOrdersHasMore(snap.size >= ORDERS_PAGE_SIZE);
    } catch (error) {
      console.error('Load more orders failed:', error);
      alert('تعذّر تحميل المزيد من الطلبات');
    } finally {
      setOrdersLoadMoreBusy(false);
    }
  };

  const handleReindexOrders = async () => {
    if (!window.confirm("سيتم إعادة ترقيم جميع الطلبات حسب التاريخ. لا يمكن التراجع. هل تتابع؟")) return;
    
    setLoading(true);
    try {
      const q = query(collection(db, 'users', dataUid, 'orders'), orderBy('timestamp', 'asc'));
      const snapshot = await getDocs(q);
      
      if (snapshot.empty) {
        await setDoc(doc(db, 'users', dataUid, 'counters', 'orders'), { count: 0 }, { merge: true });
        setLoading(false);
        alert("لا توجد طلبات لإعادة ترقيمها.");
        return;
      }

      // Process in batches of 500
      const chunks = [];
      const docs = snapshot.docs;
      for (let i = 0; i < docs.length; i += 500) {
        chunks.push(docs.slice(i, i + 500));
      }

      let newCount = 0;

      for (const chunk of chunks) {
        const batch = writeBatch(db);
        let hasUpdates = false;
        
        for (const docSnapshot of chunk) {
          newCount++;
          const expectedNumber = String(newCount).padStart(4, '0');
          if (docSnapshot.data().orderNumber !== expectedNumber) {
            batch.update(doc(db, 'users', dataUid, 'orders', docSnapshot.id), {
              orderNumber: expectedNumber
            });
            hasUpdates = true;
          }
        }
        
        if (hasUpdates) await batch.commit();
      }
      
      await setDoc(doc(db, 'users', dataUid, 'counters', 'orders'), { count: newCount }, { merge: true });
      alert(`تم إعادة ترقيم ${newCount} طلباً بنجاح.`);
    } catch (error) {
      console.error("Error re-indexing:", error);
      alert("فشل إعادة الترقيم: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  const printDraftReceipt = () => {
    if (currentOrder.items.length === 0) return;
    const subtotal = cartSubtotal;
    const discountAmount = cartDiscountAmount;
    const total = appSettings.rounding ? Math.round(cartTotal) : cartTotal;
    const editing = editingOrderId ? orders.find((o) => o.id === editingOrderId) : null;
    printReceipt({
      id: editingOrderId || activeOpenBillId || 'draft',
      isDraft: true,
      isOpenBill: !!activeOpenBillId,
      orderNumber: editing?.orderNumber || '',
      customer: currentOrder.customer || 'ضيف',
      notes: currentOrder.notes || '',
      items: currentOrder.items,
      subtotal,
      discount: discountAmount,
      discountType: 'amount',
      discountAmount,
      total,
      status: 'draft',
      timestamp: new Date(),
    });
  };

  const clearPosCart = () => {
    setCurrentOrder({ items: [], customer: '', customerId: '', notes: '', assetMovementIds: [] });
    setDiscount(0);
    setDiscountType('amount');
    setActiveOpenBillId(null);
    setEditingOrderId(null);
  };

  const requestSuspendBill = () => {
    if (!user || openBillBusy || uploadProgress) return;
    if (!canManageOpenBills(userRole)) {
      alert('لا تملك صلاحية تعديل الفواتير المعلقة.');
      return;
    }
    if (!currentOrder.customerId) {
      alert('الفواتير المعلقة للعملاء المسجلين فقط — اختر عميلاً من القائمة');
      return;
    }
    if (currentOrder.items.length === 0) {
      alert('لا يمكن تعليق فاتورة فارغة');
      return;
    }
    if (editingOrderId) {
      alert('أنت تعدّل طلباً محفوظاً — أنهِ التعديل أو ألغِه قبل تعليق فاتورة');
      return;
    }
    confirmSuspendBill();
  };

  const confirmSuspendBill = async () => {
    if (!user || openBillBusy || uploadProgress) return;
    setOpenBillBusy(true);
    try {
      const existingForCustomer =
        !activeOpenBillId &&
        openBills.find(
          (b) => b.status === 'open' && b.customerId === currentOrder.customerId
        );
      const wasUpdate = !!activeOpenBillId || !!existingForCustomer;
      await gatewaySuspendOpenBill(
        dataUid,
        {
          billId: activeOpenBillId || null,
          knownOpenBillId: existingForCustomer?.id || null,
          currentOrder,
          discountAmount: cartDiscountAmount,
          subtotal: cartSubtotal,
          total: appSettings.rounding ? Math.round(cartTotal) : cartTotal,
          actor: sessionActor(),
        },
        businessProfile
      );
      clearPosCart();
      setShowOpenBillsPanel(false);
      setIsMobileCartOpen(false);
      setSuspendFeedback(
        existingForCustomer && !activeOpenBillId
          ? 'تم إضافة الطلب إلى نفس فاتورة العميل المعلقة'
          : wasUpdate
            ? 'تم تحديث الفاتورة المعلقة'
            : 'تم تعليق الفاتورة'
      );
    } catch (error) {
      alert(friendlyError(error, 'تعذّر حفظ الفاتورة المعلقة. لم يضِع الطلب — السلة ما زالت كما هي.'));
    } finally {
      setOpenBillBusy(false);
    }
  };

  const exitOpenBillToList = () => {
    clearPosCart();
    setIsMobileCartOpen(false);
    setShowOpenBillsPanel(false);
  };

  const confirmCancelOpenBill = async () => {
    if (!user || !activeOpenBillId || openBillBusy) return;
    setOpenBillBusy(true);
    try {
      await gatewayCancelOpenBill(dataUid, activeOpenBillId, { actor: sessionActor() }, businessProfile);
      clearPosCart();
      setShowCancelOpenBillConfirm(false);
      setIsMobileCartOpen(false);
      setSuspendFeedback('تم إلغاء الفاتورة المعلقة');
    } catch (error) {
      alert(friendlyError(error, 'تعذّر إلغاء الفاتورة المعلقة. لم يتغيّر شيء، حاول مرة أخرى.'));
    } finally {
      setOpenBillBusy(false);
    }
  };

  const applyOpenBillToCart = (bill) => {
    if (!bill || bill.status !== 'open') {
      alert('هذه الفاتورة لم تعد مفتوحة');
      return;
    }
    const productsById = Object.fromEntries(products.map((p) => [p.id, p]));
    setCurrentOrder({
      items: (bill.items || []).map((item) => restoreCartItem(item, productsById)),
      customer: bill.customerName || '',
      customerId: bill.customerId || '',
      notes: bill.notes || '',
      assetMovementIds: bill.assetMovementIds || [],
    });
    setDiscount(Number(bill.discountAmount ?? bill.discount) || 0);
    setDiscountType('amount');
    setActiveOpenBillId(bill.id);
    setEditingOrderId(null);
    setPendingOpenBill(null);
    setShowOpenBillsPanel(false);
    setCurrentView('pos');
    setIsMobileCartOpen(true);
  };

  const loadOpenBillIntoCart = (bill) => {
    if (!canManageOpenBills(userRole)) {
      alert('لا تملك صلاحية فتح الفواتير المعلقة.');
      return;
    }
    if (!bill || bill.status !== 'open') {
      alert('هذه الفاتورة لم تعد مفتوحة');
      return;
    }
    if (activeOpenBillId === bill.id) {
      setShowOpenBillsPanel(false);
      setIsMobileCartOpen(true);
      return;
    }
    const cartBusy =
      currentOrder.items.length > 0 &&
      (activeOpenBillId !== bill.id);
    if (cartBusy) {
      setPendingOpenBill(bill);
      return;
    }
    applyOpenBillToCart(bill);
  };

  const handleCancelOrder = async (orderId) => {
    if (window.confirm('هل تريد إلغاء هذا الطلب؟')) {
      try {
        if (isTrustedOrdersEnabled()) {
          try {
            await callCancelOrder(orderId);
            return;
          } catch (callErr) {
            if (!isCloudCallableUnavailableError(callErr)) throw callErr;
          }
        }
        await runTransaction(db, async (transaction) => {
          const orderRef = doc(db, 'users', dataUid, 'orders', orderId);
          const orderDoc = await transaction.get(orderRef);
          if (!orderDoc.exists()) throw new Error("Order not found");
          
          const orderData = orderDoc.data();
          if (orderData.status === 'cancelled') return;

          // Read all products first
          const restoreByProduct = {};
          for (const item of orderData.items) {
            const units = stockUnitsForItem(item);
            const pid = normalizeDocId(item.id);
            if (!pid || !(units > 0)) continue;
            restoreByProduct[pid] = (restoreByProduct[pid] || 0) + units;
          }
          const productUpdates = [];
          for (const [productId, units] of Object.entries(restoreByProduct)) {
            const productRef = assertFirestoreDocRef(
              doc(db, 'users', dataUid, 'products', productId),
              `معرّف صنف غير صالح في الطلب #${orderData.orderNumber || '—'}`
            );
            const productDoc = await transaction.get(productRef);
            if (productDoc.exists()) {
              const currentStock = productDoc.data().stock || 0;
              productUpdates.push({ ref: productRef, newStock: currentStock + units });
            }
          }

          const reversedDebt = effectiveDebt(orderData);
          let customerDoc = null;
          const cancelCustomerId = normalizeDocId(orderData.customerId);
          if (reversedDebt > 0 && cancelCustomerId) {
            const cRef = doc(db, 'users', dataUid, 'customers', cancelCustomerId);
            const cSnap = await transaction.get(cRef);
            if (cSnap.exists()) customerDoc = { ref: cRef, data: cSnap.data() };
          }

          const cashToReverse = Math.max(0, Number(orderData.cashPaid) || 0);
          const cardToReverse = Math.max(0, Number(orderData.cardPaid) || 0);
          const needsShiftCtx =
            (cashToReverse > 0 || cardToReverse > 0) && orderData.status !== 'cancelled';
          let cashShiftCtx = null;
          if (needsShiftCtx) {
            const openShiftIdForTx = cashShifts.find((s) => s.status === 'open')?.id || null;
            cashShiftCtx = await readOpenCashShiftInTransaction(transaction, dataUid, openShiftIdForTx);
            if (cardToReverse > 0 && !cashShiftCtx) {
              throw new Error('لا توجد وردية مفتوحة — لا يمكن إلغاء مبيعات الفيزا بعد إغلاق الشفت');
            }
          }

          if (customerDoc) {
            transaction.update(customerDoc.ref, {
              balance: Math.round(((Number(customerDoc.data.balance) || 0) - reversedDebt) * 100) / 100,
              transactions: replaceOrderDebtEntry(customerDoc.data.transactions, orderData.orderNumber, null),
              updatedAt: serverTimestamp(),
            });
          }

          const empDebt =
            Number(orderData.employeeDebtAmount) ||
            (orderData.employeeSaleStaffId && reversedDebt > 0 && !cancelCustomerId ? reversedDebt : 0);
          if (orderData.employeeSaleStaffId && empDebt > 0) {
            await cancelEmployeePosDebtForOrderInTransaction(transaction, dataUid, orderId, {
              actor: sessionActor(),
              reason: 'إلغاء طلب — نقطة البيع',
            });
          }

          // Perform writes
          for (const update of productUpdates) {
            transaction.update(update.ref, { stock: update.newStock });
          }
          for (const item of orderData.items) {
            const sessionId = normalizeDocId(item.sessionId);
            if (!sessionId) continue;
            transaction.update(
              assertFirestoreDocRef(
                playstationSessionRef(dataUid, sessionId),
                'جلسة البلايستيشن غير صالحة في الطلب'
              ),
              { billed: false, orderId: null, orderNumber: null }
            );
          }

          if (cashShiftCtx && cashToReverse > 0) {
            await recordCashRefundInTransaction(transaction, dataUid, {
              amount: cashToReverse,
              orderId,
              orderNumber: orderData.orderNumber,
              actor: sessionActor(),
              shiftId: cashShiftCtx.shiftId,
              shiftSnap: cashShiftCtx.shiftSnap,
            });
          }
          if (cashShiftCtx && cardToReverse > 0) {
            recordCardSaleAdjustInTransaction(transaction, dataUid, {
              amount: cardToReverse,
              shiftId: cashShiftCtx.shiftId,
              shiftSnap: cashShiftCtx.shiftSnap,
              decrementSaleCount: true,
            });
          }

          transaction.update(orderRef, {
            status: 'cancelled',
            cancelledAt: serverTimestamp(),
            cancelledBy: sessionActor(),
            updatedAt: serverTimestamp(),
          });
        });
      } catch (error) {
        console.error("Error cancelling order:", error);
        alert("تعذّر إلغاء الطلب");
      }
    }
  };

  const handlePartialReturnSubmit = async (payload) => {
    if (!dataUid) throw new Error('يجب تسجيل الدخول');
    const idem = newIdempotencyKey('ord_ret');
    const result = await gatewayPartialOrderReturn(
      dataUid,
      {
        ...payload,
        shiftId: cashShifts.find((s) => s.status === 'open')?.id || null,
      },
      { actor: sessionActor(), idempotencyKey: idem },
      businessProfile
    );
    if (result.duplicate) {
      alert('تم تنفيذ هذا الاسترجاع مسبقاً');
    } else {
      alert('تم تسجيل الاسترجاع الجزئي');
    }
    return result;
  };

  // Order handlers
  const addToOrder = (product) => {
    const type = getProductType(product);
    if (type === 'weight') {
      setWeightEntryProduct(product);
      return;
    }
    if (type === 'service') {
      if (!dataUid) return;
      ensureSystemServiceProduct(dataUid)
        .then(async () => {
          const live =
            products.find((p) => isSystemServiceProduct(p)) ||
            buildSystemServiceProduct(dataUid);
          setServiceEntryProduct({ ...live, productType: 'service' });
        })
        .catch((err) => {
          console.error(err);
          alert('تعذّر تجهيز صنف الخدمات. تحقق من الاتصال وحاول مرة أخرى.');
        });
      return;
    }
    if (type === 'time') {
      setPosSection('playstation');
      setTimeout(() => playstationPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      return;
    }
    if (product.addOns && product.addOns.length > 0) {
      setPendingAddonProduct(product);
      // Initialize selections
      const initialSelections = {};
      product.addOns.forEach(group => {
        if (group.type === 'single' && group.options.length > 0) {
           initialSelections[group.name] = [group.options[0]];
        } else {
           initialSelections[group.name] = [];
        }
      });
      setAddonSelections(initialSelections);
      setShowAddonModal(true);
    } else {
      addItemToCart(product, []);
    }
  };
  addToOrderRef.current = addToOrder;

  const pingCartFeedback = (cartItemId) => {
    setLastAddedCartId(cartItemId);
    setMobileCartPulse(true);
    if (cartFlashTimerRef.current) clearTimeout(cartFlashTimerRef.current);
    cartFlashTimerRef.current = setTimeout(() => {
      setLastAddedCartId(null);
      setMobileCartPulse(false);
    }, 1100);
  };

  const addItemToCart = (product, selectedAddons, cartItemIdOverride = null) => {
    if (posEmployeeStaffId) {
      const openShift = cashShifts.find((s) => s.status === 'open');
      try {
        assertStaffOnDutyForShift(openShift, posEmployeeStaffId);
      } catch (e) {
        alert(e.message);
        return;
      }
    }

    const cartItemId = cartItemIdOverride ?? (selectedAddons.length > 0
      ? `${product.id}-${JSON.stringify(selectedAddons.map(a => a.name).sort())}`
      : product.id);

    const existing = currentOrder.items.find(i => i.cartItemId === cartItemId);

    if (existing) {
      setCurrentOrder(prev => ({
        ...prev,
        items: prev.items.map(i =>
          i.cartItemId === cartItemId
            ? applyPosPricingToCartItem(
                { ...i, quantity: i.quantity + 1 },
                product,
                posEmployeeStaffId || null
              )
            : i
        )
      }));
    } else {
      const draft = {
        ...product,
        cartItemId,
        quantity: 1,
        selectedAddons,
        originalPrice: Number(product.price) || 0,
        price: Number(product.price) || 0,
        cost: Number(product.cost) || 0,
      };
      setCurrentOrder(prev => ({
        ...prev,
        items: [...prev.items, applyPosPricingToCartItem(draft, product, posEmployeeStaffId || null)],
      }));
    }
    pingCartFeedback(cartItemId);
    setShowAddonModal(false);
    setPendingAddonProduct(null);
  };

  const addWeightItemToCart = (product, { weightGrams, amount }) => {
    const cartItemId = `w-${product.id}-${Date.now()}`;
    const retailAmount = roundMoney(amount ?? amountFromWeight(product, weightGrams));
    const draft = {
      ...product,
      productType: 'weight',
      cartItemId,
      quantity: 1,
      selectedAddons: [],
      weightGrams,
      unitPrice: weightPricePerUnit(product),
      originalPrice: retailAmount,
      price: retailAmount,
      cost: costFromWeight(product, weightGrams),
    };
    setCurrentOrder((prev) => ({
      ...prev,
      items: [...prev.items, applyPosPricingToCartItem(draft, product, posEmployeeStaffId || null)],
    }));
    pingCartFeedback(cartItemId);
    setWeightEntryProduct(null);
  };

  const addServiceItemToCart = (product, { amount, serviceNote }) => {
    const cartItemId = `svc-${product.id}-${Date.now()}`;
    const note = String(serviceNote || '').trim();
    const lineName = note ? `${product.name} — ${note}` : product.name;
    setCurrentOrder((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          ...product,
          name: lineName,
          productType: 'service',
          cartItemId,
          quantity: 1,
          selectedAddons: [],
          price: amount,
          originalPrice: amount,
          cost: 0,
          serviceNote: note,
        },
      ],
    }));
    pingCartFeedback(cartItemId);
    setServiceEntryProduct(null);
  };

  const playstationSettings = resolvePlaystationSettings(businessProfile);
  const timeProducts = products.filter((p) => getProductType(p) === 'time');
  const cartSessionIds = new Set(currentOrder.items.filter((i) => i.sessionId).map((i) => i.sessionId));
  const sessionActor = () => ({ role: userRole || 'admin' });

  const addSessionToCart = (session) => {
    const line = sessionCartItem(session);
    setCurrentOrder((prev) =>
      prev.items.some((i) => i.sessionId === session.id)
        ? prev
        : { ...prev, items: [...prev.items, line] }
    );
    if (line?.cartItemId) pingCartFeedback(line.cartItemId);
  };

  const runPlaystationAction = async (action) => {
    if (playstationBusy) return;
    setPlaystationBusy(true);
    try {
      await action();
    } catch (error) {
      alert(error.message);
    } finally {
      setPlaystationBusy(false);
    }
  };

  const handleStartPlaystation = (station, product) =>
    runPlaystationAction(() =>
      startPlaystationSession(dataUid, {
        station,
        product,
        customerId: currentOrder.customerId || null,
        customerName: currentOrder.customer || '',
        actor: sessionActor(),
      })
    );

  const handleEndPlaystation = (session) =>
    runPlaystationAction(async () => {
      const ended = await endPlaystationSession(dataUid, session.id, {
        electricityCostPerHour: playstationSettings.electricityCostPerHour,
        actor: sessionActor(),
      });
      if (ended) addSessionToCart(ended);
    });

  const cartMovementIds = new Set(currentOrder.assetMovementIds || []);

  const runAssetAction = async (action) => {
    if (assetsBusy) return false;
    setAssetsBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      alert(error.message);
      return false;
    } finally {
      setAssetsBusy(false);
    }
  };

  const hookahSaleProducts = selectHookahExternalCheckoutProducts(
    products.filter((p) => getProductType(p) === 'standard' && String(p.category || '').includes('أرجيل'))
  );

  const handleCheckoutAsset = ({ assetId, person, notes, productId }) =>
    runAssetAction(async () => {
      const saleProduct = hookahSaleProducts.find((p) => p.id === productId);
      if (!saleProduct) throw new Error('اختر صنف الأرجيلة لإضافته للطلب');
      const movementId = await checkoutExternalAsset(dataUid, {
        assetId,
        person,
        customerId: currentOrder.customerId || null,
        customerName: currentOrder.customerId ? currentOrder.customer : '',
        notes,
        saleProduct,
        actor: sessionActor(),
      });
      setCurrentOrder((prev) => ({
        ...prev,
        assetMovementIds: [...(prev.assetMovementIds || []), movementId],
      }));
      addItemToCart(saleProduct, [], externalHookahCartItemId(saleProduct.id));
    });

  const handleReturnAsset = (movement) => {
    if (!window.confirm(`تأكيد إرجاع «${movement.assetName}» من ${movement.person}؟`)) return;
    runAssetAction(() => returnExternalAsset(dataUid, movement.id, { actor: sessionActor() }));
  };

  const handleAddAsset = (name) => runAssetAction(() => createExternalAsset(dataUid, { name }));

  const handleCancelPlaystation = (session) => {
    if (!window.confirm(`إلغاء جلسة «${session.stationName}»؟ لن تُحتسب في الإيراد.`)) return;
    runPlaystationAction(() => cancelPlaystationSession(dataUid, session.id, { actor: sessionActor() }));
  };

  const updateQuantity = (cartItemId, delta) => {
    setCurrentOrder(prev => ({
      ...prev,
      items: prev.items.map(i => 
        i.cartItemId === cartItemId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i
      ).filter(i => i.quantity > 0)
    }));
  };


  const removeCartLine = (lineKey) =>
    setCurrentOrder((prev) => ({
      ...prev,
      items: prev.items.filter((i) => (i.cartItemId || i.id) !== lineKey),
    }));

  const openQuickCustomer = (prefill = '') => {
    if (!canCreateCustomers(userRole)) {
      alert('لا تملك صلاحية إضافة عملاء.');
      return;
    }
    const p = String(prefill).trim();
    const isPhone = /^[\d+\s-]+$/.test(p);
    setQuickCustomerForm({
      name: p && !isPhone ? p : '',
      phone: p && isPhone ? p : '',
      address: '',
      notes: '',
    });
    setShowQuickCustomerModal(true);
  };

  const startPayment = () => {
    if (currentOrder.items.length === 0 || uploadProgress) return;
    setPaymentCustomPrice('');
    setMixedCashAmount('');
    const employeeSale = Boolean(posEmployeeStaffId);
    const hasRegisteredCustomer = Boolean(currentOrder.customerId);
    if (!hasRegisteredCustomer && !employeeSale) {
      setCashGiven('');
      setFinalTotalForPayment(cartTotal);
      setShowCashModal(true);
    } else {
      setShowPaymentModal(true);
    }
  };

  const handleSaveCustomer = async (formData, editingId) => {
    if (customerSaveInFlightRef.current) return null;
    customerSaveInFlightRef.current = true;
    try {
      const name = normalizeCustomerName(formData.name);
      if (!name) {
        alert('أدخل اسم العميل');
        return null;
      }
      const payload = {
        name,
        phone: String(formData.phone || '').trim(),
        address: String(formData.address || '').trim(),
        notes: String(formData.notes || '').trim(),
        updatedAt: serverTimestamp(),
      };
      if (editingId) {
        const dup = findDuplicateCustomer(customers, { ...formData, name }, editingId);
        if (dup) {
          alert(`يوجد عميل آخر بنفس الاسم أو الهاتف: «${dup.name}»`);
          return null;
        }
        const existing = customers.find((c) => c.id === editingId);
        const nextRow = {
          ...payload,
          id: editingId,
          balance: existing?.balance ?? 0,
          transactions: existing?.transactions ?? [],
        };
        await updateDoc(doc(db, 'users', dataUid, 'customers', editingId), nextRow);
        upsertCustomerLocal(dataUid, nextRow);
        setCustomers(getCustomersLocal(dataUid));
        return editingId;
      }
      const dup = findDuplicateCustomer(customers, { ...formData, name });
      if (dup) {
        alert(`العميل «${dup.name}» مسجّل مسبقاً — لم يُنشأ ملف جديد.`);
        return dup.id;
      }
      const openingDebt = Math.max(0, Number(formData.openingDebt) || 0);
      const transactions = [];
      let balance = 0;
      if (openingDebt > 0) {
        const entry = {
          id: `legacy_${Date.now()}`,
          type: 'legacy_debt',
          amount: openingDebt,
          description: (formData.openingDebtNote || '').trim() || 'دين قديم',
          date: new Date().toISOString(),
        };
        transactions.push(entry);
        balance = openingDebt;
      }
      const ref = await addDoc(collection(db, 'users', dataUid, 'customers'), {
        ...payload,
        balance,
        transactions,
        createdAt: serverTimestamp(),
      });
      upsertCustomerLocal(dataUid, { id: ref.id, ...payload, balance, transactions });
      setCustomers(getCustomersLocal(dataUid));
      return ref.id;
    } catch (error) {
      alert(error.message);
      return null;
    } finally {
      customerSaveInFlightRef.current = false;
    }
  };

  const handleAddLegacyDebt = async (customerId, amount, description) => {
    const parsed = Number(amount);
    if (!customerId || !Number.isFinite(parsed) || parsed <= 0) {
      alert('أدخل مبلغاً صحيحاً أكبر من صفر.');
      return;
    }
    const existing = customers.find((c) => c.id === customerId);
    if (!existing) return;
    const note = String(description || '').trim() || 'دين قديم';
    const entry = {
      id: `legacy_${Date.now()}`,
      type: 'legacy_debt',
      amount: parsed,
      description: note,
      date: new Date().toISOString(),
    };
    const transactions = [...(existing.transactions || []), entry].slice(-100);
    try {
      const newBalance = Math.round(((Number(existing.balance) || 0) + parsed) * 100) / 100;
      await updateDoc(doc(db, 'users', dataUid, 'customers', customerId), {
        balance: newBalance,
        transactions,
        updatedAt: serverTimestamp(),
      });
      upsertCustomerLocal(dataUid, { ...existing, balance: newBalance, transactions });
      invalidateCustomerDebtorSummary(dataUid);
    } catch (error) {
      alert(error.message);
    }
  };

  const handleUpdateCustomerTransactions = async (customerId, transactions) => {
    const list = Array.isArray(transactions) ? transactions.slice(-100) : [];
    const balance = computeBalanceFromTransactions(list);
    try {
      await updateDoc(doc(db, 'users', dataUid, 'customers', customerId), {
        transactions: list,
        balance,
        updatedAt: serverTimestamp(),
      });
      const existing = customers.find((c) => c.id === customerId);
      if (existing) {
        upsertCustomerLocal(dataUid, { ...existing, balance, transactions: list });
      }
      invalidateCustomerDebtorSummary(dataUid);
    } catch (error) {
      alert(error.message || 'تعذّر حفظ السجل');
      throw error;
    }
  };

  const handleAddCustomerPayment = async (customerId, amount, description, channel = 'cash') => {
    const parsed = Math.round(Number(amount) * 100) / 100;
    if (!customerId || !Number.isFinite(parsed) || parsed <= 0) {
      alert('أدخل مبلغاً صحيحاً أكبر من صفر.');
      return;
    }
    const existing = customers.find((c) => c.id === customerId);
    if (!existing) return;
    const note = String(description || '').trim() || 'دفعة على الحساب';
    const payChannel = channel === 'card' ? 'card' : 'cash';
    const openShift = cashShifts.find((s) => s.status === 'open');
    if (!openShift) {
      alert('لا توجد وردية كاش مفتوحة — افتح الوردية قبل تسجيل الدفعة.');
      return;
    }
    if (payChannel === 'card') {
      const ok = window.confirm(
        `تأكيد: تمت عملية البطاقة بنجاح على جهاز فيزا؟\nسُداد دين بقيمة ${fmtMoney(parsed)} — لن يُضاف للنقد في الصندوق.`
      );
      if (!ok) return;
    }
    try {
      await recordCustomerDebtPayment(dataUid, {
        customerId,
        amount: parsed,
        channel: payChannel,
        description: note,
        actor: sessionActor(),
        shiftId: openShift.id,
      });
      await fetchCustomerAuthoritative(dataUid, customerId);
      invalidateCustomerDebtorSummary(dataUid);
      invalidateAfterOrderMutation(dataUid);
    } catch (error) {
      alert(friendlyError(error, 'تعذّر تسجيل دفعة العميل.'));
    }
  };

  const handleDeleteCustomer = async (customerId) => {
    try {
      await deleteDoc(doc(db, 'users', dataUid, 'customers', customerId));
      removeCustomerLocal(dataUid, customerId);
      invalidateCustomerDebtorSummary(dataUid);
      setCustomers(getCustomersLocal(dataUid));
    } catch (error) {
      alert(error.message);
    }
  };

  const handleMigrateDemoToFirebase = async () => {
    if (!user || isDemoMode) return;
    if (!hasLocalDemoData()) {
      alert('لا توجد بيانات تجربة محلية لنقلها.');
      return;
    }
    if (
      !window.confirm(
        'نقل بيانات التجربة المحلية (منتجات، طلبات، عملاء…) إلى حسابك على Firebase؟\nقد تُدمج مع البيانات الموجودة.'
      )
    ) {
      return;
    }
    setUploadProgress(true);
    try {
      const { count } = await migrateLocalDemoToFirebase(user.uid, { db, doc, setDoc, writeBatch });
      alert(`تم النقل بنجاح — ${count} سجل.`);
    } catch (error) {
      alert(error.message || 'فشل النقل. تأكد من قواعد Firestore ومن تسجيل الدخول.');
    } finally {
      setUploadProgress(false);
    }
  };

  const handleResetSalesAndCustomerLedgers = async () => {
    if (
      !window.confirm(
        'حذف سجل المبيعات:\n• حذف كل الطلبات والفواتير المعلقة من السجل\n• الإبقاء على ديون العملاء وأرصدتهم وسجل الدفعات كما هي\n• الإبقاء على المنتجات والمخزون\n\nلا يمكن التراجع. هل تتابع؟'
      )
    ) {
      return;
    }
    setUploadProgress(true);
    try {
      const result = await resetSalesAndCustomerLedgers(dataUid, {
        db,
        collection,
        doc,
        getDocs,
        writeBatch,
        setDoc,
        serverTimestamp,
      });
      setCurrentOrder({ items: [], customerId: '', customer: '' });
      setEditingOrderId(null);
      setActiveOpenBillId(null);
      alert(
        `تم حذف سجل المبيعات.\nطلبات محذوفة: ${result.ordersDeleted}\nفواتير معلقة محذوفة: ${result.openBillsDeleted}\nملفات عملاء بأرصدة محفوظة: ${result.customersPreserved ?? '—'}`
      );
    } catch (error) {
      alert(error.message || 'تعذّر التصفير');
    } finally {
      setUploadProgress(false);
    }
  };

  const handleAfterSystemReset = () => {
    setCurrentOrder({ items: [], customerId: '', customer: '' });
    setEditingOrderId(null);
    setActiveOpenBillId(null);
    setDiscount(0);
    setDiscountType('amount');
  };

  const loadMoreCustomersDirectory = async () => {
    if (!dataUid || !customersHasMore || customersLoadMoreBusy) return;
    setCustomersLoadMoreBusy(true);
    try {
      const r = await loadCustomersPage(dataUid, { pageSize: 25 });
      if (r.error) {
        setCustomersDirectoryError(r.error.message || String(r.error));
      }
      setCustomers((prev) => mergeCustomerDirectoryRows(prev, r.items));
      setCustomersHasMore(r.hasMore);
    } catch (e) {
      setCustomersDirectoryError(e.message || 'فشل تحميل المزيد');
    } finally {
      setCustomersLoadMoreBusy(false);
    }
  };

  const handleRemoteCustomerSearch = async (term) => {
    if (!dataUid) return [];
    const rows = await searchCustomers(dataUid, term, { debtorSnapshot: customerDebtors });
    setCustomers((prev) => mergeCustomerDirectoryRows(prev, rows));
    return rows;
  };

  const handleOpenCustomerDetail = async (customerId) => {
    if (!dataUid || !customerId) return;
    try {
      const row = await fetchCustomerAuthoritative(dataUid, customerId);
      if (row) {
        setCustomers((prev) => mergeCustomerDirectoryRows(prev, [row]));
      }
    } catch (e) {
      console.error('Customer authoritative fetch:', e);
    }
  };

  const loadMoreSuppliersDirectory = async () => {
    if (!dataUid || !suppliersHasMore) return;
    const r = await loadSuppliersPage(dataUid, { pageSize: 25 });
    setSuppliers(r.items);
    setSuppliersHasMore(r.hasMore);
  };

  const exportCustomersLedgerPdf = async () => {
    if (customersLedgerPdfLoading) return;
    setCustomersLedgerPdfLoading(true);
    try {
      const full = await loadAllCustomersWithPositiveBalance(dataUid, { force: true });
      if (full.error) {
        throw full.error;
      }
      if (!full.complete) {
        throw new Error('تعذّر تحميل كل المدينين — أعد المحاولة أو راجع اتصال الإنترنت والفهارس.');
      }
      const debtors = full.customers || [];
      setCustomerDebtors(debtors);
      await downloadCustomersLedgerPdf({
        customers: debtors,
        business: businessProfile,
        fmtMoney,
        debtorCount: full.count,
        totalDebt: full.total,
      });
    } catch (e) {
      alert(e.message || 'تعذّر إنشاء ملف PDF');
    } finally {
      setCustomersLedgerPdfLoading(false);
    }
  };

  const exportCustomerFile = (customer, customerOrders) => {
    const file = {
      title: `ملف العميل — ${customer.name}`,
      exportedAt: new Date().toISOString(),
      customer: {
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
        notes: customer.notes,
        balance: customer.balance || 0,
      },
      transactions: customer.transactions || [],
      orders: customerOrders.map((o) => ({
        orderNumber: o.orderNumber,
        total: o.total,
        cashPaid: o.cashPaid,
        debtAmount: o.debtAmount,
        paymentType: o.paymentType,
        status: o.status,
        items: o.items,
      })),
    };
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${customer.name.replace(/\s+/g, '-')}-ملف-عميل.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectOrderCustomer = (customerId) => {
    if (!customerId) {
      if (activeOpenBillId) setActiveOpenBillId(null);
      setCurrentOrder((prev) => ({ ...prev, customerId: '', customer: '' }));
      return;
    }
    const c = customers.find((x) => x.id === customerId);
    const existingBill = openBills.find(
      (b) => b.status === 'open' && b.customerId === customerId
    );

    // نفس العميل له فاتورة معلقة: افتحها في الطلب الحالي (أو اربطها إن كانت السلة لنفس الفاتورة)
    if (existingBill) {
      if (activeOpenBillId === existingBill.id) {
        setCurrentOrder((prev) => ({
          ...prev,
          customerId,
          customer: c?.name || existingBill.customerName || prev.customer,
        }));
        return;
      }
      if (currentOrder.items.length === 0) {
        applyOpenBillToCart(existingBill);
        return;
      }
      // سلة فيها أصناف جديدة → تُدمج لاحقاً عند التعليق في نفس فاتورة العميل
      setActiveOpenBillId(null);
      setCurrentOrder((prev) => ({
        ...prev,
        customerId,
        customer: c?.name || prev.customer,
      }));
      return;
    }

    if (activeOpenBillId) setActiveOpenBillId(null);
    setCurrentOrder((prev) => ({
      ...prev,
      customerId,
      customer: c?.name || prev.customer,
    }));
  };

  const completeOrder = async (status, paymentOrMethod = {}, customPriceLegacy = '') => {
    if (currentOrder.items.length === 0) return;
    if (!user) {
      alert('يجب تسجيل الدخول لحفظ الطلب');
      return;
    }
    if (uploadProgress || completeOrderLockRef.current) return;

    if (activeOpenBillId) {
      const openBill = openBills.find((b) => b.id === activeOpenBillId);
      if (openBill && openBill.status !== 'open') {
        alert('هذه الفاتورة المعلقة لم تعد مفتوحة — لا يمكن الدفع مرة ثانية');
        return;
      }
    }

    const payment =
      typeof paymentOrMethod === 'object' && paymentOrMethod !== null
        ? paymentOrMethod
        : { method: paymentOrMethod, customPrice: customPriceLegacy };

    setUploadProgress(true);
    completeOrderLockRef.current = true;

    let createdOrderId = editingOrderId || null;
    let createdOrderNumber = null;
    const billIdToClose = activeOpenBillId;

    try {
      const cartProductIds = currentOrder.items.map((i) => i.id).filter(Boolean);
      if (cartProductIds.length) {
        await refreshProductsForSale(dataUid, cartProductIds);
      }

      let finalDiscount = discount;
      let currentDiscountType = discountType;

      const subtotal = currentOrder.items.reduce((sum, i) => sum + (i.price * i.quantity), 0);
      let discountAmount = 0;

      if (currentDiscountType === 'percentage') {
        discountAmount = (subtotal * finalDiscount) / 100;
      } else {
        discountAmount = Math.min(subtotal, Math.max(0, parseFloat(finalDiscount) || 0));
        finalDiscount = discountAmount;
      }

      const taxableAmount = subtotal - discountAmount;
      let total = taxableAmount;

      const methodEarly = payment.method || '';
      if (payment.paymentType === 'compliment' || methodEarly === 'Compliment') {
        finalDiscount = total;
        currentDiscountType = 'amount';
        discountAmount = total;
        total = 0;
      } else if (payment.customPrice !== undefined && payment.customPrice !== '' && parseFloat(payment.customPrice) >= 0) {
        const finalCustomPrice = parseFloat(payment.customPrice);
        const originalTotal = total;
        const adjustment = originalTotal - finalCustomPrice;
        discountAmount += adjustment;
        finalDiscount = discountAmount;
        currentDiscountType = 'amount';
        total = finalCustomPrice;
      }

      if (appSettings.rounding) {
        total = Math.round(total);
      }

      const paymentType = payment.paymentType || (status === 'unpaid' ? 'pending' : 'cash');
      let paymentMethod = payment.method || '';
      let finalStatus = status;
      let cashPaid = 0;
      let cardPaid = 0;
      let debtAmount = 0;
      let employeeDebtAmount = 0;
      const customerId = normalizeDocId(payment.customerId || currentOrder.customerId || '');
      const employeeStaffId = normalizeDocId(posEmployeeStaffId);

      if (paymentType === 'compliment' || methodEarly === 'Compliment') {
        finalStatus = 'paid';
        paymentMethod = 'Compliment';
        cashPaid = 0;
        debtAmount = 0;
      } else if (status === 'unpaid' && paymentType === 'pending') {
        if (!customerId) throw new Error('الحفظ المؤجل للعملاء المسجلين فقط — اختر عميلاً من القائمة');
        finalStatus = 'unpaid';
      } else if (paymentType === 'cash') {
        cashPaid = total;
        cardPaid = 0;
        debtAmount = 0;
        finalStatus = 'paid';
        paymentMethod = 'Cash';
      } else if (paymentType === 'card') {
        cashPaid = 0;
        cardPaid = total;
        debtAmount = 0;
        finalStatus = 'paid';
        paymentMethod = 'Card';
      } else if (paymentType === 'debt') {
        if (employeeStaffId && !customerId) {
          cashPaid = 0;
          debtAmount = total;
          employeeDebtAmount = total;
          finalStatus = 'unpaid';
          paymentMethod = 'EmployeeDebt';
        } else if (!customerId) {
          throw new Error('اختر عميلاً أو فعّل بيع موظف لتسجيل الدين على حسابه');
        } else {
          cashPaid = 0;
          debtAmount = total;
          finalStatus = 'unpaid';
          paymentMethod = 'Debt';
        }
      } else if (paymentType === 'mixed') {
        if (!customerId) throw new Error('اختر عميلاً للدفع الجزئي (كاش + دين)');
        cashPaid = Math.min(total, Math.max(0, parseFloat(payment.cashPaid) || 0));
        debtAmount = Math.max(0, total - cashPaid);
        if (debtAmount <= 0) {
          cashPaid = total;
          debtAmount = 0;
          finalStatus = 'paid';
          paymentMethod = 'Cash';
        } else if (cashPaid <= 0) {
          finalStatus = 'unpaid';
          paymentMethod = 'Debt';
        } else {
          finalStatus = 'partial';
          paymentMethod = 'Mixed';
        }
      }

      if (customerId && debtAmount > 0) {
        await fetchCustomerAuthoritative(dataUid, customerId);
      }

      if (editingOrderId) {
        const priorOrder = orders.find((o) => o.id === editingOrderId);
        if (priorOrder) {
          const priorKey = [
            priorOrder.paymentType || '',
            priorOrder.paymentMethod || '',
            Number(priorOrder.cashPaid) || 0,
            Number(priorOrder.cardPaid) || 0,
            Number(priorOrder.debtAmount) || 0,
          ].join('|');
          const nextKey = [
            paymentType,
            paymentMethod,
            cashPaid,
            cardPaid,
            debtAmount,
          ].join('|');
          if (priorKey !== nextKey) {
            throw new Error(
              'تغيير طريقة الدفع بعد إتمام الطلب غير مدعوم — لتجنب أخطاء محاسبية ألغِ الطلب أو أنشئ طلباً جديداً.'
            );
          }
        }
      }

      let usedTrustedOrderPath = false;
      if (isTrustedOrdersEnabled()) {
        let priorOrderForAudit = null;
        if (editingOrderId) {
          priorOrderForAudit = orders.find((o) => o.id === editingOrderId) || null;
          if (!priorOrderForAudit) {
            throw new Error('تعذّر تعديل الطلب — حمّل سجل الطلبات ثم أعد المحاولة (مطلوب للتدقيق)');
          }
        }
        const trustedPayload = buildTrustedCompleteOrderPayload({
          currentOrder,
          discount: finalDiscount,
          discountType: currentDiscountType,
          employeeSaleStaffId: posEmployeeStaffId || null,
          payment: {
            ...payment,
            paymentType,
            customerId,
            customPrice: payment.customPrice,
            cashPaid: payment.cashPaid,
          },
          status: finalStatus === 'unpaid' ? 'unpaid' : 'paid',
          editingOrderId,
        });
        try {
          const trustedResult = await callCompleteOrder(trustedPayload);
          usedTrustedOrderPath = true;
          createdOrderId = trustedResult.orderId;
          createdOrderNumber = trustedResult.orderNumber;
          if (editingOrderId && priorOrderForAudit && !trustedResult.auditRecorded) {
            const afterSnap = await getDoc(doc(db, 'users', dataUid, 'orders', editingOrderId));
            if (!afterSnap.exists()) throw new Error('تعذّر توثيق التعديل — الطلب غير موجود بعد الحفظ');
            const afterData = { id: afterSnap.id, ...afterSnap.data() };
            await addDoc(collection(db, 'users', dataUid, 'orderEdits'), {
              orderId: editingOrderId,
              orderNumber: createdOrderNumber,
              orderDate: priorOrderForAudit.timestamp || null,
              editedAt: serverTimestamp(),
              editedAtMs: Date.now(),
              editedBy: sessionActor(),
              changes: diffOrders(priorOrderForAudit, afterData),
              source: trustedResult.auditRecorded ? 'trusted_engine' : 'trusted_client_fallback',
            });
          }
        } catch (callErr) {
          const code = String(callErr?.code || '');
          if (code === 'functions/permission-denied' || code === 'functions/unauthenticated') {
            throw callErr;
          }
          // أي فشل آخر (CORS، internal، path…) → مسار Firestore العادي في المتصفح
          console.warn('completeOrder callable failed, using client transaction', callErr);
        }
      }
      if (!usedTrustedOrderPath) {
      const cost = currentOrder.items.reduce((sum, i) => sum + ((i.cost || 0) * i.quantity), 0);

      let requiredCashShiftId = null;
      if (!editingOrderId && (cashPaid > 0 || cardPaid > 0)) {
        requiredCashShiftId = normalizeDocId(cashShifts.find((s) => s.status === 'open')?.id);
        if (!requiredCashShiftId) {
          throw new Error(
            cardPaid > 0
              ? 'لا توجد وردية كاش مفتوحة لتسجيل البيع — افتح الوردية من شاشة الكاش أولاً'
              : 'لا توجد وردية كاش مفتوحة لتسجيل النقد — افتح الوردية من شاشة الكاش أولاً'
          );
        }
      }

      await runTransaction(db, async (transaction) => {
        const ownerUid = assertDocId(dataUid, 'يجب تسجيل الدخول لحفظ الطلب');
        if (!db) throw new Error('قاعدة البيانات غير جاهزة — حدّث الصفحة وأعد المحاولة');
        // 1. READS
        let orderNumber;
        let newOrderRef;
        let existingOrderData = null;
        let currentCount = 0;

        if (editingOrderId) {
            newOrderRef = assertFirestoreDocRef(
              doc(db, 'users', ownerUid, 'orders', editingOrderId),
              'مرجع تعديل الطلب غير صالح'
            );
            const existingDoc = await transaction.get(newOrderRef);
            if (!existingDoc.exists()) throw new Error('الطلب غير موجود');
            existingOrderData = existingDoc.data();
            orderNumber = existingOrderData.orderNumber;
        } else {
            const counterRef = assertFirestoreDocRef(
              doc(db, 'users', ownerUid, 'counters', 'orders'),
              'عداد الطلبات غير متاح'
            );
            const counterDoc = await transaction.get(counterRef);
            if (counterDoc.exists()) {
              currentCount = counterDoc.data().count || 0;
            }
            newOrderRef = assertFirestoreDocRef(
              doc(collection(db, 'users', ownerUid, 'orders')),
              'تعذّر إنشاء مرجع الطلب — حدّث الصفحة وأعد المحاولة'
            );
        }
        
        // Collect all product IDs to read (both new and old items)
        for (const item of currentOrder.items) {
          if (!normalizeDocId(item.id)) {
            throw new Error(`الصنف «${item.name || '—'}» غير صالح — أزل البند وأضفه من القائمة مرة أخرى`);
          }
        }

        const productIds = new Set();
        currentOrder.items.forEach((i) => {
          const pid = normalizeDocId(i.id);
          if (pid) productIds.add(pid);
        });
        if (existingOrderData && existingOrderData.status !== 'cancelled') {
            existingOrderData.items.forEach((i) => {
              const pid = normalizeDocId(i.id);
              if (pid) productIds.add(pid);
            });
        }

        const productsById = new Map(products.map((p) => [p.id, p]));

        const productDocs = {};
        for (const pid of productIds) {
          const pRef = assertFirestoreDocRef(
            doc(db, 'users', ownerUid, 'products', pid),
            `معرّف الصنف «${pid}» غير صالح — أزل البند وأضفه من القائمة`
          );
          const cached = productsById.get(pid);
          if (cached && (getProductType(cached) === 'time' || getProductType(cached) === 'service')) {
            productDocs[pid] = { ref: pRef, data: { ...cached } };
            continue;
          }
          const pDoc = await transaction.get(pRef);
          if (pDoc.exists()) {
            productDocs[pid] = { ref: pRef, data: pDoc.data() };
          }
        }

        const ingredientIds = new Set();
        currentOrder.items.forEach((item) => {
          const pid = normalizeDocId(item.id);
          const pData = productDocs[pid]?.data || productsById.get(pid);
          if (pData?.ingredients) {
            pData.ingredients.forEach((ing) => {
              const ingKey = normalizeDocId(ing.ingredientId);
              if (ingKey) ingredientIds.add(ingKey);
            });
          }
        });

        // Read Ingredients
        const ingredientDocs = {};
        for (const ingId of ingredientIds) {
            const safeIngId = normalizeDocId(ingId);
            if (!safeIngId) continue;
            const ingRef = assertFirestoreDocRef(
              doc(db, 'users', ownerUid, 'ingredients', safeIngId),
              'معرّف مكوّن غير صالح'
            );
            const ingDoc = await transaction.get(ingRef);
            if (ingDoc.exists()) {
                ingredientDocs[safeIngId] = { ref: ingRef, data: ingDoc.data() };
            }
        }

        const newSessionIds = new Set(
          currentOrder.items.map((i) => normalizeDocId(i.sessionId)).filter(Boolean)
        );
        const oldSessionIds = new Set(
          (existingOrderData?.items || [])
            .map((i) => normalizeDocId(i.sessionId))
            .filter(Boolean)
        );
        for (const sessionId of newSessionIds) {
          const safeSessionId = normalizeDocId(sessionId);
          if (!safeSessionId) continue;
          const sSnap = await transaction.get(
            assertFirestoreDocRef(
              playstationSessionRef(ownerUid, safeSessionId),
              'جلسة البلايستيشن غير صالحة'
            )
          );
          if (!sSnap.exists()) throw new Error('جلسة البلايستيشن غير موجودة');
          const s = sSnap.data();
          if (s.status !== 'ended') throw new Error('أنهِ جلسة البلايستيشن قبل حفظ الطلب');
          if (s.billed && s.orderId !== newOrderRef.id) {
            throw new Error(`جلسة «${s.stationName}» مضافة لطلب آخر (#${s.orderNumber || '—'})`);
          }
        }

        const balanceDeltas = debtDeltasByCustomer(existingOrderData, {
          customerId: customerId || null,
          debtAmount,
          status: finalStatus,
        });
        const affectedCustomerIds = new Set();
        const trackCustomerId = (raw) => {
          const id = normalizeDocId(raw);
          if (id) affectedCustomerIds.add(id);
        };
        Object.keys(balanceDeltas).forEach(trackCustomerId);
        trackCustomerId(existingOrderData?.customerId);
        if (customerId && debtAmount > 0 && !employeeDebtAmount) trackCustomerId(customerId);
        const customerDocs = {};
        for (const cid of affectedCustomerIds) {
          const cRef = assertFirestoreDocRef(
            doc(db, 'users', ownerUid, 'customers', cid),
            'معرّف عميل غير صالح'
          );
          const cSnap = await transaction.get(cRef);
          if (cSnap.exists()) customerDocs[cid] = { ref: cRef, data: cSnap.data() };
          else if (cid === customerId && debtAmount > 0) throw new Error('العميل غير موجود');
        }

        let cashShiftCtx = null;
        if (requiredCashShiftId) {
          cashShiftCtx = await readOpenCashShiftInTransaction(transaction, ownerUid, requiredCashShiftId, {
            allowQueryFallback: false,
          });
          if (!cashShiftCtx) {
            throw new Error('وردية الكاش لم تعد مفتوحة — حدّث الصفحة من شاشة الكاش ثم أعد الدفع');
          }
        }

        let orderCogsTotal = 0;
        const itemFifoConsumption = new Map();
        const inventoryLayerUpdates = [];
        /** Client checkout never uses inventoryLayers queries (avoids Firestore tx path errors). */
        const useClientInventoryLayers = false;

        if (existingOrderData && existingOrderData.status !== 'cancelled') {
          for (const item of existingOrderData.items) {
            const pid = normalizeDocId(item.id);
            const p = productDocs[pid];
            if (!p) continue;
            const units = stockUnitsForCatalogLine(item, p.data);
            if (!(units > 0)) continue;
            p.data.stock = (p.data.stock || 0) + units;
            const pType = getProductType(p.data);
            if (pType !== 'time' && pType !== 'service' && useClientInventoryLayers) {
              const restorePlan = await planInventoryLayersLifoRestore(transaction, ownerUid, pid, units);
              inventoryLayerUpdates.push(...restorePlan.updates);
            }
          }
        }

        for (const item of currentOrder.items) {
          const pid = normalizeDocId(item.id);
          const p = productDocs[pid];
          if (!p) continue;
          const pType = getProductType(p.data);
          if (pType === 'time' || pType === 'service') continue;
          const units = stockUnitsForCatalogLine(item, p.data);
          if (!(units > 0)) continue;
          let fifoPlan;
          if (useClientInventoryLayers) {
            fifoPlan = await planInventoryLayersFifo(transaction, ownerUid, pid, units);
            inventoryLayerUpdates.push(...fifoPlan.updates);
          } else {
            fifoPlan = {
              cogs: legacyProductCogs(p.data, units),
              layers: [],
              shortfall: 0,
              updates: [],
            };
          }
          itemFifoConsumption.set(item.cartItemId || item.id, fifoPlan.layers || []);
          let lineCogs = fifoPlan.cogs || 0;
          if (fifoPlan.shortfall > 0) {
            lineCogs += legacyProductCogs(p.data, fifoPlan.shortfall);
          }
          orderCogsTotal += lineCogs;
        }
        orderCogsTotal = roundMoney(orderCogsTotal);

        // 2. LOGIC & WRITES

        // Deduct stock for new items
        for (const item of currentOrder.items) {
          const pid = normalizeDocId(item.id);
          if (!productDocs[pid]) {
             throw new Error(`الصنف "${item.name}" غير موجود`);
          }
          const units = stockUnitsForCatalogLine(item, productDocs[pid]?.data);
          if (units <= 0) continue;
          const p = productDocs[pid];
          if (p.data.stock < units) {
             const unitLabel = getProductType(p.data) === 'weight' ? ' غ' : '';
             throw new Error(`مخزون "${item.name}" غير كافٍ. المتاح: ${p.data.stock}${unitLabel}`);
          }
          p.data.stock -= units;
        }

        // Deduct Ingredients (Recipe)
        for (const item of currentOrder.items) {
          const pid = normalizeDocId(item.id);
          const pData = productDocs[pid]?.data;
          if (pData && pData.ingredients) {
            for (const ing of pData.ingredients) {
              const ingKey = normalizeDocId(ing.ingredientId);
              if (ingKey && ingredientDocs[ingKey]) {
                const ingData = ingredientDocs[ingKey];
                const usage = (Number(ing.usageQty) || 0) * item.quantity;
                const nextStock = (ingData.data.stock || 0) - usage;
                if (nextStock < -0.0001) {
                  throw new Error(`مخزون المكوّن «${ingData.data.name || ing.ingredientId}» غير كافٍ`);
                }
                ingData.data.stock = nextStock;
              }
            }
          }
        }

        // Apply product updates (time-based products have no stock)
        if (inventoryLayerUpdates.length > 0) {
          applyInventoryLayerUpdates(transaction, inventoryLayerUpdates);
        }
        for (const pid of productIds) {
            if (productDocs[pid] && getProductType(productDocs[pid].data) !== 'time' && getProductType(productDocs[pid].data) !== 'service') {
                transaction.update(assertFirestoreDocRef(productDocs[pid].ref, 'مرجع صنف غير صالح'), {
                  stock: productDocs[pid].data.stock,
                });
            }
        }

        // Apply ingredient updates
        for (const ingId of ingredientIds) {
            const ingKey = normalizeDocId(ingId);
            if (ingKey && ingredientDocs[ingKey]) {
                transaction.update(assertFirestoreDocRef(ingredientDocs[ingKey].ref, 'مرجع مكوّن غير صالح'), {
                  stock: ingredientDocs[ingKey].data.stock,
                });
            }
        }

        // Handle Counter if new
        if (!editingOrderId) {
            const newCount = currentCount + 1;
            orderNumber = String(newCount).padStart(4, '0');
            const counterRef = assertFirestoreDocRef(
              doc(db, 'users', ownerUid, 'counters', 'orders'),
              'عداد الطلبات غير متاح'
            );
            transaction.set(counterRef, { count: newCount }, { merge: true });
        }

        const editedAtMs = Date.now();
        const orderPayload = {
          orderNumber,
          customer: currentOrder.customer || 'ضيف',
          customerId: customerId || null,
          employeeSaleStaffId: employeeStaffId || null,
          employeeDebtAmount: employeeDebtAmount || (employeeStaffId && debtAmount > 0 && !customerId ? debtAmount : 0),
          notes: currentOrder.notes || '',
          assetMovementIds: currentOrder.assetMovementIds || [],
          items: currentOrder.items.map((i) => {
            const type = getProductType(i);
            const line = {
              id: normalizeDocId(i.id),
              name: i.name,
              price: i.price,
              cost: i.cost || 0,
              quantity: i.quantity,
              selectedAddons: i.selectedAddons || [],
            };
            if (type === 'weight') {
              Object.assign(line, { productType: 'weight', lineId: i.cartItemId, weightGrams: i.weightGrams, unitPrice: i.unitPrice || 0 });
            } else if (type === 'time') {
              Object.assign(line, {
                productType: 'time',
                lineId: i.cartItemId,
                sessionId: i.sessionId || null,
                durationMinutes: i.durationMinutes || 0,
                billableMinutes: i.billableMinutes || 0,
              });
            } else             if (type === 'service') {
              Object.assign(line, {
                productType: 'service',
                lineId: i.cartItemId,
                serviceNote: i.serviceNote || '',
              });
            }
            const cons = itemFifoConsumption.get(i.cartItemId || i.id);
            if (cons?.length) line.inventoryConsumption = cons;
            return line;
          }),
          status: finalStatus,
          paymentMethod,
          paymentType,
          cashPaid,
          cardPaid,
          debtAmount,
          subtotal,
          discount: finalDiscount,
          discountAmount,
          discountType: currentDiscountType,
          tax: 0,
          serviceCharge: 0,
          taxAmount: 0,
          serviceChargeAmount: 0,
          total,
          cost: orderCogsTotal > 0 ? orderCogsTotal : cost,
          cogsTotal: orderCogsTotal,
          profit: total - (orderCogsTotal > 0 ? orderCogsTotal : cost),
          userId: ownerUid,
          ...(existingOrderData
            ? {
                timestamp: existingOrderData.timestamp || serverTimestamp(),
                updatedAt: serverTimestamp(),
                lastEditedAt: serverTimestamp(),
                lastEditedAtMs: editedAtMs,
                lastEditedBy: sessionActor(),
                editCount: (Number(existingOrderData.editCount) || 0) + 1,
              }
            : { timestamp: serverTimestamp(), createdAt: serverTimestamp() }),
        };
        transaction.set(assertFirestoreDocRef(newOrderRef, 'مرجع الطلب غير صالح'), orderPayload, { merge: true });

        if (existingOrderData) {
          const editRef = assertFirestoreDocRef(
            doc(collection(db, 'users', ownerUid, 'orderEdits')),
            'تعذّر توثيق تعديل الطلب'
          );
          transaction.set(editRef, {
            orderId: newOrderRef.id,
            orderNumber,
            orderDate: existingOrderData.timestamp || null,
            editedAt: serverTimestamp(),
            editedAtMs,
            editedBy: sessionActor(),
            changes: diffOrders(existingOrderData, orderPayload),
          });
        }

        for (const sessionId of newSessionIds) {
          const safeSessionId = normalizeDocId(sessionId);
          if (!safeSessionId) continue;
          transaction.update(
            assertFirestoreDocRef(playstationSessionRef(ownerUid, safeSessionId), 'جلسة البلايستيشن غير صالحة'),
            {
            billed: true,
            orderId: newOrderRef.id,
            orderNumber,
          });
        }
        for (const sessionId of oldSessionIds) {
          const safeSessionId = normalizeDocId(sessionId);
          if (!safeSessionId || newSessionIds.has(sessionId)) continue;
          transaction.update(
            assertFirestoreDocRef(playstationSessionRef(ownerUid, safeSessionId), 'جلسة البلايستيشن غير صالحة'),
            { billed: false, orderId: null, orderNumber: null }
          );
        }

        for (const movementId of currentOrder.assetMovementIds || []) {
          const safeMovementId = normalizeDocId(movementId);
          if (!safeMovementId) continue;
          transaction.update(
            assertFirestoreDocRef(
              assetMovementRef(ownerUid, safeMovementId),
              'حركة أصل خارجي غير صالحة'
            ),
            { orderId: newOrderRef.id, orderNumber }
          );
        }

        if (!editingOrderId && cashPaid > 0 && cashShiftCtx) {
          await recordCashSaleInTransaction(transaction, ownerUid, {
            amount: cashPaid,
            orderId: newOrderRef.id,
            orderNumber,
            actor: sessionActor(),
            shiftId: cashShiftCtx.shiftId,
            shiftSnap: cashShiftCtx.shiftSnap,
          });
        }
        if (!editingOrderId && cardPaid > 0 && cashShiftCtx) {
          await recordCardSaleInTransaction(transaction, ownerUid, {
            amount: cardPaid,
            shiftId: cashShiftCtx.shiftId,
            shiftSnap: cashShiftCtx.shiftSnap,
          });
        }

        const empDebtToRecord = employeeDebtAmount > 0 ? employeeDebtAmount : 0;
        if (empDebtToRecord > 0 && employeeStaffId) {
          const staffRow = staffMembers.find((s) => s.id === employeeStaffId);
          const itemsSummary = currentOrder.items
            .map((i) => `${i.name}×${i.quantity}`)
            .slice(0, 8)
            .join('، ');
          await recordEmployeePosDebtInTransaction(transaction, ownerUid, {
            staffMemberId: employeeStaffId,
            staffName: staffRow?.name || '',
            orderId: newOrderRef.id,
            orderNumber,
            amount: empDebtToRecord,
            itemsSummary,
            actor: sessionActor(),
          });
        }

        for (const cid of affectedCustomerIds) {
          const customerDoc = customerDocs[cid];
          if (!customerDoc) continue;
          const keepsDebt = cid === customerId && debtAmount > 0 && !employeeDebtAmount;
          const hadEntry = existingOrderData?.customerId === cid;
          const delta = balanceDeltas[cid] || 0;
          if (!delta && !keepsDebt && !hadEntry) continue;
          const entry = keepsDebt
            ? { id: `tx_${editedAtMs}`, type: 'order_debt', orderNumber, amount: debtAmount, cashPaid, total }
            : null;
          transaction.update(assertFirestoreDocRef(customerDoc.ref, 'مرجع عميل غير صالح'), {
            balance: Math.round(((Number(customerDoc.data.balance) || 0) + delta) * 100) / 100,
            transactions: replaceOrderDebtEntry(customerDoc.data.transactions, orderNumber, entry),
            updatedAt: serverTimestamp(),
          });
        }

        createdOrderId = newOrderRef.id;
        createdOrderNumber = orderNumber;
      });
      }

      const wasEditing = Boolean(editingOrderId);

      setCurrentOrder({ items: [], customer: '', customerId: '', notes: '', assetMovementIds: [] });
      setDiscount(0);
      setDiscountType('amount');
      setEditingOrderId(null);
      setActiveOpenBillId(null);
      setPaymentCustomPrice('');
      setMixedCashAmount('');
      setShowPaymentModal(false);
      setShowMixedPaymentModal(false);
      setShowCashModal(false);
      setShowCardModal(false);
      if (!wasEditing) {
        setSuspendFeedback(`✓ تم الدفع${createdOrderNumber ? ` · #${createdOrderNumber}` : ''}`);
      }

      if (billIdToClose) {
        try {
          await gatewayCloseOpenBill(
            dataUid,
            billIdToClose,
            {
              orderId: createdOrderId,
              orderNumber: createdOrderNumber,
              actor: sessionActor(),
            },
            businessProfile
          );
        } catch (closeError) {
          alert(`تم حفظ الطلب لكن تعذّر إغلاق الفاتورة المعلقة: ${closeError.message}`);
        }
      }

      if (wasEditing) {
        setCurrentView('orders');
        alert('تم تحديث الطلب بنجاح');
        if (dataUid && createdOrderId) {
          recordBusinessDayAdjustment(dataUid, {
            businessDayId: getCashDayKey(new Date()),
            orderId: createdOrderId,
            reason: 'تعديل طلب بعد إغلاق يوم العمل',
            deltaSummary: { orderNumber: createdOrderNumber },
          }).catch((e) => console.warn('businessDayAdjustment:', e));
        }
      }
    } catch (error) {
      alert(friendlyError(error, 'تعذّر إتمام الدفع. لم يُحفظ الطلب ولم يُخصم شيء من المخزون. حاول مرة أخرى.'));
    } finally {
      completeOrderLockRef.current = false;
      setUploadProgress(false);
      if (dataUid) invalidateAfterOrderMutation(dataUid);
    }
  };

  const handleEditOrder = (order) => {
    if (!canEditOrders(userRole)) {
      alert('لا تملك صلاحية تعديل الطلبات.');
      return;
    }
    setCurrentOrder({
      items: order.items.map(item => ({
        ...item,
        cartItemId: item.lineId || (item.selectedAddons && item.selectedAddons.length > 0
          ? `${item.id}-${JSON.stringify(item.selectedAddons.map(a => a.name).sort())}`
          : item.id)
      })),
      customer: order.customer,
      customerId: order.customerId || '',
      notes: order.notes,
      assetMovementIds: order.assetMovementIds || [],
    });
    setDiscount(
      order.discountType === 'percentage'
        ? Number(order.discountAmount) || 0
        : Number(order.discount) || 0
    );
    setDiscountType('amount');
    setEditingOrderId(order.id);
    setActiveOpenBillId(null);
    setCurrentView('pos');
  };

  const confirmDailyCashOpenBusy = async (countedAmount, operatorName, onDutyStaffIds, gate) => {
    if (cashBusy || !gate?.show) return;
    if (!String(operatorName || '').trim()) {
      alert('أدخل اسم المشغّل');
      return;
    }
    const duty = Array.isArray(onDutyStaffIds) ? onDutyStaffIds.filter(Boolean) : [];
    if (duty.length === 0) {
      alert('اختر موظفاً واحداً على الأقل مداوماً');
      return;
    }
    setCashBusy(true);
    try {
      const period = gate.shiftPeriod === 2 ? 2 : 1;
      const expectedOpeningBalance = gate.firstTime
        ? Math.max(0, Number(countedAmount) || 0)
        : Math.max(0, Number(gate.expected) || 0);
      const note = gate.firstTime
        ? 'افتتاح أول — الشفت الأول'
        : period === 2
          ? 'بدء الشفت الثاني'
          : `بدء الشفت الأول — متوقع ${expectedOpeningBalance}`;
      const actor = sessionActor();
      const roster = buildOnDutyRosterInitial(staffMembers, duty, actor);
      const legacyOpen = () =>
        openCashShift(dataUid, {
          openingBalance: countedAmount,
          expectedOpeningBalance,
          onDutyStaffIds: duty,
          onDutyStaffRoster: roster,
          staffMembersForSnapshot: staffMembers,
          shiftPeriod: period,
          operatorName: String(operatorName).trim(),
          notes: note,
          actor,
        });
      if (isTrustedCashShiftsEnabled()) {
        try {
          await callOpenCashShift({
            openingBalance: countedAmount,
            expectedOpeningBalance,
            onDutyStaffIds: duty,
            onDutyStaffRoster: roster,
            shiftPeriod: period,
            operatorName: String(operatorName).trim(),
            notes: note,
            idempotencyKey: newIdempotencyKey('open_shift'),
          });
        } catch (callErr) {
          if (!isCloudCallableUnavailableError(callErr)) throw callErr;
          await legacyOpen();
        }
      } else {
        await legacyOpen();
      }
    } catch (error) {
      alert(error.message);
    } finally {
      setCashBusy(false);
    }
  };

  const assignOnDutyForOpenShift = async (onDutyStaffIds) => {
    const openShift = cashShifts.find((s) => s.status === 'open');
    if (!openShift || !dataUid) return;
    setOnDutyAssignBusy(true);
    try {
      await assignOnDutyStaffToOpenShift(dataUid, {
        shiftId: openShift.id,
        onDutyStaffIds,
        actor: sessionActor(),
        staffMembers,
      });
      setOnDutyAssignDismissed(false);
    } catch (error) {
      alert(error.message);
    } finally {
      setOnDutyAssignBusy(false);
    }
  };

  const handleQuickCreateStaff = async (form) => {
    if (!dataUid) throw new Error('غير مسجّل');
    setStaffFormBusy(true);
    try {
      return await createEmployee(dataUid, form);
    } finally {
      setStaffFormBusy(false);
    }
  };

  const handleQuickUpdateStaff = async (staffId, form) => {
    if (!dataUid) throw new Error('غير مسجّل');
    setStaffFormBusy(true);
    try {
      await updateEmployee(dataUid, staffId, form);
    } finally {
      setStaffFormBusy(false);
    }
  };

  const handleAddOnDutyStaffMidShift = async (staffId, staffName) => {
    const openShift = cashShifts.find((s) => s.status === 'open');
    if (!openShift || !dataUid) throw new Error('لا توجد وردية مفتوحة');
    setCashBusy(true);
    try {
      await addOnDutyStaffToOpenShift(dataUid, {
        shiftId: openShift.id,
        staffId,
        staffName,
        actor: sessionActor(),
        staffMembers,
      });
    } catch (error) {
      alert(error.message);
      throw error;
    } finally {
      setCashBusy(false);
    }
  };

  const handleRemoveOnDutyStaffMidShift = async (staffId) => {
    const openShift = cashShifts.find((s) => s.status === 'open');
    if (!openShift || !dataUid) throw new Error('لا توجد وردية مفتوحة');
    setCashBusy(true);
    try {
      await removeOnDutyStaffFromOpenShift(dataUid, {
        shiftId: openShift.id,
        staffId,
        actor: sessionActor(),
        staffMembers,
      });
    } catch (error) {
      alert(error.message);
      throw error;
    } finally {
      setCashBusy(false);
    }
  };

  const withdrawCashBusy = async (amount, reason) => {
    const openShift = cashShifts.find((s) => s.status === 'open');
    if (!openShift) {
      alert('لا توجد وردية كاش مفتوحة');
      return;
    }
    if (cashBusy) return;
    setCashBusy(true);
    try {
      const legacyWithdraw = () =>
        recordCashWithdrawal(dataUid, {
          shiftId: openShift.id,
          amount,
          reason,
          actor: sessionActor(),
        });
      if (isTrustedCashShiftsEnabled()) {
        try {
          await callRecordCashShiftMovement({
            shiftId: openShift.id,
            type: 'withdrawal',
            amount,
            reason,
            idempotencyKey: newIdempotencyKey('shift_wd'),
          });
        } catch (callErr) {
          if (!isCloudCallableUnavailableError(callErr)) throw callErr;
          await legacyWithdraw();
        }
      } else {
        await legacyWithdraw();
      }
    } catch (error) {
      alert(error.message);
    } finally {
      setCashBusy(false);
    }
  };

  const depositCashBusy = async (amount) => {
    const openShift = cashShifts.find((s) => s.status === 'open');
    if (!openShift) {
      alert('لا توجد وردية كاش مفتوحة');
      return;
    }
    if (cashBusy) return;
    setCashBusy(true);
    try {
      const legacyDeposit = () =>
        recordCashDeposit(dataUid, {
          shiftId: openShift.id,
          amount,
          actor: sessionActor(),
        });
      if (isTrustedCashShiftsEnabled()) {
        try {
          await callRecordCashShiftMovement({
            shiftId: openShift.id,
            type: 'deposit',
            amount,
            reason: 'إيداع في الصندوق',
            idempotencyKey: newIdempotencyKey('shift_dep'),
          });
        } catch (callErr) {
          if (!isCloudCallableUnavailableError(callErr)) throw callErr;
          await legacyDeposit();
        }
      } else {
        await legacyDeposit();
      }
    } catch (error) {
      alert(error.message);
    } finally {
      setCashBusy(false);
    }
  };

  const closeCashShiftBusy = async (actualClosingBalance, notes) => {
    const openShift = cashShifts.find((s) => s.status === 'open');
    if (!openShift) {
      alert('لا توجد وردية كاش مفتوحة');
      return;
    }
    if (cashBusy) return;
    setCashBusy(true);
    try {
      let meta = null;
      const legacyClose = () =>
        closeCashShift(dataUid, {
          shiftId: openShift.id,
          actualClosingBalance,
          notes,
          actor: sessionActor(),
        });
      if (isTrustedCashShiftsEnabled()) {
        try {
          const res = await callCloseCashShift({
            shiftId: openShift.id,
            actualClosingBalance,
            notes,
          });
          meta = res || null;
        } catch (callErr) {
          if (!isCloudCallableUnavailableError(callErr)) throw callErr;
          meta = await legacyClose();
        }
      } else {
        meta = await legacyClose();
      }
      const period = Number(openShift.shiftPeriod) === 2 ? 2 : 1;
      if (period === 2 && meta?.shiftPeriod === 2 && dataUid) {
        const closedAtMs = Number(meta.closedAtMs) || Date.now();
        const dayKey = getCashDayKey(new Date(closedAtMs));
        const orderInDay = (o) => {
          const ms = Number(o.createdAtMs) || (o.timestamp?.toDate ? o.timestamp.toDate().getTime() : 0);
          if (!ms) return false;
          return getCashDayKey(new Date(ms)) === dayKey;
        };
        const dayOrders = orders.filter(orderInDay);
        const dayExpenses = expenses.filter((e) => {
          const d = parseExpenseDate(e);
          return d && getCashDayKey(d) === dayKey;
        });
        const totalSales = dayOrders
          .filter((o) => o.status !== 'cancelled')
          .reduce((s, o) => s + (Number(o.total) || 0), 0);
        const shift2OpenedMs = Number(openShift.openedAtMs) || 0;
        const shift1 = cashShifts
          .filter(
            (s) =>
              s.status === 'closed' &&
              Number(s.shiftPeriod) === 1 &&
              (Number(s.closedAtMs) || 0) <= shift2OpenedMs + 120000
          )
          .sort((a, b) => (Number(b.closedAtMs) || 0) - (Number(a.closedAtMs) || 0))[0];
        await closeBusinessDay(dataUid, {
          shift1Id: shift1?.id || null,
          shift2Id: meta.shiftId || openShift.id,
          closedAtMs,
          summary: {
            businessDayKey: dayKey,
            totalSales: roundMoney(totalSales),
            cashSales: computeTodayCashSales(dayOrders, getLocalCalendarDayStart(new Date(closedAtMs))),
            cardSales: computeTodayCardSales(dayOrders, getLocalCalendarDayStart(new Date(closedAtMs))),
            debtSales: computeTodayDebtSales(dayOrders, getLocalCalendarDayStart(new Date(closedAtMs))),
            totalExpenses: roundMoney(sumReportExpenses(dayExpenses)),
            orderCount: dayOrders.length,
            paidOrderCount: dayOrders.filter((o) => o.status === 'paid').length,
            cancelledOrderCount: dayOrders.filter((o) => o.status === 'cancelled').length,
          },
        });
        invalidateAfterBusinessDayClose(dataUid);
      }
      alert(
        period === 1
          ? 'تم إغلاق الشفت الأول ونقل الفائض للخزنة — ستظهر نافذة بدء الشفت الثاني.'
          : 'تم إغلاق الشفت النهائي ونقل الفائض للخزنة.'
      );
    } catch (error) {
      alert(
        friendlyError(
          error,
          'تعذّر إغلاق الشفت. لم يُغلق الصندوق ولم يُنقل شيء للخزنة — راجع الاتصال والصلاحيات ثم أعد المحاولة.'
        )
      );
    } finally {
      setCashBusy(false);
    }
  };

  const addVaultCapitalBusy = async (amount, note) => {
    if (vaultBusy) return;
    setVaultBusy(true);
    try {
      await gatewayAddVaultCapital(
        dataUid,
        { amount, note, actor: sessionActor(), vaultPin: resolveVaultPin() },
        businessProfile
      );
    } catch (error) {
      alert(error.message);
    } finally {
      setVaultBusy(false);
    }
  };

  const depositVaultManualBusy = async (amount, note) => {
    if (vaultBusy) return;
    setVaultBusy(true);
    try {
      await gatewayDepositVaultManual(
        dataUid,
        { amount, note, actor: sessionActor(), vaultPin: resolveVaultPin() },
        businessProfile
      );
    } catch (error) {
      alert(error.message);
    } finally {
      setVaultBusy(false);
    }
  };

  const withdrawVaultBusy = async (amount, note) => {
    if (vaultBusy) return;
    setVaultBusy(true);
    vaultWithdrawIdemRef.current = vaultWithdrawIdemRef.current || newIdempotencyKey('vault_wd');
    try {
      await withdrawFromVault(dataUid, {
        amount,
        reason: note,
        actor: sessionActor(),
        idempotencyKey: vaultWithdrawIdemRef.current,
      });
      alert('تم تسجيل السحب من الخزنة بنجاح');
    } catch (error) {
      alert(error.message || 'تعذّر السحب من الخزنة');
    } finally {
      setVaultBusy(false);
      vaultWithdrawIdemRef.current = null;
    }
  };

  const toggleOrderExpansion = (orderId) => {
    setExpandedOrderIds(prev => 
      prev.includes(orderId) 
        ? prev.filter(id => id !== orderId)
        : [...prev, orderId]
    );
  };

  const printReceipt = async (order) => {
    try {
      if (!navigator.bluetooth) {
        printReceiptViaBrowser(order, { businessProfile, appSettings });
        return;
      }

      let writeChar = printCharacteristic;

      if (!writeChar || !bluetoothDevice || !bluetoothDevice.gatt.connected) {
        const device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: ['49535343-fe7d-4ae5-8fa9-9fafd205e455']
        });

        const server = await device.gatt.connect();
        
        device.addEventListener('gattserverdisconnected', () => {
          setBluetoothDevice(null);
          setPrintCharacteristic(null);
        });

        const service = await server.getPrimaryService('49535343-fe7d-4ae5-8fa9-9fafd205e455');
        writeChar = await service.getCharacteristic('49535343-8841-43f4-a8d4-ecbe34729bb3');
        
        setBluetoothDevice(device);
        setPrintCharacteristic(writeChar);
      }
      
      const encoder = new TextEncoder();
      
      const sendData = async (data) => {
        try {
          const bytes = typeof data === 'string' ? encoder.encode(data) : data;
          const chunkSize = 100;
          
          for (let i = 0; i < bytes.length; i += chunkSize) {
            const chunk = bytes.slice(i, Math.min(i + chunkSize, bytes.length));
            await writeChar.writeValueWithoutResponse(chunk);
            await new Promise(resolve => setTimeout(resolve, 10));
          }
        } catch (error) {
          setBluetoothDevice(null);
          setPrintCharacteristic(null);
          throw error;
        }
      };
      
      const printLogo = async (url) => {
        try {
          const img = new Image();
          img.crossOrigin = "Anonymous";
          img.src = url + (url.startsWith('data:') ? '' : (url.includes('?') ? '&' : '?') + 't=' + new Date().getTime());
          
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
          });

          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          
          const maxWidth = 150;
          let width = img.width;
          let height = img.height;
          
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          
          width = Math.floor(width / 8) * 8;
          canvas.width = width;
          canvas.height = height;
          
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          
          const imageData = ctx.getImageData(0, 0, width, height);
          const data = imageData.data;
          const bytes = [];
          
          bytes.push(0x1D, 0x76, 0x30, 0x00);
          bytes.push((width / 8) % 256, Math.floor((width / 8) / 256), height % 256, Math.floor(height / 256));
          
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x += 8) {
              let byte = 0;
              for (let b = 0; b < 8; b++) {
                if (x + b < width) {
                  const offset = ((y * width) + (x + b)) * 4;
                  if ((data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114) < 128) {
                    byte |= (1 << (7 - b));
                  }
                }
              }
              bytes.push(byte);
            }
          }
          
          await sendData(new Uint8Array(bytes));
        } catch (error) {
          console.error("Error printing logo:", error);
        }
      };

      const orderDate = order.timestamp ? (order.timestamp.toDate ? order.timestamp.toDate() : new Date(order.timestamp)) : new Date();
      
      // Initialize
      await sendData(new Uint8Array([0x1B, 0x40]));
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Center align
      await sendData(new Uint8Array([0x1B, 0x61, 0x01]));

      const logoToPrint = resolveAppLogo();
      if (logoToPrint) {
        await printLogo(logoToPrint);
      }

      // Custom Header
      if (appSettings.receiptHeader) {
        try {
          await sendData(`${appSettings.receiptHeader}\n`);
        } catch (error) {
          console.error("Error printing header:", error);
        }
      }

      // Business Name
      if (businessProfile?.businessName) {
        await sendData(new Uint8Array([0x1D, 0x21, 0x11])); // Double size
        await sendData(`${businessProfile.businessName}\n`);
        await sendData(new Uint8Array([0x1D, 0x21, 0x00])); // Normal size
        if (businessProfile.businessType) {
          await sendData(`${businessProfile.businessType}\n`);
        }
        await sendData('\n');
      }
      
      // Left align
      await sendData(new Uint8Array([0x1B, 0x61, 0x00]));
      
      await sendData(`العميل: ${order.customer || 'ضيف'}\n`);
      await sendData(`${orderDate.toLocaleDateString('ar')} ${orderDate.toLocaleTimeString('ar')}\n`);
      if (order.isDraft) {
        await sendData(`فاتورة مبدئية — قبل الدفع${order.orderNumber ? ` (#${order.orderNumber})` : ''}\n`);
      } else {
        await sendData(`طلب: #${order.orderNumber || order.id.slice(-8).toUpperCase()}\n`);
      }
      await sendData('================================\n');
      
      // Items
      for (const item of order.items) {
        const detail = itemDetailLabel(item);
        await sendData(`${item.name}${detail ? ` (${detail})` : ''}\n`);
        const line = `${item.quantity}x ${fmtMoneyPlain(item.price)}`;
        const total = fmtMoneyPlain(item.price * item.quantity);
        const spaces = 32 - line.length - total.length;
        await sendData(line + ' '.repeat(Math.max(1, spaces)) + total + '\n');
        if (item.selectedAddons && item.selectedAddons.length > 0) {
          for (const addon of item.selectedAddons) {
             const addonPrice = parseFloat(addon.price) || 0;
             if (addonPrice > 0) {
               await sendData(`  + ${addon.name} (${fmtMoneyPlain(addonPrice)})\n`);
             } else {
               await sendData(`  + ${addon.name}\n`);
             }
          }
        }
      }
      
      await sendData('================================\n');

      const formatLine = (label, amount) => {
        const safeAmount = amount || 0;
        const amountStr = fmtMoneyPlain(safeAmount);
        const spaces = 32 - label.length - amountStr.length;
        return label + ' '.repeat(Math.max(1, spaces)) + amountStr + '\n';
      };

      await sendData(formatLine('المجموع الفرعي', order.subtotal));
      if (order.discount > 0) {
        if (order.discountType === 'amount') {
          await sendData(formatLine(`الخصم`, -order.discountAmount));
        } else {
          await sendData(formatLine(`خصم (${order.discount}%)`, -order.discountAmount));
        }
      }
      if (order.tax > 0) {
        await sendData(formatLine(`ضريبة (${order.tax}%)`, order.taxAmount));
      }
      if (order.serviceCharge > 0) {
        await sendData(formatLine(`خدمة (${order.serviceCharge}%)`, order.serviceChargeAmount));
      }
      await sendData('--------------------------------\n');

      // Center for total
      await sendData(new Uint8Array([0x1B, 0x61, 0x01]));
      await sendData(new Uint8Array([0x1B, 0x45, 0x01])); // Bold
      await sendData(new Uint8Array([0x1D, 0x21, 0x01])); // Double height
      await sendData(`الإجمالي: ${fmtMoneyPlain(order.total || 0)}\n\n`);
      await sendData(new Uint8Array([0x1B, 0x45, 0x00]));
      await sendData(new Uint8Array([0x1D, 0x21, 0x00])); // Reset size
      
      if (order.notes) {
        await sendData(`ملاحظات: ${order.notes}\n`);
      }
      await sendData(`${order.isDraft ? '[قبل الدفع]' : order.status === 'paid' ? '[مدفوع]' : '[غير مدفوع]'}\n`);
      if (order.paymentMethod || order.paymentType) {
        const payLbl =
          paymentTypeLabel(order.paymentType) || paymentMethodLabel(order.paymentMethod) || order.paymentMethod;
        await sendData(`طريقة الدفع: ${payLbl}\n`);
      }
      await sendData('شكراً لزيارتكم!\n');
      
      if (businessProfile?.address) {
        await sendData(`${businessProfile.address}\n`);
      }
      if (businessProfile?.address && businessProfile?.phone) {
        await sendData('\n');
      }
      if (businessProfile?.phone) {
        await sendData(`${businessProfile.phone}\n`);
      }

      if (appSettings.receiptFooter) {
        await sendData(`${appSettings.receiptFooter}\n`);
      }

      await sendData(new Uint8Array([0x1B, 0x61, 0x01])); // Center align
      await sendData(`${APP_NAME}\n`);
      
      // Feed and cut
      await new Promise(resolve => setTimeout(resolve, 500));
      await sendData(new Uint8Array([0x1D, 0x56, 0x41, 0x00]));
      
      if (!order.isDraft) alert('✅ تمت طباعة الإيصال!');
      
    } catch (error) {
      if (error.name !== 'NotFoundError' && !error.message?.includes('cancelled')) {
        try {
          printReceiptViaBrowser(order, { businessProfile, appSettings });
        } catch (fallbackErr) {
          alert(`تعذّرت الطباعة: ${fallbackErr.message || error.message}`);
        }
      }
    }
  };

  // Computed values
  const menuCategoryList = useMemo(() => mergeMenuCategories(products), [products]);
  const posProducts = useMemo(() => {
    const base = products.filter((p) => getProductType(p) !== 'time');
    if (!dataUid) return base;
    if (base.some((p) => isSystemServiceProduct(p))) return base;
    return [...base, buildSystemServiceProduct(dataUid)];
  }, [products, dataUid]);
  const posCategoryList = useMemo(() => mergeMenuCategories(posProducts), [posProducts]);
  const posMenuTabs = useMemo(() => buildPosMenuTabs(posCategoryList), [posCategoryList]);
  const purchasableProducts = useMemo(
    () =>
      posProducts.slice().sort((a, b) => {
        const wa = getProductType(a) === 'weight' ? 0 : 1;
        const wb = getProductType(b) === 'weight' ? 0 : 1;
        return wa - wb || a.name.localeCompare(b.name, 'ar');
      }),
    [posProducts]
  );

  const financeTab = useMemo(() => {
    if (currentView === 'purchases') return 'purchases';
    if (currentView === 'traders') return 'traders';
    return 'operating';
  }, [currentView]);

  const totalOutstandingCustomerDebt = useMemo(() => {
    if (
      customerDebtSummaryActive &&
      !customerDebtSummary.loading &&
      !customerDebtSummary.error &&
      customerDebtSummary.complete
    ) {
      return customerDebtSummary.total;
    }
    if (customerDebtSummaryActive && customerDebtSummary.loading) {
      return customerDebtSummary.total > 0 ? customerDebtSummary.total : computeTotalOutstandingCustomerDebt(customers);
    }
    return computeTotalOutstandingCustomerDebt(customers);
  }, [customers, customerDebtSummary, customerDebtSummaryActive]);
  const customersWithDebtCount = useMemo(() => {
    if (
      customerDebtSummaryActive &&
      !customerDebtSummary.loading &&
      !customerDebtSummary.error &&
      customerDebtSummary.complete
    ) {
      return customerDebtSummary.count;
    }
    if (customerDebtSummaryActive && customerDebtSummary.loading) {
      return customerDebtSummary.count > 0 ? customerDebtSummary.count : countCustomersWithOutstandingDebt(customers);
    }
    return countCustomersWithOutstandingDebt(customers);
  }, [customers, customerDebtSummary, customerDebtSummaryActive]);

  useEffect(() => {
    if (!suspendFeedback) return undefined;
    const t = setTimeout(() => setSuspendFeedback(''), 2600);
    return () => clearTimeout(t);
  }, [suspendFeedback]);

  useEffect(() => {
    if (selectedCategory !== 'all' && !posCategoryList.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [posCategoryList, selectedCategory]);

  const filteredProducts = useMemo(
    () =>
      posProducts
        .filter((p) => {
          const cat = String(p.category || '').trim();
          const effectiveCat = cat === 'المشروبات' ? classifyDrinkCategory(p.name, cat) : cat;
          const inCategory = selectedCategory === 'all' || effectiveCat === selectedCategory;
          return inCategory && p.name.toLowerCase().includes(searchTerm.toLowerCase());
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [posProducts, selectedCategory, searchTerm]
  );

  const stableAdd = useCallback((p) => addToOrderRef.current?.(p), []);

  const cartQtyByProduct = useMemo(() => {
    const m = {};
    currentOrder.items.forEach((i) => {
      m[i.id] = (m[i.id] || 0) + (i.quantity || 0);
    });
    return m;
  }, [currentOrder.items]);

  const categories = ['all', ...menuCategoryList];
  
  const cartSubtotal = currentOrder.items.reduce((sum, i) => sum + (i.price * i.quantity), 0);
  const cartDiscountAmount = discountType === 'percentage' 
    ? (cartSubtotal * discount) / 100 
    : Math.min(cartSubtotal, Math.max(0, Number(discount) || 0));
  const taxableAmount = cartSubtotal - cartDiscountAmount;
  const cartTotal = taxableAmount;
  
  const dashboardDayStart = getLocalCalendarDayStart();
  const dashboardPeriodInfo = useMemo(() => getDashboardPeriodLabels(), []);

  const dashboardOrders = orders.filter((o) => {
    if (!o.timestamp) return false;
    const orderDate = o.timestamp.toDate ? o.timestamp.toDate() : new Date(o.timestamp);
    return orderDate >= dashboardDayStart;
  });

  const todayCashSales = computeTodayCashSales(orders, dashboardDayStart);
  const todayCardSales = computeTodayCardSales(orders, dashboardDayStart);
  const todayCardDebtRepays = sumTodayCardDebtRepaymentsFromShifts(cashShifts, dashboardDayStart);
  const todayDebtSales = computeTodayDebtSales(orders, dashboardDayStart);

  const authoritativeToday = dashboardTodayMetrics?.metrics;
  const dashboardKpisComplete = dashboardTodayMetrics?.complete !== false;
  const displayTodayCash = authoritativeToday ? authoritativeToday.cashSales : todayCashSales;
  const displayTodayCard = authoritativeToday ? authoritativeToday.cardSales : todayCardSales;
  const displayTodayCardDebtRepay = authoritativeToday?.cardDebtRepayments ?? todayCardDebtRepays;
  const displayTodayDebt = authoritativeToday ? authoritativeToday.debtSales : todayDebtSales;
  const displayCardSaleCount = authoritativeToday?.cardSaleCount ?? null;
  const displayTotalSales = authoritativeToday
    ? roundMoney(
        (authoritativeToday.cashSales || 0) +
          (authoritativeToday.cardSales || 0) +
          (authoritativeToday.debtSales || 0)
      )
    : roundMoney(todayCashSales + todayCardSales + todayDebtSales);
  const displayUnpaidSales = authoritativeToday
    ? authoritativeToday.pendingTotal
    : dashboardOrders.filter((o) => o.status === 'unpaid').reduce((sum, o) => sum + o.total, 0);
  const displayOrderCount = authoritativeToday ? authoritativeToday.orderCount : dashboardOrders.length;

  const totalProfit = orders
    .filter(o => o.status === 'paid')
    .reduce((sum, o) => sum + (o.profit || 0), 0);

  const lowStockThresholdFor = (p) =>
    getProductType(p) === 'weight'
      ? LOW_STOCK_THRESHOLD * (Number(p.weightPricing?.baseWeight) || 1)
      : LOW_STOCK_THRESHOLD;
  const lowStockProducts = products
    .filter((p) => getProductType(p) !== 'time' && Number(p.stock) < lowStockThresholdFor(p))
    .sort((a, b) => Number(a.stock) - Number(b.stock));
  const lowStock = lowStockProducts.length;

  // Top selling for dashboard
  const getTopSellingProducts = (orderList = orders) => {
    const productSales = {};
    orderList.filter(o => o.status === 'paid').forEach(order => {
      order.items.forEach(item => {
        if (!productSales[item.name]) productSales[item.name] = 0;
        productSales[item.name] += item.quantity;
      });
    });
    return Object.entries(productSales)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5);
  };

  const weeklySalesChart = useMemo(
    () => getWeeklySalesChartData(dataUid, dashboardWeekSummaries, dashboardOrders),
    [dataUid, dashboardWeekSummaries, dashboardOrders]
  );

  const filteredInventory = products.filter(p => 
    (selectedInventoryCategory === 'all' || p.category === selectedInventoryCategory) &&
    (p.name.toLowerCase().includes(inventorySearchTerm.toLowerCase()) ||
    p.category.toLowerCase().includes(inventorySearchTerm.toLowerCase()))
  );

  const getFilteredOrders = () => {
    if (!orders.length) return [];
    
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);
    const yesterdayEnd = new Date(todayStart);
    yesterdayEnd.setMilliseconds(-1);
    const lastWeekStart = new Date(todayStart);
    lastWeekStart.setDate(lastWeekStart.getDate() - 7);

    return orders.filter(order => {
      if (orderStatusFilter !== 'all' && order.status !== orderStatusFilter) {
        return false;
      }

      if (!order.timestamp) return false;
      const orderDate = order.timestamp.toDate ? order.timestamp.toDate() : new Date(order.timestamp);
      
      switch (orderFilter) {
        case 'today':
          return orderDate >= todayStart;
        case 'yesterday':
          return orderDate >= yesterdayStart && orderDate <= yesterdayEnd;
        case 'lastWeek':
          return orderDate >= lastWeekStart;
        case 'custom':
          if (customDateRange.start && customDateRange.end) {
            const start = new Date(customDateRange.start);
            const end = new Date(customDateRange.end);
            end.setHours(23, 59, 59, 999);
            return orderDate >= start && orderDate <= end;
          }
          return true;
        default:
          return true;
      }
    });
  };

  const getFilteredExpenses = () => {
    if (!expenses.length) return [];
    
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);
    
    const lastWeekStart = new Date(todayStart);
    lastWeekStart.setDate(lastWeekStart.getDate() - 7);
    
    const lastMonthStart = new Date(todayStart);
    lastMonthStart.setMonth(lastMonthStart.getMonth() - 1);

    return expenses.filter(expense => {
      const expenseDate = parseExpenseDate(expense);
      if (!expenseDate) return false;
      
      switch (expenseFilter) {
        case 'today':
          return expenseDate >= todayStart;
        case 'yesterday':
          return expenseDate >= yesterdayStart && expenseDate < todayStart;
        case 'lastWeek':
          return expenseDate >= lastWeekStart;
        case 'lastMonth':
          return expenseDate >= lastMonthStart;
        case 'custom':
          if (expenseCustomDateRange.start && expenseCustomDateRange.end) {
            const start = new Date(expenseCustomDateRange.start);
            start.setHours(0,0,0,0);
            const end = new Date(expenseCustomDateRange.end);
            end.setHours(23, 59, 59, 999);
            return expenseDate >= start && expenseDate <= end;
          }
          return true;
        default: // 'all'
          return true;
      }
    }).filter((expense) => {
      if (financeTab === 'operating') return resolveExpenseSection(expense) === 'operating';
      if (financeTab === 'purchases') return resolveExpenseSection(expense) === 'purchase';
      return true;
    });
  };

  const openCashShiftDoc = useMemo(
    () => cashShifts.find((s) => s.status === 'open') || null,
    [cashShifts]
  );

  const displayRegisterCash = useMemo(() => {
    if (!openCashShiftDoc) return null;
    return computeExpectedCash({
      openingBalance: openCashShiftDoc.openingBalance,
      cashSales: openCashShiftDoc.cashSales,
      cashDeposits: openCashShiftDoc.cashDeposits,
      cashWithdrawals: openCashShiftDoc.cashWithdrawals,
      cashRefunds: openCashShiftDoc.cashRefunds,
    });
  }, [openCashShiftDoc]);

  const lastClosedCashShift = useMemo(
    () =>
      cashShifts
        .filter((s) => s.status === 'closed')
        .sort((a, b) => (Number(b.closedAtMs) || 0) - (Number(a.closedAtMs) || 0))[0] || null,
    [cashShifts]
  );

  const dailyCashGate = useMemo(
    () => resolveDailyCashGate({ cashShifts, openShift: openCashShiftDoc }),
    [cashShifts, openCashShiftDoc]
  );

  useShiftOverdueWarning({ openShift: openCashShiftDoc });

  if (loading || tenantAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: theme.bgWarm }}>
        <div className="text-center animate-pulse">
          <div className="w-12 h-12 border-3 border-t-transparent rounded-full animate-spin mb-3 mx-auto" style={{ borderColor: theme.primary }}></div>
          <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI }}>جاري التحميل...</p>
        </div>
      </div>
    );
  }

  if (user && userRole && !needsCashierJoin && !dataUid) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: theme.bgWarm }}>
        <div className="text-center animate-pulse">
          <div className="w-12 h-12 border-3 border-t-transparent rounded-full animate-spin mb-3 mx-auto" style={{ borderColor: theme.primary }}></div>
          <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI }}>جاري ربط حساب المقهى…</p>
        </div>
      </div>
    );
  }

  if (!user || !userRole || needsCashierJoin) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 font-cairo" style={{ backgroundColor: theme.bgWarm }} dir="rtl">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-3xl shadow-xl p-8 border border-primary border-opacity-5">
            <div className="text-center mb-8">
              <img src={resolveAppLogo()} alt="ليالي كافيه" className="w-24 h-24 mx-auto mb-4 rounded-2xl shadow-lg object-contain bg-white p-1" />
              <h1 className="text-2xl mb-1" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                {APP_NAME}
              </h1>
              <p className="text-sm" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>{APP_TAGLINE}</p>
              <p className="text-xs mt-3 text-gray-500" style={{ fontFamily: FONT_UI }}>
                {isDemoMode
                  ? 'وضع تجربة محلي — للتطوير فقط'
                  : 'تسجيل الدخول إلى نظام نقاط البيع'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 mb-5 rounded-xl bg-gray-100" role="tablist">
              {[
                { id: 'employee', label: 'موظف' },
                { id: 'admin', label: 'مدير' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={loginType === tab.id}
                  onClick={() => {
                    setLoginType(tab.id);
                    setAdminPassword('');
                  }}
                  className={`py-2.5 rounded-lg text-sm transition-all ${
                    loginType === tab.id ? 'bg-white shadow-sm text-primary font-semibold' : 'text-gray-500 hover:text-gray-700'
                  }`}
                  style={{ fontFamily: FONT_UI }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form onSubmit={loginType === 'admin' ? handleAdminLogin : handleEmployeeLogin} className="space-y-4">
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  {loginType === 'admin' ? 'كلمة مرور المدير' : 'كلمة مرور الموظف'}
                </label>
                <div className="relative">
                  <input
                    key={loginType}
                    type={showPassword ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-3 py-3 rounded-xl border border-gray-200 outline-none text-sm pe-10"
                    style={{ fontFamily: FONT_UI }}
                    placeholder="••••••••"
                    dir="ltr"
                    autoComplete="current-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={uploadProgress || !adminPassword.trim()}
                className="w-full py-3 rounded-xl text-white text-sm font-medium shadow-md hover:shadow-lg transition-all disabled:opacity-50"
                style={{ backgroundColor: theme.accent, fontFamily: FONT_UI }}
              >
                {uploadProgress ? 'جاري الدخول...' : 'دخول'}
              </button>
              {loginType === 'employee' && !user && (
                <p className="text-xs leading-relaxed text-center" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>
                  {useLegacyEmployeeLogin
                    ? 'كلمة مرور الموظف كالعادة — نفس حساب Firebase للمقهى (دون طلب انضمام).'
                    : 'دخول الكاشير بحساب Firebase مستقل (البريد مضبوط في REACT_APP_CASHIER_EMAIL).'}
                </p>
              )}
            </form>
            {tenantAuthError && !needsCashierJoin && (
              <p className="text-xs text-red-700 mt-4 text-center leading-relaxed" style={{ fontFamily: FONT_UI }}>
                {tenantAuthError}
              </p>
            )}
            {user && needsCashierJoin && (
              <form onSubmit={handleCashierJoinSubmit} className="mt-6 pt-6 border-t border-gray-100 space-y-3">
                <p className="text-xs text-amber-800" style={{ fontFamily: FONT_UI }}>
                  حسابك غير مربوط بمقهى بعد. أدخل معرّف المقهى ورمز الانضمام من المدير.
                </p>
                <input
                  value={joinTenantCode}
                  onChange={(e) => setJoinTenantCode(e.target.value)}
                  placeholder="معرّف المقهى (معرّف البيانات)"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  dir="ltr"
                />
                <input
                  value={joinInviteCode}
                  onChange={(e) => setJoinInviteCode(e.target.value)}
                  placeholder="رمز الانضمام"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                />
                <button
                  type="submit"
                  disabled={uploadProgress}
                  className="w-full py-2 rounded-xl text-white text-sm"
                  style={{ backgroundColor: theme.primary }}
                >
                  طلب انضمام
                </button>
              </form>
            )}
            {user && (
              <button
                type="button"
                onClick={handleDisconnectDevice}
                className="w-full mt-4 text-xs text-gray-400 hover:text-red-600 transition-colors"
                style={{ fontFamily: FONT_UI }}
              >
                تسجيل الخروج
              </button>
            )}
          </div>
          <IosInstallHint />
        </div>
      </div>
    );
  }

  const isEmployee = userRole === 'employee';
  const employeeCanManageCustomers = canCreateCustomers(userRole);
  const openBillsCount = openBills.filter((b) => b.status === 'open').length;
  const allNavItems = [
    { id: 'dashboard', icon: BarChart3, label: 'لوحة التحكم' },
    { id: 'pos', icon: ShoppingCart, label: 'نقطة البيع' },
    { id: 'orders', icon: FileText, label: 'الطلبات' },
    { id: 'customers', icon: Users, label: 'العملاء' },
    { id: 'cash', icon: Wallet, label: 'الصندوق' },
    { id: 'vault', icon: Landmark, label: 'الخزنة' },
    { id: 'inventory', icon: Package, label: 'المخزون' },
    { id: 'expenses', icon: TrendingDown, label: 'المصروفات' },
    { id: 'purchases', icon: ShoppingBag, label: 'المشتريات' },
    { id: 'traders', icon: Truck, label: 'التجار' },
    { id: 'reports', icon: FileText, label: 'التقارير' },
    { id: 'employees', icon: User, label: 'الموظفين' },
    { id: 'settings', icon: Settings, label: 'الإعدادات' },
  ];
  const navItems = isEmployee
    ? allNavItems.filter((item) => EMPLOYEE_VIEWS.includes(item.id))
    : allNavItems;
  const activeView = isEmployee && !EMPLOYEE_VIEWS.includes(currentView) ? 'pos' : currentView;

  const showOnDutyAssignment =
    Boolean(user && userRole && openCashShiftDoc) &&
    !dailyCashGate.show &&
    openShiftNeedsOnDutyAssignment(openCashShiftDoc) &&
    !onDutyAssignDismissed;

  if (showProfileSetup && !isEmployee) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 font-cairo" style={{ backgroundColor: theme.bgWarm }} dir="rtl">
        <div className="w-full max-w-2xl">
          <div className="bg-white rounded-3xl shadow-xl p-8 border border-primary border-opacity-5">
            <h2 className="text-2xl mb-1" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
              إعداد ملف المتجر
            </h2>
            <p className="text-sm mb-6" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>
              تُستخدم هذه البيانات على الإيصالات وفي النظام
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>اسم المنشأة *</label>
                <input
                  type="text"
                  value={profileForm.businessName}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, businessName: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="مثال: ليالي كافيه"
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>نوع النشاط *</label>
                <input
                  type="text"
                  value={profileForm.businessType}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, businessType: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="مثال: مقهى"
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>اسم المالك *</label>
                <input
                  type="text"
                  value={profileForm.ownerName}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, ownerName: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="اسمك"
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>الجوال *</label>
                <input
                  type="tel"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, phone: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="05xxxxxxxx"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>العنوان</label>
                <input
                  type="text"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, address: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="العنوان الكامل"
                />
              </div>
            </div>

            <button
              onClick={handleProfileUpdate}
              disabled={uploadProgress || !profileForm.businessName || !profileForm.businessType || !profileForm.ownerName || !profileForm.phone}
              className="w-full py-3 rounded-xl text-white text-sm font-medium shadow-md disabled:opacity-50"
              style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
            >
              {uploadProgress ? 'جاري الإعداد...' : 'إكمال الإعداد'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (dailyCashGate.show && user && userRole && !showProfileSetup) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] flex items-center justify-center font-cairo p-4"
        style={{ backgroundColor: theme.bgWarm }}
      >
        <DailyCashOpenModal
          expected={dailyCashGate.expected}
          firstTime={dailyCashGate.firstTime}
          shiftPeriod={dailyCashGate.shiftPeriod}
          staffMembers={staffMembers}
          canManageStaff={!isEmployee}
          onCreateStaff={!isEmployee ? handleQuickCreateStaff : undefined}
          onUpdateStaff={!isEmployee ? handleQuickUpdateStaff : undefined}
          staffFormBusy={staffFormBusy}
          fmtMoney={fmtMoney}
          theme={theme}
          busy={cashBusy}
          onContinue={(amount, operatorName, onDutyStaffIds) =>
            confirmDailyCashOpenBusy(amount, operatorName, onDutyStaffIds, dailyCashGate)
          }
        />
      </div>
    );
  }

  return (
    <div dir="rtl" className={`flex flex-row-reverse h-[100dvh] font-cairo bg-parchment-app text-primary overflow-hidden ${isDemoMode ? 'pt-7' : ''}`}>
      {isDemoMode && (
        <div
          className="fixed top-0 left-0 right-0 z-50 py-1.5 px-4 text-center text-xs text-white bg-accent shadow-layali"
          style={{ fontFamily: FONT_UI }}
        >
          وضع تجربة — REACT_APP_DEMO_MODE=true (لا تستخدم في المقهى)
        </div>
      )}
      {/* Overlay for mobile/tablet */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-20 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        ></div>
      )}

      {/* Sidebar */}
      <div className={`
        fixed top-0 right-0 h-full text-white flex flex-col border-l border-sidebar-border bg-sidebar transition-all duration-300 z-30 overflow-hidden shadow-layali-lg
        lg:relative
        ${isSidebarOpen ? 'w-64 translate-x-0' : 'w-0 translate-x-full lg:w-24 lg:translate-x-0'}
      `}>
        <div className="p-5 border-b border-white/10">
          <div className={`flex items-center gap-3 duration-300 ${!isSidebarOpen && 'lg:justify-center'}`}>
            <img src={resolveAppLogo()} alt={APP_NAME} className="w-10 h-10 rounded-lg object-contain flex-shrink-0 bg-white p-0.5" />
            <div className={`${isSidebarOpen ? 'block' : 'hidden'} transition-opacity duration-200 overflow-hidden`}>
              <h1 className="text-base tracking-wide" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>{APP_NAME}</h1>
              <p className="text-xs opacity-60" style={{ fontFamily: FONT_UI }}>{APP_TAGLINE}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1.5 layali-scrollbar-none">
          {navItems.map(item => (
            <button
              key={item.id}
              onClick={() => {
                setCurrentView(item.id);
                if (window.innerWidth < 1024) {
                  setIsSidebarOpen(false);
                }
              }}
              className={`w-full flex items-center gap-3 px-3 py-3 min-h-[56px] rounded-xl transition-colors duration-150 ${
                isSidebarOpen ? 'justify-start text-sm' : 'lg:flex-col lg:justify-center lg:gap-1 lg:py-2.5'
              } ${activeView === item.id ? 'bg-accent text-white shadow-md' : 'active:bg-white/10 text-white/70 hover:text-white'}`}
              title={item.label}
              style={{ fontFamily: FONT_UI, fontWeight: 500 }}
            >
              <item.icon size={22} strokeWidth={1.5} className="flex-shrink-0" />
              <span className={`${isSidebarOpen ? 'block' : 'hidden lg:block lg:text-[11px] lg:leading-tight'} whitespace-nowrap`}>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="shrink-0 p-3 border-t border-white/10">
          <div className={`${isSidebarOpen ? 'block' : 'hidden'} px-3 mb-3`}>
            <p className="text-sm font-medium truncate">
              {isEmployee ? 'الموظف' : businessProfile?.ownerName || 'المدير'}
            </p>
            <p className="text-xs opacity-60 truncate">{isEmployee ? 'بيع · عملاء · صندوق' : user.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-white hover:bg-opacity-10 transition-all text-sm text-red-300 hover:text-red-200 ${isSidebarOpen ? 'justify-start' : 'lg:justify-center'}`}
            style={{ fontFamily: FONT_UI, fontWeight: 400 }}
          >
            <LogOut size={20} strokeWidth={1.5} className="flex-shrink-0" />
            <span className={`${isSidebarOpen ? 'block' : 'hidden'} whitespace-nowrap`}>تسجيل الخروج</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex items-center justify-between gap-3 px-3 py-3 sm:px-6 sm:py-4 bg-white border-b border-gray-100 sticky top-0 z-10 shadow-sm">
            <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="shrink-0 w-11 h-11 grid place-items-center rounded-md hover:bg-gray-200/50">
                <Menu size={24} />
            </button>
            <div className="flex min-w-0 items-center gap-2 sm:gap-4">
               {/* Notification Bell */}
               <div className="relative" ref={notificationButtonRef}>
                 <button
                   type="button"
                   aria-expanded={showNotifications}
                   aria-haspopup="dialog"
                   onClick={() => {
                     if (showNotifications) {
                       setShowNotifications(false);
                       return;
                     }
                     setNotificationLayout(layoutNotificationPanel(notificationButtonRef.current));
                     setShowNotifications(true);
                   }}
                   className="p-2 rounded-full hover:bg-gray-100 relative transition-colors"
                 >
                   <Bell size={20} className="text-gray-600" />
                   {(lowStock > 0) && (
                     <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full border border-white"></span>
                   )}
                 </button>

                 {showNotifications && notificationLayout && createPortal(
                   <>
                     <button
                       type="button"
                       aria-label="إغلاق الإشعارات"
                       className="fixed inset-0 z-[80] bg-black/40"
                       onClick={() => setShowNotifications(false)}
                     />
                     <div
                       role="dialog"
                       aria-modal="true"
                       aria-labelledby="notifications-title"
                       dir="rtl"
                       style={{ ...notificationLayout.style, fontFamily: FONT_UI }}
                       className={`z-[90] flex min-w-0 flex-col overflow-hidden border border-gray-100 bg-white shadow-2xl ${
                         notificationLayout.sheet ? 'rounded-t-3xl' : 'rounded-2xl'
                       }`}
                     >
                       {notificationLayout.sheet && (
                         <div className="flex justify-center pt-2.5 pb-1" aria-hidden="true">
                           <span className="h-1 w-10 rounded-full bg-gray-200" />
                         </div>
                       )}
                       <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
                         <h3 id="notifications-title" className="min-w-0 text-base font-bold text-primary">الإشعارات</h3>
                         <button
                           type="button"
                           onClick={() => setShowNotifications(false)}
                           aria-label="إغلاق"
                           className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                         >
                           <X size={18} />
                         </button>
                       </div>
                       <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4">
                         {lowStock > 0 && (
                           <div className="overflow-hidden rounded-xl border border-red-100 bg-red-50">
                             <button
                               type="button"
                               aria-expanded={lowStockExpanded}
                               onClick={() => setLowStockExpanded((v) => !v)}
                               className="flex w-full items-start gap-3 p-3 text-start transition-colors hover:bg-red-100/60"
                             >
                               <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-500" />
                               <div className="min-w-0 flex-1">
                                 <p className="text-sm font-medium text-red-700 break-words">تنبيه مخزون منخفض</p>
                                 <p className="mt-0.5 text-xs text-red-600 break-words">
                                   {lowStock} {lowStock === 1 ? 'صنف' : 'أصناف'} أقل من {LOW_STOCK_THRESHOLD} قطع
                                   {' · '}
                                   {lowStockExpanded ? 'إخفاء التفاصيل' : 'اضغط لعرض التفاصيل'}
                                 </p>
                               </div>
                               <ChevronDown
                                 size={18}
                                 className={`mt-0.5 shrink-0 text-red-400 transition-transform duration-200 ${lowStockExpanded ? 'rotate-180' : ''}`}
                               />
                             </button>

                             {lowStockExpanded && (
                               <div className="border-t border-red-100 bg-white">
                                 <ul className="divide-y divide-gray-100">
                                   {lowStockProducts.map((product) => {
                                     const stock = Number(product.stock) || 0;
                                     const isOut = stock <= 0;
                                     const content = (
                                       <>
                                         <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-white">
                                           {product.image ? (
                                             <img src={product.image} alt="" className="h-full w-full object-contain" />
                                           ) : (
                                             <Package size={18} className="text-gray-300" />
                                           )}
                                         </div>
                                         <div className="min-w-0 flex-1">
                                           <p className="truncate text-sm font-medium text-primary">{product.name}</p>
                                           {product.category ? (
                                             <p className="truncate text-[11px] text-gray-400">{product.category}</p>
                                           ) : null}
                                         </div>
                                         <span
                                           className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                             isOut ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700'
                                           }`}
                                         >
                                           {isOut ? 'نفد' : `متبقي ${stock}${getProductType(product) === 'weight' ? ' غ' : ''}`}
                                         </span>
                                       </>
                                     );
                                     return (
                                       <li key={product.id}>
                                         {isEmployee ? (
                                           <div className="flex items-center gap-3 px-3 py-2.5">{content}</div>
                                         ) : (
                                           <button
                                             type="button"
                                             onClick={() => {
                                               setShowNotifications(false);
                                               setCurrentView('inventory');
                                               handleEditProduct(product);
                                             }}
                                             className="flex w-full items-center gap-3 px-3 py-2.5 text-start transition-colors hover:bg-gray-50"
                                             title="تعديل الكمية"
                                           >
                                             {content}
                                           </button>
                                         )}
                                       </li>
                                     );
                                   })}
                                 </ul>
                                 {!isEmployee && (
                                   <button
                                     type="button"
                                     onClick={() => {
                                       setShowNotifications(false);
                                       setSelectedInventoryCategory('all');
                                       setInventorySearchTerm('');
                                       setCurrentView('inventory');
                                     }}
                                     className="w-full border-t border-gray-100 py-2.5 text-xs font-medium text-accent hover:bg-gray-50"
                                   >
                                     فتح صفحة المخزون
                                   </button>
                                 )}
                               </div>
                             )}
                           </div>
                         )}
                         {lowStock === 0 && (
                           <div className="py-8 text-center">
                             <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-gray-50">
                               <Bell size={20} className="text-gray-400" />
                             </div>
                             <p className="text-sm text-gray-500">لا إشعارات جديدة</p>
                           </div>
                         )}
                       </div>
                     </div>
                   </>,
                   document.body
                 )}
               </div>

               <div className="text-right hidden md:block min-w-0 max-w-[11rem] lg:max-w-[16rem] xl:max-w-xs">
                  <p className="text-xs text-gray-500 font-medium truncate">{new Date().toLocaleDateString('ar', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                  <p className="text-sm font-bold text-primary truncate">{businessProfile?.businessName || 'ليالي كافيه'}</p>
               </div>
               <img
                  src={resolveAppLogo()}
                  alt={APP_NAME}
                  className="w-10 h-10 rounded-full object-contain bg-white border border-gray-200 p-0.5 shrink-0"
                />
            </div>
        </header>
        <main className={`flex-1 bg-gray-100 ${activeView === 'pos' ? 'overflow-hidden p-3' : 'overflow-auto p-4 md:p-8'}`}>
          {activeView === 'dashboard' && (
          <div className="max-w-7xl mx-auto space-y-8">
            <div>
              <h2 className="text-3xl font-bold text-primary mb-1" style={{ fontFamily: FONT_HEADING }}>نظرة عامة</h2>
              <p className="text-gray-500 text-sm">مرحباً، هذا ملخص نشاط متجرك اليوم.</p>
            </div>
            <div
              className="rounded-xl border border-blue-100 bg-blue-50/80 px-4 py-3 text-xs text-blue-950 space-y-1"
              style={{ fontFamily: FONT_UI }}
              role="note"
            >
              <p className="font-semibold">فترة لوحة التحكم (تقويم)</p>
              <p>{dashboardPeriodInfo.calendarNote}</p>
              <p className="text-blue-800/90">{dashboardPeriodInfo.cashDayNote}</p>
              <p className="text-[10px] text-blue-700/80">
                لا تُقارن أرقام الكاش هنا مع تسوية الشفت دون مراعاة فرق «يوم التقويم» و«يوم الكاش».
              </p>
            </div>
            {(!dashboardKpisComplete || dashboardTodayMetricsLoading) && (
              <div
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                style={{ fontFamily: FONT_UI }}
                role="status"
              >
                {dashboardTodayMetricsLoading
                  ? 'جاري تحميل ملخص اليوم الكامل من الطلبات…'
                  : 'ملخص اليوم غير مكتمل — الأرقام أدناه قد تكون جزئية.'}
              </div>
            )}
            {dashboardKpisComplete && orders.length >= ORDERS_DASHBOARD_LIMIT && (
              <div
                className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs text-blue-900"
                style={{ fontFamily: FONT_UI }}
                role="note"
              >
                القائمة الحية محدودة بـ {ORDERS_DASHBOARD_LIMIT}؛ مؤشرات اليوم من{' '}
                {dashboardTodayMetrics?.loadedCount ?? '—'} طلباً.
              </div>
            )}
            
            {/* Key Metrics Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-5">
              {/* Today's cash collected (order cashPaid) */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700">
                    <Wallet size={24} />
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800">كاش</span>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">مبيعات الكاش</p>
                <h3 className="text-2xl font-bold text-primary">{fmtMoney(displayTodayCash)}</h3>
              </div>

              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-indigo-50 text-indigo-700">
                    <CreditCard size={24} />
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800">فيزا</span>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">مبيعات الفيزا</p>
                <h3 className="text-2xl font-bold text-indigo-700">{fmtMoney(displayTodayCard)}</h3>
                {displayCardSaleCount != null && (
                  <p className="text-[10px] text-gray-400 mt-1">{displayCardSaleCount} عملية بيع فيزا</p>
                )}
                {displayTodayCardDebtRepay > 0 && (
                  <p className="text-[10px] text-indigo-600/80 mt-0.5">
                    تحصيل دين بالفيزا: {fmtMoney(displayTodayCardDebtRepay)}
                  </p>
                )}
              </div>

              {/* Today's debt recorded on orders (debtAmount) */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-red-50 text-red-600">
                    <Users size={24} />
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-red-100 text-red-800">دين</span>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">دين اليوم</p>
                <h3 className="text-2xl font-bold text-red-600">{fmtMoney(displayTodayDebt)}</h3>
                <p className="text-[10px] text-gray-400 mt-1">من طلبات اليوم على حساب العملاء</p>
              </div>

              {/* Total Paid Sales */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-green-50 text-primary">
                    <DollarSign size={24} />
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-green-100 text-green-700">+ Paid</span>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">إجمالي المبيعات</p>
                <h3 className="text-2xl font-bold text-primary">
                  {fmtMoney(displayTotalSales)}
                </h3>
              </div>

              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-sky-50 text-sky-800">
                    <Wallet size={24} />
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-sky-100 text-sky-900">صندوق</span>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">رصيد الصندوق النقدي (متوقع)</p>
                <h3 className="text-2xl font-bold text-primary">
                  {displayRegisterCash != null ? fmtMoney(displayRegisterCash) : '—'}
                </h3>
                <p className="text-[10px] text-gray-400 mt-1">من الوردية المفتوحة — لا يشمل فيزا</p>
              </div>

              {/* Unpaid Sales */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-orange-50 text-accent">
                    <Clock size={24} />
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-orange-100 text-orange-700">معلّق</span>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">طلبات غير مدفوعة</p>
                <h3 className="text-2xl font-bold text-accent">
                  {fmtMoney(displayUnpaidSales)}
                </h3>
              </div>

              {/* Total Transactions */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-blue-50 text-blue-600">
                    <FileText size={24} />
                  </div>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">عدد العمليات</p>
                <h3 className="text-2xl font-bold text-primary">{displayOrderCount}</h3>
              </div>

              {/* Products Sold */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 hover:shadow-lg transition-all duration-300">
                <div className="flex justify-between items-start mb-4">
                  <div className="p-3 rounded-xl bg-purple-50 text-purple-600">
                    <Package size={24} />
                  </div>
                </div>
                <p className="text-gray-500 text-sm font-medium mb-1">المنتجات المباعة</p>
                <h3 className="text-2xl font-bold text-primary">
                  {dashboardOrders.reduce((sum, o) => sum + o.items.reduce((isum, item) => isum + item.quantity, 0), 0)}
                </h3>
              </div>
            </div>

            {/* Secondary Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100">
                <p className="text-gray-400 text-xs uppercase tracking-wider font-bold mb-2">متوسط قيمة العملية</p>
                <p className="text-xl font-bold text-primary">
                  {fmtMoney(dashboardOrders.length > 0 ? dashboardOrders.reduce((sum, o) => sum + o.total, 0) / dashboardOrders.length : 0)}
                </p>
              </div>
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100">
                <p className="text-gray-400 text-xs uppercase tracking-wider font-bold mb-2">متوسط الأصناف / عملية</p>
                <p className="text-xl font-bold text-primary">
                  {(dashboardOrders.length > 0 ? dashboardOrders.reduce((sum, o) => sum + o.items.reduce((isum, item) => isum + item.quantity, 0), 0) / dashboardOrders.length : 0).toFixed(1)}
                </p>
              </div>
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100">
                <p className="text-gray-400 text-xs uppercase tracking-wider font-bold mb-2">أصناف منخفضة المخزون</p>
                <p className="text-xl font-bold text-red-500">{lowStock}</p>
              </div>
            </div>

            {/* Charts & Lists */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Sales Trend */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100 lg:col-span-2">
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-lg font-bold text-primary" style={{ fontFamily: FONT_HEADING }}>اتجاه المبيعات</h3>
                  <span className="text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded-lg">آخر 7 أيام</span>
                </div>
                <div className="h-64 flex items-end justify-between gap-3">
                  {(() => {
                    const weeklyData = weeklySalesChart;
                    const numericSales = weeklyData
                      .map((d) => d.sales)
                      .filter((s) => s != null && Number.isFinite(s));
                    const maxSales = Math.max(...numericSales, 1);

                    return weeklyData.map((day, i) => {
                      const missing =
                        day.summaryState === DAY_SUMMARY_STATE.MISSING_SUMMARY ||
                        day.summaryState === DAY_SUMMARY_STATE.INCOMPLETE_SUMMARY;
                      const height =
                        day.sales != null && Number.isFinite(day.sales)
                          ? (day.sales / maxSales) * 100
                          : 0;
                    return (
                      <div key={i} className="flex flex-col items-center flex-1 group h-full">
                        <div className="relative w-full flex-1 flex justify-center items-end">
                          <div
                            className={`w-full max-w-[40px] rounded-t-lg transition-all duration-300 relative ${
                              missing
                                ? 'bg-gray-200 border border-dashed border-gray-400 opacity-60'
                                : 'bg-primary opacity-80 group-hover:opacity-100'
                            }`}
                            style={{ height: missing ? '8%' : `${height}%`, minHeight: '4px' }}
                          >
                            <div className="absolute -top-10 left-1/2 transform -translate-x-1/2 bg-gray-900 text-white text-[10px] py-1 px-2 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-10 shadow-lg pointer-events-none">
                              {missing
                                ? day.summaryState === DAY_SUMMARY_STATE.INCOMPLETE_SUMMARY
                                  ? `جزئي: ${fmtMoney(day.sales ?? 0)}`
                                  : 'لا ملخص مُغلق'
                                : fmtMoney(day.sales ?? 0)}
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-gray-500 mt-2 font-medium">{day.day}</p>
                      </div>
                    );
                  });
                  })()}
                </div>
              </div>

              {/* Payment Methods */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100">
                <h3 className="text-lg font-bold text-primary mb-6" style={{ fontFamily: FONT_HEADING }}>طرق الدفع</h3>
                <div className="space-y-5">
                  {(() => {
                    const paymentStats =
                      dashboardKpisComplete && authoritativeToday?.paymentStats
                        ? { ...authoritativeToday.paymentStats }
                        : dashboardOrders.filter(o => o.status === 'paid').reduce((acc, order) => {
                            const method = order.paymentMethod || 'غير محدد';
                            acc[method] = (acc[method] || 0) + order.total;
                            return acc;
                          }, {});
                    const total = Object.values(paymentStats).reduce((a, b) => a + b, 0);

                    return Object.entries(paymentStats)
                      .sort(([,a], [,b]) => b - a)
                      .map(([method, amount], idx) => {
                        const percentage = total > 0 ? (amount / total) * 100 : 0;
                        return (
                          <div key={idx}>
                            <div className="flex justify-between text-sm mb-1.5">
                              <span className="text-gray-700 font-medium">{paymentMethodLabel(method)}</span>
                              <span className="text-gray-900 font-bold">{percentage.toFixed(1)}%</span>
                            </div>
                            <div className="w-full bg-gray-100 rounded-full h-2">
                              <div className="bg-accent h-2 rounded-full" style={{ width: `${percentage}%` }}></div>
                            </div>
                            <p className="text-xs text-gray-400 mt-1 text-right">{fmtMoney(amount)}</p>
                          </div>
                        );
                      });
                  })()}
                  {dashboardOrders.filter(o => o.status === 'paid').length === 0 && (
                    <p className="text-gray-400 text-sm text-center py-4">لا بيانات دفع بعد</p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Best Sellers */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100">
                <h3 className="text-lg font-bold text-primary mb-4" style={{ fontFamily: FONT_HEADING }}>الأكثر مبيعاً</h3>
                <div className="overflow-hidden">
                  <table className="w-full">
                    <thead>
                      <tr className="text-left text-xs text-gray-400 uppercase tracking-wider border-b border-gray-100">
                        <th className="pb-3 font-medium">الصنف</th>
                        <th className="pb-3 font-medium text-right">مباع</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {getTopSellingProducts(dashboardOrders).map(([name, qty], idx) => (
                        <tr key={idx} className="group hover:bg-gray-50 transition-colors">
                          <td className="py-3">
                            <div className="flex items-center gap-3">
                              <span className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold ${idx < 3 ? 'bg-primary text-white' : 'bg-gray-100 text-gray-500'}`}>
                                {idx + 1}
                              </span>
                              <span className="text-sm font-medium text-gray-700">{name}</span>
                            </div>
                          </td>
                          <td className="py-3 text-right text-sm font-bold text-primary">{qty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {getTopSellingProducts(dashboardOrders).length === 0 && <p className="text-center text-gray-400 text-sm py-4">لا بيانات مبيعات</p>}
                </div>
              </div>

              {/* Sales by Category */}
              <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-100">
                <h3 className="text-lg font-bold text-primary mb-4" style={{ fontFamily: FONT_HEADING }}>المبيعات حسب القسم</h3>
                <div className="space-y-3">
                  {(() => {
                    const categoryStats = dashboardOrders.filter(o => o.status === 'paid').reduce((acc, order) => {
                      order.items.forEach(item => {
                          const product = products.find(p => p.id === item.id);
                          const cat = product ? product.category : 'أخرى';
                          acc[cat] = (acc[cat] || 0) + (item.price * item.quantity);
                      });
                      return acc;
                    }, {});
                    
                    return Object.entries(categoryStats)
                      .sort(([,a], [,b]) => b - a)
                      .map(([cat, amount], idx) => (
                      <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-100">
                        <div className="flex items-center gap-3">
                          <div className="w-1.5 h-8 bg-primary rounded-full"></div>
                          <div>
                            <p className="text-sm font-bold text-gray-700">{cat}</p>
                            <p className="text-[10px] text-gray-500 uppercase tracking-wide">الإيراد</p>
                          </div>
                        </div>
                        <span className="text-sm font-bold text-primary">{fmtMoney(amount)}</span>
                      </div>
                    ));
                  })()}
                  {dashboardOrders.filter(o => o.status === 'paid').length === 0 && <p className="text-center text-gray-400 text-sm py-4">لا بيانات أقسام</p>}
                </div>
              </div>
            </div>

            {/* Today's Sales Details */}
            <div className="bg-white shadow-md rounded-xl overflow-hidden border border-gray-200">
              <div className="p-5 border-b border-gray-200 bg-gray-50">
                <h3 className="text-lg font-bold text-primary" style={{ fontFamily: FONT_HEADING }}>تفاصيل مبيعات اليوم</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-white border-b border-gray-200">
                      <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">الوقت</th>
                      <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">رقم الطلب</th>
                      <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">العميل</th>
                      <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">الأصناف</th>
                      <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider text-right">الإجمالي</th>
                      <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider text-center">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {orders.filter(o => {
                        if (!o.timestamp) return false;
                        const orderDate = o.timestamp.toDate ? o.timestamp.toDate() : new Date(o.timestamp);
                        return orderDate >= dashboardDayStart;
                    }).sort((a, b) => {
                        const dateA = a.timestamp.toDate ? a.timestamp.toDate() : new Date(a.timestamp);
                        const dateB = b.timestamp.toDate ? b.timestamp.toDate() : new Date(b.timestamp);
                        return dateB - dateA;
                    }).map((order) => {
                      const orderDate = order.timestamp.toDate ? order.timestamp.toDate() : new Date(order.timestamp);
                      return (
                        <tr key={order.id} className="hover:bg-gray-50 transition-colors">
                          <td className="p-4 text-sm text-gray-600">{orderDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</td>
                          <td className="p-4 text-sm font-medium text-primary">#{order.orderNumber || order.id.slice(-4).toUpperCase()}</td>
                          <td className="p-4 text-sm text-gray-900">{order.customer || 'ضيف'}</td>
                          <td className="p-4 text-sm text-gray-600">{order.items.length} items</td>
                          <td className="p-4 text-sm font-bold text-primary text-right">{fmtMoney(order.total)}</td>
                          <td className="p-4 text-center">
                            <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                              order.status === 'paid' ? 'bg-green-100 text-green-700' : 
                              order.status === 'cancelled' ? 'bg-gray-100 text-gray-600' : 'bg-yellow-100 text-yellow-700'
                            }`}>
                              {orderStatusLabel(order.status)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {orders.filter(o => {
                        if (!o.timestamp) return false;
                        const orderDate = o.timestamp.toDate ? o.timestamp.toDate() : new Date(o.timestamp);
                        return orderDate >= dashboardDayStart;
                    }).length === 0 && (
                      <tr>
                        <td colSpan="6" className="p-8 text-center text-gray-400 text-sm">لا مبيعات اليوم</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeView === 'employees' && !isEmployee && dataUid && (
          <Suspense fallback={<p className="text-sm text-gray-500 p-8">جاري تحميل الموظفين…</p>}>
            <EmployeesView
              uid={dataUid}
              staffMembers={staffMembers}
              employeeBenefits={employeeBenefits}
              products={products}
              openShift={openCashShiftDoc}
              theme={theme}
              businessProfile={businessProfile}
              sessionActor={sessionActor}
              openShiftId={openCashShiftDoc?.id || null}
              newIdempotencyKey={newIdempotencyKey}
              vaultBalance={vaultSummary?.balance}
              onRefreshStaff={async () => {
                const snap = await getDocs(
                  query(collection(db, 'users', dataUid, 'staffMembers'), orderBy('name', 'asc'))
                );
                setStaffMembers(uniqueStaffMembersByName(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
              }}
            />
          </Suspense>
        )}

        {activeView === 'settings' && (
          <div className="max-w-7xl mx-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl md:text-3xl text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>إعدادات الحساب</h2>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowSettingsModal(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-primary text-sm font-medium border border-gray-200 hover:bg-gray-50"
                  style={{ fontFamily: FONT_UI }}
                >
                  <Settings size={16} />
                  Store Settings
                </button>
                <button
                  onClick={() => {
                    setProfileForm({
                      businessName: businessProfile?.businessName || '',
                      businessType: businessProfile?.businessType || '',
                      address: businessProfile?.address || '',
                      phone: businessProfile?.phone || '',
                      email: user.email,
                      ownerName: businessProfile?.ownerName || ''
                    });
                    setShowAccountModal(true);
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm hover:opacity-90"
                  style={{ backgroundColor: theme.primary, fontFamily: FONT_UI, fontWeight: 500 }}
                >
                  <User size={16} />
                  تعديل الملف
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl p-5 shadow-md border border-gray-200">
                <h3 className="text-base md:text-lg mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>معلومات المنشأة</h3>
                <div className="space-y-3">
                  <div>
                    <p className="text-xs mb-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>اسم المنشأة</p>
                    <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 500 }}>
                      {businessProfile?.businessName || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>نوع النشاط</p>
                    <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 500 }}>
                      {businessProfile?.businessType || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>الجوال</p>
                    <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 500 }}>
                      {businessProfile?.phone || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>العنوان</p>
                    <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 500 }}>
                      {businessProfile?.address || '-'}
                    </p>
                  </div>
                  <p className="text-[11px] text-gray-500 pt-2">
                    معرّف البيانات (لانضمام الكاشير): <code className="font-mono">{dataUid}</code>
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl p-5 shadow-md border border-gray-200">
                <h3 className="text-base md:text-lg mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
                  أمان الفريق (Spark)
                </h3>
                <div className="space-y-3">
                  <label className="block text-xs text-gray-500">رمز انضمام الكاشير</label>
                  <div className="flex gap-2">
                    <input
                      value={tenantInviteCode}
                      onChange={(e) => setTenantInviteCodeState(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg border text-sm"
                      placeholder="مثال: LY2026"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setTenantInviteCode(dataUid, tenantInviteCode).then(() => alert('تم حفظ الرمز'));
                      }}
                      className="px-3 py-2 rounded-lg text-white text-sm"
                      style={{ backgroundColor: theme.primary }}
                    >
                      حفظ
                    </button>
                  </div>
                  {pendingJoinRequests.length > 0 && (
                    <ul className="text-sm space-y-2 border-t pt-3">
                      {pendingJoinRequests.map((row) => (
                        <li key={row.id} className="flex justify-between items-center gap-2">
                          <span className="truncate text-xs font-mono">{row.authUid}</span>
                          <button
                            type="button"
                            onClick={() => handleApproveJoinRequest(row.authUid)}
                            className="text-xs px-2 py-1 rounded bg-emerald-600 text-white"
                          >
                            موافقة
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-xl p-5 shadow-md border border-gray-200">
                <h3 className="text-base md:text-lg mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>تفاصيل الحساب</h3>
                <div className="space-y-3">
                  <div>
                    <p className="text-xs mb-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>اسم المالك</p>
                    <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 500 }}>
                      {businessProfile?.ownerName || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>البريد الإلكتروني</p>
                    <p className="text-sm" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 500 }}>
                      {user.email}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-2" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>الشعار</p>
                    <img src={resolveAppLogo()} alt={APP_NAME} className="w-20 h-20 object-contain rounded-xl border border-gray-200 bg-white p-1" />
                  </div>
                </div>
              </div>
            </div>

            {userRole === 'admin' && (
              <DisasterRecoveryPanel FONT_UI={FONT_UI} FONT_HEADING={FONT_HEADING} />
            )}

            {!isEmployee && (
              <div className="mt-6 bg-white rounded-xl p-5 shadow-md border border-gray-200">
                <h3 className="text-base md:text-lg mb-2 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
                  حدود استفادة موظفي المقهى (يوم الكاش)
                </h3>
                <p className="text-xs text-gray-500 mb-4">تبدأ فترة الاحتساب من الساعة 12:00 ظهراً وفق إعدادات الصندوق.</p>
                <div className="space-y-2">
                  {staffMembers.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center gap-2 justify-between border-b border-gray-50 py-2">
                      <span className="font-medium text-primary">{s.name}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          defaultValue={s.benefitLimitILS}
                          className="w-24 px-2 py-1.5 rounded-lg border border-gray-200 text-sm"
                          onBlur={async (e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isFinite(v) || v <= 0) return;
                            try {
                              await updateStaffBenefitLimit(dataUid, s.id, v);
                            } catch (err) {
                              alert(err.message);
                            }
                          }}
                        />
                        <span className="text-xs text-gray-500">₪ / يوم كاش</span>
                      </div>
                    </div>
                  ))}
                  {staffMembers.length === 0 && (
                    <p className="text-sm text-gray-400">جاري تحميل الموظفين…</p>
                  )}
                </div>
              </div>
            )}

            <div className="mt-6 bg-white rounded-xl p-5 shadow-md border border-gray-200">
              <h3 className="text-base md:text-lg mb-2 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
                مراقبة قراءات Firestore (جلسة التطبيق)
              </h3>
              <p className="text-xs text-gray-500 mb-3">
                للتشخيص فقط — قارن مع Firebase Console. لا تُسجَّل بيانات عملاء.
              </p>
              {(() => {
                const m = getFirestoreReadMetrics();
                return (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs" style={{ fontFamily: FONT_UI }}>
                    <div className="p-2 rounded-lg bg-gray-50">
                      <div className="text-gray-500">طلبات Query</div>
                      <div className="font-semibold text-primary">{m.queryRequests}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-gray-50">
                      <div className="text-gray-500">مستندات مُرجَعة</div>
                      <div className="font-semibold text-primary">{m.documentsReturned}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-gray-50">
                      <div className="text-gray-500">قراءات قابلة للفوترة (تقدير جلسة)</div>
                      <div className="font-semibold text-primary">{m.billableDocumentReads}</div>
                      <div className="text-[10px] text-gray-400">ليست بديل Firebase Console</div>
                    </div>
                    <div className="p-2 rounded-lg bg-gray-50">
                      <div className="text-gray-500">Cache hit rate</div>
                      <div className="font-semibold text-primary">
                        {m.cacheHitRate == null ? '—' : `${Math.round(m.cacheHitRate * 100)}%`}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-gray-50">
                      <div className="text-gray-500">Listeners نشطة (SDK)</div>
                      <div className="font-semibold text-primary">{m.activeRealtimeListeners}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-gray-50">
                      <div className="text-gray-500">Shared pools</div>
                      <div className="font-semibold text-primary">{getActiveSharedListenerCount?.() ?? 0}</div>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="mt-6 bg-white rounded-xl p-5 shadow-md border border-gray-200">
              <h3 className="text-base md:text-lg mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>إحصائيات</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center p-3 rounded-xl" style={{ backgroundColor: '#f3f4f6' }}>
                  <p className="text-2xl mb-1" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                    {products.length}
                  </p>
                  <p className="text-xs" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>المنتجات</p>
                </div>
                <div className="text-center p-3 rounded-xl" style={{ backgroundColor: '#f3f4f6' }}>
                  <p className="text-2xl mb-1" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                    {settingsOrdersCount ?? orders.length}
                  </p>
                  <p className="text-xs" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>إجمالي الطلبات</p>
                </div>
                <div className="text-center p-3 rounded-xl" style={{ backgroundColor: '#f3f4f6' }}>
                  <p className="text-2xl mb-1" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                    {fmtMoney(orders.filter(o => o.status === 'paid').reduce((sum, o) => sum + o.total, 0))}
                  </p>
                  <p className="text-xs" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>إجمالي الإيرادات</p>
                </div>
                <div className="text-center p-3 rounded-xl" style={{ backgroundColor: '#f3f4f6' }}>
                  <p className="text-2xl mb-1" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                    {fmtMoney(totalProfit)}
                  </p>
                  <p className="text-xs" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>إجمالي الربح</p>
                </div>
              </div>
            </div>

            {!isEmployee && (
              <div className="mt-6 bg-white rounded-xl p-5 shadow-md border border-red-200 bg-red-50/30">
                <h3 className="text-base md:text-lg mb-2 text-red-800" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
                  تهيئة النظام
                </h3>
                <p className="text-xs text-gray-600 mb-4 leading-relaxed" style={{ fontFamily: FONT_UI }}>
                  حذف المبيعات والصندوق والخزنة والعملاء والمصروفات وسجل الاستفادات — مع الإبقاء على الأصناف وصورها وأسماء الموظفين وحد الاستفادة لكل موظف.
                </p>
                <button
                  type="button"
                  onClick={() => setShowSystemResetModal(true)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-red-700 hover:bg-red-800 transition-colors"
                  style={{ fontFamily: FONT_UI }}
                >
                  تهيئة النظام بالكامل…
                </button>
              </div>
            )}
          </div>
        )}

        {(activeView === 'expenses' || activeView === 'purchases' || activeView === 'traders') && (() => {
          const summarySection = financeTab === 'purchases' ? 'purchase' : 'operating';
          const summaryExpenses = financeTab === 'traders'
            ? []
            : expenses.filter((e) => resolveExpenseSection(e) === summarySection);
          const pageTitle =
            currentView === 'purchases' ? 'المشتريات' : currentView === 'traders' ? 'التجار' : 'المصروفات';
          const allTotal = sumReportExpenses(summaryExpenses);
          const monthTotal = sumReportExpenses(
            summaryExpenses.filter((e) => {
              const d = parseExpenseDate(e);
              if (!d) return false;
              const now = new Date();
              return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
            })
          );
          const isPurchaseView = financeTab === 'purchases';
          const isOperatingView = financeTab === 'operating';

          return (
          <div className="max-w-7xl mx-auto" dir="rtl">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
              <h2 className="text-3xl font-bold text-primary" style={{ fontFamily: FONT_HEADING }}>{pageTitle}</h2>
              <div className="flex gap-2 flex-wrap">
                {financeTab === 'traders' && (
                  <button
                    type="button"
                    onClick={() => setShowSupplierModal(true)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all"
                    style={{ backgroundColor: theme.accent, fontFamily: FONT_UI }}
                  >
                    <Plus size={16} />
                    إضافة تاجر
                  </button>
                )}
                {isOperatingView && (
                  <button
                    type="button"
                    onClick={() => openExpenseModalForSection('operating')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all"
                    style={{ backgroundColor: theme.accent, fontFamily: FONT_UI }}
                  >
                    <Plus size={16} />
                    إضافة مصروف
                  </button>
                )}
                {isPurchaseView && (
                  <button
                    type="button"
                    onClick={() => openExpenseModalForSection('purchase')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all"
                    style={{ backgroundColor: theme.accent, fontFamily: FONT_UI }}
                  >
                    <Plus size={16} />
                    إضافة مشتريات
                  </button>
                )}
              </div>
            </div>

            {financeTab === 'traders' ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
                  <div className="bg-white rounded-2xl p-6 shadow-md border border-gray-100">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="p-2 bg-blue-50 rounded-xl text-blue-500"><Users size={20} /></div>
                      <p className="text-sm text-gray-500 font-medium">عدد التجار</p>
                    </div>
                    <p className="text-2xl text-primary" style={{ fontFamily: FONT_UI, fontWeight: 700 }}>{activeSuppliers.length}</p>
                  </div>
                  <div className="bg-gradient-to-br from-amber-50 via-white to-white rounded-2xl p-6 shadow-md border border-amber-100">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="p-2 bg-amber-100/80 rounded-xl text-amber-700"><Landmark size={20} /></div>
                      <p className="text-sm font-semibold text-amber-900/90">إجمالي المستحق للتجار</p>
                    </div>
                    <p className="text-2xl md:text-3xl font-bold text-amber-800 tabular-nums" style={{ fontFamily: FONT_UI }}>
                      {fmtMoney(totalOutstandingSupplierPayable)}
                    </p>
                    <p className="text-[11px] text-gray-500 mt-2">ديون يجب دفعها للتجار حالياً (مشتريات − دفعات + أرصدة افتتاحية)</p>
                  </div>
                  <div className="bg-white rounded-2xl p-6 shadow-md border border-gray-100">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="p-2 bg-orange-50 rounded-xl text-orange-500"><ShoppingBag size={20} /></div>
                      <p className="text-sm text-gray-500 font-medium">إجمالي المشتريات</p>
                    </div>
                    <p className="text-2xl text-primary" style={{ fontFamily: FONT_UI, fontWeight: 700 }}>
                      {tradersPurchasePartial ? `≈ ${fmtMoney(tradersPurchaseTotal)}` : fmtMoney(tradersPurchaseTotal)}
                    </p>
                    {tradersPurchasePartial && (
                      <p className="text-[10px] text-amber-700 mt-1" role="note">
                        رقم تقريبي من أحدث 400 مصروف فقط — ليس إجمالي مشتريات تاريخية كاملاً.
                      </p>
                    )}
                  </div>
                </div>
                <div className="bg-white shadow-md rounded-xl overflow-hidden border border-gray-200">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-gray-100 border-b border-gray-300">
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">اسم التاجر</th>
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">مستحق</th>
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">جهة الاتصال</th>
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">الجوال</th>
                          <th className="p-3 text-xs font-bold text-gray-700 text-right">البريد</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {activeSuppliers.map((s) => {
                          const due = resolveSupplierOutstandingBalance(s, null, s.id);
                          return (
                          <tr
                            key={s.id}
                            className="hover:bg-blue-50 transition-colors cursor-pointer"
                            onClick={() => setSelectedSupplierId(s.id)}
                          >
                            <td className="p-3 text-sm font-medium text-gray-900 border-r border-gray-200">{s.name}</td>
                            <td className="p-3 text-sm font-semibold text-red-600 border-r border-gray-200">{fmtMoney(due)}</td>
                            <td className="p-3 text-sm text-gray-600 border-r border-gray-200">{s.contactPerson || '—'}</td>
                            <td className="p-3 text-sm text-gray-600 border-r border-gray-200">{s.phone || '—'}</td>
                            <td className="p-3 text-sm text-gray-600">{s.email || '—'}</td>
                          </tr>
                          );
                        })}
                        {activeSuppliers.length === 0 && (
                          <tr>
                            <td colSpan={5} className="p-8 text-center text-gray-500 text-sm bg-gray-50">لا يوجد تجار — أضف تاجراً لتسجيل المشتريات والدفعات</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
                  <div className="bg-white rounded-2xl p-6 shadow-md border border-gray-100">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="p-2 bg-red-50 rounded-xl text-red-500"><TrendingDown size={20} /></div>
                      <p className="text-sm text-gray-500 font-medium">{isPurchaseView ? 'إجمالي المشتريات' : 'إجمالي المصروفات'}</p>
                    </div>
                    <p className="text-2xl text-primary" style={{ fontFamily: FONT_UI, fontWeight: 700 }}>{fmtMoney(allTotal)}</p>
                  </div>
                  <div className="bg-white rounded-2xl p-6 shadow-md border border-gray-100">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="p-2 bg-orange-50 rounded-xl text-orange-500"><Calendar size={20} /></div>
                      <p className="text-sm text-gray-500 font-medium">هذا الشهر</p>
                    </div>
                    <p className="text-2xl text-primary" style={{ fontFamily: FONT_UI, fontWeight: 700 }}>{fmtMoney(monthTotal)}</p>
                  </div>
                  <div className="bg-white rounded-2xl p-6 shadow-md border border-gray-100">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="p-2 bg-blue-50 rounded-xl text-blue-500"><FileText size={20} /></div>
                      <p className="text-sm text-gray-500 font-medium">عدد العمليات</p>
                    </div>
                    <p className="text-2xl text-primary" style={{ fontFamily: FONT_UI, fontWeight: 700 }}>{summaryExpenses.length}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 mb-4">
                  {['all', 'today', 'yesterday', 'lastWeek', 'lastMonth', 'custom'].map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setExpenseFilter(filter)}
                      className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                        expenseFilter === filter ? 'text-white' : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                      }`}
                      style={expenseFilter === filter ? { backgroundColor: theme.primary, fontFamily: FONT_UI } : { fontFamily: FONT_UI }}
                    >
                      {expenseFilterLabel(filter)}
                    </button>
                  ))}
                </div>

                {expenseFilter === 'custom' && (
                  <div className="bg-white p-4 rounded-xl border border-gray-200 mb-5 flex flex-wrap gap-4 items-end">
                    <div>
                      <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>من تاريخ</label>
                      <input
                        type="date"
                        value={expenseCustomDateRange.start}
                        onChange={(e) => setExpenseCustomDateRange((prev) => ({ ...prev, start: e.target.value }))}
                        className="px-3 py-2 rounded-xl border border-gray-200 outline-none text-sm"
                        style={{ fontFamily: FONT_UI }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>إلى تاريخ</label>
                      <input
                        type="date"
                        value={expenseCustomDateRange.end}
                        onChange={(e) => setExpenseCustomDateRange((prev) => ({ ...prev, end: e.target.value }))}
                        className="px-3 py-2 rounded-xl border border-gray-200 outline-none text-sm"
                        style={{ fontFamily: FONT_UI }}
                      />
                    </div>
                  </div>
                )}

                <div className="bg-white shadow-md rounded-xl overflow-hidden border border-gray-200">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-gray-100 border-b border-gray-300">
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">التاريخ</th>
                          {isOperatingView && (
                            <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">النوع</th>
                          )}
                          {isOperatingView && (
                            <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">مصدر الصرف</th>
                          )}
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">البيان</th>
                          {isPurchaseView && (
                            <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">التاجر</th>
                          )}
                          {isPurchaseView && (
                            <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-right">الدفع</th>
                          )}
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-left">المبلغ</th>
                          <th className="p-3 text-xs font-bold text-gray-700 border-r border-gray-300 text-center">إيصال</th>
                          <th className="p-3 text-xs font-bold text-gray-700 text-center">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {getFilteredExpenses().map((expense) => (
                          <tr key={expense.id} className="hover:bg-blue-50 transition-colors">
                            <td className="p-3 text-sm text-gray-900 border-r border-gray-200 font-medium">
                              {parseExpenseDate(expense)?.toLocaleDateString('ar') || '—'}
                            </td>
                            {isOperatingView && (
                              <td className="p-3 text-sm text-gray-900 border-r border-gray-200">
                                <span className="px-2 py-1 rounded-md bg-gray-100 text-gray-700 text-xs font-medium border border-gray-300">
                                  {expenseCategoryLabel(expense.category)}
                                </span>
                              </td>
                            )}
                            {isOperatingView && (
                              <td className="p-3 text-sm text-gray-600 border-r border-gray-200">
                                {fmtExpenseSource(expense)}
                              </td>
                            )}
                            <td className="p-3 text-sm text-gray-600 border-r border-gray-200">{expense.description || '—'}</td>
                            {isPurchaseView && (
                              <td className="p-3 text-sm text-gray-600 border-r border-gray-200">
                                {suppliers.find((s) => s.id === expense.supplierId)?.name || '—'}
                              </td>
                            )}
                            {isPurchaseView && (
                              <td className="p-3 text-sm text-gray-600 border-r border-gray-200">
                                <span className="text-xs text-gray-700">{purchasePaymentMethodLabel(expense.paymentMethod)}</span>
                              </td>
                            )}
                            <td className="p-3 text-sm font-bold text-gray-900 text-left border-r border-gray-200">
                              {fmtMoney(parseFloat(expense.amount))}
                            </td>
                            <td className="p-3 text-center border-r border-gray-200">
                              {expense.receiptUrl ? (
                                <a href={expense.receiptUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800 hover:underline text-xs font-medium inline-flex items-center gap-1">
                                  <FileText size={12} /> عرض
                                </a>
                              ) : (
                                <span className="text-gray-400 text-xs">—</span>
                              )}
                            </td>
                            <td className="p-3 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleEditExpense(expense)}
                                  className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition-colors"
                                  title="تعديل"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteExpense(expense.id)}
                                  className="p-1.5 rounded hover:bg-red-100 text-red-500 transition-colors"
                                  title="حذف"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {getFilteredExpenses().length === 0 && (
                          <tr>
                            <td colSpan={isPurchaseView ? 7 : isOperatingView ? 8 : 6} className="p-8 text-center text-gray-500 text-sm bg-gray-50">
                              {isPurchaseView ? 'لا توجد مشتريات في هذه الفترة' : 'لا توجد مصروفات في هذه الفترة'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {isOperatingView && (
                  <EmployeeBenefitsPanel
                    benefits={employeeBenefits}
                    staffMembers={staffMembers}
                    openShift={openCashShiftDoc}
                    onCancel={handleCancelEmployeeBenefit}
                    busy={uploadProgress}
                  />
                )}
              </>
            )}
          </div>
          );
        })()}

        {activeView === 'reports' && (
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
              <h2 className="text-2xl md:text-3xl text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>التقارير</h2>
              
              <div className="flex flex-wrap gap-2">
                {['today', 'yesterday', 'lastWeek', 'lastMonth', 'all', 'custom'].map(filter => (
                  <button
                    key={filter}
                    onClick={() => setReportFilter(filter)}
                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                      reportFilter === filter 
                        ? 'text-white' 
                        : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                    }`}
                    style={reportFilter === filter ? { backgroundColor: theme.primary, fontFamily: FONT_UI } : { fontFamily: FONT_UI }}
                  >
                    {reportFilterLabel(filter)}
                  </button>
                ))}
              </div>
            </div>

            {reportFilter === 'custom' && (
              <div className="bg-white p-4 rounded-xl border border-gray-200 mb-5 flex flex-wrap gap-4 items-end">
                <div>
                  <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>من تاريخ</label>
                  <input
                    type="date"
                    value={reportCustomDates.start}
                    onChange={(e) => setReportCustomDates(prev => ({ ...prev, start: e.target.value }))}
                    className="px-3 py-2 rounded-xl border border-gray-200 outline-none text-sm"
                    style={{ fontFamily: FONT_UI }}
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>إلى تاريخ</label>
                  <input
                    type="date"
                    value={reportCustomDates.end}
                    onChange={(e) => setReportCustomDates(prev => ({ ...prev, end: e.target.value }))}
                    className="px-3 py-2 rounded-xl border border-gray-200 outline-none text-sm"
                    style={{ fontFamily: FONT_UI }}
                  />
                </div>
              </div>
            )}
            
            {(() => {
              const reportCoverage = describeReportDataCoverage({
                reportFilter,
                reportCustomDates,
                ordersLoadedCount: orders.length,
                ordersQueryLimit: ORDERS_REPORTS_LIMIT,
                expensesLoadedCount: expenses.length,
                expensesQueryLimit: 800,
              });
              const reportsPartialWarning = reportCoverage.partial;

              const now = new Date();
              const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
              const yesterdayStart = new Date(todayStart);
              yesterdayStart.setDate(yesterdayStart.getDate() - 1);
              const yesterdayEnd = new Date(todayStart);
              yesterdayEnd.setMilliseconds(-1);
              const lastWeekStart = new Date(todayStart);
              lastWeekStart.setDate(lastWeekStart.getDate() - 6);
              const lastMonthStart = new Date(todayStart);
              lastMonthStart.setDate(lastMonthStart.getDate() - 29);

              const filterDate = (date) => {
                if (!date) return false;
                const itemDate = date.toDate ? date.toDate() : new Date(date);
                
                switch (reportFilter) {
                  case 'today':
                    return itemDate >= todayStart;
                  case 'yesterday':
                    return itemDate >= yesterdayStart && itemDate <= yesterdayEnd;
                  case 'lastWeek':
                    return itemDate >= lastWeekStart;
                  case 'lastMonth':
                    return itemDate >= lastMonthStart;
                  case 'custom':
                    if (reportCustomDates.start && reportCustomDates.end) {
                      const [sY, sM, sD] = reportCustomDates.start.split('-').map(Number);
                      const [eY, eM, eD] = reportCustomDates.end.split('-').map(Number);
                      const start = new Date(sY, sM - 1, sD);
                      const end = new Date(eY, eM - 1, eD);
                      end.setHours(23, 59, 59, 999);
                      return itemDate >= start && itemDate <= end;
                    }
                    return true;
                  case 'all':
                  default:
                    return true;
                }
              };

              const filteredOrders = orders.filter(o => o.status === 'paid' && filterDate(o.timestamp));
              const filteredExpenses = expenses.filter(e => filterDate(e.date));
              const psReport = summarizePlaystationSessions(
                playstationSessions,
                filterDate,
                playstationSettings.electricityCostPerHour
              );
              
              const totalRevenue = filteredOrders.reduce((sum, o) => sum + o.total, 0);
              const totalDiscounts = filteredOrders.reduce((sum, o) => sum + (o.discountAmount || 0), 0);
              const totalComplimentsValue = filteredOrders.filter(o => o.paymentMethod === 'Compliment').reduce((sum, o) => sum + (o.subtotal || 0), 0);
              
              const netSales = totalRevenue;
              const totalCost = filteredOrders.reduce((sum, o) => sum + (o.cost || 0), 0);
              const grossProfit = netSales - totalCost;
              const totalExpenses = sumReportExpenses(filteredExpenses);
              const netProfit = grossProfit - totalExpenses;
              
              const totalTransactions = filteredOrders.length;
              const totalItemsSoldPeriod = filteredOrders.reduce((sum, o) => sum + o.items.reduce((isum, item) => isum + item.quantity, 0), 0);
              const avgTransactionValue = totalTransactions > 0 ? netSales / totalTransactions : 0;
              const grossProfitMargin = netSales > 0 ? (grossProfit / netSales) * 100 : 0;
              const netProfitMargin = netSales > 0 ? (netProfit / netSales) * 100 : 0;

              // Sales by Payment Method
              const salesByPaymentMethod = {};
              filteredOrders.forEach(order => {
                const method = order.paymentMethod || 'غير محدد';
                salesByPaymentMethod[method] = (salesByPaymentMethod[method] || 0) + order.total;
              });

              // Top Selling Products Calculation
              const productSales = {};
              filteredOrders.forEach(order => {
                order.items.forEach(item => {
                  if (!productSales[item.name]) productSales[item.name] = 0;
                  productSales[item.name] += item.quantity;
                });
              });
              const sortedProducts = Object.entries(productSales)
                .sort(([,a], [,b]) => b - a)
                .slice(0, 5);

              // Detailed Product Sales
              const productSalesDetails = {};
              filteredOrders.forEach(order => {
                order.items.forEach(item => {
                  if (!productSalesDetails[item.name]) {
                    productSalesDetails[item.name] = { quantity: 0, revenue: 0 };
                  }
                  productSalesDetails[item.name].quantity += item.quantity;
                  productSalesDetails[item.name].revenue += (item.price * item.quantity);
                });
              });
              const sortedProductDetails = Object.entries(productSalesDetails)
                .sort(([,a], [,b]) => b.quantity - a.quantity);

              // Sales by Category
              const getSalesByCategory = () => {
                const categorySales = {};
                let totalSales = 0;

                filteredOrders.forEach(order => {
                  order.items.forEach(item => {
                    const product = products.find(p => p.id === item.id);
                    const category = product ? product.category : 'أخرى';
                    
                    if (!categorySales[category]) categorySales[category] = 0;
                    categorySales[category] += (item.price * item.quantity);
                    totalSales += (item.price * item.quantity);
                  });
                });

                return Object.entries(categorySales)
                  .map(([category, amount]) => ({
                    category,
                    amount,
                    percentage: totalSales > 0 ? (amount / totalSales) * 100 : 0
                  }))
                  .sort((a, b) => b.amount - a.amount);
              };
              const salesByCategory = getSalesByCategory();

              const handleExportPdf = async () => {
                if (reportPdfLoading) return;
                setReportPdfLoading(true);
                try {
                  await downloadBusinessReportPdf({
                    business: businessProfile,
                    periodLabel: reportFilterLabel(reportFilter),
                    fmtMoney,
                    paymentMethodLabel,
                    expenseCategoryLabel,
                    totalRevenue,
                    netSales,
                    totalCost,
                    grossProfit,
                    grossProfitMargin,
                    totalExpenses,
                    netProfit,
                    netProfitMargin,
                    totalTransactions,
                    totalItemsSoldPeriod,
                    avgTransactionValue,
                    totalDiscounts,
                    totalComplimentsValue,
                    salesByPaymentMethod,
                    salesByCategory,
                    sortedProducts,
                    sortedProductDetails,
                    filteredExpenses,
                  });
                } catch (e) {
                  alert(e.message || 'تعذّر إنشاء ملف PDF');
                } finally {
                  setReportPdfLoading(false);
                }
              };

              const handleExport = () => {
                const csvContent = [
                  ['تقرير المبيعات', `الفترة: ${reportFilterLabel(reportFilter)}`],
                  ['تاريخ التقرير', new Date().toLocaleString()],
                  [],
                  ['ملخص المؤشرات'],
                  ['إجمالي الإيرادات', totalRevenue],
                  ['صافي المبيعات', netSales],
                  ['إجمالي التكلفة', totalCost],
                  ['إجمالي الربح', grossProfit],
                  ['إجمالي المصروفات', totalExpenses],
                  ['صافي الربح', netProfit],
                  [],
                  ['مؤشرات الأداء'],
                  ['عدد العمليات', totalTransactions],
                  ['إجمالي الأصناف المباعة', totalItemsSoldPeriod],
                  ['متوسط قيمة العملية', avgTransactionValue],
                  ['هامش إجمالي الربح', `${grossProfitMargin.toFixed(2)}%`],
                  ['هامش صافي الربح', `${netProfitMargin.toFixed(2)}%`],
                  [],
                  ['إجمالي الخصومات', totalDiscounts],
                  [],
                  ...(psReport.sessionCount > 0
                    ? [
                        ['البلايستيشن'],
                        ['عدد الجلسات', psReport.sessionCount],
                        ['ساعات التشغيل', psReport.totalHours],
                        ['الإيراد', psReport.revenue],
                        ['تكلفة الكهرباء', psReport.electricity],
                        ['الصافي بعد الكهرباء', psReport.net],
                        [],
                      ]
                    : []),
                  ['المبيعات حسب طريقة الدفع'],
                  ['الطريقة', 'المبلغ'],
                  ...Object.entries(salesByPaymentMethod).map(([method, amount]) => [paymentMethodLabel(method), amount]),
                  [],
                  ['الأكثر مبيعاً'],
                  ['الصنف', 'الكمية'],
                  ...sortedProducts,
                  [],
                  ['قائمة المصروفات'],
                  ['التاريخ', 'الفئة', 'البيان', 'المبلغ'],
                  ...filteredExpenses.map(e => [
                    e.date && (e.date.toDate ? e.date.toDate().toLocaleDateString() : new Date(e.date).toLocaleDateString()),
                    expenseCategoryLabel(e.category),
                    e.description || '-',
                    e.amount
                  ])
                ].map((e) => e.join(',')).join('\n');

                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                const link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = `sales_report_${new Date().toISOString().split('T')[0]}.csv`;
                link.click();
              };

              return (
                <>
                  {reportsPartialWarning && (
                    <div
                      className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 space-y-1"
                      style={{ fontFamily: FONT_UI }}
                      role="status"
                    >
                      <p>{reportCoverage.message}</p>
                      {reportCoverage.expensesNote && (
                        <p className="text-xs text-amber-800">{reportCoverage.expensesNote}</p>
                      )}
                      <p className="text-[10px] text-amber-700">
                        محمّل للتقرير: {reportCoverage.ordersLoadedCount} طلب (حد {reportCoverage.ordersQueryLimit}) — الفترة: {reportCoverage.bounds.label}
                      </p>
                      {reportCoverage.ordersCapped && (
                        <button
                          type="button"
                          disabled={ordersLoadMoreBusy}
                          onClick={handleLoadMoreReportsOrders}
                          className="mt-2 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                        >
                          {ordersLoadMoreBusy ? 'جاري التحميل…' : 'تحميل المزيد من الطلبات للتقرير'}
                        </button>
                      )}
                    </div>
                  )}
                  <div className="flex justify-end mb-6 gap-2 flex-wrap">
                    <button 
                      onClick={handleExportPdf}
                      disabled={reportPdfLoading}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium hover:opacity-90 transition-all disabled:opacity-50"
                      style={{ fontFamily: FONT_UI }}
                    >
                      <Download size={16} />
                      {reportPdfLoading ? 'جاري إنشاء PDF…' : 'تصدير PDF'}
                    </button>
                    <button 
                      onClick={handleExport}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-white text-sm font-medium hover:opacity-90 transition-all"
                      style={{ fontFamily: FONT_UI }}
                    >
                      <Download size={16} />
                      تصدير CSV
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 mb-8">
                    <div
                      className="bg-gradient-to-br from-rose-50 via-white to-white rounded-xl p-4 shadow-md border border-rose-100/80 relative overflow-hidden"
                      role="status"
                      aria-label={`إجمالي ديون العملاء ${fmtMoney(totalOutstandingCustomerDebt)}`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <p className="text-xs font-semibold text-rose-900/90" style={{ fontFamily: FONT_UI }}>
                          إجمالي ديون العملاء
                        </p>
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-100/80 text-rose-600 shrink-0">
                          <Users size={16} aria-hidden />
                        </span>
                      </div>
                      <p className="text-2xl md:text-3xl font-bold text-rose-700 tabular-nums" style={{ fontFamily: FONT_UI }}>
                        {fmtMoney(totalOutstandingCustomerDebt)}
                      </p>
                      <p className="text-[10px] text-gray-500 mt-2 leading-relaxed" style={{ fontFamily: FONT_UI }}>
                        رصيد مستحق حالياً على {customersWithDebtCount} عميل — لا يتأثر بفلتر التقرير
                        {customerDebtSummary.loading ? ' · جاري التحديث…' : ''}
                        {!customerDebtSummary.complete && !customerDebtSummary.loading
                          ? ' · الملخص غير مكتمل — راجع الفهارس'
                          : ''}
                        {customerDebtSummary.error ? ` · ${customerDebtSummary.error}` : ''}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">إجمالي المبيعات</p>
                      <p className="text-2xl font-bold text-primary">
                        {fmtMoney(netSales)}
                      </p>
                      <p className="text-[10px] text-gray-400 mt-1">أسعار الأصناف فقط — بدون ضريبة</p>
                    </div>
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">إجمالي الربح</p>
                      <p className="text-2xl font-bold text-primary">
                        {fmtMoney(grossProfit)}
                      </p>
                      <p className="text-[10px] text-gray-400 mt-1">Margin: {grossProfitMargin.toFixed(1)}%</p>
                    </div>
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">إجمالي المصروفات</p>
                      <p className="text-2xl font-bold text-orange-600">
                        {fmtMoney(totalExpenses)}
                      </p>
                      <p className="text-[10px] text-gray-400 mt-1">OpEx + COGS: {fmtMoney((totalExpenses + totalCost))}</p>
                    </div>
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">صافي الربح</p>
                      <p className={`text-2xl font-bold ${netProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {fmtMoney(netProfit)}
                      </p>
                      <p className="text-[10px] text-gray-400 mt-1">Margin: {netProfitMargin.toFixed(1)}%</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">عدد العمليات</p>
                      <p className="text-xl font-bold text-primary">
                        {totalTransactions}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">إجمالي الأصناف المباعة</p>
                      <p className="text-xl font-bold text-primary">
                        {totalItemsSoldPeriod}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">متوسط قيمة العملية</p>
                      <p className="text-xl font-bold text-primary">
                        {fmtMoney(avgTransactionValue)}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">إجمالي الخصومات</p>
                      <p className="text-xl font-bold text-red-500">
                        - {fmtMoney(totalDiscounts)}
                      </p>
                    </div>
                    {totalComplimentsValue > 0 && (
                    <div className="bg-white rounded-xl p-4 shadow-md border border-gray-200">
                      <p className="text-xs mb-1 text-gray-500">طلبات مجانية (سابقة)</p>
                      <p className="text-xl font-bold text-accent">
                        {fmtMoney(totalComplimentsValue)}
                      </p>
                      <p className="text-[10px] text-gray-400 mt-1">{filteredOrders.filter(o => o.paymentMethod === 'Compliment').length} طلب</p>
                    </div>
                    )}
                  </div>

                  {(psReport.sessionCount > 0 || timeProducts.length > 0) && (
                    <div className="bg-white rounded-xl p-5 shadow-md border border-gray-200 mb-8" style={{ fontFamily: FONT_UI }}>
                      <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
                        <h3 className="text-lg md:text-xl font-bold text-primary" style={{ fontFamily: FONT_HEADING }}>البلايستيشن</h3>
                        <p className="text-[11px] text-gray-400">الكهرباء محسوبة بسعر الساعة وقت إنهاء كل جلسة</p>
                      </div>
                      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-xs text-gray-500">عدد الجلسات</p>
                          <p className="text-xl font-bold text-primary">{psReport.sessionCount}</p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-xs text-gray-500">ساعات التشغيل</p>
                          <p className="text-xl font-bold text-primary">{formatDuration(psReport.totalMinutes)}</p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-xs text-gray-500">الإيراد</p>
                          <p className="text-xl font-bold text-primary">{fmtMoney(psReport.revenue)}</p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-xs text-gray-500">تكلفة الكهرباء</p>
                          <p className="text-xl font-bold text-orange-600">- {fmtMoney(psReport.electricity)}</p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-3 col-span-2 lg:col-span-1">
                          <p className="text-xs text-gray-500">الصافي بعد الكهرباء</p>
                          <p className={`text-xl font-bold ${psReport.net >= 0 ? 'text-green-600' : 'text-red-600'}`}>{fmtMoney(psReport.net)}</p>
                        </div>
                      </div>
                      {psReport.unbilledCount > 0 && (
                        <p className="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          {psReport.unbilledCount} جلسة منتهية لم تُضف لفاتورة بعد ({fmtMoney(psReport.unbilledValue)}) — غير محسوبة في الإيراد.
                        </p>
                      )}
                      {psReport.byStation.length > 1 && (
                        <div className="mt-4 overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-xs text-gray-500 border-b border-gray-100">
                                <th className="text-start py-2 font-medium">الجهاز</th>
                                <th className="text-start py-2 font-medium">الجلسات</th>
                                <th className="text-start py-2 font-medium">المدة</th>
                                <th className="text-start py-2 font-medium">الإيراد</th>
                                <th className="text-start py-2 font-medium">الكهرباء</th>
                              </tr>
                            </thead>
                            <tbody>
                              {psReport.byStation.map((row) => (
                                <tr key={row.station} className="border-b border-gray-50 last:border-0">
                                  <td className="py-2 font-medium text-primary">{row.station}</td>
                                  <td className="py-2">{row.sessions}</td>
                                  <td className="py-2">{formatDuration(row.minutes)}</td>
                                  <td className="py-2">{fmtMoney(row.revenue)}</td>
                                  <td className="py-2 text-orange-600">{fmtMoney(row.electricity)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Sales by Category Chart */}
                  <div className="bg-white rounded-xl p-6 shadow-md border border-gray-200 mb-6">
                    <h3 className="text-lg md:text-xl font-bold mb-4 text-primary" style={{ fontFamily: FONT_HEADING }}>المبيعات حسب القسم</h3>
                    <div className="space-y-4">
                      {salesByCategory.length > 0 ? salesByCategory.map((data, i) => (
                        <div key={i}>
                          <div className="flex justify-between text-sm mb-1">
                            <span className="font-medium text-gray-700">{data.category}</span>
                            <span className="font-bold text-primary">{fmtMoney(data.amount)} ({data.percentage.toFixed(1)}%)</span>
                          </div>
                          <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
                            <div 
                              className="h-full rounded-full bg-accent" 
                              style={{ width: `${data.percentage}%` }}
                            ></div>
                          </div>
                        </div>
                      )) : (
                        <div className="text-center text-gray-400 py-8">لا بيانات مبيعات لهذه الفترة</div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white rounded-xl p-6 shadow-md border border-gray-200">
                      <h3 className="text-lg md:text-xl font-bold mb-4 text-primary" style={{ fontFamily: FONT_HEADING }}>المبيعات حسب طريقة الدفع</h3>
                      <div className="space-y-4">
                        {Object.entries(salesByPaymentMethod).sort(([,a], [,b]) => b - a).map(([method, amount], idx) => (
                          <div key={idx} className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-2 h-2 rounded-full bg-primary"></div>
                              <span className="text-sm font-medium text-gray-700">{paymentMethodLabel(method)}</span>
                            </div>
                            <span className="text-sm font-bold text-primary">{fmtMoney(amount)}</span>
                          </div>
                        ))}
                        {Object.keys(salesByPaymentMethod).length === 0 && <p className="text-sm text-gray-400 text-center">لا بيانات مبيعات</p>}
                      </div>
                    </div>

                    <div className="bg-white rounded-xl p-6 shadow-md border border-gray-200">
                      <h3 className="text-lg md:text-xl font-bold mb-4 text-primary" style={{ fontFamily: FONT_HEADING }}>الأكثر مبيعاً</h3>
                      <div className="space-y-4">
                        {sortedProducts.map(([name, qty], idx) => (
                          <div key={idx} className="flex items-center justify-between">
                            <span className="text-sm font-medium text-gray-700">{idx + 1}. {name}</span>
                            <span className="text-sm text-gray-500">{qty} sold</span>
                          </div>
                        ))}
                        {sortedProducts.length === 0 && <p className="text-sm text-gray-400 text-center">لا مبيعات في هذه الفترة</p>}
                      </div>
                    </div>

                    <div className="bg-white rounded-xl p-6 shadow-md border border-gray-200 lg:col-span-2">
                      <h3 className="text-lg md:text-xl font-bold mb-4 text-primary" style={{ fontFamily: FONT_HEADING }}>مصروفات الفترة</h3>
                      <div className="space-y-4">
                        {filteredExpenses.slice(0, 5).map(expense => (
                          <div key={expense.id} className="flex items-center justify-between border-b border-gray-50 pb-2 last:border-0">
                            <div>
                              <p className="text-sm font-medium text-gray-700">{expense.description || expenseCategoryLabel(expense.category)}</p>
                              <p className="text-xs text-gray-400">{expense.date && (expense.date.toDate ? expense.date.toDate().toLocaleDateString() : new Date(expense.date).toLocaleDateString())}</p>
                            </div>
                            <span className="text-sm font-bold text-red-500">- {fmtMoney(parseFloat(expense.amount))}</span>
                          </div>
                        ))}
                        {filteredExpenses.length === 0 && <p className="text-sm text-gray-400 text-center">لا مصروفات في هذه الفترة</p>}
                      </div>
                    </div>

                    <div className="bg-white rounded-xl p-6 shadow-md border border-gray-200 lg:col-span-2">
                      <h3 className="text-lg md:text-xl font-bold mb-4 text-primary" style={{ fontFamily: FONT_HEADING }}>تفاصيل الأصناف المباعة</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <thead>
                            <tr className="border-b border-gray-100">
                              <th className="pb-3 text-xs font-medium text-gray-500">اسم الصنف</th>
                              <th className="pb-3 text-xs font-medium text-gray-500 text-right">الكمية</th>
                              <th className="pb-3 text-xs font-medium text-gray-500 text-right">الإيراد</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sortedProductDetails.map(([name, data], idx) => (
                              <tr key={idx} className="border-b border-gray-50 last:border-0">
                                <td className="py-3 text-sm font-medium text-gray-700">{name}</td>
                                <td className="py-3 text-sm text-gray-600 text-right">{data.quantity}</td>
                                <td className="py-3 text-sm text-primary font-medium text-right">{fmtMoney(data.revenue)}</td>
                              </tr>
                            ))}
                            {sortedProductDetails.length === 0 && (
                              <tr>
                                <td colSpan="3" className="py-4 text-center text-sm text-gray-400">لم تُبَع أصناف في هذه الفترة</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </>
              );
            })()}
            <DailyArchivePanel uid={dataUid} fmtMoney={fmtMoney} />
          </div>
        )}

        {activeView === 'pos' && (
          <div className="max-w-[1600px] mx-auto h-full">
            {userRole === 'employee' && !activeOrdersMeta.complete && (
              <div
                className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                role="alert"
              >
                تنبيه: لم يُحمَّل كل الفواتير المفتوحة ({activeOrdersMeta.count} محمّلة). قد تكون فواتير معلّقة مخفية — أعد التحميل أو تواصل مع المدير.
              </div>
            )}
            <div className="h-full flex flex-col lg:flex-row gap-3">
              <PosCart
                mobileOpen={isMobileCartOpen}
                onCloseMobile={() => setIsMobileCartOpen(false)}
                activeOpenBillId={activeOpenBillId}
                editingOrderId={editingOrderId}
                currentOrder={currentOrder}
                customers={customers}
                canCreateCustomers={employeeCanManageCustomers}
                onSelectCustomer={selectOrderCustomer}
                onCustomerSearch={handleRemoteCustomerSearch}
                onLoadMoreCustomers={loadMoreCustomersDirectory}
                customersHasMore={customersHasMore}
                onAddCustomer={openQuickCustomer}
                onNotesChange={(notes) => setCurrentOrder((p) => ({ ...p, notes }))}
                onGuestNameChange={(customer) => setCurrentOrder((p) => ({ ...p, customer }))}
                onQty={updateQuantity}
                onRemove={removeCartLine}
                lastAddedId={lastAddedCartId}
                subtotal={cartSubtotal}
                discount={discount}
                discountAmount={cartDiscountAmount}
                total={cartTotal}
                onDiscount={() => setShowDiscountModal(true)}
                onPay={startPayment}
                onSuspend={requestSuspendBill}
                onPrint={printDraftReceipt}
                onCancelBill={() => setShowCancelOpenBillConfirm(true)}
                onExitBill={exitOpenBillToList}
                busy={uploadProgress || openBillBusy}
                posEmployeeStaffId={posEmployeeStaffId}
                onPosEmployeeStaffIdChange={setPosEmployeeStaffId}
                employeeStaffOptions={staffMembers.filter((s) => s.active !== false)}
              />

              <div className="flex-1 min-w-0 h-full flex flex-col">
                <OpenBillsPanel
                  variant="strip"
                  openBills={openBills}
                  fmtMoney={fmtMoney}
                  theme={theme}
                  FONT_UI={FONT_UI}
                  FONT_HEADING={FONT_HEADING}
                  busy={openBillBusy || uploadProgress}
                  onOpenBill={loadOpenBillIntoCart}
                  activeBillId={activeOpenBillId}
                />

                <div className="shrink-0 mb-3 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 flex gap-1.5 p-1 rounded-2xl bg-white border border-[var(--color-border)] shadow-sm">
                      {[
                        { id: 'menu', label: 'القائمة' },
                        { id: 'playstation', label: 'بلايستيشن' },
                        { id: 'hookah', label: 'أراجيل' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPosSection(tab.id)}
                          className={`flex-1 h-11 rounded-xl text-sm font-bold transition-colors ${
                            posSection === tab.id
                              ? 'bg-primary text-white shadow-sm'
                              : 'text-[var(--color-text-muted)] active:bg-[var(--color-surface-muted)]'
                          }`}
                          style={{ fontFamily: FONT_UI }}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowOpenBillsPanel(true)}
                      className="lg:hidden h-[3.25rem] px-3.5 inline-flex items-center gap-2 rounded-2xl text-sm font-semibold border bg-white"
                      style={{ borderColor: 'var(--color-border)', color: theme.text, fontFamily: FONT_UI }}
                    >
                      <PauseCircle size={18} />
                      معلّقة
                      {openBillsCount > 0 && (
                        <span className="text-white text-[11px] min-w-[1.25rem] h-5 px-1 rounded-full inline-flex items-center justify-center" style={{ backgroundColor: theme.accent }}>
                          {openBillsCount}
                        </span>
                      )}
                    </button>
                  </div>

                  {posSection === 'menu' && (
                    <>
                      <div className="relative">
                        <Search className="absolute end-3.5 top-1/2 -translate-y-1/2 pointer-events-none" size={18} style={{ color: 'var(--color-text-muted)' }} />
                        <input
                          type="search"
                          enterKeyHint="search"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                            if (e.key === 'Escape') setSearchTerm('');
                          }}
                          placeholder="بحث سريع بالاسم…"
                          className="layali-input w-full h-12 pe-11 ps-11 text-base shadow-sm"
                          style={{ fontFamily: FONT_UI }}
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute start-1 top-1/2 -translate-y-1/2 w-10 h-10 grid place-items-center rounded-lg text-[var(--color-text-muted)] active:bg-[var(--color-surface-muted)]"
                            aria-label="مسح البحث"
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                      <div className="flex gap-2 overflow-x-auto pb-0.5 layali-scrollbar-none">
                        {posMenuTabs.map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setSelectedCategory(tab.id)}
                            className={`h-11 px-4 rounded-full text-sm font-bold whitespace-nowrap transition-colors ${
                              selectedCategory === tab.id
                                ? 'text-white shadow-sm'
                                : 'bg-white border border-[var(--color-border-strong)] text-[var(--color-text-secondary)]'
                            }`}
                            style={selectedCategory === tab.id ? { backgroundColor: 'var(--color-accent)', fontFamily: FONT_UI } : { fontFamily: FONT_UI }}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-24 lg:pb-2 layali-scrollbar-none">
                  {posSection === 'playstation' && (
                    <div ref={playstationPanelRef}>
                      <PlayStationPanel
                        stations={playstationSettings.stations}
                        sessions={playstationSessions}
                        timeProducts={timeProducts}
                        fmtMoney={fmtMoney}
                        busy={playstationBusy}
                        onStart={handleStartPlaystation}
                        onEnd={handleEndPlaystation}
                        onCancel={handleCancelPlaystation}
                        onAddEndedToCart={addSessionToCart}
                        cartSessionIds={cartSessionIds}
                      />
                    </div>
                  )}

                  {posSection === 'hookah' && (
                    <ExternalAssetsPanel
                      assets={externalAssets}
                      movements={assetMovements}
                      busy={assetsBusy}
                      canManage={!isEmployee}
                      defaultPerson={currentOrder.customerId ? currentOrder.customer : ''}
                      linkedMovementIds={cartMovementIds}
                      saleProducts={hookahSaleProducts}
                      fmtMoney={fmtMoney}
                      onCheckout={handleCheckoutAsset}
                      onReturn={handleReturnAsset}
                      onAddAsset={handleAddAsset}
                    />
                  )}

                  {posSection === 'menu' && (
                    <>
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] gap-3">
                        {filteredProducts.map((product) => (
                          <PosProductCard
                            key={product.id}
                            product={product}
                            qty={cartQtyByProduct[product.id] || 0}
                            onAdd={stableAdd}
                          />
                        ))}
                      </div>
                      {filteredProducts.length === 0 && (
                        <div className="text-center py-14 space-y-3 rounded-2xl border border-dashed border-[var(--color-border-strong)] bg-white/60 mt-2">
                          <p className="text-[var(--color-text-muted)] text-sm" style={{ fontFamily: FONT_UI }}>
                            {searchTerm.trim()
                              ? `لا نتائج لـ «${searchTerm.trim()}»`
                              : posProducts.length === 0
                                ? 'لا توجد منتجات في القائمة بعد.'
                                : 'لا أصناف في هذا التصنيف.'}
                          </p>
                          {searchTerm.trim() ? (
                            <button
                              type="button"
                              onClick={() => setSearchTerm('')}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border bg-white"
                              style={{ fontFamily: FONT_UI }}
                            >
                              مسح البحث
                            </button>
                          ) : posProducts.length === 0 && !isEmployee ? (
                            <button
                              type="button"
                              onClick={openAddProductModal}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-medium"
                              style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
                            >
                              <Plus size={16} />
                              إضافة صنف
                            </button>
                          ) : null}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

          {/* Mobile Cart Toggle Bar */}
          {!isMobileCartOpen && !isSidebarOpen && (
            <div className="fixed bottom-3 left-3 right-3 lg:hidden z-40">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowOpenBillsPanel(true)}
                  className="shrink-0 bg-white text-primary border border-[var(--color-border)] w-14 rounded-2xl shadow-xl flex flex-col items-center justify-center gap-0.5"
                >
                  <PauseCircle size={18} />
                  {openBillsCount > 0 && (
                    <span className="text-white text-[10px] min-w-[1.1rem] h-4 px-1 rounded-full inline-flex items-center justify-center" style={{ backgroundColor: theme.accent }}>
                      {openBillsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(true)}
                  className={`flex-1 bg-primary text-white px-4 py-3.5 rounded-2xl shadow-xl flex items-center justify-between gap-3 ${mobileCartPulse ? 'layali-mobile-cart-pulse' : ''}`}
                >
                  <div className="bg-white/20 px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums">
                    {currentOrder.items.reduce((acc, item) => acc + item.quantity, 0)}
                  </div>
                  <div className="flex-1 text-start">
                    <div className="text-[11px] opacity-80 font-medium">الطلب الحالي</div>
                    <div className="font-bold text-base tabular-nums leading-tight">{fmtMoney(cartTotal)}</div>
                  </div>
                  <span className="text-xs font-semibold bg-white/15 px-2.5 py-1.5 rounded-lg">فتح</span>
                </button>
              </div>
            </div>
          )}
          </div>
        )}

        {activeView === 'orders' && (
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
              <h2 className="text-2xl md:text-3xl text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>الطلبات</h2>
              
              <div className="flex flex-wrap gap-2">
                {['all', 'today', 'yesterday', 'lastWeek', 'custom'].map(filter => (
                  <button
                    key={filter}
                    onClick={() => setOrderFilter(filter)}
                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                      orderFilter === filter 
                        ? 'text-white' 
                        : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                    }`}
                    style={orderFilter === filter ? { backgroundColor: theme.primary, fontFamily: FONT_UI } : { fontFamily: FONT_UI }}
                  >
                    {orderFilterLabel(filter)}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                {['all', 'paid', 'unpaid', 'cancelled'].map(status => (
                  <button
                    key={status}
                    onClick={() => setOrderStatusFilter(status)}
                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                      orderStatusFilter === status 
                        ? 'text-white' 
                        : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                    }`}
                    style={orderStatusFilter === status ? { backgroundColor: theme.primary, fontFamily: FONT_UI } : { fontFamily: FONT_UI }}
                  >
                    {orderStatusLabel(status)}
                  </button>
                ))}
              </div>
            </div>

            {orderFilter === 'custom' && (
              <div className="bg-white p-4 rounded-xl border border-gray-200 mb-5 flex flex-wrap gap-4 items-end">
                <div>
                  <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>من تاريخ</label>
                  <input
                    type="date"
                    value={customDateRange.start}
                    onChange={(e) => setCustomDateRange(prev => ({ ...prev, start: e.target.value }))}
                    className="px-3 py-2 rounded-xl border border-gray-200 outline-none text-sm"
                    style={{ fontFamily: FONT_UI }}
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>إلى تاريخ</label>
                  <input
                    type="date"
                    value={customDateRange.end}
                    onChange={(e) => setCustomDateRange(prev => ({ ...prev, end: e.target.value }))}
                    className="px-3 py-2 rounded-xl border border-gray-200 outline-none text-sm"
                    style={{ fontFamily: FONT_UI }}
                  />
                </div>
              </div>
            )}
            
            <div className="space-y-3">
              {getFilteredOrders().map(order => {
                const orderDate = order.timestamp ? (order.timestamp.toDate ? order.timestamp.toDate() : new Date(order.timestamp)) : new Date();
                return (
                  <div key={order.id} className="bg-white rounded-xl p-4 md:p-5 shadow-md border border-gray-200">
                    <div className="flex flex-col md:flex-row md:justify-between md:items-start gap-3 mb-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                            #{order.orderNumber || order.id.slice(-8).toUpperCase()}
                          </span>
                          <p className="text-base" style={{ fontFamily: FONT_UI, fontWeight: 600, color: theme.text }}>
                            {order.customer || 'ضيف'}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 text-xs" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>
                          <span className="flex items-center gap-1">
                            <Calendar size={12} />
                            {orderDate.toLocaleDateString()}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock size={12} />
                            {orderDate.toLocaleTimeString()}
                          </span>
                          {order.lastEditedAtMs ? (
                            <span
                              className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800"
                              title="تاريخ الفاتورة الأصلي لا يتغير بالتعديل"
                            >
                              معدّل {order.editCount > 1 ? `${order.editCount} مرات` : ''} · آخر تعديل {new Date(order.lastEditedAtMs).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs mt-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>
                          الدفع:{' '}
                          <span className="font-medium">
                            {paymentTypeLabel(order.paymentType) || paymentMethodLabel(order.paymentMethod) || '—'}
                          </span>
                          {Number(order.cashPaid) > 0 && (
                            <span> — كاش {fmtMoney(order.cashPaid)}</span>
                          )}
                          {Number(order.debtAmount) > 0 && (
                            <span className="text-red-600"> — دين {fmtMoney(order.debtAmount)}</span>
                          )}
                        </p>
                        {order.notes && (
                          <p className="text-xs mt-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>
                            ملاحظات: {order.notes}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col md:items-end gap-2">
                        <p className="text-xl md:text-2xl" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                          {fmtMoney(order.total)}
                        </p>
                        <div className="flex gap-2">
                          <span
                            className={`px-3 py-1.5 rounded-lg text-white text-xs font-medium ${order.status === 'paid' ? 'bg-green-500' : order.status === 'cancelled' ? 'bg-gray-400' : 'bg-yellow-500'}`}
                            style={{ fontFamily: FONT_UI }}
                            title="لتعديل الدفع استخدم تعديل الطلب أو الإلغاء — لا يُغيّر الحالة من هنا"
                          >
                            {order.status === 'paid' ? 'مدفوع' : order.status === 'cancelled' ? 'ملغى' : 'غير مدفوع'}
                          </span>
                          {order.status !== 'cancelled' && (
                            <button
                              onClick={() => handleCancelOrder(order.id)}
                              className="px-3 py-1.5 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 text-xs font-medium transition-colors border border-red-200"
                              style={{ fontFamily: FONT_UI }}
                            >
                              إلغاء
                            </button>
                          )}
                          <button
                            onClick={() => handleEditOrder(order)}
                            className="px-3 py-1.5 rounded-lg bg-blue-100 text-blue-600 hover:bg-blue-200 text-xs font-medium transition-colors"
                            style={{ fontFamily: FONT_UI }}
                          >
                            تعديل
                          </button>
                          {canDeleteOrders(userRole) && (
                          <button
                            onClick={() => handleDeleteOrder(order.id)}
                            className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 text-xs font-medium transition-colors"
                            style={{ fontFamily: FONT_UI }}
                          >
                            <Trash2 size={14} />
                          </button>
                          )}
                          <button
                            onClick={() => printReceipt(order)}
                            className="px-3 py-1.5 rounded-lg text-white text-xs font-medium flex items-center gap-1"
                            style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
                          >
                            <Printer size={14} />
                            طباعة
                          </button>
                          <button
                            onClick={() => toggleOrderExpansion(order.id)}
                            className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 text-xs font-medium transition-colors flex items-center gap-1"
                            style={{ fontFamily: FONT_UI }}
                          >
                            {expandedOrderIds.includes(order.id) ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        </div>
                      </div>
                    </div>
                    
                    {expandedOrderIds.includes(order.id) && (
                      <div className="space-y-1.5 border-t border-gray-100 pt-3 mt-3">
                        {order.status !== 'cancelled' && (
                          <div className="flex justify-end mb-2">
                            <button
                              type="button"
                              onClick={() => setPartialReturnOrder(order)}
                              className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-900 hover:bg-amber-100 text-xs font-medium border border-amber-200"
                              style={{ fontFamily: FONT_UI }}
                            >
                              استرجاع جزئي
                            </button>
                          </div>
                        )}
                        {order.items.map((item, idx) => (
                          <div key={idx} className="p-3 rounded-xl text-sm" style={{ backgroundColor: '#f3f4f6' }}>
                            <div className="flex justify-between mb-1">
                              <span style={{ fontFamily: FONT_UI, color: theme.text, fontWeight: 500 }}>
                                {getProductType(item) === 'standard' ? `${item.quantity}x ` : ''}{item.name}
                                {itemDetailLabel(item) && (
                                  <span className="text-xs text-gray-500 ms-1.5">({itemDetailLabel(item)})</span>
                                )}
                              </span>
                              <span style={{ fontFamily: FONT_UI, fontWeight: 600, color: theme.text }}>
                                {fmtMoney((item.price * item.quantity))}
                              </span>
                            </div>
                            {item.selectedAddons && item.selectedAddons.length > 0 && (
                              <div className="text-xs text-gray-500 mt-1 pl-2 border-l-2 border-gray-300 space-y-0.5">
                                {item.selectedAddons.map((addon, aIdx) => (
                                  <div key={aIdx} className="flex justify-between">
                                    <span>+ {addon.name}</span>
                                    {addon.price > 0 && <span>{fmtMoney(parseFloat(addon.price))}</span>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {getFilteredOrders().length === 0 && (
                <div className="text-center py-10 text-gray-500 font-medium">
                  No orders found for this period
                </div>
              )}
              {ordersHasMore && (orderFilter === 'all' || orderFilter === 'custom') && (
                <div className="flex justify-center pt-4">
                  <button
                    type="button"
                    disabled={ordersLoadMoreBusy}
                    onClick={handleLoadMoreOrders}
                    className="px-5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm font-medium text-primary hover:bg-gray-50 disabled:opacity-60"
                    style={{ fontFamily: FONT_UI }}
                  >
                    {ordersLoadMoreBusy ? 'جاري التحميل…' : 'تحميل المزيد من الطلبات'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeView === 'customers' && (
          <CustomersView
            customers={customers}
            customerDebtors={customerDebtors}
            customerDebtSummary={customerDebtSummary}
            orders={orders}
            fmtMoney={fmtMoney}
            theme={theme}
            FONT_UI={FONT_UI}
            FONT_HEADING={FONT_HEADING}
            onSaveCustomer={employeeCanManageCustomers ? handleSaveCustomer : undefined}
            onAddLegacyDebt={isEmployee ? undefined : handleAddLegacyDebt}
            onAddCustomerPayment={handleAddCustomerPayment}
            onDeleteCustomer={isEmployee ? undefined : handleDeleteCustomer}
            onExportCustomerFile={exportCustomerFile}
            onEditOrder={canEditOrders(userRole) ? handleEditOrder : undefined}
            onUpdateCustomerTransactions={isEmployee ? undefined : handleUpdateCustomerTransactions}
            businessProfile={businessProfile}
            onExportCustomersLedgerPdf={isEmployee ? undefined : exportCustomersLedgerPdf}
            customersLedgerPdfLoading={customersLedgerPdfLoading}
            allowOpeningDebt={!isEmployee}
            onLoadMoreCustomers={loadMoreCustomersDirectory}
            customersHasMore={customersHasMore}
            customersLoadMoreBusy={customersLoadMoreBusy}
            customersDirectoryLoading={customersDirectoryLoading}
            customersDirectoryError={customersDirectoryError}
            onCustomerSearch={handleRemoteCustomerSearch}
            onOpenCustomerDetail={handleOpenCustomerDetail}
            isAdmin={userRole === 'admin'}
            tenantUid={dataUid}
          />
        )}

        {activeView === 'cash' && (
          <CashShiftView
            userId={dataUid}
            openShift={openCashShiftDoc}
            lastClosedShift={lastClosedCashShift}
            shiftHistory={cashShifts}
            orders={orders}
            movements={cashMovements}
            staffMembers={staffMembers}
            canManageStaff={!isEmployee}
            onCreateStaff={!isEmployee ? handleQuickCreateStaff : undefined}
            onUpdateStaff={!isEmployee ? handleQuickUpdateStaff : undefined}
            staffFormBusy={staffFormBusy}
            onAddOnDutyStaff={handleAddOnDutyStaffMidShift}
            onRemoveOnDutyStaff={handleRemoveOnDutyStaffMidShift}
            fmtMoney={fmtMoney}
            theme={theme}
            FONT_UI={FONT_UI}
            FONT_HEADING={FONT_HEADING}
            busy={cashBusy}
            onWithdraw={withdrawCashBusy}
            onDeposit={depositCashBusy}
            onCloseShift={closeCashShiftBusy}
          />
        )}

        {activeView === 'vault' && !isEmployee && (
          vaultPinUnlocked ? (
            <VaultView
              vault={vaultSummary}
              movements={vaultMovements}
              fmtMoney={fmtMoney}
              theme={theme}
              FONT_UI={FONT_UI}
              FONT_HEADING={FONT_HEADING}
              busy={vaultBusy}
              onAddCapital={addVaultCapitalBusy}
              onManualDeposit={depositVaultManualBusy}
              onWithdraw={withdrawVaultBusy}
            />
          ) : (
            <VaultPinScreen theme={theme} onUnlocked={() => setVaultPinUnlocked(true)} />
          )
        )}

        {activeView === 'inventory' && (
          <div className="max-w-7xl mx-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl md:text-3xl text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>المخزون</h2>
              <button
                onClick={openAddProductModal}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-medium hover:opacity-90"
                style={{ backgroundColor: theme.accent, fontFamily: FONT_UI }}
              >
                <Plus size={16} />
                إضافة صنف
              </button>
            </div>

            <div className="flex gap-2 mb-5 overflow-x-auto pb-2">
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedInventoryCategory(cat)}
                  className={`px-5 py-2.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                    selectedInventoryCategory === cat ? 'text-white' : 'bg-white border border-gray-200'
                  }`}
                  style={selectedInventoryCategory === cat ? { backgroundColor: theme.primary, fontFamily: FONT_UI } : { color: theme.textMuted, fontFamily: FONT_UI }}
                >
                  {categoryLabel(cat)}
                </button>
              ))}
            </div>

            <div className="mb-6 relative">
              <Search className="absolute left-4 top-1/2 transform -translate-y-1/2" size={18} style={{ color: 'var(--color-text-muted)' }} />
              <input
                type="text"
                value={inventorySearchTerm}
                onChange={(e) => setInventorySearchTerm(e.target.value)}
                placeholder="بحث في المخزون..."
                className="w-full pl-11 pr-4 py-3 rounded-2xl border-none shadow-sm outline-none text-sm focus:ring-2 focus:ring-primary transition-all"
                style={{ fontFamily: FONT_UI }}
              />
            </div>

            <div className="mb-4 text-sm text-gray-500 font-medium px-1">
              عرض {filteredInventory.length} من {products.length} صنف
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {filteredInventory.map(product => (
                <div key={product.id} className="layali-product-card p-3 relative group">
                  <div className="layali-product-card__media w-full aspect-square mb-2 flex items-center justify-center overflow-hidden">
                    {product.image ? (
                      <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                    ) : (
                      <Package size={32} style={{ color: theme.text, opacity: 0.3 }} />
                    )}
                  </div>
                  <h3 className="text-sm mb-1 line-clamp-1" style={{ fontFamily: FONT_UI, fontWeight: 600, color: theme.text }}>
                    {product.name}
                  </h3>
                  <p className="text-xs mb-1" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>
                    {product.category}
                  </p>
                  <p className="text-base md:text-lg mb-1" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                    {productPriceLabel(product, fmtMoney)}
                  </p>
                  {getProductType(product) === 'time' ? (
                    <p className="text-xs" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                      خدمة بالوقت
                    </p>
                  ) : (
                    <p className={`text-xs ${Number(product.stock) < lowStockThresholdFor(product) ? 'text-red-500' : ''}`} style={{ fontFamily: FONT_UI, fontWeight: 500 }}>
                      المخزون: {product.stock}{getProductType(product) === 'weight' ? ' غ' : ''}
                    </p>
                  )}
                  <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleEditProduct(product); }}
                      className="p-1.5 bg-white rounded-lg shadow-sm text-gray-600 hover:text-primary"
                    >
                      <Pencil size={14} />
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDeleteProduct(product.id); }}
                      className="p-1.5 bg-white rounded-lg shadow-sm text-red-500 hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        </main>
      </div>

      {/* Add Product Modal */}
      {showProductModal && (
        <div className={`fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 ${productModalFromPurchase ? 'z-[70]' : 'z-50'}`}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-2xl border border-gray-200 max-h-[90dvh] flex flex-col">
            <h3 className="text-xl mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
              {editingProductId ? 'تعديل الصنف' : 'صنف جديد'}
            </h3>
            {productModalFromPurchase && (
              <p className="-mt-2 mb-4 text-xs text-gray-500" style={{ fontFamily: FONT_UI }}>
                يظهر الصنف فوراً في المخزون ونقطة البيع والمشتريات، ويُختار تلقائياً في فاتورة المشتريات لتضيف كميته للمخزون.
              </p>
            )}
            
            {!editingProductId && (
              <div className="mb-4 p-3 rounded-xl border border-accent/30 bg-orange-50">
                <label className="block text-xs mb-1.5" style={{ color: theme.text, fontFamily: FONT_UI, fontWeight: 600 }}>
                  Copy from existing product
                </label>
                <select
                  onChange={(e) => {
                    const product = products.find(p => p.id === e.target.value);
                    if (product) {
                      setProductForm({
                        name: product.name + ' (نسخة)',
                        category: product.category,
                        price: product.price,
                        stock: product.stock,
                        cost: product.cost || 0,
                        image: product.image,
                        addOns: product.addOns ? JSON.parse(JSON.stringify(product.addOns)) : [],
                        productType: getProductType(product),
                        weightPricing: { baseWeight: product.weightPricing?.baseWeight ?? '', basePrice: product.weightPricing?.basePrice ?? '' },
                        timePricing: {
                          billingMinutes: product.timePricing?.billingMinutes ?? '',
                          billingPrice: product.timePricing?.billingPrice ?? '',
                          rounding: product.timePricing?.rounding || 'up',
                        },
                      });
                      setProductIngredients(product.ingredients ? JSON.parse(JSON.stringify(product.ingredients)) : []);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-accent/30 outline-none text-sm bg-white"
                  style={{ fontFamily: FONT_UI, color: theme.text }}
                >
                  <option value="">اختر صنفاً للنسخ...</option>
                  {products.slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-3 mb-4 overflow-y-auto pr-2 flex-1">
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  اسم الصنف
                </label>
                <input
                  type="text"
                  value={productForm.name}
                  onChange={(e) => setProductForm(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="مثال: كوكا كولا"
                />
              </div>
              
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  القسم (اختر أو اكتب قسماً جديداً)
                </label>
                <input
                  type="text"
                  list="layali-product-categories"
                  value={productForm.category}
                  onChange={(e) => setProductForm(prev => ({ ...prev, category: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm bg-white"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="مشروبات باردة، مشروبات ساخنة، …"
                />
                <datalist id="layali-product-categories">
                  {menuCategoryList.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <span className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  نوع الصنف
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-gray-100" role="radiogroup" aria-label="نوع الصنف">
                  {PRODUCT_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={productFormType === t.id}
                      onClick={() => setProductForm((prev) => ({ ...prev, productType: t.id }))}
                      className={`py-2 rounded-lg text-sm transition-all ${
                        productFormType === t.id ? 'bg-white shadow-sm text-primary font-semibold' : 'text-gray-500'
                      }`}
                      style={{ fontFamily: FONT_UI }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {productFormType === 'weight' && (
                <div className="space-y-3 rounded-xl border border-gray-200 p-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-xs mb-1.5 text-gray-600" style={{ fontFamily: FONT_UI }}>الوزن الأساسي (غرام)</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={productForm.weightPricing?.baseWeight ?? ''}
                        onChange={(e) => updateProductPricing('weightPricing', 'baseWeight', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                        placeholder="2"
                        dir="ltr"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-xs mb-1.5 text-gray-600" style={{ fontFamily: FONT_UI }}>السعر لهذا الوزن (₪)</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={productForm.weightPricing?.basePrice ?? ''}
                        onChange={(e) => updateProductPricing('weightPricing', 'basePrice', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                        placeholder="1"
                        dir="ltr"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="block text-xs mb-1.5 text-gray-600" style={{ fontFamily: FONT_UI }}>التكلفة لنفس الوزن الأساسي (₪، اختياري)</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={productForm.cost}
                      onChange={(e) => setProductForm((prev) => ({ ...prev, cost: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                      placeholder="0"
                      dir="ltr"
                    />
                  </label>
                  <p className={`text-xs ${productFormPricingError ? 'text-red-600' : 'text-gray-500'}`} style={{ fontFamily: FONT_UI }}>
                    {productFormPricingError ||
                      `سعر الغرام: ${fmtMoney(weightPricePerUnit(productForm))} · 10 غ = ${fmtMoney(weightPricePerUnit(productForm) * 10)}`}
                  </p>
                </div>
              )}

              {productFormType === 'time' && (
                <div className="space-y-3 rounded-xl border border-gray-200 p-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-xs mb-1.5 text-gray-600" style={{ fontFamily: FONT_UI }}>وحدة الفوترة (دقيقة)</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={productForm.timePricing?.billingMinutes ?? ''}
                        onChange={(e) => updateProductPricing('timePricing', 'billingMinutes', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                        placeholder="15"
                        dir="ltr"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-xs mb-1.5 text-gray-600" style={{ fontFamily: FONT_UI }}>سعر الوحدة (₪)</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={productForm.timePricing?.billingPrice ?? ''}
                        onChange={(e) => updateProductPricing('timePricing', 'billingPrice', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                        placeholder="3"
                        dir="ltr"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="block text-xs mb-1.5 text-gray-600" style={{ fontFamily: FONT_UI }}>طريقة احتساب الوقت</span>
                    <select
                      value={productForm.timePricing?.rounding || 'up'}
                      onChange={(e) => updateProductPricing('timePricing', 'rounding', e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm bg-white"
                      style={{ fontFamily: FONT_UI }}
                    >
                      {TIME_ROUNDING_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>{o.label}</option>
                      ))}
                    </select>
                  </label>
                  <p className={`text-xs ${productFormPricingError ? 'text-red-600' : 'text-gray-500'}`} style={{ fontFamily: FONT_UI }}>
                    {productFormPricingError ||
                      `الساعة = ${fmtMoney((60 / Number(productForm.timePricing.billingMinutes)) * Number(productForm.timePricing.billingPrice))} · لا يوجد مخزون لهذا النوع`}
                  </p>
                </div>
              )}

              {productFormType === 'standard' && (<>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                    السعر (₪)
                  </label>
                  <input
                    type="number"
                    value={productForm.price}
                    onChange={(e) => setProductForm(prev => ({ ...prev, price: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                    style={{ fontFamily: FONT_UI }}
                    placeholder="25000"
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                    التكلفة (₪)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={productForm.cost}
                      onChange={(e) => setProductForm(prev => ({ ...prev, cost: e.target.value }))}
                      className="flex-1 px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                      style={{ fontFamily: FONT_UI }}
                      placeholder="15000"
                    />
                    <button
                      type="button"
                      onClick={() => setShowIngredientModal(true)}
                      className="px-3 py-2.5 rounded-xl bg-layali-surface-muted text-primary hover:bg-gray-200 transition-colors"
                      title="حساب من المكوّنات"
                    >
                      <Calculator size={18} />
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="text-xs text-gray-500">الربح التقديري</p>
                    <p className="text-sm font-semibold text-primary">
                      {fmtMoney(((parseFloat(productForm.price) || 0) - (parseFloat(productForm.cost) || 0)))}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-gray-500">الهامش</p>
                    <p className="text-sm font-semibold text-primary">
                      {parseFloat(productForm.price) > 0 
                        ? (((parseFloat(productForm.price) || 0) - (parseFloat(productForm.cost) || 0)) / parseFloat(productForm.price) * 100).toFixed(1) 
                        : '0'}%
                    </p>
                  </div>
                </div>
              </div>
              </>)}

              {productFormType !== 'time' && (
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  {productFormType === 'weight' ? 'الكمية في المخزون (غرام)' : 'الكمية في المخزون'}
                </label>
                <input
                  type="number"
                  value={productForm.stock}
                  onChange={(e) => setProductForm(prev => ({ ...prev, stock: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder="50"
                />
              </div>
              )}
              
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  صورة الصنف
                </label>
                {productImagePreview ? (
                  <div className="mb-2 w-full aspect-video max-h-40 rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                    <img src={productImagePreview} alt="" className="w-full h-full object-contain" />
                  </div>
                ) : null}
                <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-gray-300 cursor-pointer hover:border-gray-400 transition-all">
                  <Upload size={16} style={{ color: theme.textMuted }} />
                  <span className="text-sm" style={{ color: theme.textMuted, fontFamily: FONT_UI }}>
                    {imageFile ? imageFile.name : 'اختر صورة (JPG, PNG, WebP)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </label>
                <p className="text-[10px] mt-1.5 text-gray-400" style={{ fontFamily: FONT_UI }}>
                  في التجربة المحلية تُحفظ الصورة في المتصفح. مع Firebase تُرفع إلى التخزين السحابي.
                </p>
              </div>

              {/* Add-ons Section */}
              {productFormType === 'standard' && (
              <div className="border-t pt-4 mt-4">
                <div className="flex justify-between items-center mb-3">
                  <label className="block text-xs font-medium text-gray-600">إضافات / خيارات</label>
                  <button type="button" onClick={addAddonGroup} className="text-xs text-primary font-medium hover:underline">+ مجموعة</button>
                </div>
                <div className="space-y-4">
                  {(productForm.addOns || []).map((group, gIdx) => (
                    <div key={gIdx} className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                      <div className="flex gap-2 mb-2">
                        <input 
                          placeholder="اسم المجموعة (مثال: سكر)" 
                          value={group.name} 
                          onChange={e => updateAddonGroup(gIdx, 'name', e.target.value)}
                          className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-gray-200"
                        />
                        <select 
                          value={group.type}
                          onChange={e => updateAddonGroup(gIdx, 'type', e.target.value)}
                          className="px-2 py-1.5 text-xs rounded-lg border border-gray-200 bg-white"
                        >
                          <option value="single">اختيار واحد</option>
                          <option value="multiple">اختيار متعدد</option>
                        </select>
                        <button type="button" onClick={() => removeAddonGroup(gIdx)} className="text-red-500"><Trash2 size={14} /></button>
                      </div>
                      <div className="space-y-2 pl-2 border-l-2 border-gray-200">
                        {group.options.map((opt, oIdx) => (
                          <div key={oIdx} className="flex flex-col gap-2 p-3 bg-white rounded border border-gray-100 shadow-sm">
                            <div className="flex gap-2 items-center">
                              <input placeholder="اسم الخيار" value={opt.name} onChange={e => updateAddonOption(gIdx, oIdx, 'name', e.target.value)} className="flex-1 px-2 py-1.5 text-xs rounded border border-gray-200" />
                              <button type="button" onClick={() => removeAddonOption(gIdx, oIdx)} className="text-gray-400 hover:text-red-500"><X size={14} /></button>
                            </div>
                            
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[10px] text-gray-500 mb-1">سعر البيع</label>
                                <input type="number" placeholder="0" value={opt.price} onChange={e => updateAddonOption(gIdx, oIdx, 'price', e.target.value)} className="w-full px-2 py-1.5 text-xs rounded border border-gray-200" />
                              </div>
                              <div>
                                <label className="block text-[10px] text-gray-500 mb-1">التكلفة (تلقائي)</label>
                                <input type="number" placeholder="0" value={opt.cost} onChange={e => updateAddonOption(gIdx, oIdx, 'cost', e.target.value)} className="w-full px-2 py-1.5 text-xs rounded border border-gray-200 bg-gray-50" />
                              </div>
                            </div>

                            <div className="bg-gray-50 p-2 rounded border border-gray-200 mt-1">
                              <p className="text-[10px] font-medium text-gray-500 mb-2">حاسبة تكلفة المكوّن</p>
                              <div className="grid grid-cols-3 gap-2">
                                <div>
                                  <input type="number" placeholder="سعر الدفعة" value={opt.batchPrice} onChange={e => updateAddonOption(gIdx, oIdx, 'batchPrice', e.target.value)} className="w-full px-2 py-1 text-xs rounded border border-gray-200" />
                                  <span className="text-[9px] text-gray-400 block mt-0.5">سعر الدفعة</span>
                                </div>
                                <div>
                                  <input type="number" placeholder="كمية الدفعة" value={opt.batchQty} onChange={e => updateAddonOption(gIdx, oIdx, 'batchQty', e.target.value)} className="w-full px-2 py-1 text-xs rounded border border-gray-200" />
                                  <span className="text-[9px] text-gray-400 block mt-0.5">كمية الدفعة</span>
                                </div>
                                <div>
                                  <input type="number" placeholder="كمية الاستخدام" value={opt.usageQty} onChange={e => updateAddonOption(gIdx, oIdx, 'usageQty', e.target.value)} className="w-full px-2 py-1 text-xs rounded border border-gray-200" />
                                  <span className="text-[9px] text-gray-400 block mt-0.5">كمية الاستخدام</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex justify-between items-center pt-1 border-t border-gray-100 mt-1">
                              <span className="text-xs text-gray-500">الربح التقديري:</span>
                              <span className={`text-xs font-bold ${((parseFloat(opt.price)||0) - (parseFloat(opt.cost)||0)) >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                                {fmtMoney(((parseFloat(opt.price) || 0) - (parseFloat(opt.cost) || 0)))}
                              </span>
                            </div>
                          </div>
                        ))}
                        <button type="button" onClick={() => addAddonOption(gIdx)} className="text-[10px] text-gray-500 hover:text-primary">+ خيار</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              )}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowProductModal(false);
                  setProductModalFromPurchase(false);
                  setProductForm({ name: '', category: '', price: '', stock: '', cost: '', addOns: [] });
                  setProductIngredients([]);
                  setImageFile(null);
                  setEditingProductId(null);
                }}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium"
                style={{ backgroundColor: '#f3f4f6', color: theme.textMuted, fontFamily: FONT_UI }}
              >
                إلغاء
              </button>
              <button
                onClick={handleSaveProduct}
                disabled={uploadProgress || !isProductFormValid}
                className="flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 hover:opacity-90"
                style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
              >
                {uploadProgress ? 'جاري الحفظ...' : (editingProductId ? 'حفظ التعديلات' : 'إضافة منتج')}
              </button>
            </div>
          </div>
        </div>
      )}

      {weightEntryProduct && (
        <WeightEntryModal
          product={weightEntryProduct}
          fmtMoney={fmtMoney}
          onConfirm={(value) => addWeightItemToCart(weightEntryProduct, value)}
          onClose={() => setWeightEntryProduct(null)}
        />
      )}

      {serviceEntryProduct && (
        <ServicePriceModal
          product={serviceEntryProduct}
          fmtMoney={fmtMoney}
          onConfirm={(value) => addServiceItemToCart(serviceEntryProduct, value)}
          onClose={() => setServiceEntryProduct(null)}
        />
      )}

      {/* Ingredient Modal */}
      {showIngredientModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[60]">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-2xl border border-gray-200 flex flex-col max-h-[90dvh]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
                Calculate Cost
              </h3>
              <button onClick={() => setShowIngredientModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto mb-4 pr-2">
              <div className="space-y-3">
                {productIngredients.map((ing) => (
                  <div key={ing.id} className="bg-gray-50 p-3 rounded-xl space-y-2 border border-gray-100">
                    <div className="flex gap-2">
                      <input placeholder="اسم المكوّن (مثال: حليب)" value={ing.name} onChange={e => handleIngredientChange(ing.id, 'name', e.target.value)} className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-gray-200 outline-none" />
                      <button type="button" onClick={() => handleRemoveIngredient(ing.id)} className="text-red-500 hover:bg-red-50 p-1 rounded"><Trash2 size={14} /></button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1"><span className="text-[10px] text-gray-400">سعر الدفعة (₪)</span><input type="number" placeholder="350000" value={ing.batchPrice} onChange={e => handleIngredientChange(ing.id, 'batchPrice', e.target.value)} className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-200 outline-none" /></div>
                      <div className="space-y-1"><span className="text-[10px] text-gray-400">كمية الدفعة</span><input type="number" placeholder="1000 (ml/g)" value={ing.batchQty} onChange={e => handleIngredientChange(ing.id, 'batchQty', e.target.value)} className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-200 outline-none" /></div>
                      <div className="space-y-1"><span className="text-[10px] text-gray-400">كمية الاستخدام</span><input type="number" placeholder="250 (ml/g)" value={ing.usageQty} onChange={e => handleIngredientChange(ing.id, 'usageQty', e.target.value)} className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-200 outline-none" /></div>
                    </div>
                    <div className="text-[10px] text-gray-500 text-right font-medium">
                      Cost: {fmtMoney(Math.round(((parseFloat(ing.batchPrice)||0) / (parseFloat(ing.batchQty)||1)) * (parseFloat(ing.usageQty)||0)))}
                    </div>
                  </div>
                ))}
                {productIngredients.length === 0 && (
                  <div className="text-center py-8 text-gray-400 text-sm italic bg-gray-50 rounded-xl border border-dashed border-gray-200">
                    No ingredients added yet
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-gray-100">
              <button type="button" onClick={handleAddIngredient} className="w-full py-2 rounded-xl border-2 border-dashed border-primary text-primary text-sm font-medium hover:bg-layali-surface-muted transition-colors">
                + Add Ingredient
              </button>
              <div className="flex justify-between items-center px-1">
                <span className="text-sm font-medium text-gray-600">إجمالي التكلفة المحسوبة:</span>
                <span className="text-lg font-bold text-primary">
                  {fmtMoney(productIngredients.reduce((sum, ing) => sum + Math.round(((parseFloat(ing.batchPrice)||0) / (parseFloat(ing.batchQty)||1)) * (parseFloat(ing.usageQty)||0)), 0))}
                </span>
              </div>
              <button
                onClick={handleSaveIngredientCost}
                className="w-full py-3 rounded-xl text-white text-sm font-medium hover:opacity-90 transition-all"
                style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
              >
                Save Cost & Return
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add-on Selection Modal (POS) */}
      {showAddonModal && pendingAddonProduct && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[60]">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-md border border-gray-200 max-h-[90dvh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-primary" style={{ fontFamily: FONT_HEADING }}>{pendingAddonProduct.name}</h3>
              <button onClick={() => setShowAddonModal(false)} className="text-gray-400 hover:text-gray-600"><X size={24} /></button>
            </div>
            
            <div className="flex-1 overflow-y-auto pr-2">
              {pendingAddonProduct.addOns.map((group, idx) => (
                <div key={idx} className="mb-5">
                  <h4 className="text-sm font-semibold text-gray-700 mb-2">{group.name}</h4>
                  <div className="space-y-2">
                    {group.options.map((option, oIdx) => {
                      const isSelected = (addonSelections[group.name] || []).some(o => o.name === option.name);
                      return (
                        <div 
                          key={oIdx} 
                          onClick={() => {
                            setAddonSelections(prev => {
                              const current = prev[group.name] || [];
                              if (group.type === 'single') {
                                return { ...prev, [group.name]: [option] };
                              } else {
                                const exists = current.find(o => o.name === option.name);
                                return { 
                                  ...prev, 
                                  [group.name]: exists ? current.filter(o => o.name !== option.name) : [...current, option] 
                                };
                              }
                            });
                          }}
                          className={`flex justify-between items-center p-3 rounded-xl border cursor-pointer transition-all ${isSelected ? 'border-primary bg-accent-soft' : 'border-gray-100 hover:bg-gray-50'}`}
                        >
                          <span className={`text-sm ${isSelected ? 'text-primary font-medium' : 'text-gray-600'}`}>{option.name}</span>
                          {option.price > 0 && (
                            <span className="text-xs text-gray-500">+{fmtMoney(option.price)}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-gray-100 mt-2">
              <button
                onClick={() => {
                  const allSelected = Object.values(addonSelections).flat();
                  addItemToCart(pendingAddonProduct, allSelected);
                }}
                className="w-full py-3 rounded-xl bg-primary text-white text-sm font-medium hover:opacity-90 transition-all"
              >
                Add to Order - {fmtMoney((pendingAddonProduct.price + Object.values(addonSelections).flat().reduce((sum, a) => sum + (parseFloat(a.price) || 0), 0)))}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Method Modal */}
      <OpenBillsPanel
        variant="drawer"
        open={showOpenBillsPanel}
        onClose={() => setShowOpenBillsPanel(false)}
        openBills={openBills}
        fmtMoney={fmtMoney}
        theme={theme}
        FONT_UI={FONT_UI}
        FONT_HEADING={FONT_HEADING}
        busy={openBillBusy || uploadProgress}
        onOpenBill={loadOpenBillIntoCart}
        activeBillId={activeOpenBillId}
      />

      {showCancelOpenBillConfirm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[65]">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-md border border-gray-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-red-700" style={{ fontFamily: FONT_HEADING }}>إلغاء الفاتورة المعلقة</h3>
              <button type="button" onClick={() => setShowCancelOpenBillConfirm(false)} className="text-gray-400"><X size={22} /></button>
            </div>
            <p className="text-sm text-gray-600 mb-4" style={{ fontFamily: FONT_UI }}>
              تم حذف كل الأصناف. هل تريد إلغاء فاتورة{' '}
              <strong>{currentOrder.customer || 'العميل'}</strong> المعلقة؟
              لن تُحسب كبيع ولن يظهر دين.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowCancelOpenBillConfirm(false)}
                className="py-2.5 rounded-xl border border-gray-200 text-sm font-medium"
                style={{ fontFamily: FONT_UI }}
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={openBillBusy}
                onClick={confirmCancelOpenBill}
                className="py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50"
                style={{ backgroundColor: '#dc2626', fontFamily: FONT_UI }}
              >
                {openBillBusy ? 'جاري الإلغاء…' : 'تأكيد الإلغاء'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingOpenBill && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[65]">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-md border border-gray-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-primary" style={{ fontFamily: FONT_HEADING }}>فتح فاتورة معلقة</h3>
              <button type="button" onClick={() => setPendingOpenBill(null)} className="text-gray-400"><X size={22} /></button>
            </div>
            <p className="text-sm text-gray-600 mb-4" style={{ fontFamily: FONT_UI }}>
              السلة الحالية ليست فارغة. هل تريد استبدالها بفاتورة{' '}
              <strong>{pendingOpenBill.customerName}</strong> ({fmtMoney(pendingOpenBill.total || 0)})؟
              ستظهر في نافذة الطلب الحالي.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPendingOpenBill(null)}
                className="py-2.5 rounded-xl border border-gray-200 text-sm font-medium"
                style={{ fontFamily: FONT_UI }}
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => applyOpenBillToCart(pendingOpenBill)}
                className="py-2.5 rounded-xl text-white text-sm font-medium"
                style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
              >
                فتح في الطلب الحالي
              </button>
            </div>
          </div>
        </div>
      )}

      {suspendFeedback && (
        <div
          role="status"
          className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[90] px-5 py-3 rounded-xl bg-primary text-white text-sm font-semibold shadow-xl flex items-center gap-2"
          style={{ fontFamily: FONT_UI }}
        >
          <Check size={16} />
          {suspendFeedback}
        </div>
      )}

      {showQuickCustomerModal && employeeCanManageCustomers && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[65]">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-md border border-gray-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-primary" style={{ fontFamily: FONT_HEADING }}>إضافة عميل جديد</h3>
              <button type="button" onClick={() => setShowQuickCustomerModal(false)} className="text-gray-400"><X size={22} /></button>
            </div>
            <label className="block text-xs text-gray-500 mb-1">الاسم *</label>
            <input
              value={quickCustomerForm.name}
              onChange={(e) => setQuickCustomerForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm mb-3 outline-none"
              autoFocus
            />
            <label className="block text-xs text-gray-500 mb-1">رقم الهاتف</label>
            <input
              value={quickCustomerForm.phone}
              onChange={(e) => setQuickCustomerForm((f) => ({ ...f, phone: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm mb-3 outline-none"
            />
            <label className="block text-xs text-gray-500 mb-1">العنوان</label>
            <input
              value={quickCustomerForm.address}
              onChange={(e) => setQuickCustomerForm((f) => ({ ...f, address: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm mb-3 outline-none"
            />
            <label className="block text-xs text-gray-500 mb-1">ملاحظات</label>
            <input
              value={quickCustomerForm.notes}
              onChange={(e) => setQuickCustomerForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm mb-4 outline-none"
            />
            <button
              type="button"
              disabled={!quickCustomerForm.name.trim() || uploadProgress || quickCustomerSaving}
              onClick={async () => {
                if (quickCustomerSaving) return;
                setQuickCustomerSaving(true);
                try {
                  const id = await handleSaveCustomer(
                    { ...quickCustomerForm, name: quickCustomerForm.name.trim(), openingDebt: 0 },
                    null
                  );
                  if (!id) return;
                  const picked = customers.find((c) => c.id === id);
                  setCurrentOrder((prev) => ({
                    ...prev,
                    customerId: id,
                    customer: picked?.name || quickCustomerForm.name.trim(),
                  }));
                  setShowQuickCustomerModal(false);
                  setQuickCustomerForm({ name: '', phone: '', address: '', notes: '' });
                } finally {
                  setQuickCustomerSaving(false);
                }
              }}
              className="w-full py-3 rounded-xl text-white text-sm font-medium disabled:opacity-50"
              style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
            >
              {quickCustomerSaving ? 'جاري الحفظ…' : 'حفظ واختيار العميل'}
            </button>
          </div>
        </div>
      )}

      <PaymentChooserSheet
        open={showPaymentModal}
        total={cartTotal}
        customerName={currentOrder.customer || ''}
        employeeSaleName={
          posEmployeeStaffId
            ? staffMembers.find((s) => s.id === posEmployeeStaffId)?.name || ''
            : ''
        }
        busy={uploadProgress}
        onClose={() => setShowPaymentModal(false)}
        onCash={() => {
          setCashGiven('');
          setFinalTotalForPayment(cartTotal);
          setShowPaymentModal(false);
          setShowCashModal(true);
        }}
        onCard={() => {
          setShowPaymentModal(false);
          setShowCardModal(true);
        }}
        onMixed={() => {
          if (!currentOrder.customerId) {
            alert('لتسجيل كاش + دين اختر العميل من قائمة العملاء في السلة أولاً.');
            return;
          }
          setMixedCashAmount('');
          setShowPaymentModal(false);
          setShowMixedPaymentModal(true);
        }}
        onDebt={() => {
          if (!currentOrder.customerId && !posEmployeeStaffId) {
            alert('لتسجيل الدين اختر العميل من السلة أو فعّل بيع موظف لتسجيل الدين على حسابه.');
            return;
          }
          completeOrder('unpaid', {
            paymentType: 'debt',
            customerId: currentOrder.customerId || '',
          });
        }}
      />

      <CashSheet
        open={showCashModal}
        total={finalTotalForPayment}
        given={cashGiven}
        onGivenChange={setCashGiven}
        busy={uploadProgress}
        onClose={() => setShowCashModal(false)}
        onConfirm={() => completeOrder('paid', { paymentType: 'cash', method: 'Cash' })}
      />

      <CardSheet
        open={showCardModal}
        total={cartTotal}
        busy={uploadProgress}
        onClose={() => setShowCardModal(false)}
        onConfirm={() => completeOrder('paid', { paymentType: 'card', method: 'Card' })}
      />

      <MixedSheet
        open={showMixedPaymentModal}
        total={cartTotal}
        customerName={currentOrder.customer}
        cash={mixedCashAmount}
        onCashChange={setMixedCashAmount}
        busy={uploadProgress}
        onClose={() => setShowMixedPaymentModal(false)}
        onConfirm={() =>
          completeOrder('paid', {
            paymentType: 'mixed',
            cashPaid: mixedCashAmount,
            customerId: currentOrder.customerId,
          })
        }
      />

      {/* Expense Modal */}
      {showExpenseModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-md border border-gray-200 max-h-[90dvh] overflow-y-auto" dir="rtl">
            <h3 className="text-xl mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
              {editingExpenseId
                ? (expenseForm.section === 'purchase' ? 'تعديل مشتريات' : 'تعديل مصروف')
                : (expenseForm.section === 'purchase'
                  ? 'إضافة مشتريات'
                  : isSupplierPaymentForm(expenseForm)
                    ? 'صرف للتاجر'
                    : isEmployeeBenefitForm(expenseForm)
                      ? 'استفادة الموظفين'
                      : 'إضافة مصروف')}
            </h3>
            <form className="space-y-3" onSubmit={handleAddExpense}>
              {!isEmployeeBenefitForm(expenseForm) && (
              <div>
                <label className="block text-xs mb-1.5 font-medium text-gray-600">المبلغ (₪)</label>
                <input
                  type="number"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  placeholder="0"
                />
              </div>
              )}
              <div>
                <label className="block text-xs mb-1.5 font-medium text-gray-600">التاريخ</label>
                <input
                  type="date"
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                />
              </div>
              {expenseForm.section !== 'purchase' && (
                <div>
                  <label className="block text-xs mb-1.5 font-medium text-gray-600">نوع المصروف</label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) => {
                      const cat = e.target.value;
                      if (cat === 'SupplierPayment') {
                        setExpenseForm({
                          ...expenseForm,
                          category: cat,
                          section: 'supplier_payment',
                        });
                      } else if (cat === 'EmployeeBenefit') {
                        setExpenseForm(defaultExpenseForm('employee_benefit'));
                      } else {
                        setExpenseForm({
                          ...expenseForm,
                          category: cat,
                          section: 'operating',
                          staffMemberId: isPayrollStaffLinkedCategory(cat)
                            ? expenseForm.staffMemberId || ''
                            : '',
                          payrollAccrualId: cat === 'Salaries' ? expenseForm.payrollAccrualId || '' : '',
                          periodLabel: expenseForm.periodLabel || 'راتب الشهر',
                        });
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm bg-white"
                  >
                    {OPERATING_EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>{cat.label}</option>
                    ))}
                  </select>
                </div>
              )}
              {isSupplierPaymentForm(expenseForm) && (
                <SupplierPaymentFields
                  expenseForm={expenseForm}
                  setExpenseForm={setExpenseForm}
                  suppliers={suppliers}
                  expenses={expenses}
                  openShift={cashShifts.find((s) => s.status === 'open') || null}
                  vaultBalance={vaultSummary?.balance}
                  disabled={Boolean(editingExpenseId)}
                />
              )}
              {isEmployeeBenefitForm(expenseForm) && (
                <EmployeeBenefitFields
                  expenseForm={expenseForm}
                  setExpenseForm={setExpenseForm}
                  staffMembers={staffMembers}
                  employeeBenefits={employeeBenefits}
                  products={products}
                  openShift={openCashShiftDoc}
                  vaultBalance={vaultSummary?.balance}
                  isAdmin={userRole === 'admin'}
                  disabled={Boolean(editingExpenseId) || uploadProgress}
                />
              )}
              {isPayrollStaffLinkedCategory(expenseForm.category) &&
                !isEmployeeBenefitForm(expenseForm) &&
                !isSupplierPaymentForm(expenseForm) && (
                  <PayrollAdvanceExpenseFields
                    expenseForm={expenseForm}
                    setExpenseForm={setExpenseForm}
                    staffMembers={staffMembers}
                    uid={dataUid}
                    openShift={cashShifts.find((s) => s.status === 'open') || null}
                    vaultBalance={vaultSummary?.balance}
                    disabled={Boolean(editingExpenseId) || uploadProgress}
                  />
                )}
              {expenseForm.section !== 'purchase' &&
                !isSupplierPaymentForm(expenseForm) &&
                !isEmployeeBenefitForm(expenseForm) &&
                !isPayrollStaffLinkedCategory(expenseForm.category) && (
                  <ExpensePaymentSourceFields
                    expenseForm={expenseForm}
                    setExpenseForm={setExpenseForm}
                    openShift={cashShifts.find((s) => s.status === 'open') || null}
                    vaultBalance={vaultSummary?.balance}
                    disabled={Boolean(editingExpenseId) || uploadProgress}
                  />
                )}
              {!isEmployeeBenefitForm(expenseForm) && (
                <div>
                  <label className="block text-xs mb-1.5 font-medium text-gray-600">البيان</label>
                  <input
                    type="text"
                    value={expenseForm.description}
                    onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                    placeholder={expenseForm.section === 'purchase' ? 'تفاصيل المشتريات' : 'تفاصيل المصروف'}
                  />
                </div>
              )}
              {expenseForm.section === 'purchase' && (
                <div>
                  <label className="block text-xs mb-1.5 font-medium text-gray-600">التاجر *</label>
                  <select
                    value={expenseForm.supplierId}
                    onChange={(e) => setExpenseForm({ ...expenseForm, supplierId: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm bg-white"
                  >
                    <option value="">اختر التاجر</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  {suppliersHasMore && (
                    <button
                      type="button"
                      onClick={loadMoreSuppliersDirectory}
                      className="text-xs text-primary font-semibold mt-1"
                    >
                      تحميل المزيد من التجار
                    </button>
                  )}
                  {suppliers.length === 0 && (
                    <p className="text-xs text-amber-600 mt-1">أضف تاجراً من «التجار» في القائمة أولاً</p>
                  )}
                </div>
              )}
              {expenseForm.section === 'purchase' && (
                <PurchasePaymentFields
                  expenseForm={expenseForm}
                  setExpenseForm={setExpenseForm}
                  openShift={cashShifts.find((s) => s.status === 'open') || null}
                  vaultBalance={vaultSummary?.balance}
                  disabled={Boolean(editingExpenseId)}
                />
              )}
              {expenseForm.section === 'purchase' && (() => {
                const selected = products.find((p) => p.id === expenseForm.linkedProductId);
                const isWeight = selected && getProductType(selected) === 'weight';
                const qty = parseFloat(expenseForm.quantityBought) || 0;
                const unitCost = selected ? purchaseUnitCost(selected, expenseForm.amount, qty) : 0;
                const locked = Boolean(editingExpenseId);
                return (
                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-gray-600">الصنف المشترى (يُضاف للمخزون)</label>
                      {!locked && (
                        <button
                          type="button"
                          onClick={openProductModalFromPurchase}
                          className="text-xs font-medium text-primary hover:underline shrink-0"
                        >
                          + تعريف صنف جديد
                        </button>
                      )}
                    </div>
                    <select
                      value={expenseForm.linkedProductId || ''}
                      onChange={(e) => setExpenseForm({ ...expenseForm, linkedProductId: e.target.value, quantityBought: '' })}
                      disabled={locked}
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm bg-white disabled:opacity-60"
                    >
                      <option value="">بدون صنف — مشتريات عامة</option>
                      {purchasableProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}{getProductType(p) === 'weight' ? ' (بالغرام)' : ''}
                        </option>
                      ))}
                    </select>
                    {selected && (
                      <>
                        <div>
                          <label className="block text-xs mb-1 font-medium text-gray-600">
                            الكمية المشتراة {isWeight ? '(غرام)' : '(حبة)'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={expenseForm.quantityBought || ''}
                            onChange={(e) => setExpenseForm({ ...expenseForm, quantityBought: e.target.value })}
                            disabled={locked}
                            className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm bg-white disabled:opacity-60"
                            placeholder={isWeight ? 'مثال: 1000' : 'مثال: 24'}
                          />
                        </div>
                        <p className="text-[11px] text-gray-500">
                          {locked
                            ? 'الكمية أُضيفت للمخزون عند الحفظ ولا تتغير بالتعديل.'
                            : `المخزون الحالي ${Number(selected.stock) || 0}${isWeight ? ' غ' : ''}`
                              + (qty > 0 ? ` ← يصبح ${(Number(selected.stock) || 0) + qty}${isWeight ? ' غ' : ''}` : '')
                              + (unitCost > 0
                                ? ` · التكلفة الجديدة ${fmtMoney(unitCost)}${isWeight ? ` لكل ${selected.weightPricing?.baseWeight || 1} غ` : ' للحبة'}`
                                : '')}
                        </p>
                      </>
                    )}
                  </div>
                );
              })()}
              {!isEmployeeBenefitForm(expenseForm) && (
              <div>
                <label className="block text-xs mb-1.5 font-medium text-gray-600">صورة الإيصال</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setExpenseReceiptFile(e.target.files[0])}
                  className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-white hover:file:bg-opacity-90"
                />
              </div>
              )}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowExpenseModal(false);
                    setExpenseForm(defaultExpenseForm(currentView === 'purchases' ? 'purchase' : 'operating'));
                    setExpenseReceiptFile(null);
                    setEditingExpenseId(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-gray-100 text-gray-600"
                >
                  إلغاء
                </button>
                {!isEmployeeBenefitForm(expenseForm) && (
                <button
                  type="button"
                  onClick={handleAddExpense}
                  disabled={
                    uploadProgress ||
                    !expenseForm.amount ||
                    (expenseForm.section === 'purchase' && !expenseForm.supplierId) ||
                    (isSupplierPaymentForm(expenseForm) && !expenseForm.supplierId) ||
                    (!editingExpenseId && expenseForm.linkedProductId && !(parseFloat(expenseForm.quantityBought) > 0))
                  }
                  className="flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 hover:opacity-90"
                  style={{ backgroundColor: theme.primary }}
                >
                  {uploadProgress ? 'جاري الحفظ...' : (editingExpenseId ? 'حفظ التعديلات' : 'حفظ')}
                </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedSupplierId && (
        <SupplierTraderDetailModal
          supplier={suppliers.find((s) => s.id === selectedSupplierId)}
          suppliers={activeSuppliers}
          expenses={expenses}
          theme={theme}
          uploadProgress={uploadProgress}
          userId={dataUid}
          openShiftId={openCashShiftDoc?.id}
          openShift={openCashShiftDoc}
          vaultBalance={vaultSummary?.balance}
          actor={sessionActor()}
          businessProfile={businessProfile}
          canManageProfile={canManageMerchantProfiles(userRole)}
          onClose={() => setSelectedSupplierId(null)}
          onPreviewReconciliation={handlePreviewSupplierReconciliation}
          onApplyBalanceCorrection={userRole === 'admin' ? handleApplySupplierBalanceCorrection : undefined}
          onSubmitPayment={handleSupplierPaymentSubmit}
          onUpdateProfile={handleUpdateSupplierProfile}
          onRemoveProfile={handleRemoveSupplierProfile}
        />
      )}

      <OrderPartialReturnModal
        open={Boolean(partialReturnOrder)}
        order={partialReturnOrder}
        fmtMoney={fmtMoney}
        onClose={() => setPartialReturnOrder(null)}
        onSubmit={handlePartialReturnSubmit}
      />

      {/* Supplier Modal */}
      {showSupplierModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-md border border-gray-200" dir="rtl">
            <h3 className="text-xl mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>إضافة تاجر</h3>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="اسم التاجر *"
                value={supplierForm.name}
                onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
              />
              <input
                type="text"
                placeholder="جهة الاتصال"
                value={supplierForm.contactPerson}
                onChange={(e) => setSupplierForm({ ...supplierForm, contactPerson: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
              />
              <input
                type="tel"
                placeholder="الجوال"
                value={supplierForm.phone}
                onChange={e => setSupplierForm({...supplierForm, phone: e.target.value})}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
              />
              <input
                type="email"
                placeholder="البريد الإلكتروني"
                value={supplierForm.email}
                onChange={e => setSupplierForm({...supplierForm, email: e.target.value})}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
              />
              <textarea
                placeholder="العنوان"
                value={supplierForm.address}
                onChange={e => setSupplierForm({...supplierForm, address: e.target.value})}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm resize-none h-20"
              />
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupplierModal(false)}
                  className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-gray-100 text-gray-600"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleAddSupplier}
                  disabled={uploadProgress || !supplierForm.name}
                  className="flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 hover:opacity-90"
                  style={{ backgroundColor: theme.primary }}
                >
                  {uploadProgress ? 'جاري الحفظ...' : 'حفظ التاجر'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Account Modal */}
      {showAccountModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-2xl border border-gray-200 my-8">
            <h3 className="text-xl mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
              تعديل ملف المنشأة
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  اسم المنشأة
                </label>
                <input
                  type="text"
                  value={profileForm.businessName}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, businessName: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder={businessProfile?.businessName}
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  نوع النشاط
                </label>
                <input
                  type="text"
                  value={profileForm.businessType}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, businessType: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder={businessProfile?.businessType}
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  اسم المالك
                </label>
                <input
                  type="text"
                  value={profileForm.ownerName}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, ownerName: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder={businessProfile?.ownerName}
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  الجوال
                </label>
                <input
                  type="tel"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, phone: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder={businessProfile?.phone}
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs mb-1.5" style={{ color: theme.textMuted, fontFamily: FONT_UI, fontWeight: 500 }}>
                  العنوان
                </label>
                <input
                  type="text"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, address: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm"
                  style={{ fontFamily: FONT_UI }}
                  placeholder={businessProfile?.address}
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowAccountModal(false);
                  setProfileForm({ businessName: '', businessType: '', address: '', phone: '', email: '', ownerName: '' });
                }}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium"
                style={{ backgroundColor: '#f3f4f6', color: theme.textMuted, fontFamily: FONT_UI }}
              >
                إلغاء
              </button>
              <button
                onClick={handleProfileUpdate}
                disabled={uploadProgress}
                className="flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 hover:opacity-90"
                style={{ backgroundColor: theme.primary, fontFamily: FONT_UI }}
              >
                {uploadProgress ? 'جاري التحديث...' : 'حفظ التعديلات'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Store Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-md border border-gray-200 max-h-[90dvh] overflow-y-auto">
            <h3 className="text-xl mb-4 text-primary" style={{ fontFamily: FONT_HEADING, fontWeight: 600 }}>
              إعدادات المتجر
            </h3>
            <div className="space-y-3">
              <div
                className={`text-xs rounded-xl p-3 border ${isFirebaseConfigured && !isDemoMode ? 'bg-green-50 border-green-200 text-green-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}
                style={{ fontFamily: FONT_UI }}
              >
                {isFirebaseConfigured && !isDemoMode
                  ? 'متصل بـ Firebase — البيانات تُزامَن بين الأجهزة.'
                  : isDemoMode
                    ? 'وضع التجربة المحلي مفعّل.'
                    : 'تحقق من إعدادات السحابة.'}
              </div>
              {!isDemoMode && hasLocalDemoData() && !wasDemoMigratedForUser(user?.uid) && (
                <button
                  type="button"
                  onClick={handleMigrateDemoToFirebase}
                  disabled={uploadProgress}
                  className="w-full py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50"
                  style={{ backgroundColor: theme.accent, fontFamily: FONT_UI }}
                >
                  {uploadProgress ? 'جاري النقل…' : 'استيراد بيانات التجربة المحلية إلى Firebase'}
                </button>
              )}
              <p className="text-xs text-gray-500 rounded-xl bg-gray-50 p-3 border border-gray-100" style={{ fontFamily: FONT_UI }}>
                المبيعات بالأسعار المعروضة فقط — بدون ضريبة أو رسوم إضافية.
              </p>
              <div>
                <label className="block text-xs mb-1.5 font-medium text-gray-600">رأس الإيصال</label>
                <textarea
                  value={appSettings.receiptHeader}
                  onChange={e => setAppSettings({...appSettings, receiptHeader: e.target.value})}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm resize-none h-20"
                  placeholder="رسالة أعلى الإيصال"
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5 font-medium text-gray-600">ذيل الإيصال</label>
                <textarea
                  value={appSettings.receiptFooter}
                  onChange={e => setAppSettings({...appSettings, receiptFooter: e.target.value})}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-sm resize-none h-20"
                  placeholder="رسالة أسفل الإيصال"
                />
              </div>
              <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-200">
                <label className="text-sm font-medium text-gray-600">تقريب الإجمالي لأقرب عدد صحيح</label>
                <input
                  type="checkbox"
                  checked={appSettings.rounding}
                  onChange={e => setAppSettings({...appSettings, rounding: e.target.checked})}
                  className="w-5 h-5 rounded border-gray-300 text-primary focus:ring-primary"
                />
              </div>
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-3" style={{ fontFamily: FONT_UI }}>
                <p className="text-sm font-semibold text-primary">أجهزة البلايستيشن</p>
                <div className="space-y-2">
                  {(appSettings.playstation?.stations || []).map((station, idx) => (
                    <div key={station.id} className="flex items-center gap-2">
                      <input
                        value={station.name}
                        onChange={(e) => {
                          const stations = appSettings.playstation.stations.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s));
                          setAppSettings({ ...appSettings, playstation: { ...appSettings.playstation, stations } });
                        }}
                        className="flex-1 px-3 py-2 rounded-lg border border-gray-200 outline-none text-sm bg-white"
                        placeholder="اسم الجهاز"
                        aria-label={`اسم الجهاز ${idx + 1}`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const stations = appSettings.playstation.stations.filter((_, i) => i !== idx);
                          setAppSettings({ ...appSettings, playstation: { ...appSettings.playstation, stations } });
                        }}
                        disabled={(appSettings.playstation?.stations || []).length <= 1}
                        className="p-2 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-30"
                        aria-label="حذف الجهاز"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const current = appSettings.playstation?.stations || [];
                    const stations = [...current, { id: `ps-${Date.now()}`, name: `جهاز ${current.length + 1}` }];
                    setAppSettings({ ...appSettings, playstation: { ...appSettings.playstation, stations } });
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  + إضافة جهاز
                </button>
                <div>
                  <label className="block text-xs mb-1.5 font-medium text-gray-600">تكلفة الكهرباء لكل ساعة تشغيل (₪)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    inputMode="decimal"
                    value={appSettings.playstation?.electricityCostPerHour ?? ''}
                    onChange={(e) => setAppSettings({ ...appSettings, playstation: { ...appSettings.playstation, electricityCostPerHour: e.target.value } })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 outline-none text-sm bg-white"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">تُحفظ مع كل جلسة عند إنهائها، فتغييرها لا يغيّر تقارير الجلسات السابقة.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    setShowRemoveOldPlaystationModal(true);
                  }}
                  disabled={isEmployee}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold text-yellow-950 bg-yellow-400 hover:bg-yellow-500 border border-yellow-500 transition-colors disabled:opacity-50"
                  style={{ fontFamily: FONT_UI }}
                >
                  ساعات البلايستيشن القديمة
                </button>
              </div>
              <div className="pt-2 border-t border-gray-100 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    setShowRemoveTestSalesModal(true);
                  }}
                  disabled={isEmployee}
                  className="w-full py-2.5 rounded-xl text-sm font-medium text-primary bg-white hover:bg-gray-50 border border-gray-200 transition-colors disabled:opacity-50"
                  style={{ fontFamily: FONT_UI }}
                >
                  إزالة المبيعات الوهمية
                </button>
                <button
                  type="button"
                  onClick={handleResetSalesAndCustomerLedgers}
                  disabled={uploadProgress || isEmployee}
                  className="w-full py-2.5 rounded-xl text-sm font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors disabled:opacity-50"
                >
                  حذف سجل المبيعات (ديون العملاء تبقى)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    setShowSystemResetModal(true);
                  }}
                  disabled={uploadProgress || isEmployee}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-red-700 hover:bg-red-800 transition-colors disabled:opacity-50"
                  style={{ fontFamily: FONT_UI }}
                >
                  تهيئة النظام (الأصناف وحدود الموظفين تبقى)
                </button>
                <button
                  onClick={handleReindexOrders}
                  className="w-full py-2.5 rounded-xl text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors"
                >
                  إعادة ترقيم الطلبات (إصلاح الفجوات)
                </button>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setShowSettingsModal(false)} className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-gray-100 text-gray-600">إلغاء</button>
                <button onClick={handleSaveSettings} disabled={uploadProgress} className="flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 hover:opacity-90" style={{ backgroundColor: theme.primary }}>
                  {uploadProgress ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <RemoveTestSalesModal
        open={showRemoveTestSalesModal}
        onClose={() => setShowRemoveTestSalesModal(false)}
        uid={dataUid}
        theme={theme}
        fmtMoney={fmtMoney}
      />

      <RemoveOldPlaystationModal
        open={showRemoveOldPlaystationModal}
        onClose={() => setShowRemoveOldPlaystationModal(false)}
        uid={dataUid}
        fmtMoney={fmtMoney}
      />

      <SystemResetModal
        open={showSystemResetModal}
        onClose={() => setShowSystemResetModal(false)}
        uid={dataUid}
        apis={{ db, collection, doc, getDocs, writeBatch, setDoc, serverTimestamp }}
        FONT_UI={FONT_UI}
        FONT_HEADING={FONT_HEADING}
        onDone={handleAfterSystemReset}
      />

      {showOnDutyAssignment && (
        <OnDutyAssignmentModal
          openShift={openCashShiftDoc}
          staffMembers={staffMembers}
          canManageStaff={!isEmployee}
          onCreateStaff={!isEmployee ? handleQuickCreateStaff : undefined}
          onUpdateStaff={!isEmployee ? handleQuickUpdateStaff : undefined}
          staffFormBusy={staffFormBusy}
          busy={onDutyAssignBusy}
          onSave={assignOnDutyForOpenShift}
          onDismiss={() => setOnDutyAssignDismissed(true)}
        />
      )}

      {/* Discount Modal */}
      {showDiscountModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[80]">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-sm border border-gray-200">
            <h3 className="text-lg font-bold text-primary mb-1" style={{ fontFamily: FONT_HEADING }}>خصم على الفاتورة</h3>
            <p className="text-xs text-gray-500 mb-4" style={{ fontFamily: FONT_UI }}>
              مجموع الأصناف {fmtMoney(cartSubtotal)} — الخصم بالشيكل ولا يتجاوز المجموع.
            </p>

            <div className="mb-4">
              <label className="block text-xs mb-1.5 font-medium text-gray-600" style={{ fontFamily: FONT_UI }}>مبلغ الخصم (₪)</label>
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={discount || ''}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  setDiscountType('amount');
                  setDiscount(Math.min(cartSubtotal, Math.max(0, val)));
                }}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 outline-none text-lg font-bold text-center"
                placeholder="0"
                dir="ltr"
                autoFocus
              />
            </div>

            <div className="grid grid-cols-5 gap-2 mb-4">
              {[1, 2, 5, 10, 20].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={amt > cartSubtotal}
                  onClick={() => { setDiscountType('amount'); setDiscount(amt); }}
                  className={`py-2 rounded-lg text-xs font-medium border disabled:opacity-30 ${discount === amt ? 'bg-primary text-white border-primary' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                >
                  {amt} ₪
                </button>
              ))}
            </div>

            {discount > 0 && (
              <p className="text-sm text-center mb-3" style={{ fontFamily: FONT_UI }}>
                الإجمالي بعد الخصم: <strong className="text-primary">{fmtMoney(cartTotal)}</strong>
              </p>
            )}

            <div className="flex gap-2">
              {discount > 0 && (
                <button
                  type="button"
                  onClick={() => { setDiscount(0); setShowDiscountModal(false); }}
                  className="px-4 py-3 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium"
                >
                  إزالة
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowDiscountModal(false)}
                className="flex-1 py-3 rounded-xl bg-primary text-white text-sm font-medium hover:opacity-90"
              >
                تطبيق الخصم
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

function App() {
  if (isCloudUnavailable) {
    return <CloudConfigRequired missingKeys={firebaseConnectionInfo.missingKeys} />;
  }
  return <AppCore />;
}

export default App;