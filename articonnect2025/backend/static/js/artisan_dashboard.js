/**
 * ArtiConnect - Artisan Dashboard JavaScript
 * Handles functionality specifically for the artisan dashboard page
 */

document.addEventListener("DOMContentLoaded", function () {
  // Check if we are on the dashboard page
  if (document.querySelector(".stats-cards")) {
    // Check for a dashboard specific element
    fetchArtisanDashboardData();
    initSalesChart(); // Initialize sales chart (placeholder)
  }
});

/**
 * Fetch and display data for the artisan dashboard
 */
async function fetchArtisanDashboardData() {
  try {
    const response = await fetch(
      `${window.API_BASE_URL}/artisan/dashboard_data`, // Use relative path via global variable
      { credentials: "include" } // Send cookies with the request
    );
    if (!response.ok) {
      if (response.status === 403) {
        console.error("Accès non autorisé. Redirection vers la connexion...");
      } else {
        throw new Error(`Erreur HTTP: ${response.status}`);
      }
      return; // Stop execution if not authorized or other error
    }
    const data = await response.json();
    console.log("Dashboard data received:", data); // For debugging

    updateStatsCards(data.stats);
    updateRecentOrdersTable(data.recent_orders);
    // updateSalesChart(data.chart_data); // Placeholder for chart data update
  } catch (error) {
    console.error(
      "Erreur lors de la récupération des données du tableau de bord:",
      error
    );
  }
}

/**
 * Update the statistics cards on the dashboard
 * @param {object} stats - Statistics object from the API
 */
function updateStatsCards(stats) {
  if (!stats) return;

  const revenueCard = document.querySelector(
    ".stats-cards .stat-card:nth-child(1) .stat-card-value"
  );
  const ordersCard = document.querySelector(
    ".stats-cards .stat-card:nth-child(2) .stat-card-value"
  );
  const productsSoldCard = document.querySelector(
    ".stats-cards .stat-card:nth-child(3) .stat-card-value"
  );
  const productsOnlineCard = document.querySelector(
    ".stats-cards .stat-card:nth-child(4) .stat-card-value"
  );

  if (revenueCard) {
    revenueCard.textContent = `${(stats.total_sales || 0)
      .toFixed(2)
      .replace(".", ",")} CAD`; // Use total_sales from backend
  }
  if (ordersCard) {
    ordersCard.textContent = stats.total_orders ?? "0"; // Use total_orders count from backend
  }
  if (productsSoldCard) {
    // Use the total_items_sold value directly from the dashboard_data endpoint
    productsSoldCard.textContent = stats.total_items_sold ?? "0";
  }
  if (productsOnlineCard) {
    productsOnlineCard.textContent = stats.total_products ?? "0"; // Use total_products from backend
  }
}

/**
 * Update the recent orders table on the dashboard
 * @param {Array} orders - Array of recent order objects from the API
 */
function updateRecentOrdersTable(orders) {
  const tableBody = document.querySelector(
    ".recent-orders .dashboard-table tbody"
  );
  if (!tableBody) return;

  tableBody.innerHTML = ""; // Clear existing placeholder rows

  if (!orders || orders.length === 0) {
    tableBody.innerHTML =
      '<tr><td colspan="5">Aucune commande récente trouvée.</td></tr>';
    return;
  }

  orders.forEach((order) => {
    const row = document.createElement("tr");

    // Format date
    const orderDate = order.date_commande
      ? new Date(order.date_commande).toLocaleDateString("fr-FR")
      : "N/A";

    // Format status
    let statusBadgeClass = "";
    let statusText = "";
    switch (
      order.statut // Use 'statut' from backend
    ) {
      case "en_attente":
        statusBadgeClass = "new";
        statusText = "En attente";
        break;
      case "confirmé":
        statusBadgeClass = "in-progress";
        statusText = "Confirmée";
        break;
      default:
        statusBadgeClass = "default";
        statusText = order.statut;
    }

    // Client name
    const clientName = `${order.client_prenom || ""} ${
      order.client_nom || ""
    }`.trim();

    row.innerHTML = `
      <td>
        <div class="client-info">
          <span>${clientName || "Client Inconnu"}</span>
        </div>
      </td>
      <td>${order.product_titles || "N/A"}</td>
      <td>${orderDate}</td>
      <td><span class="status-badge ${statusBadgeClass}">${statusText}</span></td>
      <td>${(order.montant_total || 0).toFixed(2).replace(".", ",")} CAD</td>
    `;
    tableBody.appendChild(row);
  });
}

/**
 * Initialize sales chart on dashboard
 */
function initSalesChart() {
  const chartContainer = document.querySelector(".chart-container");

  if (!chartContainer) return;

  // For a real implementation, you would use a library like Chart.js
  // For demo, we're using placeholder bars
  const chartBars = document.querySelectorAll(".chart-bar");

  if (chartBars.length) {
    // Animate chart bars
    chartBars.forEach((bar, index) => {
      setTimeout(() => {
        const height = bar.style.height;
        bar.style.height = "0%";

        setTimeout(() => {
          bar.style.height = height;
        }, 100);
      }, index * 100);
    });
  }
}
