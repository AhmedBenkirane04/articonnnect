/**
 * ArtiConnect - Products Page JavaScript
 * Handles functionality for the products catalog page
 */

// Use the global API_BASE_URL defined in main.js
// This prevents duplicate declarations and ensures consistency
if (typeof window.API_BASE_URL === "undefined") {
  window.API_BASE_URL = "http://localhost:5000/api";
}
// Use window.API_BASE_URL throughout this file

// Store fetched products globally within this script's scope
let currentProductList = [];

document.addEventListener("DOMContentLoaded", async function () {
  // Vérifier l'état de la session d'abord
  await checkSessionBeforeLoading();
});

/**
 * Vérifier l'état de la session avec le serveur avant de charger la page
 */
async function checkSessionBeforeLoading() {
  try {
    // Vérifier si l'utilisateur est connecté en utilisant l'API check_session
    const response = await fetch(`${window.API_BASE_URL}/check_session`, {
      method: "GET",
      credentials: "include", // Important pour envoyer/recevoir les cookies de session
    });

    const sessionData = await response.json();

    // Si l'utilisateur est connecté ou si on est en mode d'accès public, charger la page
    if (sessionData.isLoggedIn) {
      console.log(
        "Session active, utilisateur connecté:",
        sessionData.user.role
      );
      // Mettre à jour localStorage pour garder la cohérence
      localStorage.setItem(
        "articonnect_user",
        JSON.stringify({
          ...sessionData.user,
          type: sessionData.user.role,
        })
      );
    } else {
      console.log("Pas de session active, accès en mode invité");
      // Supprimer toute donnée utilisateur périmée dans localStorage
      localStorage.removeItem("articonnect_user");
    }

    // Charger la page dans tous les cas
    fetchAndRenderProducts();
    initFilters();
    initViewSwitcher();
    initSorting();
    initDynamicActions();
    initMobileFilters();
    loadFilters();
  } catch (error) {
    console.error("Erreur lors de la vérification de la session:", error);
    // En cas d'erreur, charger la page en mode invité
    fetchAndRenderProducts();
    initFilters();
    initViewSwitcher();
    initSorting();
    initDynamicActions();
    initMobileFilters();
    loadFilters();
  }
}

/**
 * Fetches products from the API and triggers rendering.
 * Can accept query parameters for filtering/sorting.
 * @param {string} [queryParams=''] - Optional query string like '?category=Woodwork&sort=price-asc'
 */
async function fetchAndRenderProducts(queryParams = "") {
  const productsGrid = document.querySelector(".products-grid");
  if (!productsGrid) return;

  // Show loading state
  productsGrid.innerHTML =
    '<div class="loading-message"><i class="fas fa-spinner fa-spin"></i> Chargement des produits...</div>';
  productsGrid.classList.add("loading");
  updateProductCount(0); // Reset count while loading

  try {
    // Add timeout to prevent hanging requests
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

    const response = await fetch(
      `${window.API_BASE_URL}/products${queryParams}`,
      { credentials: "include", signal: controller.signal } // Add credentials
    );

    clearTimeout(timeoutId); // Clear timeout if request completes

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const products = await response.json();

    if (!Array.isArray(products) || products.length === 0) {
      productsGrid.innerHTML =
        '<div class="empty-state"><i class="fas fa-box-open"></i><p>Aucun produit ne correspond à vos critères de recherche.</p></div>';
      updateProductCount(0);
    } else {
      currentProductList = products; // Store the fetched list globally
      renderProducts(currentProductList); // Render the fetched products
    }
  } catch (error) {
    console.error("Error fetching products:", error);
    console.error("Error details:", error.message, error.stack);
    let errorMessage = "Impossible de charger les produits.";

    if (error.name === "AbortError") {
      errorMessage =
        "La connexion au serveur a pris trop de temps. Veuillez réessayer.";
    } else if (error.message.includes("Failed to fetch")) {
      errorMessage =
        "Impossible de se connecter au serveur. Veuillez vérifier votre connexion internet.";
    }

    productsGrid.innerHTML = `
      <div class="error-message">
        <i class="fas fa-exclamation-circle"></i>
        <p>${errorMessage}</p>
        <button class="btn btn--primary retry-btn">Réessayer</button>
      </div>
    `;

    // Add retry button functionality
    const retryBtn = productsGrid.querySelector(".retry-btn");
    if (retryBtn) {
      retryBtn.addEventListener("click", () =>
        fetchAndRenderProducts(queryParams)
      );
    }
  } finally {
    productsGrid.classList.remove("loading");
  }
}

/**
 * Render product cards into the grid
 * @param {Array} products - Array of product objects fetched from the API
 */
function renderProducts(products) {
  const productsGrid = document.querySelector(".products-grid");
  if (!productsGrid) return;

  // Clear previous content (loading message or old products)
  productsGrid.innerHTML = "";

  if (!products || products.length === 0) {
    productsGrid.innerHTML = '<p class="no-products">Aucun produit trouvé.</p>';
    updateProductCount(0);
    return;
  }

  products.forEach((product) => {
    const productCard = document.createElement("div");
    productCard.className = "product-card";
    productCard.dataset.productId = product.id; // Use ID from API data

    // Rating - Assuming API doesn't provide rating yet, hide it
    const starsHtml = ""; // Hide stars for now

    // Construct detail URL
    // Construct detail URL using the Flask route format
    const detailUrl = `/product/${product.id}`;

    productCard.innerHTML = `
            <a href="${detailUrl}" class="product-image">
                <img src="${
                  product.imageUrl || "../../images/placeholder.jpg"
                }" alt="${
      product.name || "Produit artisanal"
    }" loading="lazy" />
            </a>
            <div class="product-info">
                <div class="product-category">${
                  product.category || "Catégorie non disponible"
                }</div>
                <h3 class="product-title">
                    <a href="${detailUrl}">${
      product.name || "Produit sans nom"
    }</a>
                </h3>
                <div class="product-artisan">
                    Par ${
                      product.artisan_prenom
                        ? product.artisan_prenom +
                          " " +
                          (product.artisan_nom || "")
                        : product.artisan_nom ||
                          product.nom_entreprise ||
                          "Artisan"
                    }
                </div>
                <div class="product-price">${
                  typeof product.price === "number"
                    ? product.price.toFixed(2).replace(".", ",") + " CAD"
                    : "Prix non disponible"
                }</div>
                <div class="product-rating" style="display: none;"> <!-- Hide rating section for now -->
                    <div class="stars">${starsHtml}</div>
                    <span class="rating-count">(0)</span> <!-- Placeholder count -->
                </div>
                <div class="product-actions">
                    <button class="btn btn--primary add-to-cart">
                        <i class="fas fa-shopping-cart"></i> Ajouter
                    </button>
                    <a href="${detailUrl}" class="btn btn--outline view-details">Détails</a>
                </div>
            </div>
        `;
    productsGrid.appendChild(productCard);
  });

  // Update count after rendering
  updateProductCount(products.length);
}

//filtre
async function loadFilters() {
  try {
    // Add timeout to prevent hanging requests
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000); // 8 second timeout

    const response = await fetch(`${window.API_BASE_URL}/filters`, {
      credentials: "include", // Add credentials
      signal: controller.signal,
    });

    clearTimeout(timeoutId); // Clear timeout if request completes

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    // Populate category filters
    const catContainer = document.querySelector(".filter-categories");
    if (catContainer) {
      catContainer.innerHTML = "";
      if (data.categories && Array.isArray(data.categories)) {
        data.categories.forEach((cat) => {
          catContainer.innerHTML += `
            <label class="filter-option">
              <input type="checkbox" name="category" value="${cat.nom}">
              <span class="checkbox-custom"></span>
              <span>${capitalize(cat.nom)}</span>
              <span class="count">(${cat.nb_produits})</span>
            </label>
          `;
        });
      } else {
        catContainer.innerHTML =
          '<p class="filter-error">Catégories non disponibles</p>';
      }
    }

    // Populate artisan filters
    const artisanContainer = document.querySelector(".filter-artisans");
    if (artisanContainer) {
      artisanContainer.innerHTML = "";
      if (data.artisans && Array.isArray(data.artisans)) {
        data.artisans.forEach((a) => {
          const slug = a.nom.toLowerCase().replace(/\s+/g, "");
          artisanContainer.innerHTML += `
            <label class="filter-option">
              <input type="checkbox" name="artisan" value="${slug}">
              <span class="checkbox-custom"></span>
              <span>${a.nom}</span>
              <span class="count">(${a.nb_produits})</span>
            </label>
          `;
        });
      } else {
        artisanContainer.innerHTML =
          '<p class="filter-error">Artisans non disponibles</p>';
      }
    }

    // Populate availability filters
    const dispoContainer = document.querySelector(".filter-dispo");
    if (dispoContainer) {
      if (data.availability) {
        dispoContainer.innerHTML = `
          <label class="filter-option">
            <input type="checkbox" name="availability" value="in-stock">
            <span class="checkbox-custom"></span>
            <span>En stock</span>
            <span class="count">(${data.availability.in_stock || 0})</span>
          </label>
          <label class="filter-option">
            <input type="checkbox" name="availability" value="out-of-stock">
            <span class="checkbox-custom"></span>
            <span>Épuisé</span>
            <span class="count">(${data.availability.out_of_stock || 0})</span>
          </label>
        `;
      } else {
        dispoContainer.innerHTML =
          '<p class="filter-error">Informations de disponibilité non disponibles</p>';
      }
    }
  } catch (error) {
    console.error("Erreur chargement filtres :", error);

    // Handle errors in each filter container
    const containers = [
      ".filter-categories",
      ".filter-artisans",
      ".filter-dispo",
    ];

    containers.forEach((selector) => {
      const container = document.querySelector(selector);
      if (container) {
        container.innerHTML = `
          <p class="filter-error">
            <i class="fas fa-exclamation-triangle"></i>
            Impossible de charger les filtres
          </p>
        `;
      }
    });
  }
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Initialize dynamic actions (add to cart) using event delegation
 */
function initDynamicActions() {
  const productsGrid = document.querySelector(".products-grid");
  if (!productsGrid) return;

  productsGrid.addEventListener("click", async function (event) {
    // Ensure event target or its parent is the add-to-cart button
    const addToCartBtn = event.target.closest(".add-to-cart");
    if (addToCartBtn) {
      event.preventDefault();

      const productCard = addToCartBtn.closest(".product-card");
      if (!productCard) {
        console.error("Product card not found");
        return;
      }

      const productId = parseInt(productCard.dataset.productId);
      if (!productId) {
        console.error("Product ID missing");
        alert("Erreur: Impossible d'identifier le produit.");
        return;
      }

      // Find product data in the globally stored list
      const productData = currentProductList.find((p) => p.id === productId);
      if (!productData) {
        console.error(`Product data not found for ID: ${productId}`);
        alert("Erreur: Produit introuvable.");
        return;
      }

      // Prepare item to add to cart
      const itemToAdd = {
        id: productData.id,
        name: productData.name,
        price: productData.price,
        imageUrl: productData.imageUrl || "../../images/placeholder.jpg",
        quantity: 1,
        variant: null, // No variants on list page
        detailUrl: `../client/product_detail.html?id=${productData.id}`,
        stock: productData.stock,
        artisanId: productData.artisan_id,
        artisanName:
          (productData.artisan_prenom ? productData.artisan_prenom + " " : "") +
          (productData.artisan_nom || productData.nom_entreprise || "Artisan"),
      };

      // Try different methods to add to cart with correct error handling
      try {
        // Define addToCartFunction as a reference to the actual function
        let addToCartFunction = null;

        // Try different ways to access the addToCart function
        if (typeof window.addToCart === "function") {
          addToCartFunction = window.addToCart;
        } else if (
          window.articonnect &&
          typeof window.articonnect.addToCart === "function"
        ) {
          addToCartFunction = window.articonnect.addToCart;
        } else {
          // Try loading the function dynamically if it's not available
          console.warn("addToCart function not found, attempting to load it");

          // This defines the function inline if it's not available
          addToCartFunction = async function (item) {
            console.log("Using fallback addToCart implementation");
            let cart = [];
            try {
              // Try to get existing cart
              const cartJson = localStorage.getItem("articonnect_cart");
              if (cartJson) {
                cart = JSON.parse(cartJson);
              }

              // Add item to cart
              const existingIndex = cart.findIndex(
                (cartItem) => cartItem.id === item.id
              );
              if (existingIndex >= 0) {
                cart[existingIndex].quantity += item.quantity;
              } else {
                cart.push(item);
              }

              // Save cart
              localStorage.setItem("articonnect_cart", JSON.stringify(cart));

              // Update cart count in UI
              const cartCountElement = document.querySelector(".cart-count");
              if (cartCountElement) {
                const totalItems = cart.reduce(
                  (total, item) => total + item.quantity,
                  0
                );
                cartCountElement.textContent = totalItems;
                cartCountElement.style.display =
                  totalItems > 0 ? "flex" : "none";
              }

              return true;
            } catch (err) {
              console.error("Error in fallback addToCart:", err);
              return false;
            }
          };
        }

        // Use the function we found or created
        if (addToCartFunction) {
          await addToCartFunction(itemToAdd);
          showSuccessMessage(productData.name);
        } else {
          throw new Error("Could not load addToCart function");
        }
      } catch (error) {
        console.error("Error adding product to cart:", error);
        alert("Erreur lors de l'ajout au panier. Veuillez réessayer.");
      }
    }
  });
}

// Helper function to show success message
function showSuccessMessage(productName) {
  // Create a custom notification instead of using alert
  const notification = document.createElement("div");
  notification.className = "cart-notification";
  notification.innerHTML = `
    <div class="notification-content">
      <i class="fas fa-check-circle"></i>
      <span>${productName} ajouté au panier</span>
    </div>
  `;

  document.body.appendChild(notification);

  // Add visible class after a small delay for animation
  setTimeout(() => {
    notification.classList.add("visible");
  }, 10);

  // Remove notification after 3 seconds
  setTimeout(() => {
    notification.classList.remove("visible");
    setTimeout(() => {
      notification.remove();
    }, 300); // Wait for fade-out animation
  }, 3000);
}

/**
 * Initialize filters - Now triggers API refetch
 */
function initFilters() {
  const filterContainer = document.querySelector(".filters"); // Target the main filters container
  const clearFiltersBtn = document.querySelector(".clear-filters");
  const priceApplyBtn = document.querySelector(".price-apply");

  const allFilterCheckboxes = document.querySelectorAll(
    '.filters-sidebar input[type="checkbox"]'
  );

  allFilterCheckboxes.forEach((cb) => {
    cb.addEventListener("change", () => {
      applyFilters(); // relancer la recherche avec les nouveaux filtres
    });
  });

  // Mobile filter apply button
  const mobileApplyFiltersBtn = document.querySelector(
    ".mobile-filters-actions .apply-filters"
  );

  if (priceApplyBtn) {
    priceApplyBtn.addEventListener("click", applyFilters);
  }
  if (mobileApplyFiltersBtn) {
    mobileApplyFiltersBtn.addEventListener("click", () => {
      applyFilters();
      closeMobileFilters(); // Close mobile panel after applying
    });
  }

  // Clear all filters
  if (clearFiltersBtn) {
    clearFiltersBtn.addEventListener("click", function () {
      const filterOptions = document.querySelectorAll(
        '.filter-option input[type="checkbox"]'
      );
      const minPriceInput = document.getElementById("min-price");
      const maxPriceInput = document.getElementById("max-price");

      filterOptions.forEach((option) => (option.checked = false));
      if (minPriceInput) minPriceInput.value = "";
      if (maxPriceInput) maxPriceInput.value = "";

      applyFilters(); // Refetch with no filters
    });
  }

  // See more categories/artisans (UI only, keep as is)
  const seeMoreLinks = document.querySelectorAll(".see-more");
  if (seeMoreLinks.length) {
    seeMoreLinks.forEach((link) => {
      link.addEventListener("click", function (e) {
        e.preventDefault();
        const filterGroup = this.closest(".filter-group");
        const hiddenOptions = filterGroup.querySelectorAll(
          ".filter-option.hidden"
        );
        hiddenOptions.forEach((option) => option.classList.remove("hidden"));
        this.style.display = "none";
      });
    });
  }
}

/**
 * Collects active filters and triggers API refetch
 */
function applyFilters() {
  try {
    const params = new URLSearchParams();

    // Get selected categories
    const categoryCheckboxes = document.querySelectorAll(
      '.filter-group[data-filter-group="category"] .filter-option input:checked'
    );
    if (categoryCheckboxes && categoryCheckboxes.length > 0) {
      categoryCheckboxes.forEach((cb) => {
        if (cb && cb.value) {
          params.append("category", cb.value);
        }
      });
    }

    // Get selected artisans
    const artisanCheckboxes = document.querySelectorAll(
      '.filter-group[data-filter-group="artisan"] .filter-option input:checked'
    );
    if (artisanCheckboxes && artisanCheckboxes.length > 0) {
      artisanCheckboxes.forEach((cb) => {
        if (cb && cb.value) {
          params.append("artisan", cb.value);
        }
      });
    }

    // Get availability
    const availabilityCheckboxes = document.querySelectorAll(
      '.filter-group[data-filter-group="availability"] .filter-option input:checked'
    );
    if (availabilityCheckboxes && availabilityCheckboxes.length > 0) {
      availabilityCheckboxes.forEach((cb) => {
        if (cb && cb.value) {
          params.append("availability", cb.value);
        }
      });
    }

    // Get price range
    const minPriceElement = document.getElementById("min-price");
    const maxPriceElement = document.getElementById("max-price");
    const minPrice =
      minPriceElement && minPriceElement.value ? minPriceElement.value : null;
    const maxPrice =
      maxPriceElement && maxPriceElement.value ? maxPriceElement.value : null;

    if (minPrice) params.set("min_price", minPrice);
    if (maxPrice) params.set("max_price", maxPrice);

    // Get sorting
    const sortSelect = document.getElementById("sort-select");
    if (sortSelect && sortSelect.value) {
      params.set("sort", sortSelect.value);
    }

    console.log("Applying filters with params:", params.toString());
    fetchAndRenderProducts(`?${params.toString()}`);
  } catch (error) {
    console.error("Error applying filters:", error);
    fetchAndRenderProducts(); // Load without filters if error occurs
  }
}

/**
 * Update product count in the toolbar
 * @param {number} count - The number of products currently displayed
 */
function updateProductCount(count) {
  const productCountElement = document.querySelector(".products-count span");
  if (productCountElement) {
    productCountElement.textContent = `${count} produit${
      count !== 1 ? "s" : ""
    }`;
  }
}

/**
 * Initialize view switching (grid/list) - Keep as is (UI only)
 */
function initViewSwitcher() {
  const viewOptions = document.querySelectorAll(".view-option");
  const productsContent = document.querySelector(".products-content");

  if (viewOptions.length && productsContent) {
    viewOptions.forEach((option) => {
      option.addEventListener("click", function () {
        viewOptions.forEach((opt) => opt.classList.remove("active"));
        this.classList.add("active");
        const viewMode = this.dataset.view;
        productsContent.className = `products-content view-${viewMode}`; // Simpler class setting
        localStorage.setItem("articonnect_product_view", viewMode);
      });
    });

    const savedView =
      localStorage.getItem("articonnect_product_view") || "grid"; // Default to grid
    const targetOption = document.querySelector(
      `.view-option[data-view="${savedView}"]`
    );
    if (targetOption) {
      // Simulate click to apply initial view and active state
      targetOption.click();
    } else if (viewOptions.length > 0) {
      viewOptions[0].click(); // Fallback to first option if saved view invalid
    }
  }
}

/**
 * Initialize sorting - Now triggers API refetch via applyFilters
 */
function initSorting() {
  const sortSelect = document.getElementById("sort-select");
  if (sortSelect) {
    sortSelect.addEventListener("change", function () {
      applyFilters(); // Re-apply filters which will include the new sort parameter
    });
  }
}

/**
 * Initialize mobile filters - Keep as is (UI only, apply button triggers applyFilters)
 */
function initMobileFilters() {
  const mobileFiltersBtn = document.querySelector(".mobile-filters-button");
  const mobileFiltersOverlay = document.querySelector(
    ".mobile-filters-overlay"
  );
  const mobileFiltersContainer = document.querySelector(
    ".mobile-filters-container"
  );
  const closeBtn = document.querySelector(".mobile-filters-close");

  if (!mobileFiltersBtn || !mobileFiltersOverlay || !mobileFiltersContainer)
    return;

  mobileFiltersBtn.addEventListener("click", function () {
    mobileFiltersOverlay.classList.add("active");
    mobileFiltersContainer.classList.add("active");
    document.body.style.overflow = "hidden";
  });

  function closeMobileFilters() {
    mobileFiltersOverlay.classList.remove("active");
    mobileFiltersContainer.classList.remove("active");
    document.body.style.overflow = "";
  }

  window.closeMobileFilters = closeMobileFilters;

  if (closeBtn) {
    closeBtn.addEventListener("click", closeMobileFilters);
  }

  mobileFiltersOverlay.addEventListener("click", closeMobileFilters);

  mobileFiltersContainer.addEventListener("click", function (e) {
    e.stopPropagation();
  });
}
