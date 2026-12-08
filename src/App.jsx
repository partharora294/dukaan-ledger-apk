import React, { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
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
  X,
  Contact,
  QrCode
} from 'lucide-react';

const STORAGE_KEYS = {
  PROFILE: 'chunari_store_profile_v2',
  SALES: 'chunari_store_sales_v2',
  CREDITORS: 'chunari_store_creditors_v2',
  LEDGER: 'chunari_store_ledger_v2',
  BILL_CUSTOMERS: 'chunari_bill_customers_v3',
  FY_BILL_STATE: 'chunari_fy_bill_state_v4',
  PIN: 'chunari_store_pin_v2',
  LAST_BACKUP: 'chunari_last_backup_v2'
};

const PRODUCT_PRESETS = ['Suit', 'Saree', 'Dress'];
const DISCOUNT_PRESETS = [0, 20, 25, 30];
const PAYMENT_MODES = ['CASH', 'UPI', 'CARD', 'BANK'];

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

// Indian Financial Year helper (April 1 to March 31) -> e.g. "26-27"
const getFinancialYearCode = (dateObj = new Date()) => {
  const year = dateObj.getFullYear();
  const month = dateObj.getMonth(); // 0 = Jan, 3 = April
  const startYear = month >= 3 ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  const startYearShort = String(startYear % 100).padStart(2, '0');
  return `${startYearShort}-${endYearShort}`;
};

// Word-wrap helper for 32-column thermal receipt so words never split mid-letter
const wrapText32 = (text, maxCols = 32) => {
  const paragraphs = String(text || '').split('\n');
  const out = [];
  paragraphs.forEach((p) => {
    const words = p.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return;
    let current = '';
    words.forEach((w) => {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= maxCols) {
        current += ' ' + w;
      } else {
        out.push(current);
        current = w;
      }
    });
    if (current) out.push(current);
  });
  return out;
};

// High-resolution 384px (58mm thermal head width) Bitmap Receipt Renderer
// Renders bold/large centered Business Name, crisp QR codes, two phone lines, and clean word-wrapped footer
const renderThermalReceiptBitmapBase64 = async (receipt, profile, locQrUrl, revQrUrl) => {
  const W = 384; // Exact 58mm thermal printhead width (384 dots @ 203 DPI)
  const PAD_X = 8;
  const MAX_W = W - PAD_X * 2;
  const FONT = '"Courier New", Courier, monospace';

  const loadImage = (src) =>
    new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const [locImg, revImg] = await Promise.all([
    loadImage(locQrUrl),
    loadImage(revQrUrl)
  ]);

  // Helper to wrap pixel-accurate text on canvas
  const wrapCanvasLines = (ctx, text, maxWidth) => {
    const rawParas = String(text || '').split('\n');
    const lines = [];
    rawParas.forEach((para) => {
      const words = para.trim().split(/\s+/).filter(Boolean);
      let line = '';
      words.forEach((word) => {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width <= maxWidth) {
          line = test;
        } else {
          if (line) lines.push(line);
          line = word;
        }
      });
      if (line) lines.push(line);
    });
    return lines;
  };

  // Pre-measure canvas height
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');

  mCtx.font = `bold 19px ${FONT}`;
  const addressLines = wrapCanvasLines(mCtx, profile.address, MAX_W);

  mCtx.font = `bold 18px ${FONT}`;
  const reviewPromptLines = revImg
    ? wrapCanvasLines(mCtx, 'Loved shopping with us? Please leave a Google review!', MAX_W)
    : [];

  let totalHeight = 20;
  totalHeight += 68; // Bold Large Business Name (2 lines max)
  totalHeight += addressLines.length * 24 + 8;
  if (locImg) totalHeight += 155; // Location QR block
  totalHeight += 24; // Ph 1
  if (profile.contact2) totalHeight += 24; // Ph 2 on second line
  if (profile.gstin) totalHeight += 24;
  totalHeight += 26; // Divider
  totalHeight += 26; // TAX INVOICE
  totalHeight += 24 * 4; // Bill No, Date, Buyer, Mode
  if (receipt.customerPhone) totalHeight += 24;
  totalHeight += 24; // Divider
  totalHeight += 26; // ITEM QTY AMOUNT header
  totalHeight += 20; // Divider
  totalHeight += receipt.items.length * 52; // Each item (2 lines)
  totalHeight += 20; // Divider
  totalHeight += 52; // Subtotal + Discount
  totalHeight += 20; // Divider
  totalHeight += 34; // NET PAYABLE
  totalHeight += 24; // Divider
  totalHeight += 54; // Thank you + Visit Again
  if (revImg) {
    totalHeight += reviewPromptLines.length * 24 + 175;
  }
  totalHeight += 65; // Bottom feed margin so tear bar never clips text

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');

  // Solid crisp white background & pure black ink (no grey antialiasing blur on thermal head)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, totalHeight);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = 14;

  const drawDashedLine = () => {
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('--------------------------------', PAD_X, y);
    y += 20;
  };

  const drawDoubleLine = () => {
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('================================', PAD_X, y);
    y += 22;
  };

  // 1. BOLD & BIGGER CENTERED BUSINESS NAME
  ctx.font = `900 28px ${FONT}`;
  const titleLines = wrapCanvasLines(ctx, profile.businessName.toUpperCase(), MAX_W);
  ctx.textAlign = 'center';
  titleLines.forEach((tl) => {
    ctx.fillText(tl, W / 2, y);
    y += 32;
  });
  y += 4;

  // 2. Left-aligned Address
  ctx.font = `bold 18px ${FONT}`;
  ctx.textAlign = 'left';
  addressLines.forEach((al) => {
    ctx.fillText(al, PAD_X, y);
    y += 23;
  });
  y += 4;

  // 3. Location QR right after address
  if (locImg) {
    const qrSize = 136;
    ctx.drawImage(locImg, PAD_X, y, qrSize, qrSize);
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillText('Scan for', PAD_X + qrSize + 14, y + 42);
    ctx.fillText('Store Location', PAD_X + qrSize + 14, y + 66);
    y += qrSize + 14;
  }

  // 4. Phone 1 on Line 1, Phone 2 on Line 2 (Never split mid-number)
  ctx.font = `bold 18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`Ph: ${profile.contact}`, PAD_X, y);
  y += 23;
  if (profile.contact2) {
    ctx.fillText(`Ph: ${profile.contact2}`, PAD_X, y);
    y += 23;
  }

  if (profile.gstin) {
    ctx.fillText(`GSTIN: ${profile.gstin}`, PAD_X, y);
    y += 24;
  }

  drawDoubleLine();

  ctx.font = `900 19px ${FONT}`;
  ctx.fillText('TAX INVOICE / RECEIPT', PAD_X, y);
  y += 26;

  // 5. Invoice Metadata
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(`BILL NO: ${receipt.invoiceNo}`, PAD_X, y);
  y += 23;
  ctx.fillText(`DATE   : ${formatDateTime(receipt.createdAt)}`, PAD_X, y);
  y += 23;
  ctx.fillText(`BUYER  : ${receipt.customerName}`, PAD_X, y);
  y += 23;
  if (receipt.customerPhone) {
    ctx.fillText(`PHONE  : ${receipt.customerPhone}`, PAD_X, y);
    y += 23;
  }
  ctx.fillText(`MODE   : ${receipt.paymentMode}`, PAD_X, y);
  y += 24;

  drawDashedLine();

  // 6. Aligned Table Headers: ITEM (left), QTY (right @ x=245), AMOUNT (right @ W-PAD_X)
  ctx.font = `900 18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('ITEM', PAD_X, y);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', 245, y);
  ctx.fillText('AMOUNT', W - PAD_X, y);
  y += 23;

  drawDashedLine();

  // 7. Items Rows
  receipt.items.forEach((it) => {
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'left';
    const shortName = String(it.name || '').slice(0, 16);
    ctx.fillText(shortName, PAD_X, y);

    ctx.textAlign = 'right';
    ctx.fillText(String(it.qty), 245, y);
    ctx.fillText(`Rs.${Number(it.amount).toFixed(0)}`, W - PAD_X, y);
    y += 22;

    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`  @ Rs.${Number(it.mrp).toFixed(0)}`, PAD_X, y);
    y += 24;
  });

  drawDashedLine();

  // 8. Totals
  ctx.font = `bold 18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('SUBTOTAL', PAD_X, y);
  ctx.textAlign = 'right';
  ctx.fillText(`Rs.${receipt.subtotal.toFixed(2)}`, W - PAD_X, y);
  y += 24;

  ctx.textAlign = 'left';
  ctx.fillText(`DISCOUNT (${receipt.discountPercent}%)`, PAD_X, y);
  ctx.textAlign = 'right';
  ctx.fillText(`-Rs.${receipt.discountAmount.toFixed(2)}`, W - PAD_X, y);
  y += 24;

  drawDoubleLine();

  ctx.font = `900 22px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('NET PAYABLE', PAD_X, y);
  ctx.textAlign = 'right';
  ctx.fillText(`Rs.${receipt.netTotal.toFixed(2)}`, W - PAD_X, y);
  y += 28;

  drawDoubleLine();

  // 9. Thank You & Word-Wrapped Google Review Prompt + Review QR
  ctx.font = `bold 18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('Thank you for shopping with us!', PAD_X, y);
  y += 23;
  ctx.fillText('Visit Again!', PAD_X, y);
  y += 28;

  if (revImg) {
    ctx.font = `bold 17px ${FONT}`;
    reviewPromptLines.forEach((rl) => {
      ctx.fillText(rl, PAD_X, y);
      y += 22;
    });
    y += 6;
    const revSize = 152;
    ctx.drawImage(revImg, (W - revSize) / 2, y, revSize, revSize);
    y += revSize + 12;
  }

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.split(',')[1]; // Raw Base64 PNG
};

export default function App() {
  const [storeProfile, setStoreProfile] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROFILE));
      return saved ? { contact2: '', locationQrUrl: '', reviewQrUrl: '', ...saved } : null;
    } catch {
      return null;
    }
  });

  const [setupForm, setSetupForm] = useState({
    businessName: 'Chunari The Ethnic Store',
    address: '',
    contact: '',
    contact2: '',
    gstin: '',
    locationQrUrl: '',
    reviewQrUrl: ''
  });
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [locationQrDataUrl, setLocationQrDataUrl] = useState('');
  const [reviewQrDataUrl, setReviewQrDataUrl] = useState('');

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

  const [billCustomers, setBillCustomers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.BILL_CUSTOMERS)) || [];
    } catch {
      return [];
    }
  });

  const [fyBillState, setFyBillState] = useState(() => {
    const currentFy = getFinancialYearCode();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.FY_BILL_STATE));
      if (saved && saved.fy === currentFy && typeof saved.seq === 'number') {
        return saved;
      }
      const legacySeq = parseInt(localStorage.getItem('chunari_bill_seq_v2') || '1', 10);
      return { fy: currentFy, seq: legacySeq > 0 ? legacySeq : 1 };
    } catch {
      return { fy: currentFy, seq: 1 };
    }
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
  const [billCustomerPhone, setBillCustomerPhone] = useState('');
  const [billPaymentMode, setBillPaymentMode] = useState('CASH');
  const [generatedReceipt, setGeneratedReceipt] = useState(null);
  const [isPrintingBitmap, setIsPrintingBitmap] = useState(false);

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

  // TAB 4: CUSTOMER LEDGERS & REPAYMENT MODE STATE
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerSort, setLedgerSort] = useState('due_desc');
  const [activeCreditorId, setActiveCreditorId] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('CASH');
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
    localStorage.setItem(STORAGE_KEYS.BILL_CUSTOMERS, JSON.stringify(billCustomers));
  }, [billCustomers]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.FY_BILL_STATE, JSON.stringify(fyBillState));
  }, [fyBillState]);

  useEffect(() => {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
  }, []);

  // Generate High-Contrast Monochrome QR Codes Locally Whenever Profile Changes
  useEffect(() => {
    if (!storeProfile) return;
    if (storeProfile.locationQrUrl && storeProfile.locationQrUrl.trim()) {
      QRCode.toDataURL(storeProfile.locationQrUrl.trim(), {
        width: 180,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' }
      })
        .then((url) => setLocationQrDataUrl(url))
        .catch(() => setLocationQrDataUrl(''));
    } else {
      setLocationQrDataUrl('');
    }

    if (storeProfile.reviewQrUrl && storeProfile.reviewQrUrl.trim()) {
      QRCode.toDataURL(storeProfile.reviewQrUrl.trim(), {
        width: 180,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' }
      })
        .then((url) => setReviewQrDataUrl(url))
        .catch(() => setReviewQrDataUrl(''));
    } else {
      setReviewQrDataUrl('');
    }
  }, [storeProfile]);

  const triggerToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2800);
  };

  const getActiveFyAndSeq = () => {
    const currentFy = getFinancialYearCode();
    if (fyBillState.fy !== currentFy) {
      return { fy: currentFy, seq: 1 };
    }
    return fyBillState;
  };

  const activeFyInfo = getActiveFyAndSeq();

  const handleSaveStoreProfile = (e) => {
    e.preventDefault();
    if (!setupForm.businessName.trim() || !setupForm.address.trim() || !setupForm.contact.trim()) {
      triggerToast('Enter Business Name, Address & Primary Contact No.', 'error');
      return;
    }
    const cleanProfile = {
      businessName: setupForm.businessName.trim(),
      address: setupForm.address.trim(),
      contact: setupForm.contact.trim(),
      contact2: (setupForm.contact2 || '').trim(),
      gstin: (setupForm.gstin || '').trim().toUpperCase(),
      locationQrUrl: (setupForm.locationQrUrl || '').trim(),
      reviewQrUrl: (setupForm.reviewQrUrl || '').trim()
    };
    localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(cleanProfile));
    setStoreProfile(cleanProfile);
    setIsEditingProfile(false);
    triggerToast('Store details & QR links saved');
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
  // 1. THERMAL RECEIPT BILLING LOGIC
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

    const cleanCustName = billCustomerName.trim();
    const cleanCustPhone = billCustomerPhone.replace(/\D/g, '');

    if (cleanCustPhone && cleanCustPhone.length !== 10) {
      triggerToast('Customer phone must be 10 digits (or leave empty)', 'error');
      return;
    }

    const nowObj = new Date();
    const nowIso = nowObj.toISOString();
    const { fy, seq } = getActiveFyAndSeq();
    const invoiceNo = `INV-${fy}-${String(seq).padStart(4, '0')}`;

    let customerSavedMsg = '';
    if (cleanCustName && cleanCustPhone.length === 10) {
      const exactMatchExists = billCustomers.some(
        (cust) =>
          cust.name.trim().toLowerCase() === cleanCustName.toLowerCase() &&
          cust.phone === cleanCustPhone
      );

      if (!exactMatchExists) {
        const newContact = {
          id: 'cust_' + Date.now(),
          name: cleanCustName,
          phone: cleanCustPhone,
          added_at: nowIso
        };
        setBillCustomers((prev) => [newContact, ...prev]);
        customerSavedMsg = ' • Contact saved';
      }
    }

    const receiptObj = {
      invoiceNo,
      createdAt: nowIso,
      customerName: cleanCustName || 'Walk-in Customer',
      customerPhone: cleanCustPhone || '',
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
    setFyBillState({ fy, seq: seq + 1 });
    setGeneratedReceipt(receiptObj);
    setBillItems([]);
    setDiscountPercent(0);
    setBillCustomerName('');
    setBillCustomerPhone('');
    triggerToast(`Bill ${invoiceNo} generated${customerSavedMsg}`);
  };

  // Fallback Text Receipt (word-wrapped & two phone lines)
  const buildEscPosTextReceipt = (r) => {
    const line = '--------------------------------';
    const doubleLine = '================================';
    const tableHeader = 'ITEM             QTY      AMOUNT';
    const itemsText = r.items
      .map((it) => {
        const nameStr = String(it.name || '').slice(0, 15).padEnd(16, ' ');
        const qtyStr = String(it.qty).padStart(4, ' ') + ' ';
        const amtStr = ('Rs.' + Number(it.amount).toFixed(0)).padStart(11, ' ');
        return `${nameStr}${qtyStr}${amtStr}\n  @ Rs.${Number(it.mrp).toFixed(0)}`;
      })
      .join('\n');

    const titleUpper = storeProfile.businessName.toUpperCase();
    const centeredTitle =
      titleUpper.length >= 32
        ? titleUpper
        : ' '.repeat(Math.floor((32 - titleUpper.length) / 2)) + titleUpper;

    const wrappedAddress = wrapText32(storeProfile.address, 32).join('\n');
    const wrappedReviewNote = storeProfile.reviewQrUrl
      ? wrapText32('Loved shopping with us? Please leave a Google review!', 32).join('\n')
      : '';

    return [
      centeredTitle,
      wrappedAddress,
      `Ph: ${storeProfile.contact}`,
      storeProfile.contact2 ? `Ph: ${storeProfile.contact2}` : '',
      storeProfile.gstin ? `GSTIN: ${storeProfile.gstin}` : '',
      doubleLine,
      `BILL NO: ${r.invoiceNo}`,
      `DATE   : ${formatDateTime(r.createdAt)}`,
      `BUYER  : ${r.customerName}`,
      r.customerPhone ? `PHONE  : ${r.customerPhone}` : '',
      `MODE   : ${r.paymentMode}`,
      line,
      tableHeader,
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
      'Visit Again!',
      wrappedReviewNote,
      '\n\n'
    ]
      .filter(Boolean)
      .join('\n');
  };

  // PRIMARY BLUETOOTH PRINT BUTTON:
  // Renders the exact 384px 58mm receipt PNG image (with BOLD BIG Business Name + BOTH QR codes + 2 phone lines)
  // and shares the image file directly to RawBT / Bluetooth Thermal Printer!
  const handleBluetoothImagePrint = async () => {
    if (!generatedReceipt || isPrintingBitmap) return;
    setIsPrintingBitmap(true);
    try {
      const base64Png = await renderThermalReceiptBitmapBase64(
        generatedReceipt,
        storeProfile,
        locationQrDataUrl,
        reviewQrDataUrl
      );

      const fileName = `${generatedReceipt.invoiceNo.replace(/[^a-zA-Z0-9-]/g, '_')}.png`;
      const savedFile = await Filesystem.writeFile({
        path: fileName,
        data: base64Png,
        directory: Directory.Cache
      });

      await Share.share({
        title: `Print ${generatedReceipt.invoiceNo}`,
        url: savedFile.uri,
        dialogTitle: 'Select RawBT to Print Bill with QRs'
      });
    } catch {
      // Fallback to clean word-wrapped text if image share is unavailable
      const rawText = buildEscPosTextReceipt(generatedReceipt);
      try {
        await Share.share({
          title: `Print Receipt ${generatedReceipt.invoiceNo}`,
          text: rawText,
          dialogTitle: 'Select Bluetooth Print App'
        });
      } catch {
        triggerToast('Unable to open Bluetooth print share sheet', 'error');
      }
    } finally {
      setIsPrintingBitmap(false);
    }
  };

  // Secondary Fast Text-Only Bluetooth Share (no images)
  const handleBluetoothTextOnlyPrint = async () => {
    if (!generatedReceipt) return;
    const rawText = buildEscPosTextReceipt(generatedReceipt);
    try {
      await Share.share({
        title: `Print Receipt ${generatedReceipt.invoiceNo}`,
        text: rawText,
        dialogTitle: 'Select Bluetooth Print App (Text Only)'
      });
    } catch {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(rawText);
        triggerToast('Receipt text copied');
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
  // 3. CREDIT (UDHAAR) & CREDIT REPAYMENT -> QUICK SALE + CASH FLOW SYNC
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
    const customNote = paymentNote.trim();
    const formattedLedgerNote = customNote
      ? `Payment Received (${paymentMode}) - ${customNote}`
      : `Payment Received (${paymentMode})`;

    setCreditors((prev) =>
      prev.map((c) =>
        c.id === creditor.id
          ? { ...c, total_due: updatedDue, updated_at: now }
          : c
      )
    );

    const ledgerEntry = {
      id: 'led_' + Date.now(),
      creditor_id: creditor.id,
      type: 'PAYMENT_RECEIVED',
      payment_mode: paymentMode,
      amount: amt,
      balance_after: updatedDue,
      note: formattedLedgerNote,
      created_at: now
    };
    setLedgerEntries((prev) => [ledgerEntry, ...prev]);

    const quickSaleReceiptEntry = {
      id: 'sale_cred_' + Date.now(),
      type: 'CREDIT_RECEIPT',
      amount: amt,
      payment_mode: paymentMode,
      note: `Credit Payment Receipt: ${creditor.name}${customNote ? ` (${customNote})` : ''}`,
      created_at: now
    };
    setSales((prev) => [quickSaleReceiptEntry, ...prev]);

    setPaymentAmount('');
    setPaymentNote('');
    setPaymentMode('CASH');
    setShowPaymentModal(false);
    triggerToast(`Received ${formatINR(amt)} (${paymentMode}) & added to Quick Sale`);
  };

  // ==========================================
  // 4. NATIVE ANDROID FILESYSTEM & SHARE BACKUP + CUSTOMER CONTACTS CSV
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
        fyBillState,
        sales,
        creditors,
        ledgerEntries,
        billCustomers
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
      ['=== SALES, CREDIT RECEIPTS & RETURNS REGISTER ==='],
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

  const handleExportCustomersCSV = async () => {
    if (billCustomers.length === 0) {
      triggerToast('No customer contacts saved from bills yet', 'error');
      return;
    }
    const dateStr = getLocalDateKey();
    const filename = `Chunari_Customer_Contacts_${dateStr}.csv`;

    const lines = [['Customer Name', 'Phone Number', 'Date Added']];
    billCustomers.forEach((c) => {
      lines.push([
        `"${c.name.replace(/"/g, '""')}"`,
        c.phone,
        `"${formatDateShort(c.added_at)}"`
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
          if (Array.isArray(parsed.billCustomers)) {
            setBillCustomers(parsed.billCustomers);
          }
          if (parsed.fyBillState) {
            setFyBillState(parsed.fyBillState);
          }
          if (parsed.storeProfile) {
            const restoredProfile = {
              contact2: '',
              locationQrUrl: '',
              reviewQrUrl: '',
              ...parsed.storeProfile
            };
            localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(restoredProfile));
            setStoreProfile(restoredProfile);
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
      const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

      const daySales = sales.filter((s) => getLocalDateKey(new Date(s.created_at)) === key);
      const dayCash =
        daySales
          .filter((s) => s.type !== 'RETURN' && s.payment_mode === 'CASH')
          .reduce((a, b) => a + b.amount, 0) -
        daySales
          .filter((s) => s.type === 'RETURN')
          .reduce((a, b) => a + b.amount, 0);

      const dayDigital = daySales
        .filter(
          (s) =>
            s.type !== 'RETURN' &&
            (s.payment_mode === 'UPI' || s.payment_mode === 'CARD' || s.payment_mode === 'BANK')
        )
        .reduce((a, b) => a + b.amount, 0);

      const dayCredit = ledgerEntries
        .filter(
          (l) =>
            l.type === 'CREDIT_GIVEN' && getLocalDateKey(new Date(l.created_at)) === key
        )
        .reduce((a, b) => a + b.amount, 0);

      const total = Math.max(0, dayCash + dayDigital + dayCredit);
      days.push({ key, label, total });
    }

    const maxDailyTotal = Math.max(...days.map((d) => d.total), 1);

    const activeDebtors = [...creditors]
      .filter((c) => c.total_due > 0)
      .sort((a, b) => b.total_due - a.total_due);

    const top5Debtors = activeDebtors.slice(0, 5);
    const maxDebtorDue = top5Debtors.length > 0 ? top5Debtors[0].total_due : 1;

    let explanationSentences = [];
    if (activeDebtors.length === 0) {
      explanationSentences.push(
        'Zero pending customer credit right now. All ethnic wear credit accounts are settled.'
      );
    } else {
      const top2Sum = activeDebtors.slice(0, 2).reduce((sum, c) => sum + c.total_due, 0);
      const top2Share = Math.round((top2Sum / totalPendingCredit) * 100);
      if (activeDebtors.length === 1) {
        explanationSentences.push(
          `1 customer (${activeDebtors[0].name}) holds 100% of your pending credit (${formatINR(totalPendingCredit)}).`
        );
      } else {
        explanationSentences.push(
          `Top 2 credit buyers (${activeDebtors[0].name} and ${activeDebtors[1].name}) hold ${formatINR(top2Sum)} (${top2Share}% of total pending credit).`
        );
      }
    }

    return {
      totalPendingCredit,
      netCashInHandAllTime,
      allCashReturns,
      totalDigitalBankAllTime,
      recoveryRate,
      days,
      maxDailyTotal,
      top5Debtors,
      maxDebtorDue,
      explanationSentences
    };
  }, [sales, creditors, ledgerEntries, chartRange]);

  const filteredCreditors = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    let list = creditors.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)
    );
    if (ledgerSort === 'due_desc') list.sort((a, b) => b.total_due - a.total_due);
    else if (ledgerSort === 'recent')
      list.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
    else list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [creditors, ledgerSearch, ledgerSort]);

  if (!storeProfile || isEditingProfile) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col justify-center p-4 max-w-md mx-auto">
        <div className="bg-slate-800 border border-slate-700 rounded-3xl p-5 space-y-4 shadow-2xl my-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
              Store Receipt & QR Setup
            </span>
            <h1 className="text-xl font-extrabold text-white mt-0.5">
              Chunari The Ethnic Store
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Configure your receipt header, phone numbers, and QR codes.
            </p>
          </div>

          <form onSubmit={handleSaveStoreProfile} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Business / Shop Name *
              </label>
              <input
                type="text"
                value={setupForm.businessName}
                onChange={(e) =>
                  setSetupForm({ ...setupForm, businessName: e.target.value })
                }
                placeholder="Chunari The Ethnic Store"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Shop Address *
              </label>
              <textarea
                rows={2}
                value={setupForm.address}
                onChange={(e) =>
                  setSetupForm({ ...setupForm, address: e.target.value })
                }
                placeholder="12/903, Friends Society, Vasundhara, Ghaziabad 201012"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Primary Phone *
                </label>
                <input
                  type="tel"
                  value={setupForm.contact}
                  onChange={(e) =>
                    setSetupForm({ ...setupForm, contact: e.target.value })
                  }
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Second Phone (Opt.)
                </label>
                <input
                  type="tel"
                  value={setupForm.contact2 || ''}
                  onChange={(e) =>
                    setSetupForm({ ...setupForm, contact2: e.target.value })
                  }
                  placeholder="+91 99XXXXXXXX"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                GST Number (GSTIN)
              </label>
              <input
                type="text"
                value={setupForm.gstin || ''}
                onChange={(e) =>
                  setSetupForm({ ...setupForm, gstin: e.target.value })
                }
                placeholder="e.g., 09ABCDE1234F1Z5 (Optional)"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm uppercase focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 text-emerald-400" /> Shop Location QR Link (Google Maps URL)
              </label>
              <input
                type="url"
                value={setupForm.locationQrUrl || ''}
                onChange={(e) =>
                  setSetupForm({ ...setupForm, locationQrUrl: e.target.value })
                }
                placeholder="https://maps.google.com/?q=..."
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 text-amber-400" /> Google Review QR Link
              </label>
              <input
                type="url"
                value={setupForm.reviewQrUrl || ''}
                onChange={(e) =>
                  setSetupForm({ ...setupForm, reviewQrUrl: e.target.value })
                }
                placeholder="https://g.page/r/..."
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              {storeProfile && (
                <button
                  type="button"
                  onClick={() => setIsEditingProfile(false)}
                  className="flex-1 py-3 rounded-xl bg-slate-700 text-slate-200 font-bold text-sm"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm shadow-lg"
              >
                Save & Start Billing
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6">
        <div className="w-16 h-16 rounded-2xl bg-rose-600 flex items-center justify-center mb-4 shadow-lg">
          <Lock className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-xl font-bold tracking-tight">{storeProfile.businessName}</h1>
        <p className="text-slate-400 text-sm mt-1 text-center">
          Enter 4-digit shop PIN to unlock counter
        </p>

        <form onSubmit={handleUnlock} className="w-full max-w-xs mt-6 space-y-4">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            className="w-full text-center text-3xl tracking-[0.75em] py-3.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-rose-500"
            autoFocus
          />
          {pinError && (
            <p className="text-rose-400 text-xs text-center font-medium">{pinError}</p>
          )}
          <button
            type="submit"
            className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 font-semibold text-base"
          >
            Unlock Store
          </button>
        </form>
      </div>
    );
  }

  const activeCreditor = creditors.find((c) => c.id === activeCreditorId);
  const activeCreditorEntries = ledgerEntries.filter(
    (l) => l.creditor_id === activeCreditorId
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24 max-w-md mx-auto shadow-xl border-x border-slate-200 relative">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div className="min-w-0 pr-2">
          <div className="flex items-center gap-1.5">
            <h1 className="text-base font-extrabold text-slate-900 truncate">
              {storeProfile.businessName}
            </h1>
            <span className="shrink-0 inline-flex items-center gap-1 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="w-2.5 h-2.5" /> Offline
            </span>
          </div>
          <p className="text-[11px] text-slate-500 truncate">
            FY {activeFyInfo.fy} • {storeProfile.gstin ? `GSTIN: ${storeProfile.gstin}` : storeProfile.contact}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => {
              setSetupForm(storeProfile);
              setIsEditingProfile(true);
            }}
            className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
            title="Edit Shop Details & QRs"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowBackupModal(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Backup
          </button>
        </div>
      </header>

      {toast && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast.msg}</span>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 1: THERMAL BILLING GENERATOR (58MM RECEIPT)          */}
      {/* ======================================================== */}
      {activeTab === 'bill' && (
        <main className="p-4 space-y-4">
          <form
            onSubmit={handleAddBillItem}
            className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                1. Add Product to Bill
              </h2>
              <span className="text-[11px] font-bold text-rose-600">
                INV-{activeFyInfo.fy}-{String(activeFyInfo.seq).padStart(4, '0')}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {PRODUCT_PRESETS.map((prod) => (
                <button
                  key={prod}
                  type="button"
                  onClick={() => setSelectedProductType(prod)}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    selectedProductType === prod
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {prod}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedProductType('CUSTOM')}
                className={`py-2 rounded-xl text-xs font-bold border transition ${
                  selectedProductType === 'CUSTOM'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                + Custom
              </button>
            </div>

            {selectedProductType === 'CUSTOM' && (
              <input
                type="text"
                value={customProductName}
                onChange={(e) => setCustomProductName(e.target.value)}
                placeholder="Enter custom product name (e.g., Lehenga, Dupatta)"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-600"
                autoFocus
              />
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  MRP Price (₹) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={itemMrp}
                  onChange={(e) => setItemMrp(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2.5 text-lg font-extrabold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Qty
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={itemQty}
                  onChange={(e) => setItemQty(e.target.value)}
                  className="w-full px-3 py-2.5 text-lg font-extrabold text-center bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-600"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Item to Bill
            </button>
          </form>

          {billItems.length > 0 && (
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                2. Bill Summary, Discount & Customer Info
              </h3>

              <div className="divide-y divide-slate-100">
                {billItems.map((item) => (
                  <div
                    key={item.id}
                    className="py-2 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{item.name}</span>
                      <span className="text-slate-500 block text-[11px]">
                        {item.qty} × {formatINR(item.mrp)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-slate-900">
                        {formatINR(item.amount)}
                      </span>
                      <button
                        onClick={() => handleRemoveBillItem(item.id)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-100">
                <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                  Select Discount %
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {DISCOUNT_PRESETS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setDiscountPercent(pct)}
                      className={`py-2 rounded-xl text-xs font-extrabold border transition ${
                        discountPercent === pct
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {pct === 0 ? 'No Disc' : `${pct}% OFF`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={billCustomerName}
                    onChange={(e) => setBillCustomerName(e.target.value)}
                    placeholder="Customer Name (Opt.)"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-600"
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={billCustomerPhone}
                    onChange={(e) =>
                      setBillCustomerPhone(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="10-Digit Phone (Opt.)"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-600"
                  />
                </div>
                {billCustomerName.trim() && billCustomerPhone.length === 10 && (
                  <p className="text-[10px] text-emerald-700 font-semibold px-1">
                    ✓ Will save customer to Contacts CSV (duplicates skipped automatically)
                  </p>
                )}

                <select
                  value={billPaymentMode}
                  onChange={(e) => setBillPaymentMode(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <option value="CASH">Payment Mode: CASH</option>
                  <option value="UPI">Payment Mode: UPI</option>
                  <option value="CARD">Payment Mode: CARD</option>
                  <option value="BANK">Payment Mode: BANK</option>
                </select>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-bold">{formatINR(billTotals.subtotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({discountPercent}%)</span>
                  <span className="font-bold">
                    -{formatINR(billTotals.discountAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>Final Total</span>
                  <span>{formatINR(billTotals.netTotal)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGenerateBill}
                className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-2"
              >
                <Receipt className="w-4 h-4" /> Generate Thermal Receipt Bill
              </button>
            </div>
          )}

          {/* GENERATED 58MM THERMAL RECEIPT PREVIEW & BLUETOOTH BITMAP PRINT */}
          {generatedReceipt && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-emerald-700">
                  Receipt Ready (58mm + QRs)
                </span>
                <button
                  onClick={() => setGeneratedReceipt(null)}
                  className="text-xs font-bold text-slate-500 underline"
                >
                  Close Preview
                </button>
              </div>

              <div className="bg-white border border-slate-300 rounded-xl p-5 mx-auto max-w-[300px] shadow-md text-slate-900 font-mono text-xs">
                {/* BOLD & BIGGER CENTERED BUSINESS NAME */}
                <div className="space-y-0.5 pb-3 border-b border-dashed border-slate-400">
                  <h2 className="text-xl font-black uppercase tracking-wide text-center pb-1.5 leading-tight">
                    {storeProfile.businessName}
                  </h2>
                  <p className="text-[11px] leading-snug text-left">{storeProfile.address}</p>

                  {locationQrDataUrl && (
                    <div className="py-1.5 flex items-center gap-2">
                      <img
                        src={locationQrDataUrl}
                        alt="Shop Location QR"
                        className="w-16 h-16 border border-slate-200"
                      />
                      <span className="text-[10px] font-bold leading-tight text-slate-700">
                        Scan for Store Location
                      </span>
                    </div>
                  )}

                  {/* Phone 1 on Line 1, Phone 2 on Line 2 */}
                  <p className="text-[11px] text-left">Ph: {storeProfile.contact}</p>
                  {storeProfile.contact2 && (
                    <p className="text-[11px] text-left">Ph: {storeProfile.contact2}</p>
                  )}

                  {storeProfile.gstin && (
                    <p className="text-[11px] font-bold text-left">
                      GSTIN: {storeProfile.gstin}
                    </p>
                  )}
                  <p className="pt-2 text-xs font-extrabold tracking-[0.15em] uppercase text-left">
                    TAX INVOICE / RECEIPT
                  </p>
                </div>

                <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-600">BILL NO.</span>
                    <span className="font-bold">{generatedReceipt.invoiceNo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">DATE</span>
                    <span className="font-bold">
                      {formatDateShort(generatedReceipt.createdAt)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">CUSTOMER</span>
                    <span className="font-bold">{generatedReceipt.customerName}</span>
                  </div>
                  {generatedReceipt.customerPhone && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">PHONE</span>
                      <span className="font-bold">{generatedReceipt.customerPhone}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-600">PAYMENT</span>
                    <span className="font-bold">{generatedReceipt.paymentMode}</span>
                  </div>
                </div>

                <div className="py-2.5 border-b border-dashed border-slate-400">
                  <div className="flex items-center font-bold text-[10px] uppercase pb-1.5 border-b border-slate-300">
                    <span className="w-1/2 text-left">ITEM</span>
                    <span className="w-1/6 text-right">QTY</span>
                    <span className="w-1/3 text-right">AMOUNT</span>
                  </div>
                  <div className="divide-y divide-dotted divide-slate-300">
                    {generatedReceipt.items.map((it) => (
                      <div key={it.id} className="py-1.5 flex items-start">
                        <div className="w-1/2 pr-1 text-left">
                          <span className="font-bold block">{it.name}</span>
                          <span className="text-[10px] text-slate-600">
                            @ ₹{it.mrp.toFixed(0)}
                          </span>
                        </div>
                        <span className="w-1/6 text-right font-bold">{it.qty}</span>
                        <span className="w-1/3 text-right font-bold">
                          ₹{it.amount.toFixed(0)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-bold">
                      ₹{generatedReceipt.subtotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Discount ({generatedReceipt.discountPercent}%)</span>
                    <span className="font-bold">
                      -₹{generatedReceipt.discountAmount.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-black pt-1.5 border-t border-slate-800">
                    <span>TOTAL</span>
                    <span>₹{generatedReceipt.netTotal.toFixed(2)}</span>
                  </div>
                </div>

                <div className="pt-3 text-left space-y-1.5">
                  <p className="text-[11px] font-semibold">
                    Thank you for shopping with us!
                  </p>
                  <p className="text-[11px] font-bold">Visit Again!</p>

                  {reviewQrDataUrl && (
                    <div className="pt-2 border-t border-dotted border-slate-300 space-y-1.5">
                      <p className="text-[10px] leading-snug text-slate-700">
                        Loved shopping with us? Please leave a Google review!
                      </p>
                      <div className="flex justify-center">
                        <img
                          src={reviewQrDataUrl}
                          alt="Google Review QR"
                          className="w-20 h-20 border border-slate-200"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Primary Bluetooth Print (Full Receipt + QRs + Bold Title) & Fast Text Backup */}
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={isPrintingBitmap}
                  onClick={handleBluetoothImagePrint}
                  className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-md"
                >
                  <Printer className="w-5 h-5" />
                  {isPrintingBitmap
                    ? 'Preparing Receipt & QRs...'
                    : 'Bluetooth Print (With QRs & Bold Header)'}
                </button>

                <button
                  type="button"
                  onClick={handleBluetoothTextOnlyPrint}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Fast Text-Only Print (No QRs)
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* ======================================================== */}
      {/* TAB 2: QUICK SALE                                        */}
      {/* ======================================================== */}
      {activeTab === 'sale' && (
        <main className="p-4 space-y-4">
          <div className="grid grid-cols-2 gap-2 bg-slate-200/80 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setQuickModeType('SALE')}
              className={`py-2.5 rounded-xl text-xs font-extrabold transition ${
                quickModeType === 'SALE'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              + New Quick Sale
            </button>
            <button
              type="button"
              onClick={() => setQuickModeType('RETURN')}
              className={`py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 transition ${
                quickModeType === 'RETURN'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Product Return (Cash)
            </button>
          </div>

          <div
            className={`rounded-2xl p-4 border shadow-sm space-y-3 ${
              quickModeType === 'RETURN'
                ? 'bg-rose-50/70 border-rose-200'
                : 'bg-white border-slate-200'
            }`}
          >
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600">
              {quickModeType === 'RETURN'
                ? 'Enter Cash Refund Amount Returned to Customer (₹)'
                : 'Enter Sale Amount (₹)'}
            </label>

            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-400">
                ₹
              </span>
              <input
                type="number"
                inputMode="decimal"
                value={saleAmount}
                onChange={(e) => setSaleAmount(e.target.value)}
                placeholder="0"
                className="w-full pl-9 pr-4 py-3.5 text-3xl font-extrabold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-rose-600"
              />
            </div>

            <input
              type="text"
              value={saleNote}
              onChange={(e) => setSaleNote(e.target.value)}
              placeholder={
                quickModeType === 'RETURN'
                  ? 'Returned item note (e.g., Size issue Suit returned)'
                  : 'Product / Note (e.g., Saree, Suit, Dress)'
              }
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-rose-600"
            />

            {quickModeType === 'RETURN' ? (
              <button
                type="button"
                onClick={() => handleRecordQuickEntry('CASH')}
                className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> Record Cash Return (Deducts Cash-in-Hand)
              </button>
            ) : (
              <div className="grid grid-cols-4 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleRecordQuickEntry('CASH')}
                  className="flex flex-col items-center justify-center py-3 px-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold shadow-sm transition"
                >
                  <Banknote className="w-5 h-5 mb-1" />
                  <span className="text-xs">CASH</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRecordQuickEntry('UPI')}
                  className="flex flex-col items-center justify-center py-3 px-1 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-95 text-white font-bold shadow-sm transition"
                >
                  <Smartphone className="w-5 h-5 mb-1" />
                  <span className="text-xs">UPI</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRecordQuickEntry('CARD')}
                  className="flex flex-col items-center justify-center py-3 px-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold shadow-sm transition"
                >
                  <CreditCard className="w-5 h-5 mb-1" />
                  <span className="text-xs">CARD</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRecordQuickEntry('BANK')}
                  className="flex flex-col items-center justify-center py-3 px-1 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-bold shadow-sm transition"
                >
                  <Landmark className="w-5 h-5 mb-1" />
                  <span className="text-xs">BANK</span>
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
              Today&apos;s Counter Entries & Payment Receipts ({todayQuickList.length})
            </h2>

            {todayQuickList.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center border border-dashed border-slate-300">
                <Tag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-600">
                  No sales, credit receipts, or returns recorded today
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {todayQuickList.map((s) => {
                  const isReturn = s.type === 'RETURN';
                  const isCreditReceipt = s.type === 'CREDIT_RECEIPT';
                  return (
                    <div
                      key={s.id}
                      className={`p-3 rounded-xl border flex items-center justify-between ${
                        isReturn
                          ? 'bg-rose-50/70 border-rose-200'
                          : isCreditReceipt
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`font-extrabold ${
                              isReturn
                                ? 'text-rose-700'
                                : isCreditReceipt
                                ? 'text-emerald-800'
                                : 'text-slate-900'
                            }`}
                          >
                            {isReturn ? '-' : '+'}
                            {formatINR(s.amount)}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isReturn
                                ? 'bg-rose-200 text-rose-800'
                                : s.payment_mode === 'CASH'
                                ? 'bg-emerald-100 text-emerald-700'
                                : s.payment_mode === 'UPI'
                                ? 'bg-sky-100 text-sky-700'
                                : s.payment_mode === 'CARD'
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-purple-100 text-purple-700'
                            }`}
                          >
                            {isReturn ? 'CASH RETURN' : s.payment_mode}
                          </span>
                          {isCreditReceipt && (
                            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Payment Receipt
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 truncate mt-0.5">
                          {s.note}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {formatDateTime(s.created_at)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setEditingSale({ ...s })}
                          className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100"
                          title="Edit entry"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteSale(s.id)}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Delete entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* TAB 3: CREDIT ENTRY (UDHAAR)                             */}
      {/* ======================================================== */}
      {activeTab === 'credit' && (
        <main className="p-4 space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-amber-800">
                Total Pending Credit
              </p>
              <p className="text-xl font-extrabold text-amber-950">
                {formatINR(analytics.totalPendingCredit)}
              </p>
            </div>
            <span className="text-xs font-bold bg-amber-200/70 text-amber-900 px-2.5 py-1 rounded-lg">
              {creditors.filter((c) => c.total_due > 0).length} Active Buyers
            </span>
          </div>

          <form
            onSubmit={handleRecordCredit}
            className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3.5"
          >
            <h2 className="text-sm font-extrabold text-slate-900">
              Record Credit Purchase (Udhaar)
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Buyer Name *
              </label>
              <input
                type="text"
                value={creditName}
                onChange={(e) => {
                  setCreditName(e.target.value);
                  setSelectedCreditorId(null);
                }}
                placeholder="Type buyer name..."
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-amber-600"
              />
            </div>

            {matchingCreditors.length > 0 && !selectedCreditorId && (
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-2.5 space-y-1.5">
                <p className="text-[11px] font-bold text-indigo-800">
                  Existing Credit Customer Found (Tap to select):
                </p>
                {matchingCreditors.slice(0, 3).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectExistingCreditor(c)}
                    className="w-full text-left bg-white hover:bg-indigo-50 p-2 rounded-lg border border-indigo-100 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900">{c.name}</p>
                      <p className="text-[11px] text-slate-500">{c.phone}</p>
                    </div>
                    <span className="text-xs font-bold text-amber-700">
                      Due: {formatINR(c.total_due)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {selectedCreditorId && (
              <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl text-xs">
                <span className="font-semibold text-emerald-800">
                  Adding to existing customer ledger
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCreditorId(null);
                    setCreditName('');
                    setCreditPhone('');
                  }}
                  className="text-emerald-700 underline font-bold"
                >
                  Clear
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Mobile Number (10 Digits) *
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={creditPhone}
                onChange={(e) => setCreditPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="98XXXXXXXX"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Credit Sale Amount (₹) *
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={creditAmount}
                onChange={(e) => setCreditAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-3 text-2xl font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Garment / Bill Note
              </label>
              <input
                type="text"
                value={creditNote}
                onChange={(e) => setCreditNote(e.target.value)}
                placeholder="e.g., Bridal Suit + 2 Sarees"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-amber-600"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm shadow-sm"
            >
              Save Credit & Update Customer Ledger
            </button>
          </form>
        </main>
      )}

      {/* ======================================================== */}
      {/* TAB 4: CUSTOMER LEDGERS                                  */}
      {/* ======================================================== */}
      {activeTab === 'ledgers' && !activeCreditor && (
        <main className="p-4 space-y-3.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search buyer name or phone..."
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600"
              />
            </div>
            <select
              value={ledgerSort}
              onChange={(e) => setLedgerSort(e.target.value)}
              className="px-2.5 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-700"
            >
              <option value="due_desc">Highest Due</option>
              <option value="recent">Recent</option>
              <option value="name">A - Z</option>
            </select>
          </div>

          {filteredCreditors.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center border border-dashed border-slate-300">
              <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-600">
                No customer ledgers yet
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredCreditors.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setActiveCreditorId(c.id)}
                  className="w-full text-left bg-white hover:bg-slate-50 p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between"
                >
                  <div>
                    <p className="font-bold text-slate-900 text-sm">{c.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{c.phone}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <span
                        className={`font-extrabold text-sm block ${
                          c.total_due > 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {formatINR(c.total_due)}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {c.total_due > 0 ? 'Pending' : 'Settled'}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </main>
      )}

      {activeTab === 'ledgers' && activeCreditor && (
        <main className="p-4 space-y-4">
          <button
            onClick={() => setActiveCreditorId(null)}
            className="flex items-center gap-1 text-xs font-bold text-indigo-600"
          >
            <ArrowLeft className="w-4 h-4" /> Back to All Ledgers
          </button>

          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {activeCreditor.name}
                </h2>
                <p className="text-xs text-slate-500">{activeCreditor.phone}</p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-slate-400 block">
                  Net Pending Balance
                </span>
                <span
                  className={`text-2xl font-extrabold ${
                    activeCreditor.total_due > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {formatINR(activeCreditor.total_due)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mt-4">
              <button
                onClick={() => {
                  setPaymentMode('CASH');
                  setShowPaymentModal(true);
                }}
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ArrowDownLeft className="w-4 h-4" /> Receive Payment
              </button>

              <a
                href={`https://wa.me/91${activeCreditor.phone}?text=${encodeURIComponent(
                  `Namaste ${activeCreditor.name}, gentle reminder from ${storeProfile.businessName} regarding your pending balance of ${formatINR(activeCreditor.total_due)}. Thank you!`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400" /> WhatsApp Reminder
              </a>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Passbook Entries ({activeCreditorEntries.length})
            </h3>
            {activeCreditorEntries.map((entry) => (
              <div
                key={entry.id}
                className="bg-white p-3 rounded-xl border border-slate-200 flex items-center justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className={`p-2 rounded-lg mt-0.5 ${
                      entry.type === 'CREDIT_GIVEN'
                        ? 'bg-rose-50 text-rose-600'
                        : 'bg-emerald-50 text-emerald-600'
                    }`}
                  >
                    {entry.type === 'CREDIT_GIVEN' ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : (
                      <ArrowDownLeft className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-800">{entry.note}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(entry.created_at)}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span
                    className={`text-sm font-extrabold block ${
                      entry.type === 'CREDIT_GIVEN'
                        ? 'text-rose-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {entry.type === 'CREDIT_GIVEN' ? '+' : '-'}
                    {formatINR(entry.amount)}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Bal: {formatINR(entry.balance_after)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* TAB 5: ANALYTICS DASHBOARD                               */}
      {/* ======================================================== */}
      {activeTab === 'dashboard' && (
        <main className="p-4 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200">
              <span className="text-[11px] font-semibold text-slate-500">
                Net Cash-in-Hand
              </span>
              <p className="text-xl font-extrabold text-emerald-700 mt-0.5">
                {formatINR(analytics.netCashInHandAllTime)}
              </p>
              <span className="text-[10px] text-slate-400">
                Includes cash sales & credit receipts
              </span>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200">
              <span className="text-[11px] font-semibold text-slate-500">
                Total Credit Pending
              </span>
              <p className="text-xl font-extrabold text-rose-600 mt-0.5">
                {formatINR(analytics.totalPendingCredit)}
              </p>
              <span className="text-[10px] text-slate-400">
                Recovery: {analytics.recoveryRate}%
              </span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-rose-600" /> Day-Wise Sales Lookup
                </h2>
                <p className="text-[11px] text-slate-400">
                  Pick any date to view full sales & receipts
                </p>
              </div>
              <input
                type="date"
                max={todayKey}
                value={selectedDashboardDate}
                onChange={(e) => setSelectedDashboardDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-bold bg-slate-100 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div className="bg-slate-900 text-white rounded-xl p-3.5 space-y-2.5">
              <div className="flex justify-between items-baseline">
                <span className="text-xs text-slate-400">
                  Net Inflow ({selectedDashboardDate})
                </span>
                <span className="text-lg font-extrabold text-emerald-400">
                  {formatINR(selectedDateDetails.netDayTotal)}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1 pt-2 border-t border-slate-800 text-[10px]">
                <div>
                  <span className="text-slate-400 block">Net Cash</span>
                  <span className="font-bold text-emerald-400">
                    {formatINR(selectedDateDetails.netCashInHand)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">UPI</span>
                  <span className="font-bold text-sky-400">
                    {formatINR(selectedDateDetails.upi)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Card</span>
                  <span className="font-bold text-indigo-400">
                    {formatINR(selectedDateDetails.card)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Bank</span>
                  <span className="font-bold text-purple-400">
                    {formatINR(selectedDateDetails.bank)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Credit</span>
                  <span className="font-bold text-amber-400">
                    {formatINR(selectedDateDetails.creditTotal)}
                  </span>
                </div>
              </div>
            </div>

            {selectedDateDetails.transactions.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">
                No counter bills, quick sales, or receipts on {selectedDashboardDate}.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {selectedDateDetails.transactions.map((t) => {
                  const isReturn = t.type === 'RETURN';
                  return (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-bold text-slate-800 truncate">{t.note}</p>
                        <p className="text-[10px] text-slate-400">
                          {formatDateTime(t.created_at)} •{' '}
                          {isReturn ? 'CASH RETURN' : t.payment_mode}
                        </p>
                      </div>
                      <span
                        className={`font-extrabold shrink-0 ${
                          isReturn ? 'text-rose-600' : 'text-slate-900'
                        }`}
                      >
                        {isReturn ? '-' : ''}
                        {formatINR(t.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900">
                Sales Trend Graph
              </h2>
              <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-bold">
                <button
                  onClick={() => setChartRange(7)}
                  className={`px-2.5 py-1 rounded-md ${
                    chartRange === 7 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  7D
                </button>
                <button
                  onClick={() => setChartRange(14)}
                  className={`px-2.5 py-1 rounded-md ${
                    chartRange === 14 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  14D
                </button>
              </div>
            </div>

            <div className="h-32 flex items-end gap-1.5 pt-4 border-b border-slate-100">
              {analytics.days.map((d) => {
                const heightPct = Math.max(
                  6,
                  Math.round((d.total / analytics.maxDailyTotal) * 100)
                );
                return (
                  <button
                    key={d.key}
                    onClick={() => setSelectedDashboardDate(d.key)}
                    className="flex-1 flex flex-col items-center gap-1 focus:outline-none"
                  >
                    <div className="w-full h-24 flex items-end justify-center">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full max-w-[22px] rounded-t-md ${
                          selectedDashboardDate === d.key
                            ? 'bg-rose-600'
                            : d.total > 0
                            ? 'bg-emerald-500'
                            : 'bg-slate-200'
                        }`}
                      />
                    </div>
                    <span className="text-[9px] text-slate-400">
                      {d.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <h2 className="text-sm font-extrabold text-slate-900">
              Creditors Graph & Explanation
            </h2>

            {analytics.top5Debtors.length === 0 ? (
              <p className="text-xs text-slate-400">No pending customer credit yet.</p>
            ) : (
              <div className="space-y-2">
                {analytics.top5Debtors.map((c) => {
                  const widthPct = Math.max(
                    8,
                    Math.round((c.total_due / analytics.maxDebtorDue) * 100)
                  );
                  return (
                    <div key={c.id} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-bold text-slate-800">{c.name}</span>
                        <span className="font-extrabold text-rose-600">
                          {formatINR(c.total_due)}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${widthPct}%` }}
                          className="h-full bg-amber-500 rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 space-y-1">
              {analytics.explanationSentences.map((sentence, i) => (
                <p key={i} className="text-xs text-indigo-950 leading-relaxed">
                  • {sentence}
                </p>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* EDIT QUICK SALE MODAL */}
      {editingSale && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedSale}
            className="bg-white w-full max-w-sm rounded-2xl p-5 space-y-3.5 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-slate-900">
              Edit {editingSale.type === 'RETURN' ? 'Cash Return' : 'Counter'} Entry
            </h3>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Amount (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={editingSale.amount}
                onChange={(e) =>
                  setEditingSale({ ...editingSale, amount: e.target.value })
                }
                className="w-full px-3.5 py-2.5 text-xl font-extrabold bg-slate-50 border border-slate-200 rounded-xl"
                autoFocus
              />
            </div>

            {editingSale.type !== 'RETURN' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Payment Mode
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PAYMENT_MODES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setEditingSale({ ...editingSale, payment_mode: m })
                      }
                      className={`py-2 rounded-lg text-xs font-bold border ${
                        editingSale.payment_mode === m
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Product / Note
              </label>
              <input
                type="text"
                value={editingSale.note}
                onChange={(e) =>
                  setEditingSale({ ...editingSale, note: e.target.value })
                }
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingSale(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
              >
                Update Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PAYMENT RECEIVED MODAL */}
      {showPaymentModal && activeCreditor && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleRecordRepayment}
            className="bg-white w-full max-w-sm rounded-2xl p-5 space-y-3.5 shadow-2xl"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Receive Credit Payment
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                From <strong>{activeCreditor.name}</strong> • Due:{' '}
                <strong className="text-rose-600">
                  {formatINR(activeCreditor.total_due)}
                </strong>
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Amount Received (₹) *
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-3 text-2xl font-extrabold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600"
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Select Payment Mode *
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {PAYMENT_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMode(mode)}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border transition ${
                      paymentMode === mode
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-emerald-700 mt-1 font-medium">
                ✓ Automatically adds to today&apos;s {paymentMode} inflow & Quick Sale tab
              </p>
            </div>

            <input
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="Optional note (e.g., Part payment)"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            />

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                Save {paymentMode} Receipt
              </button>
            </div>
          </form>
        </div>
      )}

      {/* BACKUP, CUSTOMER CONTACTS CSV & PIN MODAL */}
      {showBackupModal && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-extrabold text-slate-900">
                Device Backup & Customer Contacts
              </h3>
              <button
                onClick={() => setShowBackupModal(false)}
                className="text-xs font-bold text-slate-500 px-2 py-1"
              >
                Close
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> 100% Local Device Storage
              </p>
              <p>
                Exports save directly to <strong>Internal Storage → Documents</strong> and open the Android Share menu.
              </p>
            </div>

            <div className="space-y-2">
              <button
                onClick={handleExportCustomersCSV}
                className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Contact className="w-4 h-4" /> Export Customer Contacts (.CSV) ({billCustomers.length})
              </button>

              <button
                onClick={handleExportCSV}
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> Export Sales & Ledgers (.CSV)
              </button>

              <button
                onClick={handleExportJSON}
                className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> Save Full Database Backup (.JSON)
              </button>

              <label className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-300 text-slate-700 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4" /> Restore from Backup (.JSON)
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportJSON}
                  className="hidden"
                />
              </label>
              {lastBackup && (
                <p className="text-[11px] text-slate-400 text-center">
                  Last backup: {formatDateTime(lastBackup)}
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> App Lock PIN Protection
              </p>
              {savedPin ? (
                <div className="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl">
                  <span className="text-xs font-semibold text-emerald-700">
                    4-Digit PIN Active
                  </span>
                  <button
                    onClick={handleRemovePin}
                    className="text-xs font-bold text-rose-600"
                  >
                    Remove PIN
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={newPinInput}
                    onChange={(e) =>
                      setNewPinInput(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="Set 4-digit PIN"
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                  <button
                    onClick={handleSavePin}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                  >
                    Enable
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5-TAB BOTTOM NAVIGATION BAR */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-slate-200 grid grid-cols-5 py-2 px-0.5 z-30">
        <button
          onClick={() => setActiveTab('bill')}
          className={`flex flex-col items-center py-1 rounded-xl ${
            activeTab === 'bill' ? 'text-rose-600' : 'text-slate-400'
          }`}
        >
          <Receipt className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">Bill Print</span>
        </button>

        <button
          onClick={() => setActiveTab('sale')}
          className={`flex flex-col items-center py-1 rounded-xl ${
            activeTab === 'sale' ? 'text-indigo-600' : 'text-slate-400'
          }`}
        >
          <IndianRupee className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">Quick Sale</span>
        </button>

        <button
          onClick={() => setActiveTab('credit')}
          className={`flex flex-col items-center py-1 rounded-xl ${
            activeTab === 'credit' ? 'text-amber-600' : 'text-slate-400'
          }`}
        >
          <PlusCircle className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">Credit</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('ledgers');
            setActiveCreditorId(null);
          }}
          className={`flex flex-col items-center py-1 rounded-xl ${
            activeTab === 'ledgers' ? 'text-indigo-600' : 'text-slate-400'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">Ledgers</span>
        </button>

        <button
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center py-1 rounded-xl ${
            activeTab === 'dashboard' ? 'text-indigo-600' : 'text-slate-400'
          }`}
        >
          <BarChart3 className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">Dashboard</span>
        </button>
      </nav>
    </div>
  );
}
