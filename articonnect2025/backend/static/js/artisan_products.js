/**
 * ArtiConnect - Artisan Products JavaScript
 * Handles functionality for the artisan's products management page
 */

document.addEventListener("DOMContentLoaded", function () {
  // Check if we are on the products page
  if (document.querySelector(".products-grid")) {
    // Check for products grid
    fetchArtisanProductsData(); // Fetch product data
    initProductManagement(); // Initialize view toggle and actions
  }
});

/**
 * Fetch and display data for the artisan products page
 */
async function fetchArtisanProductsData() {
  try {
    const response = await fetch(`${window.API_BASE_URL}/artisan/products`, {
      // Use relative path
      credentials: "include",
    });
    if (!response.ok) {
      if (response.status === 403) {
        console.error("Accès non autorisé pour les produits. Redirection...");
      } else {
        throw new Error(`Erreur HTTP: ${response.status}`);
      }
      return;
    }
    const data = await response.json();
    console.log("Products data received:", data);

    // Use categories provided directly by the backend for the filter
    const categories = data.categories || []; // Use data.categories array of objects
    populateCategoryFilter(categories); // Pass the array of objects

    // Update summary cards
    updateProductSummaryCards(data.summary);

    // Populate products grid
    populateProductsGrid(data.products);
  } catch (error) {
    console.error("Erreur lors de la récupération des produits:", error);
    const productsGrid = document.querySelector(".products-grid");
    if (productsGrid)
      productsGrid.innerHTML =
        '<div class="empty-state">Erreur lors du chargement des produits.</div>';
  }
}

/**
 * Populate category filter dropdown with available categories
 */
function populateCategoryFilter(categories) {
  const categoryFilter = document.getElementById("category-filter");
  if (!categoryFilter) return;

  // Add "All Categories" option
  let options = '<option value="all">Toutes les catégories</option>';

  // Add each category object as an option
  categories.forEach((category) => {
    // category is now an object {id: ..., nom: ...}
    // Use category.nom for both the value and the displayed text
    options += `<option value="${category.nom}">${category.nom}</option>`;
  });

  categoryFilter.innerHTML = options;
}

/**
 * Update product summary cards with data
 * @param {object} summary - Summary object from the API
 */
function updateProductSummaryCards(summary) {
  const summaryCards = {
    total: document.querySelector(
      ".product-summary .summary-card:nth-child(1) h3"
    ),
    active: document.querySelector(
      ".product-summary .summary-card:nth-child(2) h3"
    ),
    inventory: document.querySelector(
      ".product-summary .summary-card:nth-child(3) h3"
    ),
    lowStock: document.querySelector(
      ".product-summary .summary-card:nth-child(4) h3"
    ),
  };

  if (!summaryCards.total) return; // Check at least one card exists

  // Update cards with data from API or defaults
  if (summaryCards.total)
    summaryCards.total.textContent = summary?.total_products || "0";
  if (summaryCards.active)
    summaryCards.active.textContent = summary?.active_products || "0";
  if (summaryCards.inventory)
    summaryCards.inventory.textContent = summary?.total_inventory || "0";
  if (summaryCards.lowStock)
    summaryCards.lowStock.textContent = summary?.low_stock_products || "0";
}

/**
 * Populate products grid with data
 * @param {Array} products - Products data from the API
 */
function populateProductsGrid(products) {
  const productsGrid = document.querySelector(".products-grid");
  if (!productsGrid) return;

  productsGrid.innerHTML = ""; // Clear existing content

  if (!products || products.length === 0) {
    productsGrid.innerHTML =
      '<div class="empty-state">Aucun produit trouvé.</div>';
    return;
  }

  // Create product cards
  products.forEach((product) => {
    const productCard = document.createElement("div");
    productCard.className = "product-card";
    productCard.dataset.productId = product.id;

    // Format price (using correct key 'prix')
    const formattedPrice = parseFloat(product.prix)
      .toFixed(2)
      .replace(".", ",");

    productCard.innerHTML = `
      <div class="product-image">
        <img src="${
          product.photo_principale_url || "/images/placeholder.jpg"
        }" alt="${product.titre}">
        <div class="product-actions">
          <a href="edit_product.html?id=${
            product.id
          }" class="edit"><i class="fas fa-edit"></i></a>
          <button class="delete" data-product-id="${
            product.id
          }"><i class="fas fa-trash"></i></button>
        </div>
      </div>
      <div class="product-info">
        <h3>${product.titre}</h3>
        <p class="product-category">${
          product.categorie_nom || "Non catégorisé"
        }</p>
        <div class="product-meta">
          <span class="price">${formattedPrice} CAD</span>
          <span class="stock">Stock: ${product.stock || 0}</span>
        </div>
      </div>
    `;

    productsGrid.appendChild(productCard);
  });

  // Add event listeners to delete buttons
  const deleteButtons = productsGrid.querySelectorAll(".delete");
  deleteButtons.forEach((button) => {
    button.addEventListener("click", async function (e) {
      e.preventDefault();
      const productId = this.dataset.productId;
      if (confirm("Êtes-vous sûr de vouloir supprimer ce produit?")) {
        try {
          const response = await fetch(
            `${window.API_BASE_URL}/artisan/products/${productId}`, // Use relative path
            {
              method: "DELETE",
              credentials: "include",
            }
          );

          if (response.ok) {
            // Remove the product card
            this.closest(".product-card").remove();
            // Re-fetch data to update counters
            fetchArtisanProductsData();
          } else {
            alert("Erreur lors de la suppression du produit.");
          }
        } catch (error) {
          console.error("Erreur de suppression:", error);
          alert("Erreur réseau lors de la suppression.");
        }
      }
    });
  });
}

/**
 * Initialize product management functionality
 */
function initProductManagement() {
  // Category filter
  const categoryFilter = document.getElementById("category-filter");
  if (categoryFilter) {
    categoryFilter.addEventListener("change", function () {
      const selectedCategory = this.value;
      filterProductsByCategory(selectedCategory);
    });
  }

  // Search functionality
  const searchInput = document.getElementById("product-search");
  if (searchInput) {
    searchInput.addEventListener("input", function () {
      const searchTerm = this.value.toLowerCase();
      filterProductsBySearch(searchTerm);
    });
  }

  // Add product button
  const addProductBtn = document.querySelector(".add-product-btn");
  if (addProductBtn) {
    addProductBtn.addEventListener("click", function () {
      window.location.href = "/artisan/add-product";
    });
  }
}

/**
 * Filter products by category
 * @param {string} category - Category to filter by
 */
function filterProductsByCategory(category) {
  const productCards = document.querySelectorAll(".product-card");

  productCards.forEach((card) => {
    if (category === "all") {
      card.style.display = ""; // Show all
    } else {
      const productCategory =
        card.querySelector(".product-category").textContent;
      if (productCategory === category) {
        card.style.display = ""; // Show matching category
      } else {
        card.style.display = "none"; // Hide non-matching
      }
    }
  });
}

/**
 * Filter products by search term
 * @param {string} searchTerm - Term to search for
 */
function filterProductsBySearch(searchTerm) {
  const productCards = document.querySelectorAll(".product-card");

  productCards.forEach((card) => {
    const productName = card.querySelector("h3").textContent.toLowerCase();
    const productCategory = card
      .querySelector(".product-category")
      .textContent.toLowerCase();

    if (
      productName.includes(searchTerm) ||
      productCategory.includes(searchTerm)
    ) {
      card.style.display = ""; // Show matching
    } else {
      card.style.display = "none"; // Hide non-matching
    }
  });
}
