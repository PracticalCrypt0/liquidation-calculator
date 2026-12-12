// State
let direction = 'long';
let marginMode = 'isolated';

// Elements
const entryPriceEl = document.getElementById('entryPrice');
const marginEl = document.getElementById('margin');
const walletBalanceEl = document.getElementById('walletBalance');
const walletRow = document.getElementById('walletRow');
const walletError = document.getElementById('walletError');
const leverageSlider = document.getElementById('leverageSlider');
const leverageInput = document.getElementById('leverageInput');
const feeOpenEl = document.getElementById('feeOpen');
const feeCloseEl = document.getElementById('feeClose');
const mmrEl = document.getElementById('mmr');
const fundingEl = document.getElementById('funding');
const liqPriceEl = document.getElementById('liqPrice');
const distanceEl = document.getElementById('distance');
const volumeEl = document.getElementById('volume');
const feesLossEl = document.getElementById('feesLoss');
const maxRiskEl = document.getElementById('maxRisk');

// Toggle helpers
function setupToggle(groupId, callback) {
  const group = document.getElementById(groupId);
  group.querySelectorAll('.toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      group.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active', 'long', 'short'));
      btn.classList.add('active');
      if (btn.dataset.value === 'long') btn.classList.add('long');
      if (btn.dataset.value === 'short') btn.classList.add('short');
      callback(btn.dataset.value);
    });
  });
}

setupToggle('directionToggle', (val) => {
  direction = val;
  calculate();
});

setupToggle('marginModeToggle', (val) => {
  marginMode = val;
  updateWalletVisibility();
  calculate();
});

function updateWalletVisibility() {
  if (marginMode === 'cross') {
    walletRow.classList.remove('hidden');
  } else {
    walletRow.classList.add('hidden');
    walletError.classList.remove('visible');
    walletBalanceEl.classList.remove('error');
  }
}

// Leverage sync + presets
function setLeverage(val) {
  val = Math.max(1, Math.min(125, Math.round(val)));
  leverageInput.value = val;
  leverageSlider.value = val;
  updatePresetActive(val);
  calculate();
}

function updatePresetActive(val) {
  document.querySelectorAll('#leveragePresets .preset-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.value) === val);
  });
}

leverageSlider.addEventListener('input', () => {
  setLeverage(leverageSlider.value);
});

leverageInput.addEventListener('input', () => {
  let v = parseFloat(leverageInput.value) || 1;
  setLeverage(v);
});

document.querySelectorAll('#leveragePresets .preset-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    setLeverage(parseInt(btn.dataset.value));
  });
});

// Inputs change
[entryPriceEl, marginEl, walletBalanceEl, feeOpenEl, feeCloseEl, mmrEl, fundingEl].forEach(el => {
  el.addEventListener('input', calculate);
});

// Smart decimals based on entry price
function getDecimals(price) {
  if (price >= 100) return 2;
  if (price >= 1) return 4;
  if (price >= 0.01) return 6;
  return 10;
}

function formatNumber(num, decimals) {
  if (num === null || isNaN(num)) return '—';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function calculate() {
  const P_entry = parseFloat(entryPriceEl.value) || 0;
  const M = parseFloat(marginEl.value) || 0;
  let B_wallet = parseFloat(walletBalanceEl.value) || 0;
  const L = parseFloat(leverageInput.value) || 1;
  const Fee_open = parseFloat(feeOpenEl.value) || 0;
  const Fee_close = parseFloat(feeCloseEl.value) || 0;
  const MMR = parseFloat(mmrEl.value) || 0;
  const Funding = parseFloat(fundingEl.value) || 0; // + = debit, - = credit

  // Validation for Cross
  if (marginMode === 'cross') {
    if (B_wallet < M && walletBalanceEl.value !== '') {
      walletBalanceEl.classList.add('error');
      walletError.classList.add('visible');
      B_wallet = M; // for calculation
    } else {
      walletBalanceEl.classList.remove('error');
      walletError.classList.remove('visible');
    }
  }

  if (P_entry <= 0 || M <= 0 || L < 1) {
    liqPriceEl.textContent = '—';
    distanceEl.textContent = '—';
    volumeEl.textContent = '—';
    feesLossEl.textContent = '—';
    maxRiskEl.textContent = '—';
    return;
  }

  // Step 1
  const V = M * L;
  const Q = V / P_entry;
  const M_eff = marginMode === 'isolated' ? M : B_wallet;
  const C_open = V * (Fee_open / 100);

  // Step 2 — Liquidation price
  // Funding: + decreases effective margin (debit), - increases it (credit)
  let P_liq;
  const mmrFrac = MMR / 100;
  const feeCloseFrac = Fee_close / 100;

  if (direction === 'long') {
    const denominator = Q * (1 - mmrFrac - feeCloseFrac);
    if (denominator <= 0) {
      P_liq = 0;
    } else {
      P_liq = (P_entry * Q - M_eff + C_open + Funding) / denominator;
    }
  } else {
    // Short
    const denominator = Q * (1 + mmrFrac + feeCloseFrac);
    P_liq = (P_entry * Q + M_eff - C_open - Funding) / denominator;
  }

  // Commission on close (approx)
  const C_close = (Q * Math.abs(P_liq || 0)) * (Fee_close / 100);
  const totalFees = C_open + C_close;

  // Distance
  let distancePct = null;
  if (P_liq > 0 && P_entry > 0) {
    distancePct = Math.abs((P_liq - P_entry) / P_entry) * 100;
  }

  const decimals = getDecimals(P_entry);

  // Output
  if (direction === 'long' && P_liq <= 0) {
    liqPriceEl.textContent = 'Liquidation not possible (0.00)';
    liqPriceEl.classList.add('safe');
    liqPriceEl.classList.remove('danger');
    distanceEl.textContent = '—';
  } else {
    liqPriceEl.textContent = '$' + formatNumber(P_liq, decimals);
    liqPriceEl.classList.remove('safe');
    liqPriceEl.classList.add('danger');
    distanceEl.textContent = distancePct !== null ? formatNumber(distancePct, 2) + '%' : '—';
  }

  volumeEl.textContent = '$' + formatNumber(V, 2);
  feesLossEl.textContent = '$' + formatNumber(totalFees, 4);

  // Max risk
  if (marginMode === 'isolated') {
    maxRiskEl.textContent = '$' + formatNumber(M, 2);
  } else {
    const riskVal = parseFloat(walletBalanceEl.value) || B_wallet;
    maxRiskEl.textContent = '$' + formatNumber(riskVal, 2);
  }
}

// Init
updateWalletVisibility();
updatePresetActive(10);
calculate();
