/**
 * ArtiConnect - Artisan Inventory JavaScript
 * Handles functionality for the artisan's inventory management page
 */

document.addEventListener("DOMContentLoaded", function () {
  // Check if we are on the inventory page
  if (document.querySelector(".inventory-table")) {
    // Check for inventory table
    fetchArtisanInventoryData(); // Fetch inventory data
    initInventoryManagement(); // Initialize inventory management listeners
  }
});

/**
 * Initialize inventory management listeners (select all, etc)
 */
function initInventoryManagement() {
  // "Select all" checkbox functionality removed as checkboxes are no longer used.
}

/**
 * Fetch inventory data for the artisan
 */
async function fetchArtisanInventoryData() {
  try {
    const response = await fetch(
      `${window.API_BASE_URL}/artisan/inventory`, // Use relative path
      {
        credentials: "include",
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const data = await response.json();
    console.log("Inventory data received:", data);

    // Update summary cards
    updateInventorySummary(data.summary);

    // Populate inventory table
    populateInventoryTable(data.inventory);

    // Populate categories for filtering
    if (data.categories) {
      populateCategoryFilter(data.categories);
    }
  } catch (error) {
    console.error("Error fetching inventory data:", error);
    const tableBody = document.querySelector(".inventory-table tbody");
    if (tableBody) {
      tableBody.innerHTML =
        '<tr><td colspan="5" class="text-center">Erreur lors du chargement des données d\'inventaire.</td></tr>';
    }
  }
}

/**
 * Update inventory summary cards
 * @param {Object} summary - Summary data from API
 */
function updateInventorySummary(summary) {
  const summaryCards = document.querySelectorAll(
    ".inventory-summary .summary-card h3"
  );

  if (summaryCards.length >= 3) {
    // Total products
    summaryCards[0].textContent = summary?.total_products || "0";

    // In stock
    summaryCards[1].textContent = summary?.in_stock || "0";

    // Out of stock
    summaryCards[2].textContent = summary?.out_of_stock || "0";
  }
}

/**
 * Populate inventory table with data
 * @param {Array} products - Products with inventory data
 */
function populateInventoryTable(products) {
  const tableBody = document.querySelector(".inventory-table tbody");
  if (!tableBody) return;

  tableBody.innerHTML = ""; // Clear existing rows

  if (!products || products.length === 0) {
    tableBody.innerHTML =
      '<tr><td colspan="5" class="text-center">Aucun produit dans l\'inventaire.</td></tr>';
    return;
  }

  products.forEach((product) => {
    const row = document.createElement("tr");
    row.dataset.productId = product.id;

    // Determine stock status class
    let stockStatusClass = "normal";
    if (product.stock <= 5 && product.stock > 0) {
      stockStatusClass = "low";
    } else if (product.stock === 0) {
      stockStatusClass = "out";
    }

    row.innerHTML = `
      <!-- Checkbox cell removed -->
      <td class="product-name">
        <div class="product-info">
          <img src="${
            product.photo_principale_url || "../../images/placeholder.jpg"
          }" alt="${product.titre}" class="product-thumbnail">
          <div>
            <h4>${product.titre /* Use correct key */}</h4>
            <p class="product-category">${
              product.categorie_nom || "Non catégorisé" /* Use correct key */
            }</p>
          </div>
        </div>
      </td>
      <td class="product-category">${
        product.categorie_nom || "Non catégorisé"
      }</td>
      <td class="product-price">${parseFloat(product.prix)
        .toFixed(2)
        .replace(".", ",")} CAD</td>
      <td class="product-stock">
        <input type="number" class="stock-input" value="${
          product.stock
        }" min="0">
        <span class="stock-status ${stockStatusClass}">${
      product.stock === 0 ? "Épuisé" : "En stock" // Simplified status text
    }</span>
      </td>
      <td class="product-status">
        <span class="status-badge ${
          product.stock > 0 ? "in-stock" : "out-of-stock"
        }">${product.stock > 0 ? "En stock" : "Épuisé"}</span>
      </td>
    `;

    tableBody.appendChild(row);
  });

  // Initialize inventory management after populating the table
  initInventoryEvents();
}

/**
 * Initialize inventory management event listeners
 */
function initInventoryEvents() {
  // Add event listeners to stock input fields
  const stockInputs = document.querySelectorAll(".stock-input");
  stockInputs.forEach((input) => {
    // Store original stock value on the element
    input.dataset.originalStock = input.value;
    input.addEventListener("change", function () {
      const row = this.closest("tr");
      const productId = row.dataset.productId;
      const newStock = this.value;
      const originalStock = this.dataset.originalStock; // Get original stock

      // Only update if the stock value actually changed
      if (newStock !== originalStock) {
        // Update stock via API immediately on change
        updateProductStock(productId, newStock, this); // Pass input element for feedback
      }
    });
  });

  // Filter by category
  const categoryFilter = document.getElementById("category-filter");
  if (categoryFilter) {
    categoryFilter.addEventListener("change", filterInventory);
  }

  // Filter by status
  const statusFilter = document.getElementById("status-filter");
  if (statusFilter) {
    statusFilter.addEventListener("change", filterInventory);
  }
}

/**
 * Filter inventory by category and status
 */
function filterInventory() {
  const categoryFilter = document.getElementById("category-filter");
  const statusFilter = document.getElementById("status-filter");

  const categoryValue = categoryFilter ? categoryFilter.value : "";
  const statusValue = statusFilter ? statusFilter.value : "";

  const rows = document.querySelectorAll(".inventory-table tbody tr");

  rows.forEach((row) => {
    // Skip message rows
    if (!row.dataset.productId) return;

    const categoryCell = row.querySelector(".product-category");
    const stockInput = row.querySelector(".stock-input");

    let showByCategory = true;
    let showByStatus = true;

    // Filter by category
    if (categoryValue && categoryCell) {
      showByCategory =
        categoryValue === "" ||
        categoryCell.textContent.trim() === categoryValue;
    }

    // Filter by status
    if (statusValue && stockInput) {
      const stock = parseInt(stockInput.value);
      if (statusValue === "in-stock") {
        showByStatus = stock > 0;
      } else if (statusValue === "out-of-stock") {
        showByStatus = stock === 0;
      }
    }

    // Show/hide row based on filters
    row.style.display = showByCategory && showByStatus ? "" : "none";
  });
}

/**
 * Update product stock via API
 * @param {string} productId - Product ID
 * @param {number} newStock - New stock value
 */
async function updateProductStock(productId, newStock, inputElement) {
  try {
    const response = await fetch(
      // Endpoint remains the same for updating stock
      `${window.API_BASE_URL}/artisan/products/${productId}/stock`, // Use relative path
      {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ stock: newStock }),
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const result = await response.json();
    console.log("Stock update result:", result);

    // Update UI to reflect success
    inputElement.dataset.originalStock = newStock; // Update original stock tracker

    // Update status display after stock change
    const row = inputElement.closest("tr");
    const statusCell = row.querySelector(".product-status .status-badge");
    const statusIndicator = row.querySelector(".stock-status");

    let stockStatusClass = "normal";
    if (parseInt(newStock) === 0) {
      stockStatusClass = "out";
    } else if (parseInt(newStock) <= 5) {
      stockStatusClass = "low";
    }

    if (parseInt(newStock) > 0) {
      statusCell.className = "status-badge in-stock";
      statusCell.textContent = "En stock";
      statusIndicator.className = `stock-status ${stockStatusClass}`;
      statusIndicator.textContent = "En stock"; // Simplified text
    } else {
      statusCell.className = "status-badge out-of-stock";
      statusCell.textContent = "Épuisé";
      statusIndicator.className = `stock-status ${stockStatusClass}`;
      statusIndicator.textContent = "Épuisé";
    }

    // Optional: Add visual feedback for successful update (e.g., flash background)
    inputElement.classList.add("update-success");
    setTimeout(() => inputElement.classList.remove("update-success"), 1500);

    // Re-fetch all data to update summary cards after stock change
    fetchArtisanInventoryData();

    return true;
  } catch (error) {
    console.error("Error updating stock:", error);
    // Revert input value on error
    inputElement.value = inputElement.dataset.originalStock;
    alert("Erreur lors de la mise à jour du stock");
    return false;
  }
}

/**
 * Populate category filter with options from data
 * @param {Array} categories - Categories data
 */
function populateCategoryFilter(categories) {
  const categoryFilter = document.getElementById("category-filter");
  if (!categoryFilter || !categories) return;

  // Keep default "All categories" option
  let existingOptions = '<option value="">Toutes les catégories</option>';

  // Add category options
  categories.forEach((category) => {
    existingOptions += `<option value="${category.nom}">${category.nom}</option>`;
  });

  categoryFilter.innerHTML = existingOptions;
}
