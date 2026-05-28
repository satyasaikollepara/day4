async function validateUserCredentials(userId) {
  await delay(300);
  if (!userId || typeof userId !== "string") {
    throw new Error("Invalid credentials: userId must be a non-empty string.");
  }
  if (userId === "unknown") {
    throw new Error("Invalid credentials: user not found.");
  }
  return { userId, role: "customer", verified: true };
}

async function fetchInventory(productId, quantity) {
  await delay(400);
  if (!productId) throw new Error("Inventory check failed: productId is required.");
  if (productId === "OUT_OF_STOCK") {
    throw new Error(`Inventory check failed: product "${productId}" is out of stock.`);
  }
  const available = 50;
  if (quantity > available) {
    throw new Error(
      `Inventory check failed: only ${available} units available, requested ${quantity}.`
    );
  }
  return { productId, available, reserved: quantity };
}

async function processPayment(userId, amount, attempt = 1) {
  const simulatedDelay = attempt === 1 ? 11_000 : 800; // first attempt times out to trigger retry
  await delay(simulatedDelay);
  if (amount <= 0) throw new Error("Payment failed: amount must be greater than zero.");
  return { transactionId: `TXN-${Date.now()}`, status: "success", amount };
}

async function createOrderRecord(userId, productId, quantity, paymentResult) {
  await delay(200);
  return {
    orderId: `ORD-${Date.now()}`,
    userId,
    productId,
    quantity,
    transactionId: paymentResult.transactionId,
    createdAt: new Date().toISOString(),
    status: "confirmed",
  };
}

async function sendConfirmationEmail(userId, order) {
  await delay(150);
  console.log(`[Email] Confirmation sent to user "${userId}" for order ${order.orderId}.`);
  return { emailSent: true, orderId: order.orderId };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Rejects if the promise exceeds the given time limit
function withTimeout(promise, ms, label = "Operation") {
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(
      () => reject(new Error(`${label} timed out after ${ms / 1000} seconds.`)),
      ms
    )
  );
  return Promise.race([promise, timeoutPromise]);
}

// Retries up to maxAttempts times with a fixed backoff between attempts
async function withRetry(fn, maxAttempts = 3, backoffMs = 2000, label = "Operation") {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      console.log(`[Retry] ${label} – attempt ${attempt}/${maxAttempts}`);
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      console.warn(`[Retry] ${label} attempt ${attempt} failed: ${err.message}`);
      if (attempt < maxAttempts) {
        console.log(`[Retry] Waiting ${backoffMs / 1000}s before next attempt…`);
        await delay(backoffMs);
      }
    }
  }
  throw new Error(
    `${label} failed after ${maxAttempts} attempts. Last error: ${lastError.message}`
  );
}

async function processOrder({ userId, productId, quantity, amount }) {
  console.log("\n=== Order Pipeline Started ===");

  // Step 1: Validate user credentials
  let user;
  try {
    user = await validateUserCredentials(userId);
    console.log(`[Step 1] ✓ User "${user.userId}" verified.`);
  } catch (err) {
    throw new Error(`[Step 1] Credential validation failed: ${err.message}`);
  }

  // Step 2: Check inventory — must succeed before payment is attempted
  let inventory;
  try {
    inventory = await fetchInventory(productId, quantity);
    console.log(`[Step 2] ✓ Reserved ${inventory.reserved} unit(s) of "${inventory.productId}".`);
  } catch (err) {
    throw new Error(`[Step 2] Inventory check failed (payment blocked): ${err.message}`);
  }

  // Step 3: Process payment with 10s timeout and max 3 retries (2s backoff)
  let paymentResult;
  try {
    paymentResult = await withRetry(
      (attempt) => withTimeout(processPayment(userId, amount, attempt), 10_000, "Payment"),
      3,
      2000,
      "Payment"
    );
    console.log(`[Step 3] ✓ Payment successful. Transaction: ${paymentResult.transactionId}`);
  } catch (err) {
    throw new Error(`[Step 3] Payment processing failed: ${err.message}`);
  }

  // Step 4: Persist order record
  let order;
  try {
    order = await createOrderRecord(userId, productId, quantity, paymentResult);
    console.log(`[Step 4] ✓ Order created: ${order.orderId}`);
  } catch (err) {
    throw new Error(`[Step 4] Order record creation failed: ${err.message}`);
  }

  // Step 5: Send confirmation email (non-fatal — order is already saved)
  try {
    await sendConfirmationEmail(userId, order);
    console.log(`[Step 5] ✓ Confirmation email sent.`);
  } catch (err) {
    console.warn(`[Step 5] Warning – email delivery failed: ${err.message}`);
  }

  console.log("=== Order Pipeline Complete ===\n");
  return order;
}

(async () => {
  try {
    const order = await processOrder({
      userId: "user-42",
      productId: "WIDGET-PRO",
      quantity: 2,
      amount: 49.99,
    });
    console.log("Final order object:", JSON.stringify(order, null, 2));
  } catch (err) {
    console.error("Order failed:", err.message);
  }
})();