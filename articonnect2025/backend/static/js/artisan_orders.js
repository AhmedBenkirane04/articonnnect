/**
 * ArtiConnect - Artisan Orders JavaScript
 * Handles functionality for the artisan's order management page
 */

// Use the global API_BASE_URL defined in main.js

document.addEventListener("DOMContentLoaded", function () {
  // Check if we are on the orders page
  if (document.querySelector(".orders-table")) {
    // Check for orders table
    fetchArtisanOrdersData(); // Fetch data first
    initOrderManagement();
  }
});

/**
 * Fetch and display data for the artisan orders page
 */
async function fetchArtisanOrdersData() {
  try {
    // Show loading state in summary cards and tabs
    const summaryCards = document.querySelectorAll(
      ".orders-summary .summary-card h3"
    );
    summaryCards.forEach((card) => {
      card.textContent = "...";
    });

    const tabBtns = document.querySelectorAll(".tab-btn");
    tabBtns.forEach((tab) => {
      const status = tab.dataset.status;
      if (status === "all") {
        tab.textContent = "Toutes (...)";
      } else if (status === "new") {
        tab.textContent = "En attente (...)";
      } else if (status === "in-progress") {
        tab.textContent = "Confirmées (...)";
      }
    });

    // Show loading indicator in table
    const tableBody = document.querySelector(".orders-table tbody");
    if (tableBody) {
      tableBody.innerHTML =
        '<tr><td colspan="7" class="text-center">Chargement des commandes...</td></tr>';
    }

    // Fetch orders data from backend
    const response = await fetch(`${window.API_BASE_URL}/artisan/orders`, {
      // Corrected: Remove extra /api
      // Use global API_BASE_URL
      credentials: "include",
    });

    if (!response.ok) {
      if (response.status === 403) {
        console.error("Accès non autorisé pour les commandes. Redirection...");
      } else {
        throw new Error(`Erreur HTTP: ${response.status}`);
      }
      return;
    }

    const orders = await response.json();
    console.log("Orders data received:", orders);

    if (!Array.isArray(orders)) {
      console.error("Format de données non valide, tableau attendu:", orders);
      throw new Error("Format de données non valide");
    }

    // Update page with order data
    updateOrderSummaryCards(orders);
    populateOrdersTable(orders);
  } catch (error) {
    console.error("Erreur lors de la récupération des commandes:", error);

    // Show error in table
    const tableBody = document.querySelector(".orders-table tbody");
    if (tableBody) {
      tableBody.innerHTML =
        '<tr><td colspan="7" class="text-center">Erreur lors du chargement des commandes.</td></tr>';
    }

    // Reset counts to zero
    resetOrderCountsToZero();
  }
}

/**
 * Reset all count displays to zero when there's an error loading data
 */
function resetOrderCountsToZero() {
  // Reset summary cards
  const summaryCards = document.querySelectorAll(
    ".orders-summary .summary-card h3"
  );
  summaryCards.forEach((card) => {
    card.textContent = "0";
  });

  // Reset tab counts
  const tabBtns = document.querySelectorAll(".tab-btn");
  tabBtns.forEach((tab) => {
    const status = tab.dataset.status;
    if (status === "all") {
      tab.textContent = "Toutes (0)";
    } else if (status === "new") {
      tab.textContent = "En attente (0)";
    } else if (status === "in-progress") {
      tab.textContent = "Confirmées (0)";
    }
  });
}

/**
 * Update the summary cards on the orders page
 * @param {Array} orders - Array of order objects from the API
 */
function updateOrderSummaryCards(orders) {
  if (!orders || !Array.isArray(orders)) {
    console.warn("Données de commandes non valides");
    resetOrderCountsToZero();
    return;
  }

  const summaryCards = {
    total: document.querySelector(
      ".orders-summary .summary-card:nth-child(1) h3"
    ),
    new: document.querySelector(
      ".orders-summary .summary-card:nth-child(2) h3"
    ),
    inProgress: document.querySelector(
      ".orders-summary .summary-card:nth-child(3) h3"
    ),
  };

  const summaryTabCounts = {
    all: document.querySelector('.tabs .tab-btn[data-status="all"]'),
    new: document.querySelector('.tabs .tab-btn[data-status="new"]'),
    inProgress: document.querySelector(
      '.tabs .tab-btn[data-status="in-progress"]'
    ),
  };

  if (
    !summaryCards.total ||
    !summaryCards.new ||
    !summaryCards.inProgress ||
    !summaryTabCounts.all ||
    !summaryTabCounts.new ||
    !summaryTabCounts.inProgress
  ) {
    console.warn("Éléments de résumé des commandes manquants dans le DOM");
    return;
  }

  let counts = {
    total: 0,
    new: 0,
    inProgress: 0,
  };

  orders.forEach((order) => {
    counts.total++;
    // Check both order_status (frontend field) and statut (backend field)
    const status = order.order_status || order.statut;

    if (status === "en_attente") {
      counts.new++;
    } else if (status === "confirmé") {
      counts.inProgress++;
    } else {
      console.warn(`Statut de commande inconnu: ${status}`);
    }
  });

  // Update summary cards text
  summaryCards.total.textContent = counts.total;
  summaryCards.new.textContent = counts.new;
  summaryCards.inProgress.textContent = counts.inProgress;

  // Update tab counts text
  summaryTabCounts.all.textContent = `Toutes (${counts.total})`;
  summaryTabCounts.new.textContent = `En attente (${counts.new})`;
  summaryTabCounts.inProgress.textContent = `Confirmées (${counts.inProgress})`;
}

/**
 * Populate the orders table with data
 * @param {Array} orders - Array of order objects from the API
 */
function populateOrdersTable(orders) {
  const tableBody = document.querySelector(".orders-table tbody");
  if (!tableBody) return;

  tableBody.innerHTML = ""; // Clear placeholder rows

  if (!orders || orders.length === 0) {
    tableBody.innerHTML =
      '<tr><td colspan="7" class="text-center">Aucune commande trouvée.</td></tr>';
    return;
  }

  orders.forEach((order) => {
    const row = document.createElement("tr");

    // Determine status for data-status attribute used by filtering
    let dataStatus = "";
    // Check both order_status (frontend field) and statut (backend field)
    const status = order.order_status || order.statut;

    switch (status) {
      case "en_attente":
        dataStatus = "new";
        break;
      case "confirmé":
        dataStatus = "in-progress";
        break;
      default:
        dataStatus = status || "unknown";
    }
    row.dataset.status = dataStatus;

    // Format date
    const orderDate = order.date_commande
      ? new Date(order.date_commande).toLocaleDateString("fr-FR")
      : "N/A";

    // Format status badge
    let statusBadgeClass = "";
    let statusText = "";
    switch (status) {
      case "en_attente":
        statusBadgeClass = "in-progress"; // Changed from 'new' to 'in-progress' (yellow)
        statusText = "En attente";
        break;
      case "confirmé":
        statusBadgeClass = "new"; // Changed from 'in-progress' to 'new' (green)
        statusText = "Confirmée";
        break;
      default:
        statusBadgeClass = "default";
        statusText = status || "Inconnu";
    }

    // Get the order ID - backend might return id or order_id
    const orderID = order.id || order.order_id;

    // Create formatted display ID
    const orderId = `#AC-${new Date(
      order.date_commande
    ).getFullYear()}-${orderID}`;

    // Client name
    const clientName = `${order.client_prenom || ""} ${
      order.client_nom || ""
    }`.trim();

    row.innerHTML = `
      <td></td>
      <td class="order-id">${orderId}</td>
      <td class="order-date">${orderDate}</td>
      <td class="order-client">
        <div class="client-info">
          <span>${clientName || "Client Inconnu"}</span>
        </div>
      </td>
      <td class="order-total">${
        order.montant_total
          ? parseFloat(order.montant_total).toFixed(2).replace(".", ",")
          : "0,00"
      } CAD</td>
      <td class="order-status">
        <span class="status-badge ${statusBadgeClass}">${statusText}</span>
      </td>
      <td class="order-actions">
        <div class="action-buttons">
          ${
            status === "en_attente"
              ? `<button class="action-btn confirm-btn" title="Traiter la commande" data-order-id="${orderID}" data-action="confirm">
              <i class="fas fa-check-circle"></i> Traiter
            </button>`
              : ""
          }
          ${
            status === "confirmé"
              ? `<button class="action-btn pending-btn" title="Remettre en attente" data-order-id="${orderID}" data-action="pending">
              <i class="fas fa-clock"></i> En attente
            </button>`
              : ""
          }
        </div>
      </td>
    `;
    tableBody.appendChild(row);
  });
}

/**
 * Initialize order management functionality
 */
function initOrderManagement() {
  const ordersTable = document.querySelector(".orders-table");
  if (!ordersTable) return;

  // Order status tabs
  const statusTabs = document.querySelectorAll(".tab-btn");
  if (statusTabs.length) {
    statusTabs.forEach((tab) => {
      tab.addEventListener("click", function () {
        // Update active tab
        statusTabs.forEach((t) => t.classList.remove("active"));
        this.classList.add("active");

        // Filter orders by status
        const status = this.dataset.status;
        filterOrdersByStatus(status);
      });
    });
  }

  // Initialize order action buttons
  initOrderActions();
}

/**
 * Filter orders by status
 * @param {string} status - Status to filter by ('all' for all orders)
 */
function filterOrdersByStatus(status) {
  const orderRows = document.querySelectorAll(".orders-table tbody tr");
  let visibleRowCount = 0;

  orderRows.forEach((row) => {
    // Check if the row is a data row (has data-status)
    if (row.dataset.status) {
      if (status === "all" || row.dataset.status === status) {
        row.style.display = ""; // Show row
        visibleRowCount++;
      } else {
        row.style.display = "none"; // Hide row
      }
    } else {
      // Handle placeholder/loading rows if necessary (e.g., hide them)
      row.style.display = "none";
    }
  });

  // Show message if no orders match the filter
  if (visibleRowCount === 0 && orderRows.length > 0) {
    const tableBody = document.querySelector(".orders-table tbody");
    if (tableBody) {
      const loadingRow = document.querySelector(
        ".orders-table tbody tr[colspan]"
      );
      if (!loadingRow) {
        tableBody.innerHTML += `<tr><td colspan="7" class="text-center">Aucune commande ${
          status === "new"
            ? "en attente"
            : status === "in-progress"
            ? "confirmée"
            : ""
        } trouvée.</td></tr>`;
      }
    }
  }
}

/**
 * Initialize order action buttons
 */
function initOrderActions() {
  // Use event delegation on the table body for dynamically added rows
  const tableBody = document.querySelector(".orders-table tbody");
  if (!tableBody) return;

  tableBody.addEventListener("click", function (event) {
    // Confirm Button (check-circle icon)
    const confirmBtn = event.target.closest(".confirm-btn");
    if (confirmBtn) {
      event.preventDefault();
      const btn = confirmBtn;
      const row = btn.closest("tr");
      const orderIdElement = row?.querySelector(".order-id a");
      const actualOrderId =
        btn.dataset.orderId || orderIdElement?.href.split("=").pop();

      if (actualOrderId) {
        // Show processing state
        const originalHTML = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        btn.disabled = true;

        updateOrderStatus(actualOrderId, "confirmé").then((success) => {
          if (!success) {
            // If failed, restore original button
            btn.innerHTML = originalHTML;
            btn.disabled = false;
          }
          // No need to reload page, fetchArtisanOrdersData() will update the UI
        });
      }
      return;
    }

    // Pending Button (clock icon)
    const pendingBtn = event.target.closest(".pending-btn");
    if (pendingBtn) {
      event.preventDefault();
      const btn = pendingBtn;
      const row = btn.closest("tr");
      const orderIdElement = row?.querySelector(".order-id a");
      const actualOrderId =
        btn.dataset.orderId || orderIdElement?.href.split("=").pop();

      if (actualOrderId) {
        // Show processing state
        const originalHTML = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        btn.disabled = true;

        updateOrderStatus(actualOrderId, "en_attente").then((success) => {
          if (!success) {
            // If failed, restore original button
            btn.innerHTML = originalHTML;
            btn.disabled = false;
          }
          // No need to reload page, fetchArtisanOrdersData() will update the UI
        });
      }
      return;
    }
  });
}

/**
 * Function to update order status
 * @param {string} orderId - Order ID
 * @param {string} newStatus - New status to set
 * @returns {Promise<boolean>} - Whether the operation was successful
 */
async function updateOrderStatus(orderId, newStatus) {
  try {
    console.log(
      `Mise à jour du statut de la commande ${orderId} vers ${newStatus}`
    );

    // Add a simple loading overlay
    const overlay = document.createElement("div");
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0,0,0,0.3);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9999;
    `;

    const spinner = document.createElement("div");
    spinner.innerHTML = `
      <div style="background: white; padding: 20px; border-radius: 5px; text-align: center;">
        <i class="fas fa-spinner fa-spin fa-2x"></i>
        <p style="margin-top: 10px; font-weight: bold;">
          ${
            newStatus === "confirmé" ? "Traitement" : "Mise en attente"
          } de la commande #${orderId}...
        </p>
      </div>
    `;
    overlay.appendChild(spinner);
    document.body.appendChild(overlay);

    // Make API call to update status
    const response = await fetch(
      `${window.API_BASE_URL}/artisan/orders/${orderId}/status`, // Corrected: Remove extra /api
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: newStatus }),
      }
    );

    // Remove loading overlay
    document.body.removeChild(overlay);

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `Erreur HTTP: ${response.status}`);
    }

    const result = await response.json();
    console.log("Résultat de la mise à jour:", result);

    // Show success notification
    const statusText = newStatus === "confirmé" ? "traitée" : "mise en attente";
    const notification = document.createElement("div");
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background-color: #4CAF50;
      color: white;
      padding: 15px 20px;
      border-radius: 4px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.2);
      z-index: 10000;
      display: flex;
      align-items: center;
      max-width: 300px;
    `;
    notification.innerHTML = `
      <i class="fas fa-check-circle" style="margin-right: 10px; font-size: 20px;"></i>
      <div>Commande #${orderId} ${statusText} avec succès</div>
    `;
    document.body.appendChild(notification);

    // Remove notification after 3 seconds
    setTimeout(() => {
      notification.style.opacity = "0";
      notification.style.transition = "opacity 0.5s";
      setTimeout(() => document.body.removeChild(notification), 500);
    }, 3000);

    // Refresh order list to show updated data
    await fetchArtisanOrdersData();
    return true;
  } catch (error) {
    console.error(
      `Erreur lors de la mise à jour du statut de la commande ${orderId}:`,
      error
    );

    // Show error notification instead of alert
    const notification = document.createElement("div");
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background-color: #f44336;
      color: white;
      padding: 15px 20px;
      border-radius: 4px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.2);
      z-index: 10000;
      display: flex;
      align-items: center;
      max-width: 300px;
    `;
    notification.innerHTML = `
      <i class="fas fa-exclamation-circle" style="margin-right: 10px; font-size: 20px;"></i>
      <div>Erreur: ${error.message}</div>
    `;
    document.body.appendChild(notification);

    // Remove notification after 5 seconds
    setTimeout(() => {
      notification.style.opacity = "0";
      notification.style.transition = "opacity 0.5s";
      setTimeout(() => document.body.removeChild(notification), 500);
    }, 5000);

    return false;
  }
}
