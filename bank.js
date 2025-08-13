window.addEventListener("DOMContentLoaded", () => {
  loadUser();
  const userData = localStorage.getItem("loggedInUser");
  if (userData) {
    const user = JSON.parse(userData);
    if (user.name === "Sylvaria Government") {
      updateDashboard();
    }
  }

  // Backup/Restore event listeners
  const backupBtn = document.getElementById("backupBtn");
  const restoreBtn = document.getElementById("restoreBtn");
  const restoreInput = document.getElementById("restoreInput");

  if (backupBtn) {
    backupBtn.addEventListener("click", backupData);
  }
  if (restoreBtn && restoreInput) {
    restoreBtn.addEventListener("click", () => {
      restoreInput.click();
    });
    restoreInput.addEventListener("change", (event) => {
      const file = event.target.files[0];
      if (file) restoreData(file);
    });
  }

  // Add this block for the Collect Tax button
  const collectTaxBtn = document.getElementById("collectTaxBtn");
  if (collectTaxBtn) {
    collectTaxBtn.addEventListener("click", collectMonthlyTax);
  }

  // --- Disable participation buttons ---
  const participationButtonIds = [
    "withdrawBtn",
    "transferBtn",
    "createPollBtn",
    "bonusBtn",
    "setGlobalGiftBtn",
    "postNewsBtn"
  ];
  participationButtonIds.forEach(id => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.disabled = true;
      btn.title = "Participation by clicking is disabled.";
      btn.style.opacity = "0.5";
      btn.style.pointerEvents = "none";
    }
  });

  // Create a poll (event listener remains, but button is disabled above)
  document.getElementById("createPollBtn").addEventListener("click", () => {
    const question = document.getElementById("pollQuestion").value.trim();
    if (!question) return alert("Enter a poll question.");
    localStorage.setItem("activePoll", JSON.stringify({ question, votes: {} }));
    renderActivePoll();
  });

  const lastUpdateElem = document.getElementById("lastUpdateTime");
  if (lastUpdateElem) {
      lastUpdateElem.textContent = new Date().toLocaleString();
  }
});

function logout() {
  localStorage.removeItem("loggedInUser");
  window.location.href = "login.html";
}

function loadUser() {
  const userData = localStorage.getItem("loggedInUser");
  if (!userData) {
    window.location.href = "login.html";
    return;
  }

  const user = JSON.parse(userData);

  // --- Global Gift Logic ---
  if (
    user.name !== "Sylvaria Government" &&
    localStorage.getItem("globalGiftPending") === "true"
  ) {
    const giftAmount = parseFloat(localStorage.getItem("globalGiftAmount")) || 0;
    const recipients = JSON.parse(localStorage.getItem("globalGiftRecipients") || "[]");
    if (!recipients.includes(user.name) && giftAmount > 0) {
      // Credit user
      const balanceKey = `balance_${user.name}`;
      let balance = parseFloat(localStorage.getItem(balanceKey)) || 0;
      balance += giftAmount;
      localStorage.setItem(balanceKey, balance.toFixed(2));
      logTransaction(user.name, `🎁 Global Gift: +${giftAmount.toFixed(2)} SYD from government`);
      addNotification(user.name, `🎉 You received a global gift of ${giftAmount.toFixed(2)} SYD!`);

      // Debit government
      const govKey = `balance_Sylvaria Government`;
      let govBalance = parseFloat(localStorage.getItem(govKey)) || 0;
      govBalance -= giftAmount;
      localStorage.setItem(govKey, govBalance.toFixed(2));
      logTransaction("Sylvaria Government", `🎁 Global Gift: -${giftAmount.toFixed(2)} SYD to ${user.name}`);

      // Mark as received
      recipients.push(user.name);
      localStorage.setItem("globalGiftRecipients", JSON.stringify(recipients));
    }
    // If all users have received, clear the flag
    const allUsers = Object.keys(localStorage)
      .filter(k => k.startsWith("user_"))
      .map(k => JSON.parse(localStorage.getItem(k)).name)
      .filter(n => n !== "Sylvaria Government");
    if (allUsers.every(n => recipients.includes(n))) {
      localStorage.removeItem("globalGiftPending");
      localStorage.removeItem("globalGiftAmount");
      localStorage.removeItem("globalGiftRecipients");
    }
  }

  document.getElementById("userName").textContent = user.name;
  document.getElementById("userSYDID").textContent = user.sydid;

  const balanceKey = `balance_${user.name}`;
  const balance = parseFloat(localStorage.getItem(balanceKey)) || 0;
  document.getElementById("balance").textContent = balance.toFixed(2);

  renderTransactionLog(user.name);
  checkNotifications(user.name);

  if (user.name === "Sylvaria Government") {
    document.getElementById("adminPanel").style.display = "block";
    document.getElementById("adminName").textContent = user.name;
    document.getElementById("adminSYDID").textContent = user.sydid;
    document.getElementById("govBalance").textContent = balance.toFixed(2);
    renderEconomicDashboard();
    renderCitizenWealth();
    renderWealthDistributionChart();
    renderAllTransactions();
  } else {
    document.getElementById("adminPanel").style.display = "none";
  }
}

function copySYDID() {
  const sydid = document.getElementById("userSYDID").textContent;
  if (!sydid) {
    alert("SYDID not found.");
    return;
  }

  navigator.clipboard.writeText(sydid)
    .then(() => alert(`✅ SYDID copied: ${sydid}`))
    .catch(err => alert("❌ Failed to copy SYDID."));
}

function withdraw() {
  const amount = parseFloat(document.getElementById("amount").value);
  const reason = document.getElementById("reason").value.trim();
  const user = JSON.parse(localStorage.getItem("loggedInUser"));
  const balanceKey = `balance_${user.name}`;
  let balance = parseFloat(localStorage.getItem(balanceKey)) || 0;

  if (isNaN(amount) || amount <= 0 || !reason) {
    document.getElementById("message").textContent = "Enter a valid amount and reason.";
    return;
  }

  if (amount > balance) {
    document.getElementById("message").textContent = "Insufficient funds.";
    return;
  }

  balance -= amount;
  localStorage.setItem(balanceKey, balance.toFixed(2));
  document.getElementById("balance").textContent = balance.toFixed(2);
  document.getElementById("message").textContent = `Withdrew ${amount.toFixed(2)} SYD for "${reason}".`;

  document.getElementById("amount").value = '';
  document.getElementById("reason").value = '';

  logTransaction(user.name, `🧾 Withdrawal: -${amount.toFixed(2)} SYD for "${reason}"`);
  renderTransactionLog(user.name);

  // Auto log effort
    logEffortEvent("withdrawal", Math.max(1, Math.round(amount)));
    updateDashboard();
}

function transfer() {
  const recipient = document.getElementById("recipient").value.trim();
  const amount = parseFloat(document.getElementById("transferAmount").value);
  const sender = JSON.parse(localStorage.getItem("loggedInUser"));
  const senderKey = `balance_${sender.name}`;
  const recipientKey = `balance_${recipient}`;

  let senderBalance = parseFloat(localStorage.getItem(senderKey)) || 0;
  let recipientBalance = parseFloat(localStorage.getItem(recipientKey)) || 0;

  if (!recipient || isNaN(amount) || amount <= 0) {
    document.getElementById("message").textContent = "Enter valid recipient and amount.";
    return;
  }

  if (amount > senderBalance) {
    document.getElementById("message").textContent = "Insufficient funds.";
    return;
  }

  senderBalance -= amount;
  recipientBalance += amount;

  localStorage.setItem(senderKey, senderBalance.toFixed(2));
  localStorage.setItem(recipientKey, recipientBalance.toFixed(2));
  document.getElementById("balance").textContent = senderBalance.toFixed(2);
  document.getElementById("message").textContent = `Sent ${amount.toFixed(2)} SYD to ${recipient}.`;

  document.getElementById("recipient").value = '';
  document.getElementById("transferAmount").value = '';

  logTransaction(sender.name, `🎁 Transfer: -${amount.toFixed(2)} SYD to ${recipient}`);
  logTransaction(recipient, `🎁 Received: +${amount.toFixed(2)} SYD from ${sender.name}`);
  addNotification(recipient, `🎉 You received ${amount.toFixed(2)} SYD from ${sender.name}!`);
  renderTransactionLog(sender.name);
  recordSYDHistory();

  // Auto log effort
  logEffortEvent("transfer", Math.max(1, Math.round(amount)));
}

function logTransaction(user, message) {
  const key = `transactions_${user}`;
  const log = safeParse(localStorage.getItem(key), []);
  log.unshift({ message, timestamp: new Date().toISOString() });
  localStorage.setItem(key, JSON.stringify(log));
}

function renderTransactionLog(user) {
  const log = JSON.parse(localStorage.getItem(`transactions_${user}`)) || [];
  const list = document.getElementById("transactionLog");
  list.innerHTML = "";
  log.forEach(entry => {
    const li = document.createElement("li");
    li.textContent = `${entry.message} (${new Date(entry.timestamp).toLocaleString()})`;
    list.appendChild(li);
  });
}

function collectMonthlyTax() {
  if (!confirm("Are you sure you want to collect monthly tax?")) return;

  let totalBurned = 0;
  const rates = getTaxRates();

  for (let key in localStorage) {
    if (key.startsWith("balance_")) {
      const name = key.replace("balance_", "");
      let balance = parseFloat(localStorage.getItem(key)) || 0;
      let taxRate = 0;

      if (balance >= 500) taxRate = rates.high;
      else if (balance >= 200) taxRate = rates.mid;
      else if (balance >= 50) taxRate = rates.low;
      else taxRate = 0;

      const taxAmount = parseFloat((balance * (taxRate / 100)).toFixed(2));
      if (taxAmount > 0) {
        balance -= taxAmount;
        localStorage.setItem(key, balance.toFixed(2));

        // Burn SYD
        const burned = parseFloat(localStorage.getItem("burnedSYD") || "0");
        localStorage.setItem("burnedSYD", (burned + taxAmount).toFixed(2));
        totalBurned += taxAmount;

        // Log it
        logTransaction(name, `💸 Monthly Tax: -${taxAmount.toFixed(2)} SYD`);
        const ledger = JSON.parse(localStorage.getItem("sydLedger") || "[]");
        ledger.push({
          name,
          amount: -taxAmount,
          reason: "Monthly tax burn",
          timestamp: Date.now()
        });
        localStorage.setItem("sydLedger", JSON.stringify(ledger));
        const monthlyTotal = parseFloat(localStorage.getItem("monthlyTaxTotal") || "0");
        localStorage.setItem("monthlyTaxTotal", (monthlyTotal + taxAmount).toFixed(2));
      }
    }
  }

  console.log(`✅ Monthly tax collected. Total burned: ${totalBurned.toFixed(2)} SYD`);
    recordSYDHistory();

    logEffortEvent("tax_collection", Math.max(1, Math.round(totalBurned)));
}

function addNotification(user, message) {
  const key = `notifications_${user}`;
  const notes = JSON.parse(localStorage.getItem(key)) || [];
  notes.unshift({ message, timestamp: new Date().toISOString() });
  localStorage.setItem(key, JSON.stringify(notes));
}

function checkNotifications(user) {
  const notes = JSON.parse(localStorage.getItem(`notifications_${user}`)) || [];
  const list = document.getElementById("notifications");
  list.innerHTML = "";
  notes.forEach(note => {
    const li = document.createElement("li");
    li.textContent = `${note.message} (${new Date(note.timestamp).toLocaleString()})`;
    list.appendChild(li);
  });
}

function distributeBonus() {
  if (localStorage.getItem("deflationLocked") === "true") {
    alert("Extreme deflation lock: Bonuses are suspended until the economy recovers.");
    return;
  }
  const recipient = document.getElementById("bonusRecipient").value.trim();
  const amount = parseFloat(document.getElementById("bonusAmount").value);
  const reason = document.getElementById("bonusReason").value.trim();
  const admin = JSON.parse(localStorage.getItem("loggedInUser"));
  const adminKey = `balance_${admin.name}`;
  const recipientKey = `balance_${recipient}`;

  let adminBalance = parseFloat(localStorage.getItem(adminKey)) || 0;
  let recipientBalance = parseFloat(localStorage.getItem(recipientKey)) || 0;

  if (!recipient || isNaN(amount) || amount <= 0 || !reason) {
    alert("Enter valid recipient, amount, and reason.");
    return;
  }

  if (amount > adminBalance) {
    alert("Insufficient government funds.");
    return;
  }

  adminBalance -= amount;
  recipientBalance += amount;

  localStorage.setItem(adminKey, adminBalance.toFixed(2));
  localStorage.setItem(recipientKey, recipientBalance.toFixed(2));
  document.getElementById("govBalance").textContent = adminBalance.toFixed(2);

  logTransaction(admin.name, `🏛️ Bonus: -${amount.toFixed(2)} SYD to ${recipient} for "${reason}"`);
  logTransaction(recipient, `🏛️ Bonus: +${amount.toFixed(2)} SYD from government for "${reason}"`);
    addNotification(recipient, `🏅 You received ${amount.toFixed(2)} SYD for "${reason}"`);

    logEffortEvent("bonus", Math.max(1, Math.round(amount)));

  document.getElementById("bonusRecipient").value = '';
  document.getElementById("bonusAmount").value = '';
  document.getElementById("bonusReason").value = '';

    recordSYDHistory(); // <-- Add this line
    updateDashboard();
}

function createNewUser() {
  const name = document.getElementById("newUserName").value.trim();
  const type = document.getElementById("userTypeDropdown").value;

  if (!name || !type) {
    alert("Enter a name and select a user type.");
    return;
  }

  const sydid = "SYD-" + Math.floor(Math.random() * 1000000); // Simple SYDID generator

  const newUser = {
    name: name,
    sydid: sydid,
    isAdmin: false,
    isCitizen: type === "Citizen"
  };

  localStorage.setItem(`user_${name}`, JSON.stringify(newUser));
  localStorage.setItem(`balance_${name}`, "0");
  alert(`✅ Created ${type}: ${name} (${sydid})`);

  renderCitizenWealth();
  updateDashboard();
}

function renderEconomicDashboard() {
  const totalSYD = calculateTotalSYD();
  const govBalance = parseFloat(localStorage.getItem("gov_balance")) || 0;
  const velocity = calculateSYDVelocity();

  // 💱 Exchange Rate Calculation (no inflation)
  const foundingRate = 2;
  const velocityImpact = 1 + (velocity * 0.01);
  let adjustedRate = foundingRate * velocityImpact;

  // Add a small random walk to simulate market noise
  adjustedRate *= 1 + (Math.random() - 0.5) * 0.02;

  const clampedRate = Math.max(0.5, Math.min(3, adjustedRate));

  document.getElementById("totalSYD").textContent = totalSYD.toFixed(5);
  document.getElementById("exchangeRate").textContent = clampedRate.toFixed(5);

  // --- Inflation Calculation and Display for Dashboard ---
  const rateHistory = safeParse(localStorage.getItem("exchangeRateHistory"), []);
  let previousRate = null;
  if (rateHistory.length > 0) {
    previousRate = rateHistory[rateHistory.length - 1].rate;
  }
  let inflation = 0;
  if (previousRate !== null && previousRate !== 0) {
    inflation = ((clampedRate - previousRate) / previousRate) * 100;
  } else {
    inflation = 0;
  }

  // Update the dashboard inflation value
  const inflationElemDashboard = document.getElementById("inflationValueDashboard");
  if (inflationElemDashboard) {
    inflationElemDashboard.textContent = `${inflation >= 0 ? "+" : ""}${inflation.toFixed(2)}%`;
    inflationElemDashboard.style.color = inflation > 2 ? "#e74c3c" : inflation < -2 ? "#27ae60" : "#ffd700";
  }
  const estimatedInflationElem1 = document.getElementById("estimatedInflationRate");
  if (estimatedInflationElem1) {
    estimatedInflationElem1.textContent = `${inflation >= 0 ? "+" : ""}${inflation.toFixed(2)}%`;
    estimatedInflationElem1.style.color = inflation > 2 ? "#e74c3c" : inflation < -2 ? "#27ae60" : "#ffd700";
  }

  // Get total SYD history
  const totalSYDHistory = safeParse(localStorage.getItem("totalSYDHistory"), []);
let previousSYD = null;
if (totalSYDHistory.length > 0) {
  previousSYD = totalSYDHistory[totalSYDHistory.length - 1].total;
}
let supplyInflation = 0;
if (previousSYD !== null && previousSYD !== 0) {
  supplyInflation = Math.log(totalSYD / previousSYD) * 100;
} else {
  supplyInflation = 0;
}

// Use supplyInflation for display
const supplyInflationElemDashboard = document.getElementById("inflationValueDashboard");
if (supplyInflationElemDashboard) {
  supplyInflationElemDashboard.textContent = `${supplyInflation >= 0 ? "+" : ""}${supplyInflation.toFixed(2)}%`;
  supplyInflationElemDashboard.style.color = supplyInflation > 2 ? "#e74c3c" : supplyInflation < -2 ? "#27ae60" : "#ffd700";
}
const estimatedInflationElem2 = document.getElementById("estimatedInflationRate");
if (estimatedInflationElem2) {
  estimatedInflationElem2.textContent = `${supplyInflation >= 0 ? "+" : ""}${supplyInflation.toFixed(2)}%`;
  estimatedInflationElem2.style.color = supplyInflation > 2 ? "#e74c3c" : supplyInflation < -2 ? "#27ae60" : "#ffd700";
}
}

function renderCitizenWealth() {
  const list = document.getElementById("citizenWealth");
  list.innerHTML = "";

  for (let key in localStorage) {
    if (key.startsWith("balance_")) {
      const name = key.replace("balance_", "");
      const balance = parseFloat(localStorage.getItem(key)) || 0;
      const userData = JSON.parse(localStorage.getItem(`user_${name}`)) || {};
      const typeLabel = userData.isCitizen ? "Citizen" : "Participant";

      const li = document.createElement("li");
      li.textContent = `${name}: ${balance.toFixed(2)} SYD (${typeLabel})`;
      list.appendChild(li);
    }
  }
}

function renderAllTransactions() {
  const list = document.getElementById("allTransactions");
  list.innerHTML = "";

  for (let key in localStorage) {
    if (key.startsWith("transactions_")) {
      const user = key.replace("transactions_", "");
        const log = safeParse(localStorage.getItem(key), []);

      const userHeader = document.createElement("h4");
      userHeader.textContent = `📜 ${user}'s Transactions`;
      list.appendChild(userHeader);

      log.forEach(entry => {
        const li = document.createElement("li");
        li.textContent = `${entry.message} (${new Date(entry.timestamp).toLocaleString()})`;
        list.appendChild(li);
      });
    }
  }
}

// 📊 Calculate Total SYD in Circulation
function calculateTotalSYD() {
  let total = 0;
  for (let key in localStorage) {
    if (key.startsWith("balance_")) {
      total += parseFloat(localStorage.getItem(key)) || 0;
    }
  }
  return total;
}

function estimateInflation() {
  const historyKey = "totalSYDHistory";
  const history = JSON.parse(localStorage.getItem(historyKey) || "[]");
  const currentTotal = calculateTotalSYD(); // Your actual SYD total function

  // Get previous SYD total
  const previousTotal = history.length > 0 ? history[history.length - 1].total : currentTotal;

  // Raw inflation from SYD change
  let rawInflation = 0;
  if (previousTotal > 0) {
    rawInflation = ((currentTotal - previousTotal) / previousTotal) * 100;
  }

  // 🔻 Default deflation pressure
  const baseDeflation = -25;

  // ✅ Final inflation: starts negative unless SYD grows significantly
  const adjustedInflation = rawInflation + baseDeflation;

  // Clamp to realistic bounds
  const finalInflation = Math.max(Math.min(adjustedInflation, 50), -75);

  // Update history
  history.push({ total: currentTotal, timestamp: Date.now() });
  localStorage.setItem(historyKey, JSON.stringify(history));

  return finalInflation;
}

// 🔁 Calculate SYD Velocity (last 7 days)
function calculateSYDVelocity() {
  const now = Date.now();
  const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;
  let totalSpent = 0;

  for (let key in localStorage) {
    if (key.startsWith("transactions_")) {
        const log = safeParse(localStorage.getItem(key), []);
      log.forEach(entry => {
        if (entry.timestamp >= oneWeekAgo && entry.message.includes("-")) {
          const match = entry.message.match(/-(\d+(\.\d+)?)/);
          if (match) {
            totalSpent += parseFloat(match[1]);
          }
        }
      });
    }
  }

  const totalSYD = calculateTotalSYD();
  return totalSYD > 0 ? totalSpent / totalSYD : 0;
}

function calculateInactivityScore() {
  // Example: More spending = less penalty, less spending = more penalty
  // Count number of "spending" transactions in the last 24 hours
  let spendingCount = 0;
  const now = Date.now();
  for (let key in localStorage) {
    if (key.startsWith("transactions_")) {
      const log = safeParse(localStorage.getItem(key), []);
      spendingCount += log.filter(entry => {
        const ts = typeof entry.timestamp === "number" ? entry.timestamp : new Date(entry.timestamp).getTime();
        return now - ts < 24 * 60 * 60 * 1000 && entry.message.includes("-");
      }).length;
    }
  }
  // Scale: 0 spending = -30, 10+ spending = -10, interpolate in between
  if (spendingCount >= 10) return -10;
  if (spendingCount <= 0) return -30;
  return -30 + ((spendingCount / 10) * 20);
}

// Remove inflation from renderEconomicDashboard


// Remove inflation from calculateExchangeRate
function calculateExchangeRate() {
  const foundingRate = 2.0;
  const interestRate = parseFloat(localStorage.getItem("interestRate")) || 2.0;
  const sentimentScore = parseFloat(calculateSentimentMeter().score) || 0.5;

  let rate = foundingRate;

  // Interest rate strengthens currency
  const interestFactor = 1 - interestRate / 200;

  // Sentiment strengthens currency (higher sentiment = stronger SYD)
  const sentimentFactor = 1 + (1 - sentimentScore) / 5;

  rate *= interestFactor * sentimentFactor;

  // Clamp between 0.1 and 10 for realism
  rate = Math.max(0.1, Math.min(10, rate));

  return rate;
}

// UpdateDashboard: remove inflation logic and display
function updateDashboard() {
  const govBalance = parseFloat(localStorage.getItem("gov_balance")) || 0;
  const monthlyTaxTotal = parseFloat(localStorage.getItem("monthlyTaxTotal")) || 0;
  const burnedSYD = parseFloat(localStorage.getItem("burnedSYD")) || 0;

  const totalSYD = calculateTotalSYD();
  const velocity = calculateSYDVelocity();

  // 💱 Exchange Rate Calculation (no inflation)
  const foundingRate = 2;
  const velocityImpact = 1 + (velocity * 0.01);
  let adjustedRate = foundingRate * velocityImpact;
  adjustedRate *= 1 + (Math.random() - 0.5) * 0.02;
  const clampedRate = Math.max(0.5, Math.min(3, adjustedRate));

  // --- Inflation Calculation ---
  const rateHistory = safeParse(localStorage.getItem("exchangeRateHistory"), []);
  let previousRate = null;
  if (rateHistory.length > 0) {
    previousRate = rateHistory[rateHistory.length - 1].rate;
  }
  let inflation = 0;
  if (previousRate !== null && previousRate !== 0) {
    inflation = ((clampedRate - previousRate) / previousRate) * 100;
  } else {
    inflation = 0;
  }

  // Record exchange rate history with calculated inflation
  recordExchangeRateHistory(clampedRate, inflation);

  // Update the display
  document.getElementById("exchangeRate").textContent = clampedRate.toFixed(5);
  document.getElementById("exchangeRateValue").textContent = `(${clampedRate.toFixed(5)})`;

  // --- Inflation Display (NEW) ---
  const inflationElem = document.getElementById("inflationValue");
  const inflationElemDashboard = document.getElementById("inflationValueDashboard");
  if (inflationElem) {
    inflationElem.textContent = `${inflation >= 0 ? "+" : ""}${inflation.toFixed(2)}%`;
    inflationElem.style.color = inflation > 2 ? "#e74c3c" : inflation < -2 ? "#27ae60" : "#ffd700";
  }
  if (inflationElemDashboard) {
    inflationElemDashboard.textContent = `${inflation >= 0 ? "+" : ""}${inflation.toFixed(2)}%`;
    inflationElemDashboard.style.color = inflation > 2 ? "#e74c3c" : inflation < -2 ? "#27ae60" : "#ffd700";
  }

  // Get total SYD history
  const totalSYDHistory = safeParse(localStorage.getItem("totalSYDHistory"), []);
let previousSYD = null;
if (totalSYDHistory.length > 0) {
  previousSYD = totalSYDHistory[totalSYDHistory.length - 1].total;
}
let supplyInflation = 0;
if (previousSYD !== null && previousSYD !== 0) {
  supplyInflation = Math.log(totalSYD / previousSYD) * 100;
} else {
  supplyInflation = 0;
}

// Use supplyInflation for display
const supplyInflationElemDashboard2 = document.getElementById("inflationValueDashboard");
if (supplyInflationElemDashboard2) {
  supplyInflationElemDashboard2.textContent = `${supplyInflation >= 0 ? "+" : ""}${supplyInflation.toFixed(2)}%`;
  supplyInflationElemDashboard2.style.color = supplyInflation > 2 ? "#e74c3c" : supplyInflation < -2 ? "#27ae60" : "#ffd700";
}
const estimatedInflationElem = document.getElementById("estimatedInflationRate");
if (estimatedInflationElem) {
  estimatedInflationElem.textContent = `${supplyInflation >= 0 ? "+" : ""}${supplyInflation.toFixed(2)}%`;
  estimatedInflationElem.style.color = supplyInflation > 2 ? "#e74c3c" : supplyInflation < -2 ? "#27ae60" : "#ffd700";
}
}

function getStateLabel(value, type) {
  if (type === "exchangeRate") {
    if (value < 0.5) return "Extreme Danger (Low)";
    if (value < 1.0) return "Bad (Too Low)";
    if (value < 1.5) return "Ok (Too Low)";
    if (value < 2.5) return "Good";
    if (value < 3.5) return "Ok (Too High)";
    if (value < 5.0) return "Bad (Too High)";
    return "Extreme Danger (High)";
  }
  return "Unknown";
}

function getStateColor(state) {
  switch (state) {
    case "Extreme Danger (Low)": return "#e74c3c";      // Red
    case "Bad (Too Low)":        return "#ff5722";      // OrangeRed
    case "Ok (Too Low)":         return "#ffd700";      // Gold
    case "Good":                 return "#27ae60";      // Green
    case "Ok (Too High)":        return "#ffd700";      // Gold
    case "Bad (Too High)":       return "#ff5722";      // OrangeRed
    case "Extreme Danger (High)":return "#e74c3c";      // Red
    default:                     return "#7f8c8d";      // Gray
  }
}

function getOverallRating(exchangeRateState) {
  // If either is "Extreme Danger", overall is "Extreme Danger"
  if (exchangeRateState.includes("Extreme Danger")) {
    return "Extreme Danger";
  }
  // If either is "Bad", overall is "Bad"
  if (exchangeRateState.includes("Bad")) {
    return "Bad";
  }
  // If either is "Ok", overall is "Ok"
  if (exchangeRateState.includes("Ok")) {
    return "Ok";
  }
  // If both are "Good"
  if (exchangeRateState === "Good") {
    return "Good";
  }
  // Default fallback
  return "Unknown";
}

function getOverallColor(rating) {
  switch (rating) {
    case "Extreme Danger": return "#e74c3c"; // Red
    case "Bad":            return "#ff5722"; // OrangeRed
    case "Ok":             return "#ffd700"; // Gold
    case "Good":           return "#27ae60"; // Green
    default:               return "#7f8c8d"; // Gray
  }
}

// NEW: Get overall reason based on states
function getOverallReason(exchangeRateState, exchangeRate) {
  // Extreme Danger
  if (exchangeRateState.includes("Extreme Danger")) {
    if (exchangeRate < 0.5) {
      return "Exchange rate is extremely low, making the currency nearly worthless. This can cause severe economic stagnation and loss of confidence.";
    } else {
      return "Exchange rate is extremely high, causing hyperinflation and making basic goods unaffordable. The economy is at risk of collapse.";
    }
  }
  // Bad
  if (exchangeRateState.includes("Bad")) {
    if (exchangeRate < 1.0) {
      return "Exchange rate is too low, reducing purchasing power and risking deflation.";
    } else {
      return "Exchange rate is too high, increasing prices and risking inflation.";
    }
  }
  // Ok
  if (exchangeRateState.includes("Ok")) {
    if (exchangeRate < 1.5) {
      return "Exchange rate is slightly below optimal. Economy is stable but could improve.";
    } else {
      return "Exchange rate is slightly above optimal. Economy is stable but monitor for inflation.";
    }
  }
  // Good
  if (exchangeRateState === "Good") {
    return "Exchange rate is within the optimal range. The economy is healthy and stable.";
  }
  // Default
  return "Mixed signals from exchange rate. Monitor economic indicators for changes.";
}

function getOverallImprovement(overallRating) {
  switch (overallRating) {
    case "Extreme Danger":
      return "Immediate action required: Consider currency reforms, emergency government intervention, or fiscal stimulus.";
    case "Bad":
      return "Review monetary policy, adjust tax rates, and encourage spending or saving as needed.";
    case "Ok":
      return "Monitor trends closely. Small adjustments to policy or incentives may help reach optimal conditions.";
    case "Good":
      return "Maintain current policies and monitor for changes. Encourage responsible spending and saving.";
    default:
      return "Monitor all economic indicators and be ready to act if conditions change.";
  }
}
setInterval(() => {
  recordSYDHistory();
  updateDashboard();
}, 60000);

let exchangeRateChartInstance;

function renderExchangeRateChart() {
  const ctx = document.getElementById("exchangeRateChart");
  if (!ctx) return;
  const chartCtx = ctx.getContext("2d");

  // 📦 Load exchange rate history
  let raw = localStorage.getItem("exchangeRateHistory");
  let rateData = safeParse(localStorage.getItem("exchangeRateHistory"), []);
  let inflationData = [];
  try {
    rateData = raw ? JSON.parse(raw) : [];
  } catch (e) {
    rateData = [];
  }

  // Time range selection
  const timeRangeHours = parseInt(document.getElementById("timeRange")?.value || "24", 10);
  const now = Date.now();
  const filteredRateData = rateData.filter(entry => now - entry.timestamp <= timeRangeHours * 60 * 60 * 1000);

  // Prepare chart data and labels
  const data = [];
  const labels = [];
  let maxInflation = Number.NEGATIVE_INFINITY;
  let minInflation = Number.POSITIVE_INFINITY;
  for (let i = 0; i < filteredRateData.length; i++) {
    data.push(filteredRateData[i].rate);
    const inflation = typeof filteredRateData[i].inflation === "number" ? filteredRateData[i].inflation : 0;
    inflationData.push(inflation);
    const d = new Date(filteredRateData[i].timestamp);
    labels.push(
      `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${d.getHours() % 12 || 12}:${d.getMinutes().toString().padStart(2, "0")} ${d.getHours() < 12 ? "AM" : "PM"}`
    );
    if (inflation > maxInflation) maxInflation = inflation;
    if (inflation < minInflation) minInflation = inflation;
  }

  // --- Calculate velocity for prediction ---
  const velocity = calculateSYDVelocity();

  // 🔮 Predict next 12 hours (simple projection, 2% increase per hour)
  const forecastExchangeData = [];
  const forecastInflationData = [];
  const forecastLabels = [];
  let forecastRate = data.length ? data[data.length - 1] : 1;
  let lastTimestamp = rateData.length ? rateData[rateData.length - 1].timestamp : Date.now();

  const expectedNewCitizens = parseInt(document.getElementById("expectedNewCitizens")?.value || "0", 10);
  const expectedTax = parseFloat(document.getElementById("expectedTax")?.value || "0");
  const expectedBonuses = parseFloat(document.getElementById("expectedBonuses")?.value || "0");

  let futureTotalSYD = calculateTotalSYD();
  let futureCitizenCount = Object.keys(localStorage).filter(k => k.startsWith("balance_")).length;

  // foundingRate here as well
  const foundingRate = 2; // 1 USD = 2 SYD starting point

  for (let i = 1; i <= 12; i++) {
    // Simulate new citizens
    futureCitizenCount += expectedNewCitizens / 12;
    // Simulate tax collection (reduces supply)
    futureTotalSYD -= expectedTax / 12;
    // Simulate bonuses (increases supply)
    futureTotalSYD += expectedBonuses / 12;

    forecastRate *= 1.02; // 2% increase per hour
    forecastExchangeData.push(forecastRate);

    // Calculate predicted inflation based on exchange rate ONLY
    const predictedInflation = ((forecastRate - foundingRate) / foundingRate) * 100;
    forecastInflationData.push(predictedInflation);

    // Add forecast label for each hour
    const forecastDate = new Date(lastTimestamp + i * 60 * 60 * 1000);
    forecastLabels.push(
      `${forecastDate.getMonth() + 1}/${forecastDate.getDate()}/${forecastDate.getFullYear()} ${forecastDate.getHours() % 12 || 12}:${forecastDate.getMinutes().toString().padStart(2, "0")} ${forecastDate.getHours() < 12 ? "AM" : "PM"}`
    );
  }

  // Merge labels for actual and forecasted data
  const allLabels = labels.concat(forecastLabels);

  // 🎨 Color logic
  const colorExchange = "rgba(46, 204, 113, 1)";
  const colorExchangeLight = "rgba(46, 204, 113, 0.5)";
  const colorInflation = "rgba(127, 140, 141, 1)";
  const colorInflationLight = "rgba(127, 140, 141, 0.4)";
  const backgroundExchange = "rgba(46, 204, 113, 0.2)";
  const backgroundInflation = "rgba(127, 140, 141, 0.2)";

  // 🧼 Destroy previous chart
  if (exchangeRateChartInstance) {
    exchangeRateChartInstance.destroy();
  }

  // 📈 Create chart with time labels and predicted lines
  exchangeRateChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: allLabels,
      datasets: [
        {
          label: "Exchange Rate (SYD/USD)",
          data: data.concat(Array(12).fill(null)),
          borderColor: colorExchange,
          backgroundColor: backgroundExchange,
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointBackgroundColor: colorExchange,
          pointBorderColor: "#fff",
          pointStyle: "circle"
        },
        {
          label: "Inflation Rate (%)",
          data: inflationData.concat(Array(12).fill(null)),
          borderColor: colorInflation,
          backgroundColor: backgroundInflation,
          fill: false,
          yAxisID: "y2",
          tension: 0.5,
          pointRadius: 4,
          pointBackgroundColor: colorInflation,
          pointBorderColor: "#fff",
          pointStyle: "rect"
        },
        {
          label: "Predicted Exchange Rate (24hr)",
          data: Array(data.length).fill(null).concat(forecastExchangeData),
          borderColor: colorExchangeLight,
          backgroundColor: "rgba(46, 204, 113, 0.1)",
          borderDash: [5, 5],
          fill: false,
          tension: 0.3,
          pointRadius: 0 // Hide points for predicted data
        },
        {
          label: "Predicted Inflation Rate (24hr)",
          data: Array(inflationData.length).fill(null).concat(forecastInflationData),
          borderColor: colorInflationLight,
          backgroundColor: "rgba(127, 140, 141, 0.1)",
          borderDash: [5, 5],
          fill: false,
          yAxisID: "y2",
          tension: 0.5,
          pointRadius: 0
        },
        {
          label: "Historical Predicted Exchange Rate",
          data: [], // to be filled in later
          borderColor: "rgba(46, 204, 113, 0.2)",
          borderDash: [2, 2],
          fill: false,
          tension: 0.3,
          pointRadius: 0
        },
        {
          label: "Historical Predicted Inflation Rate",
          data: [], // to be filled in later
          borderColor: "rgba(127, 140, 141, 0.2)",
          borderDash: [2, 2],
          fill: false,
          yAxisID: "y2",
          tension: 0.5,
          pointRadius: 0
        }
      ]
    },
    options: {
      responsive: true,
      interaction: {
        mode: "nearest",
        axis: "x",
        intersect: false
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: function(context) {
              // Show the time for the hovered point
              return allLabels[context[0].dataIndex];
            },
            label: function(context) {
              if (context.dataset.label === "Inflation Rate (%)" || context.dataset.label === "Predicted Inflation Rate (24hr)") {
                return `${context.dataset.label}: ${context.parsed.y.toFixed(4)}%`;
              }
              return `${context.dataset.label}: ${context.parsed.y.toFixed(2)}`;
            }
          }
        },
        legend: {
          labels: {
            boxWidth: 20
          }
        }
      },
      scales: {
        x: {
          display: false // Hide x-axis labels, but tooltips will show time
        },
        y: {
          beginAtZero: false,
          title: {
            display: true,
            text: "Exchange Rate"
          }
        },
        y2: {
          position: "right",
          min: Math.min(Math.floor(minInflation / 50) * 50, minInflation, 0), // always include 0 and true min
          max: Math.max(Math.ceil(maxInflation / 50) * 50, maxInflation, 0), // always include 0 and true max
          grid: {
            drawOnChartArea: false
          },
          title: {
            display: true,
            text: "Inflation (%)"
          }
        }
      }
    }
  });

  // Save predictions for future comparison
  if (forecastExchangeData.length > 0) {
    // Load existing history or start new
    let history = JSON.parse(localStorage.getItem("exchangeRatePredictions") || "[]");
    let inflHistory = JSON.parse(localStorage.getItem("inflationPredictions") || "[]");

    // Save this prediction set with a timestamp
    history.push({
      created: Date.now(),
      predictions: forecastExchangeData.map((rate, i) => ({
        rate,
        timestamp: lastTimestamp + (i + 1) * 60 * 60 * 1000
      }))
    });
    inflHistory.push({
      created: Date.now(),
      predictions: forecastInflationData.map((infl, i) => ({
        inflation: infl,
        timestamp: lastTimestamp + (i + 1) * 60 * 60 * 1000
      }))
    });

    localStorage.setItem("exchangeRatePredictions", JSON.stringify(history));
    localStorage.setItem("inflationPredictions", JSON.stringify(inflHistory));

    // (Optional) Keep only the last N prediction sets to avoid localStorage bloat
    if (history.length > 10) history = history.slice(-10);
    if (inflHistory.length > 10) inflHistory = inflHistory.slice(-10);

    // --- NEW: Save to history arrays ---
    let predHist = JSON.parse(localStorage.getItem("exchangeRatePredictionsHistory") || "[]");
    let inflPredHist = JSON.parse(localStorage.getItem("inflationPredictionsHistory") || "[]");
    predHist.push(history[history.length - 1]);
    inflPredHist.push(inflHistory[inflHistory.length - 1]);
    localStorage.setItem("exchangeRatePredictionsHistory", JSON.stringify(predHist));
    localStorage.setItem("inflationPredictionsHistory", JSON.stringify(inflPredHist));
  }

  // Load previous predictions
  let predictionRates = [];
  let predictionInflations = [];
  try {
    predictionRates = JSON.parse(localStorage.getItem("exchangeRatePredictions")) || [];
    predictionInflationData = JSON.parse(localStorage.getItem("inflationPredictions")) || [];
  } catch (e) {}

  // Prepare arrays for chart overlay
  const predictionRateData = [];
  const predictionInflationData = [];
  for (let i = 0; i < allLabels.length; i++) {
    const labelTime = new Date(labels.concat(forecastLabels)[i]);
    const predRate = predictionRates.find(p => {
      const predTime = new Date(p.timestamp);
      return predTime.getTime() === labelTime.getTime();
    });
    predictionRateData.push(predRate ? predRate.rate : null);

    const predInfl = predictionInflations.find(p => {
      const predTime = new Date(p.timestamp);
      return predTime.getTime() === labelTime.getTime();
    });
    predictionInflationData.push(predInfl ? predInfl.inflation : null);
  }

  // Add these datasets to your chart (use a distinct color/style)
  exchangeRateChartInstance.data.datasets[4].data = predictionRateData;
  exchangeRateChartInstance.data.datasets[5].data = predictionInflationData;
  exchangeRateChartInstance.update();

  // Load previous predictions history
  let predictionHistory = [];
  let predictionInflationHistory = [];
  try {
    predictionHistory = JSON.parse(localStorage.getItem("exchangeRatePredictionsHistory")) || [];
    predictionInflationHistory = JSON.parse(localStorage.getItem("inflationPredictionsHistory")) || [];
  } catch (e) {}

  // Prepare arrays for chart overlay (historical predictions)
  const historicalPredictionRateData = Array(allLabels.length).fill(null);
  const historicalPredictionInflationData = Array(allLabels.length).fill(null);

  // For each prediction set, overlay its values if they match chart labels
  predictionHistory.forEach(set => {
    set.predictions.forEach(pred => {
      const idx = allLabels.findIndex(label => {
        const labelDate = new Date(label);
        return Math.abs(labelDate.getTime() - pred.timestamp) < 60 * 1000; // within 1 minute
      });
      if (idx !== -1) historicalPredictionRateData[idx] = pred.rate;
    });
  });
  predictionInflationHistory.forEach(set => {
    set.predictions.forEach(pred => {
      const idx = allLabels.findIndex(label => {
        const labelDate = new Date(label);
        return Math.abs(labelDate.getTime() - pred.timestamp) < 60 * 1000;
      });
      if (idx !== -1) historicalPredictionInflationData[idx] = pred.inflation;
    });
  });

  // Add these datasets to your chart (use a distinct color/style)
  exchangeRateChartInstance.data.datasets[4].data = historicalPredictionRateData;
  exchangeRateChartInstance.data.datasets[5].data = historicalPredictionInflationData;
  exchangeRateChartInstance.update();
}

function renderWealthDistributionChart() {
  const balances = [];
  for (let key in localStorage) {
    if (key.startsWith("balance_")) {
      balances.push(parseFloat(localStorage.getItem(key)) || 0);
    }
  }
  const ctx = document.getElementById("wealthDistributionChart")?.getContext("2d");
  if (!ctx) return;
  if (window.wealthChartInstance) window.wealthChartInstance.destroy();
  window.wealthChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: balances.map((_, i) => `Citizen ${i + 1}`),
      datasets: [{
        label: "SYD Balance",
        data: balances,
        backgroundColor: "rgba(52, 152, 219, 0.6)"
      }]
    },
    options: {
      plugins: { legend: { display: false } },
      scales: {
        x: { title: { display: true, text: "Citizens" } },
        y: { title: { display: true, text: "SYD Balance" }, beginAtZero: true }
      }
    }
  });
}

// Create a poll
document.getElementById("createPollBtn").addEventListener("click", () => {
    const question = document.getElementById("pollQuestion").value.trim();
    if (!question) return alert("Enter a poll question.");
    localStorage.setItem("activePoll", JSON.stringify({ question, votes: {} }));
    renderActivePoll();
});
function getCombinedRecommendations(exchangeRateState) {
    // Both extreme danger, but different directions
    if (exchangeRateState === "Extreme Danger (Low)" && inflationState === "Extreme Danger (High)") {
        return {
            citizen: "Avoid unnecessary purchases, save as much as possible. Expect rapid price increases.",
            government: "Urgently tighten monetary policy, consider freezing prices, and communicate clearly to restore confidence."
        };
    }
    if (exchangeRateState === "Extreme Danger (High)" && inflationState === "Extreme Danger (Low)") {
        return {
            citizen: "Spend moderately, but be cautious. Deflation may make goods cheaper over time.",
            government: "Stimulate demand with tax cuts and direct spending. Avoid excessive tightening."
        };
    }
    // Both low
    if (exchangeRateState.includes("Low") && inflationState.includes("Low")) {
        return {
            citizen: "Increase spending to help the economy recover. Support local businesses.",
            government: "Implement stimulus measures, lower taxes, and encourage investment."
        };
    }
    // Both high
    if (exchangeRateState.includes("High") && inflationState.includes("High")) {
        return {
            citizen: "Limit spending, prioritize essentials, and avoid risky investments.",
            government: "Increase taxes, reduce bonuses, and consider price controls to fight inflation."
        };
    }
    // Mixed states
    if (exchangeRateState.includes("Low") && inflationState.includes("High")) {
        return {
            citizen: "Be cautious. Prices may rise even as currency weakens. Save and avoid debt.",
            government: "Balance stimulus with anti-inflation measures. Communicate policy clearly."
        };
    }
    if (exchangeRateState.includes("High") && inflationState.includes("Low")) {
        return {
            citizen: "Monitor prices. Deflation may occur, so avoid large purchases unless necessary.",
            government: "Stimulate demand, but avoid causing inflation. Consider targeted incentives."
        };
    }
    // Ok or Good
    if (exchangeRateState === "Good" && inflationState === "Good") {
        return {
            citizen: "Continue responsible spending and saving. The economy is healthy.",
            government: "Maintain current policies and monitor for changes."
        };
    }
    // Default
    return {
        citizen: "Monitor your finances and stay informed. Adjust spending as needed.",
        government: "Monitor all indicators and communicate with citizens. Adjust policy as needed."
    };
}

function getGlobalTaxRate() {
    return parseFloat(localStorage.getItem("globalTaxRate")) || 0;
}

function setGlobalTaxRate(rate) {
    localStorage.setItem("globalTaxRate", rate.toFixed(4));
    alert(`Global tax rate set to ${rate.toFixed(4)}%`);
}

function populateTaxRateInput() {
    const rate = getGlobalTaxRate();
    const input = document.getElementById("taxRateInput");
    if (input) {
        input.value = rate.toFixed(4);
    }
}

// Event listener
const confirmTaxRateBtn = document.getElementById("confirmTaxRateBtn");
if (confirmTaxRateBtn) {
    confirmTaxRateBtn.addEventListener("click", () => {
        const rateInput = document.getElementById("taxRateInput").value;
        const rate = parseFloat(rateInput);

        if (isNaN(rate) || rate < 0 || rate > 100) {
            alert("Enter a valid tax rate between 0 and 100.");
            return;
        }

        setGlobalTaxRate(rate);
        updateDashboard();
    });
}

window.addEventListener("DOMContentLoaded", () => {
    populateTaxRateInput();
});

function getTaxRates() {
    return {
        high: parseFloat(localStorage.getItem("taxRateHigh")) || 15, // default 15%
        mid: parseFloat(localStorage.getItem("taxRateMid")) || 10,   // default 10%
        low: parseFloat(localStorage.getItem("taxRateLow")) || 5     // default 5%
    };
}

function setTaxRates(high, mid, low) {
    localStorage.setItem("taxRateHigh", high);
    localStorage.setItem("taxRateMid", mid);
    localStorage.setItem("taxRateLow", low);
    alert(`Tax rates updated: High=${high}%, Mid=${mid}%, Low=${low}%`);
}

function populateTaxRateInputs() {
    const rates = getTaxRates();
    document.getElementById("taxRateHigh").value = rates.high;
    document.getElementById("taxRateMid").value = rates.mid;
    document.getElementById("taxRateLow").value = rates.low;
}

document.getElementById("confirmTaxRatesBtn").addEventListener("click", () => {
    const high = parseFloat(document.getElementById("taxRateHigh").value);
    const mid = parseFloat(document.getElementById("taxRateMid").value);
    const low = parseFloat(document.getElementById("taxRateLow").value);

    if (
        isNaN(high) || high < 0 || high > 100 ||
        isNaN(mid) || mid < 0 || mid > 100 ||
        isNaN(low) || low < 0 || low > 100
    ) {
        alert("Enter valid tax rates between 0 and 100.");
        return;
    }

    setTaxRates(high, mid, low);
    updateDashboard();
});

window.addEventListener("DOMContentLoaded", () => {
    populateTaxRateInputs();
});

// Backup all localStorage data to a JSON file
function backupData() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        data[key] = localStorage.getItem(key);
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "sylvaria_bank_backup.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// Restore localStorage data from a JSON file
function restoreData(file) {
    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = JSON.parse(e.target.result);
            for (const key in data) {
                localStorage.setItem(key, data[key]);
            }
            alert("✅ Data restored! Please reload the page.");
        } catch (err) {
            alert("❌ Failed to restore data: " + err.message);
        }
    };
    reader.readAsText(file);
}

// Admin: Set global gift for all users on next login
const setGlobalGiftBtn = document.getElementById("setGlobalGiftBtn");
if (setGlobalGiftBtn) {
    setGlobalGiftBtn.addEventListener("click", () => {
        const amount = parseFloat(document.getElementById("globalGiftAmount").value);
        if (isNaN(amount) || amount <= 0) {
            alert("Enter a valid SYD amount to gift.");
            return;
        }
        // Set the global gift amount and mark pending
        localStorage.setItem("globalGiftAmount", amount.toFixed(2));
        localStorage.setItem("globalGiftPending", "true");
        alert(`✅ Global gift of ${amount.toFixed(2)} SYD set for all users.`);
    });
}

function updateSentimentDisplay(meter) {
    document.getElementById("sentimentScore").textContent = meter.score;
    document.getElementById("sentimentMood").textContent = meter.mood;
    document.getElementById("velocityScore").textContent = meter.details.velocityScore.toFixed(2);
    document.getElementById("engagementRate").textContent = meter.details.engagementRate.toFixed(2);
    document.getElementById("stabilityScore").textContent = meter.details.stabilityScore.toFixed(2);
    document.getElementById("scarcityScore").textContent = meter.details.scarcityScore.toFixed(2);

    // Real-time explanation logic
    let explanation = `<b>Current Sentiment:</b> <span style="font-size:1.2em">${meter.mood}</span> (Score: ${meter.score})<br>`;
    explanation += "<ul>";
    explanation += `<li><b>Spending Velocity:</b> ${meter.details.velocityScore.toFixed(2)} — ${meter.details.velocityScore > 0.5 ? "High citizen activity" : "Low activity"}</li>`;
    explanation += `<li><b>Engagement Rate:</b> ${meter.details.engagementRate.toFixed(2)} — ${meter.details.engagementRate > 0.5 ? "Citizens are engaged" : "Engagement is low"}</li>`;
    explanation += `<li><b>Wealth Stability:</b> ${meter.details.stabilityScore.toFixed(2)} — ${meter.details.stabilityScore > 0.7 ? "Wealth is evenly distributed" : "Some inequality present"}</li>`
    explanation += `<li><b>Scarcity Balance:</b> ${meter.details.scarcityScore.toFixed(2)} — ${meter.details.scarcityScore > 0.7 ? "Healthy scarcity (good value)" : meter.details.scarcityScore < 0.3 ? "Scarcity is too high or too low" : "Moderate scarcity"}</li>`;
    explanation += "</ul>";

    // Highlight main driver
    const factors = [
        { name: "Spending Velocity", value: meter.details.velocityScore },
        { name: "Engagement Rate", value: meter.details.engagementRate },
        { name: "Wealth Stability", value: meter.details.stabilityScore },
        { name: "Scarcity Balance", value: meter.details.scarcityScore }
    ];
    factors.sort((a, b) => b.value - a.value);
    explanation += `<b>Most positive factor:</b> ${factors[0].name} (${factors[0].value.toFixed(2)})<br>`;
    explanation += `<b>Most negative factor:</b> ${factors[factors.length - 1].name} (${factors[factors.length - 1].value.toFixed(2)})`;

    document.getElementById("sentimentRealtimeExplanation").innerHTML = explanation;
}
function calculateSentimentMeter() {
    // 1. Spending Velocity
    const totalCitizens = Object.keys(localStorage).filter(k => k.startsWith("balance_")).length;
    let transactions = [];
    for (let key in localStorage) {
        if (key.startsWith("transactions_")) {
            const log = safeParse(localStorage.getItem(key), []);
            transactions = transactions.concat(log);
        }
    }
    const recentTransactions = transactions.filter(tx => {
        const ts = typeof tx.timestamp === "number" ? tx.timestamp : new Date(tx.timestamp).getTime();
        return ts > Date.now() - 86400000;
    });
    const velocityScore = totalCitizens > 0 ? recentTransactions.length / totalCitizens : 0;

    // 2. Notification Engagement
    let notifications = [];
    for (let key in localStorage) {
        if (key.startsWith("notifications_")) {
            const notes = JSON.parse(localStorage.getItem(key)) || [];
            notes.forEach(n => {
                n.userId = key.replace("notifications_", "");
                n.read = true;
            });
            notifications = notifications.concat(notes);
        }
    }
    const engagedUsers = notifications.map(n => n.userId);
    const engagementRate = totalCitizens > 0 ? (new Set(engagedUsers)).size / totalCitizens : 0;

    // 3. Wealth Distribution
    let citizens = [];
    for (let key in localStorage) {
        if (key.startsWith("balance_")) {
            citizens.push({
                name: key.replace("balance_", ""),
                balance: parseFloat(localStorage.getItem(key)) || 0
            });
        }
    }
    const balances = citizens.map(c => c.balance);
    const maxBalance = Math.max(...balances, 0);
    const minBalance = Math.min(...balances, 0);
    const spread = maxBalance - minBalance;
    const stabilityScore = maxBalance > 0 ? 1 - (spread / maxBalance) : 1;

    // 4. Scarcity Index as a positive or negative factor
    const maxHistoricalSYD = parseFloat(localStorage.getItem("maxHistoricalSYD") || "0");
    const currentTotalSYD = calculateTotalSYD();
    const scarcityIndex = maxHistoricalSYD > 0
        ? Math.max((1 - currentTotalSYD / maxHistoricalSYD), 0)
        : 0; // 0 to 1

    // Higher scarcity = higher value, but too high may be negative for sentiment
    let scarcityScore = 1 - Math.abs(scarcityIndex - 0.5) * 2; // Best at 0.5, worse at 0 or 1

    // Final Sentiment Score
    const sentimentScore = (
        velocityScore +
        engagementRate +
        stabilityScore +
        scarcityScore
    ) / 4;

    // Mood Mapping
    let sentimentMood = "😐 Neutral";
    if (sentimentScore < 0.3) sentimentMood = "😟 Cautious";
    else if (sentimentScore > 0.6) sentimentMood = "😄 Optimistic";

    // Output
    return {
        score: sentimentScore.toFixed(2),
        mood: sentimentMood,
        details: {
            velocityScore,
            engagementRate,
            stabilityScore,
            scarcityScore
        }
    };
}
document.getElementById("postNewsBtn").addEventListener("click", () => {
  const news = document.getElementById("newsInput").value.trim();
  if (!news) return;
  const feed = JSON.parse(localStorage.getItem("newsFeed") || "[]");
  feed.unshift({ news, timestamp: new Date().toISOString() });
  localStorage.setItem("newsFeed", JSON.stringify(feed));
  document.getElementById("newsInput").value = "";
  renderNewsFeed();
});

function renderNewsFeed() {
  const feed = JSON.parse(localStorage.getItem("newsFeed") || "[]");
  const ul = document.getElementById("newsFeed");
  ul.innerHTML = "";
  feed.forEach(item => {
    const li = document.createElement("li");
    li.textContent = `${item.news} (${new Date(item.timestamp).toLocaleString()})`;
    ul.appendChild(li);
  });
}
window.addEventListener("DOMContentLoaded", renderNewsFeed);
// Example: Spending Trend Chart
function renderSpendingTrendChart() {
  // Aggregate spending per day
  let transactions = [];
  for (let key in localStorage) {
    if (key.startsWith("transactions_")) {
      transactions = transactions.concat(JSON.parse(localStorage.getItem(key)) || []);
    }
  }
  const daily = {};
  transactions.forEach(tx => {
    const date = new Date(tx.timestamp).toLocaleDateString();
    if (tx.message.includes("-")) {
      daily[date] = (daily[date] || 0) + 1;
    }
  });
  const labels = Object.keys(daily);
  const data = Object.values(daily);
  if (window.spendingTrendChart && typeof window.spendingTrendChart.destroy === "function") {
    window.spendingTrendChart.destroy();
  }
  window.spendingTrendChart = new Chart(document.getElementById("spendingTrendChart").getContext("2d"), {
    type: "line",
    data: { labels, datasets: [{ label: "Spending Trend", data, borderColor: "#3498db" }] },
    options: { plugins: { legend: { display: false } } }
  });
}
// Example: Wealth Inequality Chart
function renderWealthInequalityChart() {
  let balances = [];
  for (let key in localStorage) {
    if (key.startsWith("balance_")) {
      balances.push(parseFloat(localStorage.getItem(key)) || 0);
    }
  }
  const chartElem = document.getElementById("wealthInequalityChart");
  if (!chartElem) return;
  if (window.wealthInequalityChart && typeof window.wealthInequalityChart.destroy === "function") {
    window.wealthInequalityChart.destroy();
  }
  window.wealthInequalityChart = new Chart(chartElem.getContext("2d"), {
    type: "bar",
    data: { labels: balances.map((_, i) => `Citizen ${i + 1}`), datasets: [{ label: "SYD Balance", data: balances, backgroundColor: "#e67e22" }] },
    options: { plugins: { legend: { display: false } } }
  });
}
window.addEventListener("DOMContentLoaded", () => {
  renderSpendingTrendChart();
  renderWealthInequalityChart();
});

// Set interest rate
document.getElementById("setInterestBtn").addEventListener("click", () => {
  const rate = parseFloat(document.getElementById("interestRate").value);
  if (isNaN(rate) || rate < 0 || rate > 100) return alert("Enter a valid interest rate.");
  localStorage.setItem("interestRate", rate);
  alert(`Interest rate set to ${rate}%`);
  renderSavingsLoans();
});

function renderSavingsLoans() {
  const rate = parseFloat(localStorage.getItem("interestRate")) || 2;
  document.getElementById("interestRate").value = rate;
  // You can expand this to show savings/loans for each citizen
  document.getElementById("savingsLoansSection").innerHTML =
    `<b>Current Interest Rate:</b> ${rate}%<br><i>(Feature: Add savings/loan management per citizen)</i>`;
}
window.addEventListener("DOMContentLoaded", renderSavingsLoans);

function giveMonthlyInterest() {
  if (localStorage.getItem("deflationLocked") === "true") {
    alert("Extreme deflation lock: Interest is suspended until the economy recovers.");
    return;
  }

  if (!confirm("Are you sure you want to give monthly interest to all citizens?")) return;

  const rate = parseFloat(localStorage.getItem("interestRate")) || 2; // Default 2%
  let totalInterest = 0;

  for (let key in localStorage) {
    if (key.startsWith("balance_")) {
      const name = key.replace("balance_", "");
      if (name === "Sylvaria Government") continue; // Skip government

      let balance = parseFloat(localStorage.getItem(key)) || 0;
      const interest = parseFloat((balance * (rate / 100)).toFixed(2));
      if (interest > 0) {
        balance += interest;
        localStorage.setItem(key, balance.toFixed(2));
        logTransaction(name, `💰 Monthly Interest: +${interest.toFixed(2)} SYD`);
        addNotification(name, `💰 You received ${interest.toFixed(2)} SYD in monthly interest.`);
        totalInterest += interest;
      }
    }
  }

  alert(`✅ Monthly interest distributed. Total given: ${totalInterest.toFixed(2)} SYD`);
  recordSYDHistory();
    updateDashboard();
    logEffortEvent("interest_distribution", Math.max(1, Math.round(totalInterest)));
}


function recordSYDHistory() {
  const history = JSON.parse(localStorage.getItem("totalSYDHistory") || "[]");
  const currentTotal = calculateTotalSYD();
  const now = Date.now();

  // Only add if last entry is older than 1 minute
  if (history.length === 0 || now - history[history.length - 1].timestamp > 60000) { // 1 minute
    history.push({ total: currentTotal, timestamp: now });
    if (history.length > 12) history.shift();
    localStorage.setItem("totalSYDHistory", JSON.stringify(history));
  }
  checkDeflationLock();
  tryUnlockDeflation();
}
function safeParse(json, fallback) {
  try {
    return json ? JSON.parse(json) : fallback;
  } catch {
    return fallback;
  }
}

function logEffortEvent(type, impactScore) {
  const effortKey = "effortEvents";
  const events = JSON.parse(localStorage.getItem(effortKey) || "[]");

  events.push({
    type: "speech",
    impactScore: 10,
    timestamp: Date.now()
  });

  localStorage.setItem(effortKey, JSON.stringify(events));
}

logEffortEvent("speech", 10);

    function recordExchangeRateHistory(rate, inflation) {
  const history = JSON.parse(localStorage.getItem("exchangeRateHistory") || "[]");
  const now = Date.now();
  history.push({ rate, inflation, timestamp: now });
  if (history.length > 100) history.shift(); // Keep only last 100 entries
  localStorage.setItem("exchangeRateHistory", JSON.stringify(history));
}

updateSentimentDisplay(calculateSentimentMeter());
const bonusReasonElem = document.getElementById("bonusReason");
if (bonusReasonElem) bonusReasonElem.value = '';

function checkDeflationLock() {
  // Check last 3 supplyInflation values
  const history = safeParse(localStorage.getItem("totalSYDHistory"), []);
  if (history.length < 4) return false;
  let locked = true;
  for (let i = history.length - 3; i < history.length; i++) {
    const prev = history[i - 1]?.total || 0;
    const curr = history[i]?.total || 0;
    const supplyInflation = prev ? ((curr - prev) / prev) * 100 : 0;
    if (supplyInflation > -40) locked = false;
  }
  localStorage.setItem("deflationLocked", locked ? "true" : "false");
  return locked;
}

function tryUnlockDeflation() {
  const history = safeParse(localStorage.getItem("totalSYDHistory"), []);
  if (history.length < 4) return;
  let recovered = true;
  for (let i = history.length - 3; i < history.length; i++) {
    const prev = history[i - 1]?.total || 0;
    const curr = history[i]?.total || 0;
    const supplyInflation = prev ? ((curr - prev) / prev) * 100 : 0;
    if (supplyInflation < 10) recovered = false;
  }
  if (recovered) localStorage.setItem("deflationLocked", "false");
}


