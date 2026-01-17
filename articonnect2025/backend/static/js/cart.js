/**
 * ArtiConnect - Shopping Cart JavaScript v2 (Simplified)
 * Handles functionality for the shopping cart page
 */

// Use the global API_BASE_URL defined in main.js
if (typeof window.API_BASE_URL === "undefined") {
  window.API_BASE_URL = "http://localhost:5000/api";
}

// --- Core Cart API Interaction ---

/**
 * Fetches the current cart state from the server.
 * @returns {Promise<Array>} A promise that resolves with the cart items array.
 */
async function getCartFromServer() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000); // 8-second timeout

    const response = await fetch(`${window.API_BASE_URL}/cart`, {
      method: "GET",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      // Transform server response to a consistent format
      return data.items.map((item) => ({
        id: item.id_produit,
        name: item.nom,
        price: item.prix,
        quantity: item.quantite,
        stock: item.stock,
        imageUrl: item.image_url || "../../images/placeholder.png",
        artisanId: item.id_artisan,
        artisanName: item.artisan_nom || "Artisan",
        detailUrl: `product_detail.html?id=${item.id_produit}`,
      }));
    } else if (response.status === 401) {
      // Not logged in
      return [];
    } else {
      throw new Error(`HTTP error: ${response.status}`);
    }
  } catch (error) {
    console.error("Erreur lors de la récupération du panier:", error);
    if (error.name === "AbortError") {
      showErrorNotification("Le serveur ne répond pas. Veuillez réessayer.");
    } else if (error.message.includes("Failed to fetch")) {
      showErrorNotification("Impossible de se connecter au serveur.");
    } else {
      showErrorNotification("Erreur lors du chargement du panier.");
    }
    return []; // Return empty on error
  }
}

/**
 * Adds an item to the server cart.
 * @param {object} itemToAdd - The product item object { id, quantity }.
 */
async function addToCart(itemToAdd) {
  if (!window.articonnect?.currentUser) {
    alert("Vous devez vous connecter pour ajouter des articles au panier");
    return;
  }
  try {
    const response = await fetch(`${window.API_BASE_URL}/cart`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: itemToAdd.id,
        quantity: itemToAdd.quantity,
      }),
    });

    if (!response.ok) {
      if (response.status === 400) {
        const errorData = await response.json();
        if (errorData.error === "Stock insuffisant") {
          alert(`Stock insuffisant. Disponible: ${errorData.available}`);
          return; // Don't dispatch update if stock is insufficient
        }
      }
      throw new Error(`HTTP error: ${response.status}`);
    }
    // Dispatch update event on success
    window.dispatchEvent(new CustomEvent("cartUpdated"));
  } catch (error) {
    console.error("Erreur lors de l'ajout au panier:", error);
    showErrorNotification("Erreur lors de l'ajout au panier.");
  }
}

/**
 * Removes an item from the server cart.
 * @param {number} itemId - The ID of the item to remove.
 */
async function removeFromCart(itemId) {
  if (!window.articonnect?.currentUser) {
    alert("Vous devez vous connecter pour modifier le panier");
    return;
  }
  try {
    const response = await fetch(
      `${window.API_BASE_URL}/cart/remove/${itemId}`,
      {
        method: "DELETE",
        credentials: "include",
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }
    // Dispatch update event on success
    window.dispatchEvent(new CustomEvent("cartUpdated"));
  } catch (error) {
    console.error("Erreur lors de la suppression du panier:", error);
    showErrorNotification("Erreur lors de la suppression de l'article.");
  }
}

/**
 * Updates the quantity of an item in the server cart.
 * @param {number} itemId - The ID of the item to update.
 * @param {number} quantity - The new quantity.
 */
async function updateCartQuantity(itemId, quantity) {
  if (!window.articonnect?.currentUser) {
    alert("Vous devez vous connecter pour modifier le panier");
    return;
  }
  if (quantity <= 0) {
    // Treat quantity 0 or less as a removal
    await removeFromCart(itemId);
    return;
  }
  try {
    const response = await fetch(`${window.API_BASE_URL}/cart/update`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: itemId,
        quantity: quantity,
      }),
    });

    if (!response.ok) {
      if (response.status === 400) {
        const errorData = await response.json();
        if (errorData.error === "Stock insuffisant") {
          alert(`Stock insuffisant. Disponible: ${errorData.available}`);
          // Fetch and render the cart again to show the actual available quantity
          window.dispatchEvent(new CustomEvent("cartUpdated"));
          return;
        }
      }
      throw new Error(`HTTP error: ${response.status}`);
    }
    // Dispatch update event on success
    window.dispatchEvent(new CustomEvent("cartUpdated"));
  } catch (error) {
    console.error("Erreur lors de la mise à jour du panier:", error);
    showErrorNotification("Erreur lors de la mise à jour du panier.");
  }
}

/**
 * Clears the entire server cart.
 */
async function clearCart() {
  if (!window.articonnect?.currentUser) {
    alert("Vous devez vous connecter pour vider le panier");
    return;
  }
  try {
    const response = await fetch(`${window.API_BASE_URL}/cart/clear`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }
    window.dispatchEvent(new CustomEvent("cartUpdated"));
  } catch (error) {
    console.error("Erreur lors du vidage du panier:", error);
    showErrorNotification("Erreur lors du vidage du panier.");
  }
}

// --- UI Rendering ---

function formatPrice(price) {
  // Ensure price is a number before formatting
  const numericPrice = Number(price);
  if (isNaN(numericPrice)) {
    console.warn("Invalid price received for formatting:", price);
    return "N/A";
  }
  return numericPrice.toFixed(2).replace(".", ",") + " CAD";
}

/**
 * Renders the cart items in the designated container.
 */
async function renderCartItems() {
  const cartItemsListContainer = document.querySelector(
    ".cart-items .cart-items-list"
  );
  const cartContent = document.querySelector(".cart-content"); // Overall container
  const cartHeader = document.querySelector(".cart-items .cart-header");
  const cartSummary = document.querySelector(".cart-summary");

  if (!cartItemsListContainer || !cartContent) {
    console.error("Cart container elements not found.");
    return;
  }

  // Basic loading state (optional, can be removed if causing issues)
  cartItemsListContainer.innerHTML =
    '<p class="cart-loading-simple">Chargement...</p>';

  const cart = await getCartFromServer();

  // Clear loading/previous items
  cartItemsListContainer.innerHTML = "";

  if (!cart || cart.length === 0) {
    showEmptyCart();
    if (cartHeader) cartHeader.style.display = "none";
    if (cartSummary) cartSummary.style.display = "none";
  } else {
    // Show header/summary if hidden
    if (cartHeader) cartHeader.style.display = "";
    if (cartSummary) cartSummary.style.display = "";

    cart.forEach((item) => {
      const itemElement = document.createElement("div");
      itemElement.className = "cart-item";
      itemElement.dataset.itemId = item.id;

      const itemTotal = item.price * item.quantity;
      const itemStock = item.stock || 10; // Default max if stock unknown

      itemElement.innerHTML = `
        <div class="item-col">
          <div class="item-info">
            <div class="item-image">
              <a href="${item.detailUrl}">
                <img src="${item.imageUrl}" alt="${item.name}" />
              </a>
            </div>
            <div class="item-details">
              <h3 class="item-title">
                <a href="${item.detailUrl}">${item.name}</a>
              </h3>
              <div class="item-meta">
                <span class="item-artisan">Par ${item.artisanName}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="price-col">${formatPrice(item.price)}</div>
        <div class="quantity-col">
          <div class="quantity-selector">
            <button class="quantity-btn minus" aria-label="Diminuer quantité">
              <i class="fas fa-minus"></i>
            </button>
            <input type="number" value="${
              item.quantity
            }" min="1" max="${itemStock}" class="quantity-input" aria-label="Quantité" />
            <button class="quantity-btn plus" aria-label="Augmenter quantité">
              <i class="fas fa-plus"></i>
            </button>
          </div>
        </div>
        <div class="total-col">${formatPrice(itemTotal)}</div>
        <div class="remove-col">
          <button class="remove-item-btn" aria-label="Supprimer article">
            <i class="fas fa-trash-alt"></i>
          </button>
        </div>
      `;
      cartItemsListContainer.appendChild(itemElement);
    });
  }
  // Always update totals after rendering
  await updateCartTotals(cart);
}

/**
 * Updates the cart summary totals.
 * @param {Array} cart - The current cart array (optional, fetched if not provided).
 */
async function updateCartTotals(cart = null) {
  const currentCart = cart || (await getCartFromServer());
  const subtotal = currentCart.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );

  const subtotalElement = document.querySelector(
    ".summary-row:first-child .summary-value"
  );
  const totalElement = document.querySelector(
    ".summary-row.total .summary-value"
  );

  if (subtotalElement) subtotalElement.textContent = formatPrice(subtotal);
  if (totalElement) totalElement.textContent = formatPrice(subtotal); // Assuming no discounts/taxes for now
}

/**
 * Displays the empty cart message.
 */
function showEmptyCart() {
  const cartItemsContainer = document.querySelector(".cart-items");
  if (cartItemsContainer) {
    cartItemsContainer.innerHTML = `
      <div class="cart-empty">
        <div class="empty-cart-icon"><i class="fas fa-shopping-cart"></i></div>
        <h2>Votre panier est vide</h2>
        <p>Vous n'avez aucun article dans votre panier.</p>
        <a href="/products" class="btn btn--primary">Voir les produits</a>
      </div>
    `;
  }
}

/**
 * Updates the cart item count in the header.
 */
async function updateHeaderCartCount() {
  try {
    // Use getCartFromServer to ensure we get the latest count
    const cart = await getCartFromServer();
    const count = cart.reduce((total, item) => total + item.quantity, 0);
    const cartCountElement = document.querySelector(".cart-count");
    if (cartCountElement) {
      cartCountElement.textContent = count;
      cartCountElement.style.display = count > 0 ? "inline-flex" : "none";
    }
  } catch (error) {
    console.error("Error updating header cart count:", error);
  }
}

// --- Event Listeners and Initialization ---

/**
 * Initializes interactions within the cart items container.
 */
function initCartInteractions() {
  const cartItemsContainer = document.querySelector(".cart-items");
  if (!cartItemsContainer) return;

  // Use event delegation
  cartItemsContainer.addEventListener("click", async (event) => {
    const target = event.target;
    const cartItem = target.closest(".cart-item");
    if (!cartItem) return;

    const itemId = parseInt(cartItem.dataset.itemId);

    // Remove button
    if (target.closest(".remove-item-btn")) {
      event.preventDefault();
      // Optional: Add visual feedback like disabling button briefly
      target.closest(".remove-item-btn").disabled = true;
      await removeFromCart(itemId);
      // No need to re-enable here, cartUpdated will trigger re-render
    }

    // Quantity buttons
    const input = cartItem.querySelector(".quantity-input");
    if (!input) return;
    const currentQty = parseInt(input.value);
    const maxQty = parseInt(input.getAttribute("max") || 99);

    if (target.closest(".quantity-btn.plus")) {
      if (currentQty < maxQty) {
        input.value = currentQty + 1; // Optimistic UI update
        await updateCartQuantity(itemId, currentQty + 1);
      }
    } else if (target.closest(".quantity-btn.minus")) {
      if (currentQty > 1) {
        input.value = currentQty - 1; // Optimistic UI update
        await updateCartQuantity(itemId, currentQty - 1);
      } else if (currentQty === 1) {
        // Optional: Confirm before removing item when quantity goes to 0
        // if (confirm("Supprimer cet article du panier?")) {
        target.closest(".remove-item-btn").disabled = true; // Disable remove btn as well
        await removeFromCart(itemId);
        // }
      }
    }
  });

  // Handle direct input change
  cartItemsContainer.addEventListener("change", async (event) => {
    if (event.target.classList.contains("quantity-input")) {
      const cartItem = event.target.closest(".cart-item");
      if (!cartItem) return;

      const itemId = parseInt(cartItem.dataset.itemId);
      let quantity = parseInt(event.target.value);
      const maxQty = parseInt(event.target.getAttribute("max") || 99);

      if (isNaN(quantity) || quantity < 1) {
        quantity = 1; // Reset to 1 if invalid or less than 1
        event.target.value = quantity;
      } else if (quantity > maxQty) {
        quantity = maxQty; // Cap at max stock
        event.target.value = quantity;
        alert(`Stock maximum pour cet article: ${maxQty}`);
      }
      await updateCartQuantity(itemId, quantity);
    }
  });
}

/**
 * Initializes the "Clear Cart" button functionality.
 */
function initClearCartButton() {
  const clearCartBtn = document.querySelector(".clear-cart");
  if (clearCartBtn) {
    // Clone and replace to remove old listeners
    const newBtn = clearCartBtn.cloneNode(true);
    clearCartBtn.parentNode.replaceChild(newBtn, clearCartBtn);

    newBtn.addEventListener("click", async (event) => {
      event.preventDefault();
      if (confirm("Êtes-vous sûr de vouloir vider votre panier?")) {
        newBtn.disabled = true;
        newBtn.textContent = "Vidage...";
        await clearCart();
        // Button state will be restored on re-render triggered by cartUpdated
      }
    });
  }
}

/**
 * Initializes the "Continue Shopping" button.
 */
function initContinueShoppingButton() {
  const continueBtn = document.querySelector(".continue-shopping");
  if (continueBtn) {
    // Clone and replace to remove old listeners
    const newBtn = continueBtn.cloneNode(true);
    continueBtn.parentNode.replaceChild(newBtn, continueBtn);
    newBtn.addEventListener("click", (event) => {
      event.preventDefault();
      window.location.href = "/products"; // Adjust path if needed
    });
  }
}

/**
 * Shows a simple error notification.
 * @param {string} message - The message to display.
 */
function showErrorNotification(message) {
  // Simple alert for now, can be replaced with a more sophisticated UI element
  console.error("Notification:", message);
  alert(message); // Replace with a better notification system if available
}

// --- Global Setup ---

// Expose necessary functions globally if needed by other scripts (like product pages)
window.articonnect = {
  ...window.articonnect, // Preserve existing global functions if any
  addToCart,
  getCart: getCartFromServer, // Expose getCartFromServer as getCart
  getCartSubtotal: async function () {
    const cart = await getCartFromServer();
    return cart.reduce((total, item) => total + item.price * item.quantity, 0);
  },
  clearCart: clearCart, // Expose the clearCart function
};

// Central event listener for cart updates
window.addEventListener("cartUpdated", async () => {
  console.log("Event 'cartUpdated' received. Updating UI.");
  // Update header count first
  await updateHeaderCartCount();
  // If on the cart page, re-render the items
  if (document.querySelector(".cart-items")) {
    await renderCartItems();
  }
});

// --- Page Initialization ---

/**
 * Attend que window.articonnect.sessionChecked soit défini par main.js.
 * @param {function} callback - La fonction à exécuter une fois la vérification terminée.
 * @param {number} [attempts=10] - Nombre maximal de tentatives.
 */
function waitForSessionCheck(callback, attempts = 10) {
  if (window.articonnect?.sessionChecked === true) {
    console.log("[cart.js] Session check confirmed by main.js. Proceeding."); // Added log
    callback();
  } else if (attempts > 0) {
    console.log("[cart.js] Waiting for session check from main.js..."); // Added log
    setTimeout(() => waitForSessionCheck(callback, attempts - 1), 200);
  } else {
    console.error(
      "[cart.js] Session state could not be determined from main.js. Cart functionality might be limited."
    );
    // Decide how to handle this - maybe proceed with limited functionality or show an error.
    // For now, let's call the callback anyway but the state might be wrong.
    callback();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  console.log(
    "[cart.js] DOMContentLoaded event fired. Waiting for session check..."
  );

  // Wait for main.js to finish session check before initializing cart logic
  waitForSessionCheck(initializeCartPage);
});

// Function to contain the actual initialization logic
function initializeCartPage() {
  console.log("[cart.js] Session check complete. Initializing cart page...");
  console.log(
    "[cart.js] Current user state at start of cart init:",
    window.articonnect?.currentUser
  );

  try {
    // Initial header count update (this function is async)
    console.log("[cart.js] Updating header cart count (async)...");
    updateHeaderCartCount().catch((err) =>
      console.error("[cart.js] Error updating header count:", err)
    );
    console.log("[cart.js] Header cart count update initiated.");

    // Check if we are on the cart page itself
    if (document.querySelector(".cart-items")) {
      console.log("[cart.js] On cart page, initializing full cart UI.");
      // These functions might also be async or trigger async operations
      renderCartItems().catch((err) =>
        console.error("[cart.js] Error rendering cart items:", err)
      );
      initCartInteractions();
      initClearCartButton();
      initContinueShoppingButton();
      console.log("[cart.js] Full cart UI initialization initiated.");
    } else {
      console.log("[cart.js] Not on cart page, only header count updated.");
    }
    console.log("[cart.js] Cart initialization logic complete (sync part).");
  } catch (error) {
    console.error(
      "[cart.js] CRITICAL SYNC ERROR during initialization:",
      error
    );
    // showErrorNotification("Une erreur critique est survenue lors de l'initialisation du panier.");
  }
}

// Removing the corrupted block from here to the end of the file.
// The correct closing brackets for initializeCartPage and the
// DOMContentLoaded listener should already be in place from
// previous successful diffs before the corruption occurred.
