/**
 * ArtiConnect - Order Confirmation Page JavaScript
 * Handles order confirmation functionality
 *
 * Cette page affiche les détails d'une commande traitée par la procédure stockée 'traiter_nouvelle_commande'
 * qui inclut:
 * - Validation des stocks
 * - Création de la commande
 * - Calcul du montant total
 * - Enregistrement des items de la commande
 * - Mise à jour des stocks
 * - Vidage du panier
 */

// Define the base URL for the API
const API_BASE_URL = "http://localhost:5000/api";

document.addEventListener("DOMContentLoaded", function () {
  // Read order details from sessionStorage
  const orderDetailsString = sessionStorage.getItem("latestOrderDetails");
  const confirmationBox = document.querySelector(".confirmation-box"); // Get confirmation box for potential errors

  if (orderDetailsString) {
    try {
      const order = JSON.parse(orderDetailsString);
      console.log("Order details found in sessionStorage:", order);
      displayOrderDetails(order); // Display details directly
      sessionStorage.removeItem("latestOrderDetails"); // Clean up sessionStorage
    } catch (error) {
      console.error("Error parsing order details from sessionStorage:", error);
      if (confirmationBox) {
        confirmationBox.innerHTML =
          '<p class="error-message">Impossible d\'afficher les détails de la commande (erreur de données).</p>';
      }
    }
  } else {
    console.error("Order details not found in sessionStorage.");
    if (confirmationBox) {
      // Display error or maybe try fetching as a fallback? For now, show error.
      confirmationBox.innerHTML =
        '<p class="error-message">Impossible de récupérer les détails de la commande (données manquantes).</p>';
    }
    // Fallback or alternative: Could attempt fetchAndDisplayOrderInfo() here if needed
  }

  // Initialiser le bouton Continuer les achats
  initContinueShopping();

  // Initialiser le suivi de commande
  initOrderTracking();
});

// Removed fetchAndDisplayOrderInfo function as data now comes from sessionStorage

/**
 * Display the order details on the page
 * @param {Object} order - The order data from the API
 */
function displayOrderDetails(order) {
  // --- Remplir les éléments de la page ---
  document.getElementById("order-id").textContent = `#AC-${new Date(
    order.date_commande
  ).getFullYear()}-${order.id}`;
  document.getElementById("order-date").textContent = formatDate(
    new Date(order.date_commande)
  );

  // Remplir la liste des articles
  const itemsList = document.getElementById("order-items-list");
  itemsList.innerHTML = ""; // Effacer l'espace réservé

  if (order.items && order.items.length > 0) {
    order.items.forEach((item) => {
      const li = document.createElement("li");
      li.innerHTML = `
              <img src="${
                item.image_url || "../../images/placeholder.png"
              }" alt="${item.titre}" class="item-thumbnail">
              <div class="item-details">
                  <span class="item-name">${item.titre}</span>
                  <span class="item-quantity">Qté: ${item.quantite}</span>
              </div>
              <span class="item-price">${formatPrice(
                item.prix_unitaire * item.quantite
              )}</span>
          `;
      itemsList.appendChild(li);
    });
  } else {
    // Si les items ne sont pas disponibles dans l'API, afficher un message
    const li = document.createElement("li");
    li.innerHTML = `<div class="item-details"><span class="item-name">Détails des articles non disponibles</span></div>`;
    itemsList.appendChild(li);
  }

  // Calculer le sous-total basé sur les items
  const subtotal = order.items
    ? order.items.reduce(
        (sum, item) => sum + item.prix_unitaire * item.quantite,
        0
      )
    : order.montant_total;

  // Remplir les totaux
  // Lines for subtotal and shipping removed as elements are gone from HTML
  document.getElementById("order-total").textContent = formatPrice(
    order.montant_total
  );

  // Remplir l'adresse de livraison
  document.getElementById("delivery-address").textContent =
    order.adresse_livraison;
}

/**
 * Format date in locale format
 * @param {Date} date - Date to format
 * @returns {string} - Formatted date
 */
function formatDate(date) {
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Update cart count in header
 * @param {number} count - New cart count
 */
function updateCartCount(count) {
  const cartCountElement = document.querySelector(".cart-count");
  if (cartCountElement) {
    if (count > 0) {
      cartCountElement.textContent = count;
      cartCountElement.style.display = "flex";
    } else {
      cartCountElement.style.display = "none";
    }
  }
}

/**
 * Initialize continue shopping button
 */
function initContinueShopping() {
  const continueShoppingBtn = document.querySelector(".continue-shopping-btn");

  if (continueShoppingBtn) {
    continueShoppingBtn.addEventListener("click", function (e) {
      e.preventDefault();
      window.location.href = "/products";
    });
  }
}

/**
 * Initialize order tracking
 */
function initOrderTracking() {
  const trackOrderBtn = document.querySelector(".track-order-btn");

  if (trackOrderBtn) {
    trackOrderBtn.addEventListener("click", function (e) {
      e.preventDefault();

      // Dans une implémentation réelle, cela redirigerait vers la page de suivi de commande
      // Pour la démo, rediriger vers le détail de la commande
      const orderNumber = getUrlParameter("order");
      window.location.href = `order_detail.html?id=${orderNumber}`;
    });
  }
}

/**
 * Get URL parameter value
 * @param {string} name - Parameter name
 * @returns {string|null} - Parameter value or null
 */
function getUrlParameter(name) {
  name = name.replace(/[\[]/, "\\[").replace(/[\]]/, "\\]");
  const regex = new RegExp("[\\?&]" + name + "=([^&#]*)");
  const results = regex.exec(location.search);
  return results === null
    ? ""
    : decodeURIComponent(results[1].replace(/\+/g, " "));
}

/**
 * Format price to Euro currency format
 * @param {number} price - Price to format
 * @returns {string} - Formatted price
 */
function formatPrice(price) {
  return price.toFixed(2).replace(".", ",") + " CAD";
}

/**
 * Send order confirmation email (simulated)
 * In a real implementation, this would be handled by the server
 * after the order is successfully processed by the stored procedure.
 */
function sendConfirmationEmail() {
  console.log("Confirmation email would be sent in production implementation");
  // Dans une implémentation réelle, cela serait géré par le serveur
  // après que la procédure stockée 'traiter_nouvelle_commande' ait réussi
}
