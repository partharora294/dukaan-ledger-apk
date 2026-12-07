import React, { useState, useEffect, useMemo } from 'react';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  IndianRupee,
  CreditCard,
  Smartphone,
  Banknote,
  Landmark,
  Users,
  BarChart3,
  PlusCircle,
  Search,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  Download,
  Upload,
  Lock,
  Trash2,
  Edit3,
  RotateCcw,
  Printer,
  Receipt,
  Settings,
  MessageCircle,
  CheckCircle2,
  ChevronRight,
  ArrowLeft,
  Tag,
  Calendar,
  Plus,
  X
} from 'lucide-react';

const STORAGE_KEYS = {
  PROFILE: 'chunari_store_profile_v2',
  SALES: 'chunari_store_sales_v2',
  CREDITORS: 'chunari_store_creditors_v2',
  LEDGER: 'chunari_store_ledger_v2',
  BILL_SEQ: 'chunari_bill_seq_v2',
  PIN: 'chunari_store_pin_v2',
  LAST_BACKUP: 'chunari_last_backup_v2'
};

const PRODUCT_PRESETS = ['Suit', 'Saree', 'Dress'];
const DISCOUNT_PRESETS = [0, 20, 25, 30];

const formatINR = (num) => {
  const val = Number(num) || 0;
  return '₹' + val.toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

const formatDateShort = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatDateTime = (iso) => {
  const d = new Date(iso);
  return (
    d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) +
    ' • ' +
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  );
};

const getLocalDateKey = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export default function App() {
  const [storeProfile, setStoreProfile] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.PROFILE)) || null;
    } catch {
      return null;
    }
  });

  const [setupForm, setSetupForm] = useState({
    businessName: 'Chunari The Ethnic Store',
    address: '',
    contact: '',
    gstin: ''
  });
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [sales, setSales] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.SALES)) || [];
    } catch {
      return [];
    }
  });

  const [creditors, setCreditors] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.CREDITORS)) || [];
    } catch {
      return [];
    }
  });

  const [ledgerEntries, setLedgerEntries] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.LEDGER)) || [];
    } catch {
      return [];
    }
  });

  const [billSeq, setBillSeq] = useState(() => {
    return parseInt(localStorage.getItem(STORAGE_KEYS.BILL_SEQ) || '1', 10);
  });

  const [savedPin, setSavedPin] = useState(() => localStorage.getItem(STORAGE_KEYS.PIN) || '');
  const [lastBackup, setLastBackup] = useState(() => localStorage.getItem(STORAGE_KEYS.LAST_BACKUP) || '');
  const [isUnlocked, setIsUnlocked] = useState(() => !localStorage.getItem(STORAGE_KEYS.PIN));
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [newPinInput, setNewPinInput] = useState('');

  const [activeTab, setActiveTab] = useState('bill');
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [toast, setToast] = useState(null);

  // TAB 1: THERMAL BILLING GENERATOR STATE
  const [selectedProductType, setSelectedProductType] = useState('Suit');
  const [customProductName, setCustomProductName] = useState('');
  const [itemMrp, setItemMrp] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [billItems, setBillItems] = useState([]);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [billCustomerName, setBillCustomerName] = useState('');
  const [billPaymentMode, setBillPaymentMode] = useState('CASH');
  const [generatedReceipt, setGeneratedReceipt] = useState(null);

  // TAB 2: QUICK SALE & CASH RETURN STATE
  const [quickModeType, setQuickModeType] = useState('SALE');
  const [saleAmount, setSaleAmount] = useState('');
  const [saleNote, setSaleNote] = useState('');
  const [editingSale, setEditingSale] = useState(null);

  // TAB 3: CREDIT (UDHAAR) STATE
  const [creditName, setCreditName] = useState('');
  const [creditPhone, setCreditPhone] = useState('');
  const [creditAmount, setCreditAmount] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [selectedCreditorId, setSelectedCreditorId] = useState(null);

  // TAB 4: CUSTOMER LEDGERS STATE
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerSort, setLedgerSort] = useState('due_desc');
  const [activeCreditorId, setActiveCreditorId] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // TAB 5: DASHBOARD DATE INSPECTOR & ANALYTICS STATE
  const [chartRange, setChartRange] = useState(7);
  const [selectedDashboardDate, setSelectedDashboardDate] = useState(() => getLocalDateKey());

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(sales));
  }, [sales]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CREDITORS, JSON.stringify(creditors));
  }, [creditors]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.LEDGER, JSON.stringify(ledgerEntries));
  }, [ledgerEntries]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.BILL_SEQ, String(billSeq));
  }, [billSeq]);

  useEffect(() => {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
  }, []);

  const triggerToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2800);
  };

  const handleSaveStoreProfile = (e) => {
    e.preventDefault();
    if (!setupForm.businessName.trim() || !setupForm.address.trim() || !setupForm.contact.trim()) {
      triggerToast('Enter Business Name, Address & Contact No.', 'error');
      return;
    }
    const cleanProfile = {
      businessName: setupForm.businessName.trim(),
      address: setupForm.address.trim(),
      contact: setupForm.contact.trim(),
      gstin: setupForm.gstin.trim().toUpperCase()
    };
    localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(cleanProfile));
    setStoreProfile(cleanProfile);
    setIsEditingProfile(false);
    triggerToast('Store receipt details saved');
  };

  const handleUnlock = (e) => {
    e.preventDefault();
    if (pinInput === savedPin) {
      setIsUnlocked(true);
      setPinInput('');
      setPinError('');
    } else {
      setPinError('Incorrect 4-digit PIN');
      setPinInput('');
    }
  };

  // ==========================================
  // 1. THERMAL RECEIPT BILLING LOGIC (58MM)
  // ==========================================
  const handleAddBillItem = (e) => {
    e.preventDefault();
    const productName =
      selectedProductType === 'CUSTOM' ? customProductName.trim() : selectedProductType;
    const mrp = parseFloat(itemMrp);
    const qty = Math.max(1, parseInt(itemQty, 10) || 1);

    if (!productName) {
      triggerToast('Enter custom product name', 'error');
      return;
    }
    if (!mrp || mrp <= 0) {
      triggerToast('Enter valid MRP amount', 'error');
      return;
    }

    const newItem = {
      id: 'item_' + Date.now() + Math.random().toString(36).slice(2, 5),
      name: productName,
      mrp,
      qty,
      amount: mrp * qty
    };

    setBillItems((prev) => [...prev, newItem]);
    setItemMrp('');
    setItemQty('1');
    if (selectedProductType === 'CUSTOM') {
      setCustomProductName('');
    }
  };

  const handleRemoveBillItem = (id) => {
    setBillItems((prev) => prev.filter((item) => item.id !== id));
  };

  const billTotals = useMemo(() => {
    const subtotal = billItems.reduce((sum, item) => sum + item.amount, 0);
    const discountAmount = Math.round((subtotal * discountPercent) / 100);
    const netTotal = Math.max(0, subtotal - discountAmount);
    return { subtotal, discountAmount, netTotal };
  }, [billItems, discountPercent]);

  const handleGenerateBill = () => {
    if (billItems.length === 0) {
      triggerToast('Add at least one product to generate bill', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const invoiceNo = `INV-${new Date().getFullYear()}-${String(billSeq).padStart(4, '0')}`;

    const receiptObj = {
      invoiceNo,
      createdAt: nowIso,
      customerName: billCustomerName.trim() || 'Walk-in Customer',
      items: billItems,
      subtotal: billTotals.subtotal,
      discountPercent,
      discountAmount: billTotals.discountAmount,
      netTotal: billTotals.netTotal,
      paymentMode: billPaymentMode
    };

    const itemSummary = billItems.map((i) => `${i.name} x${i.qty}`).join(', ');
    const saleRecord = {
      id: 'sale_' + Date.now(),
      type: 'SALE',
      amount: billTotals.netTotal,
      payment_mode: billPaymentMode,
      note: `${invoiceNo}: ${itemSummary}${discountPercent > 0 ? ` (${discountPercent}% Off)` : ''}`,
      created_at: nowIso,
      receipt: receiptObj
    };

    setSales((prev) => [saleRecord, ...prev]);
    setBillSeq((prev) => prev + 1);
    setGeneratedReceipt(receiptObj);
    setBillItems([]);
    setDiscountPercent(0);
    setBillCustomerName('');
    triggerToast(`Bill ${invoiceNo} generated`);
  };

  const buildEscPosTextReceipt = (r) => {
    const line = '--------------------------------';
    const doubleLine = '================================';
    const itemsText = r.items
      .map(
        (it) =>
          `${it.name}\n  ${it.qty} x Rs.${it.mrp.toFixed(0)} = Rs.${it.amount.toFixed(0)}`
      )
      .join('\n');

    return [
      storeProfile.businessName.toUpperCase(),
      storeProfile.address,
      `Ph: ${storeProfile.contact}`,
      storeProfile.gstin ? `GSTIN: ${storeProfile.gstin}` : '',
      doubleLine,
      `BILL NO: ${r.invoiceNo}`,
      `DATE   : ${formatDateTime(r.createdAt)}`,
      `BUYER  : ${r.customerName}`,
      `MODE   : ${r.paymentMode}`,
      line,
      'ITEM              QTY     AMOUNT',
      line,
      itemsText,
      line,
      `SUBTOTAL         : Rs.${r.subtotal.toFixed(2)}`,
      r.discountPercent > 0
        ? `DISCOUNT (${r.discountPercent}%)   : -Rs.${r.discountAmount.toFixed(2)}`
        : 'DISCOUNT (0%)    : Rs.0.00',
      doubleLine,
      `NET PAYABLE      : Rs.${r.netTotal.toFixed(2)}`,
      doubleLine,
      'Thank you for shopping with us!',
      'Visit Again!'
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handlePrintThermal = () => {
    window.print();
  };

  const handleSendToPrinterApp = async () => {
    if (!generatedReceipt) return;
    const rawText = buildEscPosTextReceipt(generatedReceipt);
    try {
      await Share.share({
        title: `Print Receipt ${generatedReceipt.invoiceNo}`,
        text: rawText,
        dialogTitle: 'Select Bluetooth Print App (RawBT / Thermal Print)'
      });
    } catch {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(rawText);
        triggerToast('Receipt text copied for Bluetooth Print App');
      }
    }
  };

  // ==========================================
  // 2. QUICK SALE, EDIT SALE & CASH RETURN LOGIC
  // ==========================================
  const handleRecordQuickEntry = (mode) => {
    const amt = parseFloat(saleAmount);
    if (!amt || amt <= 0) {
      triggerToast('Enter a valid amount', 'error');
      return;
    }

    const isReturn = quickModeType === 'RETURN';
    const entryMode = isReturn ? 'CASH' : mode;
    const newEntry = {
      id: 'sale_' + Date.now(),
      type: isReturn ? 'RETURN' : 'SALE',
      amount: amt,
      payment_mode: entryMode,
      note:
        saleNote.trim() ||
        (isReturn ? 'Product Return (Cash Refunded)' : 'Quick Apparel Sale'),
      created_at: new Date().toISOString()
    };

    setSales((prev) => [newEntry, ...prev]);
    setSaleAmount('');
    setSaleNote('');
    if (isReturn) {
      setQuickModeType('SALE');
      triggerToast(`Cash Return of ${formatINR(amt)} deducted from Cash-in-Hand`);
    } else {
      triggerToast(`${formatINR(amt)} recorded via ${entryMode}`);
    }
  };

  const handleSaveEditedSale = (e) => {
    e.preventDefault();
    if (!editingSale) return;
    const amt = parseFloat(editingSale.amount);
    if (!amt || amt <= 0) {
      triggerToast('Enter a valid amount', 'error');
      return;
    }
    setSales((prev) =>
      prev.map((s) =>
        s.id === editingSale.id
          ? {
              ...s,
              amount: amt,
              payment_mode: editingSale.type === 'RETURN' ? 'CASH' : editingSale.payment_mode,
              note: editingSale.note.trim() || s.note
            }
          : s
      )
    );
    setEditingSale(null);
    triggerToast('Sale entry updated');
  };

  const handleDeleteSale = (id) => {
    if (window.confirm('Delete this entry permanently?')) {
      setSales((prev) => prev.filter((s) => s.id !== id));
      triggerToast('Entry deleted', 'info');
    }
  };

  // ==========================================
  // 3. CREDIT (UDHAAR) & CUSTOMER LEDGER LOGIC
  // ==========================================
  const matchingCreditors = useMemo(() => {
    const qName = creditName.trim().toLowerCase();
    const qPhone = creditPhone.trim();
    if (!qName && !qPhone) return [];
    return creditors.filter(
      (c) =>
        (qName && c.name.toLowerCase().includes(qName)) ||
        (qPhone && c.phone.includes(qPhone))
    );
  }, [creditors, creditName, creditPhone]);

  const handleSelectExistingCreditor = (creditor) => {
    setSelectedCreditorId(creditor.id);
    setCreditName(creditor.name);
    setCreditPhone(creditor.phone);
  };

  const handleRecordCredit = (e) => {
    e.preventDefault();
    const name = creditName.trim();
    const phone = creditPhone.replace(/\D/g, '');
    const amt = parseFloat(creditAmount);

    if (!name) {
      triggerToast('Enter buyer name', 'error');
      return;
    }
    if (phone.length !== 10) {
      triggerToast('Enter valid 10-digit mobile number', 'error');
      return;
    }
    if (!amt || amt <= 0) {
      triggerToast('Enter valid credit amount', 'error');
      return;
    }

    const now = new Date().toISOString();
    let targetCreditor =
      creditors.find((c) => c.id === selectedCreditorId) ||
      creditors.find((c) => c.phone === phone);

    let creditorId;
    let newBalance;

    if (targetCreditor) {
      creditorId = targetCreditor.id;
      newBalance = targetCreditor.total_due + amt;
      setCreditors((prev) =>
        prev.map((c) =>
          c.id === creditorId
            ? { ...c, name, total_due: newBalance, updated_at: now }
            : c
        )
      );
    } else {
      creditorId = 'cred_' + Date.now();
      newBalance = amt;
      const newCreditor = {
        id: creditorId,
        name,
        phone,
        total_due: newBalance,
        created_at: now,
        updated_at: now
      };
      setCreditors((prev) => [newCreditor, ...prev]);
    }

    const entry = {
      id: 'led_' + Date.now(),
      creditor_id: creditorId,
      type: 'CREDIT_GIVEN',
      amount: amt,
      balance_after: newBalance,
      note: creditNote.trim() || 'Ethnic Wear Credit Sale',
      created_at: now
    };

    setLedgerEntries((prev) => [entry, ...prev]);
    setCreditName('');
    setCreditPhone('');
    setCreditAmount('');
    setCreditNote('');
    setSelectedCreditorId(null);
    triggerToast(`Ledger updated for ${name} (+${formatINR(amt)})`);
  };

  const handleRecordRepayment = (e) => {
    e.preventDefault();
    const amt = parseFloat(paymentAmount);
    const creditor = creditors.find((c) => c.id === activeCreditorId);
    if (!creditor) return;
    if (!amt || amt <= 0) {
      triggerToast('Enter valid payment amount', 'error');
      return;
    }

    const now = new Date().toISOString();
    const updatedDue = Math.max(0, creditor.total_due - amt);

    setCreditors((prev) =>
      prev.map((c) =>
        c.id === creditor.id
          ? { ...c, total_due: updatedDue, updated_at: now }
          : c
      )
    );

    const entry = {
      id: 'led_' + Date.now(),
      creditor_id: creditor.id,
      type: 'PAYMENT_RECEIVED',
      amount: amt,
      balance_after: updatedDue,
      note: paymentNote.trim() || 'Payment Received (Jama)',
      created_at: now
    };

    setLedgerEntries((prev) => [entry, ...prev]);
    setPaymentAmount('');
    setPaymentNote('');
    setShowPaymentModal(false);
    triggerToast(`Received ${formatINR(amt)} from ${creditor.name}`);
  };

  // ==========================================
  // 4. NATIVE ANDROID FILESYSTEM & SHARE BACKUP
  // ==========================================
  const saveAndShareNativeFile = async (filename, content, mimeType) => {
    try {
      const writeResult = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Documents,
        encoding: Encoding.UTF8
      });

      await Share.share({
        title: filename,
        url: writeResult.uri,
        dialogTitle: `Save or Share ${filename}`
      });

      triggerToast(`Saved to Documents/${filename}`);
    } catch {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      triggerToast(`${filename} exported`);
    }
  };

  const handleExportJSON = async () => {
    const dateStr = getLocalDateKey();
    const filename = `Chunari_Backup_${dateStr}.json`;
    const payload = JSON.stringify(
      {
        app: 'Chunari-The-Ethnic-Store',
        exported_at: new Date().toISOString(),
        storeProfile,
        sales,
        creditors,
        ledgerEntries
      },
      null,
      2
    );

    await saveAndShareNativeFile(filename, payload, 'application/json');
    const now = new Date().toISOString();
    localStorage.setItem(STORAGE_KEYS.LAST_BACKUP, now);
    setLastBackup(now);
  };

  const handleExportCSV = async () => {
    const dateStr = getLocalDateKey();
    const filename = `Chunari_Sales_and_Ledgers_${dateStr}.csv`;

    const lines = [
      ['=== SALES & RETURNS REGISTER ==='],
      ['Date & Time', 'Entry Type', 'Payment Mode', 'Amount (INR)', 'Details']
    ];

    sales.forEach((s) => {
      lines.push([
        `"${formatDateTime(s.created_at)}"`,
        s.type || 'SALE',
        s.payment_mode,
        s.type === 'RETURN' ? -s.amount : s.amount,
        `"${(s.note || '').replace(/"/g, '""')}"`
      ]);
    });

    lines.push(['']);
    lines.push(['=== CUSTOMER CREDIT (UDHAAR) LEDGERS ===']);
    lines.push(['Customer Name', 'Mobile Number', 'Pending Balance (INR)', 'Last Updated']);

    creditors.forEach((c) => {
      lines.push([
        `"${c.name.replace(/"/g, '""')}"`,
        c.phone,
        c.total_due,
        `"${formatDateShort(c.updated_at)}"`
      ]);
    });

    const csvString = lines.map((row) => row.join(',')).join('\n');
    await saveAndShareNativeFile(filename, csvString, 'text/csv;charset=utf-8;');
  };

  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(evt.target.result);
        if (!Array.isArray(parsed.sales) || !Array.isArray(parsed.creditors)) {
          throw new Error('Invalid backup format');
        }
        if (
          window.confirm(
            `Restore ${parsed.sales.length} sales and ${parsed.creditors.length} customer ledgers?`
          )
        ) {
          setSales(parsed.sales);
          setCreditors(parsed.creditors);
          setLedgerEntries(parsed.ledgerEntries || []);
          if (parsed.storeProfile) {
            localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(parsed.storeProfile));
            setStoreProfile(parsed.storeProfile);
          }
          triggerToast('Database restored successfully');
          setShowBackupModal(false);
        }
      } catch {
        triggerToast('Invalid backup file', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSavePin = () => {
    if (!/^\d{4}$/.test(newPinInput)) {
      triggerToast('PIN must be 4 digits', 'error');
      return;
    }
    localStorage.setItem(STORAGE_KEYS.PIN, newPinInput);
    setSavedPin(newPinInput);
    setNewPinInput('');
    triggerToast('4-digit App Lock enabled');
  };

  const handleRemovePin = () => {
    localStorage.removeItem(STORAGE_KEYS.PIN);
    setSavedPin('');
    triggerToast('App Lock removed', 'info');
  };

  // ==========================================
  // 5. ANALYTICS, CASH-IN-HAND & DATE-WISE INSPECTOR
  // ==========================================
  const todayKey = getLocalDateKey();

  const todayQuickList = useMemo(() => {
    return sales.filter((s) => getLocalDateKey(new Date(s.created_at)) === todayKey);
  }, [sales, todayKey]);

  const selectedDateDetails = useMemo(() => {
    const dayTransactions = sales.filter(
      (s) => getLocalDateKey(new Date(s.created_at)) === selectedDashboardDate
    );
    const dayCreditIssued = ledgerEntries.filter(
      (l) =>
        l.type === 'CREDIT_GIVEN' &&
        getLocalDateKey(new Date(l.created_at)) === selectedDashboardDate
    );

    const grossCash = dayTransactions
      .filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CASH')
      .reduce((acc, s) => acc + s.amount, 0);

    const cashReturns = dayTransactions
      .filter((s) => s.type === 'RETURN')
      .reduce((acc, s) => acc + s.amount, 0);

    const netCashInHand = grossCash - cashReturns;

    const upi = dayTransactions
      .filter((s) => s.type !== 'RETURN' && s.payment_mode === 'UPI')
      .reduce((acc, s) => acc + s.amount, 0);

    const card = dayTransactions
      .filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CARD')
      .reduce((acc, s) => acc + s.amount, 0);

    const bank = dayTransactions
      .filter((s) => s.type !== 'RETURN' && s.payment_mode === 'BANK')
      .reduce((acc, s) => acc + s.amount, 0);

    const creditTotal = dayCreditIssued.reduce((acc, l) => acc + l.amount, 0);
    const netDayTotal = netCashInHand + upi + card + bank + creditTotal;

    return {
      transactions: dayTransactions,
      grossCash,
      cashReturns,
      netCashInHand,
      upi,
      card,
      bank,
      creditTotal,
      netDayTotal
    };
  }, [sales, ledgerEntries, selectedDashboardDate]);

  const analytics = useMemo(() => {
    const totalPendingCredit = creditors.reduce((acc, c) => acc + c.total_due, 0);

    const allGrossCash = sales
      .filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CASH')
      .reduce((acc, s) => acc + s.amount, 0);
    const allCashReturns = sales
      .filter((s) => s.type === 'RETURN')
      .reduce((acc, s) => acc + s.amount, 0);
    const netCashInHandAllTime = allGrossCash - allCashReturns;

    const totalDigitalBankAllTime = sales
      .filter(
        (s) =>
          s.type !== 'RETURN' &&
          (s.payment_mode === 'UPI' || s.payment_mode === 'CARD' || s.payment_mode === 'BANK')
      )
      .reduce((acc, s) => acc + s.amount, 0);

    const totalCreditIssued = ledgerEntries
      .filter((l) => l.type === 'CREDIT_GIVEN')
      .reduce((acc, l) => acc + l.amount, 0);
    const totalRecovered = ledgerEntries
      .filter((l) => l.type === 'PAYMENT_RECEIVED')
      .reduce((acc, l) => acc + l.amount, 0);

    const recoveryRate =
      totalCreditIssued > 0 ? Math.round((totalRecovered / totalCreditIssued) * 100) : 100;

    const days = [];
    for (let i = chartRange - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      const label = d.toLocaleDateString('
