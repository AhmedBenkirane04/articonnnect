// Removed debugger statement

/**
 * ArtiConnect - Checkout Page JavaScript
 * Handles functionality for the checkout process
 *
 * Cette page utilise la procédure stockée 'traiter_nouvelle_commande' pour:
 * - Vérifier que le client a un panier actif
 * - Vérifier que le panier contient des articles
 * - Vérifier que l'adresse est valide
 * - Vérifier la disponibilité du stock avant de commencer la transaction
 * - Créer une nouvelle commande
 * - Transférer les articles du panier vers la commande
 * - Mettre à jour le total de la commande
 * - Mettre à jour le stock des produits
 * - Vider le panier du client
 */
// Define the base URL for the API (ensure this is consistent)
const API_BASE_URL = "/api"; // Use relative path consistent with main.js

// REMOVED: DOMContentLoaded listener and waitForSessionCheck function.
// Initialization will now be triggered by main.js after session check.

/**
 * Initialise les fonctionnalités de la page de checkout une fois l'état de session connu.
 */
// This function will be called by main.js
function initializeCheckoutPageInternal() {
  // Renamed to avoid potential global conflicts before assignment
  // main.js has already determined the user state via checkSessionAndUpdateUI
  // and waitForSessionCheck ensures that process is complete.
  // We can now directly use the result stored in window.articonnect.currentUser.
  console.log(
    "[checkout.js] Initializing checkout page. Current user state:",
    window.articonnect?.currentUser
  ); // Added log

  if (window.articonnect?.currentUser) {
    // User is logged in according to main.js
    console.log(
      "[checkout.js] User logged in. Proceeding with checkout initialization. Role:", // Modified log
      window.articonnect.currentUser.role
    );

    // Initialiser le checkout
    // No need to wait for cart if main.js ensures currentUser is set
    // Assuming main.js ensures window.articonnect.getCart is available after session check
    console.log("[checkout.js] Attempting immediate initialization...");
    loadUserAddresses(); // Load addresses first
    updateOrderSummary(); // Then update summary (depends on cart)
    initPlaceOrder();
    initAddressSelection();
    // initPaymentTabs(); // Removed call
    initShippingMethodSelection(); // Add listener for shipping changes
    initAddAddressForm(); // Initialize the inline add address form functionality
    console.log("[checkout.js] Checkout initialization functions called."); // Added log
  } else {
    // User is logged out according to main.js
    console.error(
      // Changed to error log for clarity
      "[checkout.js] User is not logged in (checked by main.js). Redirecting to login."
    );
    // Rediriger vers la page de connexion car le checkout nécessite une authentification
    window.location.href = "/login";
  }
}

// Removed waitForCartReady as initialization is now triggered after session check in main.js

/**
 * Initialize order placement simulation
 */
function initPlaceOrder() {
  const placeOrderBtn = document.getElementById("place-order-btn");

  if (!placeOrderBtn) return;

  placeOrderBtn.addEventListener("click", async function (e) {
    e.preventDefault();

    // Désactiver le bouton et afficher l'état de chargement initial
    this.disabled = true;
    this.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Vérification...';

    try {
      // 1. Vérifier si le panier est vide
      const cartItems = await window.articonnect.getCart();
      if (cartItems.length === 0) {
        showValidationError("Votre panier est vide.");
        throw new Error("Cart is empty");
      }

      // 2. Récupérer l'adresse sélectionnée
      const selectedAddressCard = document.querySelector(
        ".address-card.selected"
      );
      if (!selectedAddressCard) {
        showValidationError("Veuillez sélectionner une adresse de livraison.");
        throw new Error("No address selected");
      }
      const addressId = selectedAddressCard.dataset.addressId;
      if (!addressId) {
        showValidationError("Adresse de livraison invalide.");
        throw new Error("Invalid address ID");
      }

      // 3. Payment validation removed

      // 4. Call checkout API directly
      this.innerHTML =
        '<i class="fas fa-spinner fa-spin"></i> Finalisation de la commande...';

      // Appeler l'API de checkout qui utilise la procédure stockée 'traiter_nouvelle_commande'
      const response = await fetch(`${API_BASE_URL}/checkout`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          address_id: parseInt(addressId),
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();

        // Gestion spéciale des erreurs de stock
        if (errorData.stockError) {
          // Afficher un message d'erreur plus détaillé sur le stock
          showValidationError(
            errorData.error ||
              "Stock insuffisant pour un ou plusieurs articles dans votre panier.",
            true, // Pour les erreurs de stock, utiliser un style plus visible
            () => {
              // Rediriger vers le panier pour ajuster les quantités
              window.location.href = "/cart";
            }
          );
        } else {
          // Autres types d'erreurs
          showValidationError(
            errorData.error || "Erreur lors du traitement de la commande."
          );
        }
        throw new Error(`HTTP error: ${response.status} - ${errorData.error}`);
      }

      // Traiter la réponse
      const orderData = await response.json();
      const orderId = orderData.order.id;

      // Mise à jour des scores de popularité des produits
      try {
        await fetch(`${API_BASE_URL}/products/update_popularity`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
        });
        console.log("Scores de popularité des produits mis à jour");
      } catch (error) {
        console.error(
          "Erreur lors de la mise à jour des scores de popularité:",
          error
        );
        // Continue with checkout process even if popularity update fails
      }

      // Vider le panier (maintenant géré côté serveur via l'API clearCart)
      // window.articonnect.clearCart(); // On laisse le serveur vider via la procédure stockée

      // Store order details in sessionStorage for the confirmation page
      try {
        sessionStorage.setItem(
          "latestOrderDetails",
          JSON.stringify(orderData.order)
        );
      } catch (e) {
        console.error("Error saving order details to sessionStorage:", e);
        // Continue redirect even if sessionStorage fails
      }

      // Rediriger vers la page de confirmation de commande
      window.location.href = `/order-confirmation?orderId=${orderId}`; // Use the correct Flask route
    } catch (error) {
      console.error("Erreur lors de la commande :", error);
      // Réactiver le bouton
      placeOrderBtn.disabled = false;
      placeOrderBtn.innerHTML = "Commander";
    }
  });
}

// Charge les adresses de l'utilisateur depuis l'API
async function loadUserAddresses() {
  try {
    console.log("[checkout.js] Starting loadUserAddresses..."); // Added log
    const addressesContainer = document.querySelector(".addresses-container");
    if (!addressesContainer) {
      console.error("[checkout.js] Addresses container not found!"); // Added log
      return;
    }

    const response = await fetch(`${API_BASE_URL}/user/addresses`, {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const data = await response.json();
    const addresses = data.addresses; // Assuming API returns { addresses: [...] }
    console.log("[checkout.js] Received addresses:", addresses); // Added log

    // Afficher les adresses
    if (addresses && addresses.length > 0) {
      addressesContainer.innerHTML = ""; // Clear loading message

      addresses.forEach((address, index) => {
        const addressCard = document.createElement("div");
        addressCard.className = `address-card${
          address.est_defaut ? " selected" : ""
        }`;
        addressCard.dataset.addressId = address.id;

        addressCard.innerHTML = `
          <div class="address-content">
            <div class="address-select">
              <input type="radio" name="delivery-address" id="address-${
                address.id
              }"
                     ${address.est_defaut ? "checked" : ""}>
              <label for="address-${address.id}"></label>
            </div>
            <div class="address-details">
              <strong>${address.nom}</strong><br>
              ${address.rue}<br>
              ${address.code_postal} ${address.ville}<br>
              ${address.region ? address.region + "<br>" : ""}
              ${address.pays}<br>
              ${address.telephone ? "Tél: " + address.telephone : ""}
            </div>
          </div>
        `;

        addressesContainer.appendChild(addressCard);
      });
      console.log("[checkout.js] Addresses rendered."); // Added log
    } else {
      console.log("[checkout.js] No addresses found for user."); // Added log
      addressesContainer.innerHTML = `
        <div class="no-addresses">
          <p>Vous n'avez pas encore d'adresse enregistrée.</p>
          <!-- Keep the add address button outside the dynamic container -->
        </div>
      `;
    }
  } catch (error) {
    console.error("Erreur lors du chargement des adresses:", error);
    const addressesContainer = document.querySelector(".addresses-container");
    if (addressesContainer) {
      addressesContainer.innerHTML = `
        <div class="addresses-error">
          <p>Impossible de charger vos adresses. Veuillez réessayer ultérieurement.</p>
        </div>
      `;
    }
  }
}

// Initialiser la sélection d'adresse
function initAddressSelection() {
  const addressesContainer = document.querySelector(".addresses-container");
  if (!addressesContainer) return;

  addressesContainer.addEventListener("click", function (event) {
    const addressCard = event.target.closest(".address-card");
    if (!addressCard) return;

    // Désélectionner toutes les adresses
    const allAddressCards = document.querySelectorAll(".address-card");
    allAddressCards.forEach((card) => card.classList.remove("selected"));

    // Sélectionner l'adresse cliquée
    addressCard.classList.add("selected");

    // Cocher le radio button
    const radioInput = addressCard.querySelector('input[type="radio"]');
    if (radioInput) radioInput.checked = true;
  });
}

async function updateOrderSummary() {
  console.log("[checkout.js] Starting updateOrderSummary..."); // Added log
  const cart = await window.articonnect.getCart();
  console.log("[checkout.js] Cart data for summary:", cart); // Added log
  const summaryProductsContainer = document.querySelector(".summary-products");
  const subtotalValueElement = document.querySelector(
    ".summary-totals .summary-row.subtotal .summary-value"
  );
  const shippingValueElement = document.querySelector(
    ".summary-totals .summary-row.shipping .summary-value"
  );
  const totalValueElement = document.querySelector(
    ".summary-totals .summary-row.total .summary-value"
  );

  if (
    !summaryProductsContainer ||
    !subtotalValueElement ||
    !shippingValueElement ||
    !totalValueElement
  ) {
    console.error("Éléments du résumé de commande manquants.");
    return;
  }

  summaryProductsContainer.innerHTML = ""; // Clear previous items
  if (!cart || cart.length === 0) {
    console.log("[checkout.js] Cart is empty, showing empty summary."); // Added log
    summaryProductsContainer.innerHTML = "<p>Votre panier est vide.</p>";
  } else {
    cart.forEach((item) => {
      // Ensure item has necessary properties
      const itemName = item?.name || "Produit inconnu";
      const itemPrice = parseFloat(item?.price) || 0;
      const itemQuantity = parseInt(item?.quantity) || 0;
      const itemImageUrl = item?.imageUrl; // Keep as is for now, path logic applied below

      const productDiv = document.createElement("div");
      productDiv.className = "summary-product";
      // Use corrected image path logic
      const imagePath = itemImageUrl
        ? `/static/images/products/${itemImageUrl}`
        : "/static/images/placeholder.png";

      productDiv.innerHTML = `
        <div class="product-image">
          <img src="${imagePath}" alt="${itemName}" onerror="this.onerror=null;this.src='/static/images/placeholder.png';">
          <span class="product-quantity">${itemQuantity}</span>
        </div>
        <div class="product-details">
          <h3 class="product-title">${itemName}</h3>
          <p class="product-price">${formatPrice(itemPrice * itemQuantity)}</p>
        </div>
      `;
      summaryProductsContainer.appendChild(productDiv);
    }); // End of cart.forEach loop
    console.log("[checkout.js] Summary products rendered."); // Added log
  }
  // Removed duplicated code block that was outside the loop

  // Recalculate subtotal directly from the cart data we just fetched
  const subtotal = cart.reduce(
    (sum, item) =>
      sum + (parseFloat(item?.price) || 0) * (parseInt(item?.quantity) || 0),
    0
  );
  console.log("[checkout.js] Calculated subtotal:", subtotal); // Added log
  subtotalValueElement.textContent = formatPrice(subtotal);

  const selectedShipping = document.querySelector(
    ".shipping-option input:checked"
  );
  let shippingCost = 0;
  if (selectedShipping) {
    const shippingPriceText =
      selectedShipping
        .closest(".shipping-option")
        ?.querySelector(".option-price")?.textContent || "0 CAD"; // Ensure default includes currency symbol if needed
    // Improved parsing: remove currency, handle thousands separators (if any), replace comma with dot
    shippingCost =
      parseFloat(
        shippingPriceText
          .replace(/[^0-9,.]/g, "")
          .replace(".", "")
          .replace(",", ".")
      ) || 0;
    console.log("[checkout.js] Selected shipping cost:", shippingCost); // Added log
  }
  shippingValueElement.textContent =
    shippingCost > 0 ? formatPrice(shippingCost) : "Gratuit";

  const total = Math.max(0, subtotal + shippingCost);
  totalValueElement.textContent = formatPrice(total);
}

function formatPrice(price) {
  // Format price in CAD, consistent with HTML
  return price.toFixed(2).replace(".", ",") + " CAD";
}

function showValidationError(message, isStockError = false, callback = null) {
  const errorContainer = document.querySelector(".checkout-validation-error");

  if (errorContainer) {
    // Vider l'erreur précédente
    errorContainer.innerHTML = "";

    // Créer le message
    const messageElement = document.createElement("p");
    messageElement.textContent = message;
    errorContainer.appendChild(messageElement);

    // Pour les erreurs de stock, ajouter un bouton pour aller au panier
    if (isStockError) {
      errorContainer.classList.add("stock-error");

      const actionButton = document.createElement("button");
      actionButton.textContent = "Modifier mon panier";
      actionButton.className = "error-action-btn";
      actionButton.addEventListener("click", () => {
        if (callback) callback();
        else window.location.href = "/cart";
      });

      errorContainer.appendChild(actionButton);
    } else {
      errorContainer.classList.remove("stock-error");
    }

    errorContainer.classList.add("active");

    // Ne pas faire disparaître les erreurs de stock automatiquement
    if (!isStockError) {
      setTimeout(() => {
        errorContainer.classList.remove("active");
      }, 5000);
    }
  } else {
    // Fallback to alert if container not found
    alert(message);
    if (isStockError && callback) {
      callback();
    }
  }
}

// Removed initPaymentTabs function

// Expose the initialization function globally for main.js to call
window.articonnect = window.articonnect || {};
window.articonnect.initializeCheckoutPage = initializeCheckoutPageInternal;

/**
 * Initialize shipping method selection listener
 * Updates the order summary when the shipping method changes.
 */
function initShippingMethodSelection() {
  console.log("[checkout.js] Initializing shipping method listener..."); // Added log
  const shippingOptionsContainer = document.querySelector(".shipping-options");
  if (!shippingOptionsContainer) {
    console.error("[checkout.js] Shipping options container not found!"); // Added log
    return;
  }

  shippingOptionsContainer.addEventListener("change", function (event) {
    if (
      event.target.type === "radio" &&
      event.target.name === "shipping-method"
    ) {
      console.log("[checkout.js] Shipping method changed. Updating summary..."); // Added log
      updateOrderSummary(); // Recalculate and update the summary
    }
  });
}

/**
 * Initialize Inline Add Address Form Functionality
 */
function initAddAddressForm() {
  // Renamed function
  console.log("[checkout.js] Initializing add address form listener...");
  const formContainer = document.getElementById("add-address-form-container");
  const openFormBtn = document.querySelector(".add-address-btn");
  const cancelFormBtn = formContainer?.querySelector(".cancel-add-address-btn"); // Updated selector
  const addressForm = formContainer?.querySelector("#add-address-form");
  const serverErrorContainer =
    formContainer?.querySelector(".form-server-error");

  if (
    !formContainer ||
    !openFormBtn ||
    !cancelFormBtn ||
    !addressForm ||
    !serverErrorContainer
  ) {
    console.error("[checkout.js] Add address form elements not found!");
    return;
  }

  const showForm = () => {
    formContainer.classList.remove("hidden"); // Show form container
    openFormBtn.classList.add("hidden"); // Hide the "Add" button
    serverErrorContainer.textContent = ""; // Clear previous errors
    addressForm.reset(); // Reset form fields
    // Optionally scroll to the form
    formContainer.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const hideForm = () => {
    formContainer.classList.add("hidden"); // Hide form container
    openFormBtn.classList.remove("hidden"); // Show the "Add" button again
  };

  openFormBtn.addEventListener("click", showForm);
  cancelFormBtn.addEventListener("click", hideForm); // Use the new cancel button

  // Removed modal-specific event listeners

  addressForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    serverErrorContainer.textContent = ""; // Clear previous errors
    const submitButton = addressForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.innerHTML =
      '<i class="fas fa-spinner fa-spin"></i> Enregistrement...';

    // Basic client-side validation (can be enhanced)
    let isValid = true;
    addressForm.querySelectorAll("[required]").forEach((input) => {
      const errorSpan = input.nextElementSibling?.classList.contains(
        "form-error"
      )
        ? input.nextElementSibling
        : null;
      if (errorSpan) errorSpan.textContent = ""; // Clear previous field error
      if (!input.value.trim()) {
        if (errorSpan) errorSpan.textContent = "Ce champ est obligatoire.";
        isValid = false;
      }
    });

    if (!isValid) {
      serverErrorContainer.textContent =
        "Veuillez remplir tous les champs obligatoires.";
      submitButton.disabled = false;
      submitButton.innerHTML = "Enregistrer l'adresse";
      return;
    }

    const formData = new FormData(addressForm);
    const addressData = Object.fromEntries(formData.entries());
    // Convert checkbox value to boolean
    addressData.est_defaut = formData.has("est_defaut");

    console.log("[checkout.js] Submitting new address:", addressData);

    try {
      const response = await fetch(`${API_BASE_URL}/user/addresses`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(addressData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP error: ${response.status}`);
      }

      // Success
      console.log("[checkout.js] Address added successfully.");
      hideForm(); // Use hideForm instead of hideModal
      await loadUserAddresses(); // Reload the address list

      // Optionally, find and select the newly added address (requires API to return the new address ID)
      // const newAddressData = await response.json();
      // if (newAddressData.address && newAddressData.address.id) {
      //   const newAddressCard = document.querySelector(`.address-card[data-address-id="${newAddressData.address.id}"]`);
      //   if (newAddressCard) {
      //     // Deselect others and select the new one
      //     document.querySelectorAll(".address-card.selected").forEach(card => card.classList.remove("selected"));
      //     newAddressCard.classList.add("selected");
      //     const radio = newAddressCard.querySelector('input[type="radio"]');
      //     if (radio) radio.checked = true;
      //   }
      // }
    } catch (error) {
      console.error("[checkout.js] Error adding address:", error);
      serverErrorContainer.textContent = `Erreur: ${
        error.message || "Impossible d'enregistrer l'adresse."
      }`;
    } finally {
      submitButton.disabled = false;
      submitButton.innerHTML = "Enregistrer l'adresse";
    }
  });
}
