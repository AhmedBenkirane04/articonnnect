/**
 * ArtiConnect - Client Orders Page JavaScript
 * Handles functionality for the client's order history page
 */

// Use the global API_BASE_URL defined in main.js
// const API_BASE_URL = "http://localhost:5000/api"; // Removed hardcoded URL

console.log("[orders.js] DOMContentLoaded - Script loaded."); // Added log

document.addEventListener("DOMContentLoaded", function () {
  // Vérifier le statut de connexion et charger les données utilisateur via API
  console.log("[orders.js] Calling checkLoginAndLoadOrders..."); // Added log
  checkLoginAndLoadOrders();

  // Initialiser le filtrage par onglets de statut
  initOrderFilters();
});

/**
 * Check login status, retrieve orders from localStorage, filter for current user, and render them.
 */
/**
 * Checks login status via API and then loads orders for the logged-in client.
 */
async function checkLoginAndLoadOrders() {
  console.log("[orders.js] checkLoginAndLoadOrders started."); // Added log
  const ordersListContainer = document.querySelector(".orders-list");
  if (!ordersListContainer) {
    console.error("[orders.js] Orders list container not found.");
    return;
  }

  // Show loading state - Assuming main.js handled auth redirect if needed.
  ordersListContainer.innerHTML = `
    <div class="order-loading">
        <i class="fas fa-spinner fa-spin"></i>
        <p>Chargement de vos commandes...</p>
    </div>`;

  try {
    // Directly attempt to load orders. main.js should have handled unauthorized redirects.
    // The backend /api/orders route is protected by @role_required,
    // so this fetch will fail if the user isn't authenticated & authorized.
    console.log("[orders.js] Attempting to fetch /api/orders..."); // Added log
    // Use window.API_BASE_URL set by main.js
    const ordersResponse = await fetch(`${window.API_BASE_URL}/orders`, {
      method: "GET",
      credentials: "include", // Send session cookie
    });

    if (!ordersResponse.ok) {
      // Handle fetch errors (like 401/403 if main.js somehow failed to redirect)
      // The catch block below will handle this.
      throw new Error(`HTTP error fetching orders: ${ordersResponse.status}`);
    }

    const ordersData = await ordersResponse.json();

    // Assuming the API returns { orders: [...] }
    if (!ordersData || !Array.isArray(ordersData.orders)) {
      throw new Error("Invalid orders data format from API");
    }

    // Render the fetched orders
    renderOrders(ordersData.orders);
  } catch (error) {
    console.error("Error loading user orders:", error);
    // Display a user-friendly error message
    ordersListContainer.innerHTML = `
            <div class="no-orders error">
                <i class="fas fa-exclamation-triangle"></i>
                <p>Impossible de charger l'historique des commandes.</p>
                <p class="error-details">${error.message}</p>
                <button onclick="location.reload()" class="btn btn--outline">Réessayer</button>
            </div>`;
    // Update tab counts to zero in case of error
    updateTabCounts({});
    // NOTE: No redirect here. If the error was due to auth, main.js should have already redirected.
    // If it's another server error, we show the message above.
  }
}

/**
 * Renders the list of orders into the page.
 * @param {Array} orders - Array of order objects to render.
 */
function renderOrders(orders) {
  const ordersListContainer = document.querySelector(".orders-list");
  if (!ordersListContainer) {
    console.error("Orders list container not found.");
    return;
  }

  ordersListContainer.innerHTML = ""; // Effacer les commandes existantes/espaces réservés

  if (orders.length === 0) {
    ordersListContainer.innerHTML = `
            <div class="no-orders">
                <i class="fas fa-box-open"></i>
                <p>Vous n'avez pas encore passé de commande.</p>
                <a href="/products" class="btn btn--primary">Commencer mes achats</a>
            </div>`;
    // Mettre à jour les compteurs d'onglets (optionnel)
    updateTabCounts({});
    return;
  }

  // Trier les commandes par date, les plus récentes d'abord
  // Sort orders by date, most recent first (assuming API provides 'date_commande' or similar)
  orders.sort(
    (a, b) =>
      new Date(b.date_commande || b.date) - new Date(a.date_commande || a.date)
  );

  const statusCounts = {}; // Pour compter les commandes par statut pour les onglets

  orders.forEach((order) => {
    const orderCard = document.createElement("div");
    orderCard.className = "order-card";
    // Ajouter le statut comme attribut de données pour le filtrage
    // Use 'statut' field from API, fallback to 'status'
    const statusApi = order.statut || order.status || "inconnu";
    // Map DB status 'en_attente' to 'pending', 'confirmé' to 'confirmed' for consistency
    let statusClass = statusApi.toLowerCase().replace(/\s+/g, "-");
    if (statusClass === "en_attente") statusClass = "pending";
    if (statusClass === "confirmé") statusClass = "confirmed";
    orderCard.dataset.status = statusClass; // Should be 'pending' or 'confirmed'

    // Incrémenter le compteur de statut using the mapped class
    statusCounts[statusClass] = (statusCounts[statusClass] || 0) + 1;

    // Déterminer le texte et la classe du statut based on mapped class
    let statusText = "Inconnu";
    if (statusClass === "pending") statusText = "En attente";
    else if (statusClass === "confirmed") statusText = "Confirmée";

    // Obtenir la première image du produit comme miniature
    // Adapt to potential API item structure (e.g., item.titre, item.image_url, item.quantite)
    const firstItem =
      order.items && order.items.length > 0 ? order.items[0] : null;
    const firstItemImage =
      firstItem?.image_url ||
      firstItem?.imageUrl ||
      "/static/images/auth-image.jpg"; // Use root-relative path to an existing image as fallback
    const firstItemName = firstItem?.titre || firstItem?.name || "Article";
    const totalItems = order.items
      ? order.items.reduce(
          (sum, item) => sum + (item.quantite || item.quantity || 0),
          0
        )
      : 0;

    orderCard.innerHTML = `
            <div class="order-header">
                <div class="order-info">
                    <h3 class="order-number">Commande #${order.id}</h3>
                    <span class="order-date">${formatDate(
                      new Date(order.date_commande || order.date)
                    )}</span>
                </div>
                <div class="order-status ${statusClass}">
                    <span class="status-dot"></span>
                    <span class="status-text">${statusText}</span>
                </div>
            </div>
            <div class="order-details">
                <div class="order-products">
                </div>
                <div class="order-total">
                    <span class="total-label">Total</span>
                    <span class="total-value">${formatPrice(
                      order.montant_total || order.total
                    )}</span>
                </div>
            </div>
            <div class="order-footer">
                 <div class="order-delivery">
                     <!-- Espace réservé pour les informations de livraison -->
                 </div>
                <div class="order-actions">
                    <a href="/order/${
                      // Use url_for style path if possible, or ensure correct relative path
                      order.id
                    }" class="btn btn--outline btn--small">Détails</a>
                    <!-- Ajouter d'autres actions pertinentes comme 'Recommander', 'Suivre', 'Contacter' -->
                </div>
            </div>
        `;
    ordersListContainer.appendChild(orderCard);
  });

  // Mettre à jour les compteurs d'onglets
  updateTabCounts(statusCounts, orders.length);

  // Apply initial filter based on the active tab (usually 'all' by default)
  const initialActiveTab = document.querySelector(
    ".orders-tabs .tab-btn.active"
  );
  if (initialActiveTab) {
    filterOrders(initialActiveTab.dataset.filter);
  } else {
    filterOrders("all"); // Default to 'all' if no tab is active initially
  }
}

/**
 * Updates the counts displayed in the order filter tabs.
 * @param {Object} statusCounts - An object with counts per status class (e.g., {'pending': 5, 'confirmed': 3}).
 * @param {number} totalOrders - Total number of orders displayed.
 */
function updateTabCounts(statusCounts, totalOrders = 0) {
  // Calculate counts based on the actual status values from the API/DB
  // The API uses 'pending' (for 'en_attente') and 'confirmed' (for 'confirmé')
  const pendingCount = statusCounts["pending"] || 0;
  const confirmedCount = statusCounts["confirmed"] || 0;

  // Update tab text content using the new data-filter values
  const allTab = document.querySelector('.tab-btn[data-filter="all"]');
  const pendingTab = document.querySelector('.tab-btn[data-filter="pending"]');
  const confirmedTab = document.querySelector(
    '.tab-btn[data-filter="confirmed"]'
  );

  if (allTab) allTab.textContent = `Toutes les commandes (${totalOrders})`;
  if (pendingTab) pendingTab.textContent = `En attente (${pendingCount})`;
  if (confirmedTab) confirmedTab.textContent = `Confirmées (${confirmedCount})`;
}

/**
 * Initialize order filtering by status tabs.
 */
function initOrderFilters() {
  const tabs = document.querySelectorAll(".orders-tabs .tab-btn");

  // Event listener for status tabs
  tabs.forEach((tab) => {
    tab.addEventListener("click", function () {
      tabs.forEach((t) => t.classList.remove("active"));
      this.classList.add("active");
      const filter = this.dataset.filter;
      filterOrders(filter); // Pass only the status filter
    });
  });

  // Removed search and dropdown filter logic
}

/**
 * Filter displayed orders based only on the selected status tab.
 * @param {string} statusFilter - The status to filter by ('all', 'pending', 'confirmed').
 */
function filterOrders(statusFilter) {
  const orderCards = document.querySelectorAll(".orders-list .order-card");

  // Initialize counter for visible orders
  let visibleOrdersCount = 0;

  orderCards.forEach((card) => {
    // Get the order status from the data attribute
    let cardStatus = card.dataset.status; // This should be 'pending' or 'confirmed' based on renderOrders
    let statusMatch = false;

    // Determine if the order matches the selected status filter
    if (statusFilter === "all") {
      statusMatch = true;
    } else {
      // Direct match between filter and card status
      statusMatch = cardStatus === statusFilter;
    }

    // Show or hide the card based on status match
    if (statusMatch) {
      card.style.display = "";
      visibleOrdersCount++;
    } else {
      card.style.display = "none";
    }
  });

  // Display a message if no orders match the criteria
  const ordersListContainer = document.querySelector(".orders-list");
  const existingNoOrdersMessage =
    ordersListContainer?.querySelector(".no-orders");
  const loadingMessage = ordersListContainer?.querySelector(".order-loading");

  // Remove existing messages
  if (existingNoOrdersMessage) existingNoOrdersMessage.remove();
  if (loadingMessage) loadingMessage.remove();

  // Display a message if no orders match the current filter
  if (visibleOrdersCount === 0 && ordersListContainer) {
    // Create an appropriate message based on the filter
    let messageText = "Aucune commande ne correspond à ce filtre.";
    if (statusFilter === "all") {
      // This case should ideally only happen if there are truly zero orders overall
      messageText = "Vous n'avez pas encore passé de commande.";
    } else if (statusFilter === "pending") {
      messageText = "Vous n'avez aucune commande en attente.";
    } else if (statusFilter === "confirmed") {
      messageText = "Vous n'avez aucune commande confirmée.";
    }

    // Add the message to the container
    const noOrdersElement = document.createElement("div");
    noOrdersElement.className = "no-orders";
    noOrdersElement.innerHTML = `
      <i class="fas fa-search"></i>
      <p>${messageText}</p>
      ${
        statusFilter === "all"
          ? '<a href="/products" class="btn btn--primary">Découvrir nos produits</a>'
          : '<button onclick="document.querySelector(\'.tab-btn[data-filter=all]\').click()" class="btn btn--outline">Voir toutes les commandes</button>' // Button to switch back to 'all'
      }
    `;

    ordersListContainer.appendChild(noOrdersElement);
  }
}

// Fonction utilitaire (envisager de déplacer vers main.js)
function formatDate(date) {
  if (!date || !(date instanceof Date)) return "-";
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// Fonction utilitaire (devrait utiliser celle de cart.js ou main.js)
function formatPrice(price) {
  if (typeof price !== "number") {
    price = parseFloat(price) || 0;
  }
  return price.toFixed(2).replace(".", ",") + " CAD";
}

// Removed createSampleOrders function as data now comes from API
