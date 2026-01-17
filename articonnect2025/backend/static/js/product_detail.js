/**
 * ArtiConnect - Product Detail Page JavaScript
 * Gère le chargement et l'affichage dynamique d'un produit depuis l'API
 */

// Define the base URL for the API (ensure this is consistent)
const API_BASE_URL = "http://localhost:5000/api"; // Changed to localhost

document.addEventListener("DOMContentLoaded", function () {
  // main.js gère la vérification de session et la mise à jour de window.articonnect.currentUser
  // Nous pouvons charger les détails du produit immédiatement, car ils sont publics.
  // Les actions nécessitant une connexion (comme ajouter au panier) vérifieront window.articonnect.currentUser
  loadProductDetails();
});

// La fonction checkSessionBeforeLoading est supprimée car redondante avec main.js

/**
 * Fetches and loads product details from the API based on URL parameter
 */
async function loadProductDetails() {
  const productId = getProductIdFromURL();
  const container = document.querySelector(".product-detail-page .container");

  if (isNaN(productId)) {
    container.innerHTML =
      '<p class="error-message">ID du produit invalide.</p>';
    return;
  }

  try {
    const response = await fetch(`${API_BASE_URL}/products/${productId}`);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      container.innerHTML = `<p class="error-message">Produit introuvable. ${
        errorData.error || ""
      }</p>`;
      return;
    }

    const product = await response.json();

    window.currentProduct = product;
    populatePage(product);
    initProductGallery();
    initQuantitySelector();
    initAddToCart();
    initProductTabs();
  } catch (error) {
    console.error("Erreur réseau :", error);
    container.innerHTML =
      '<p class="error-message">Erreur réseau lors du chargement du produit.</p>';
  }
}

function getProductIdFromURL() {
  // Extract ID from path like /product/6
  const pathParts = window.location.pathname.split("/");
  // The ID should be the last part of the path
  const potentialId = pathParts[pathParts.length - 1];
  // Ensure it's a valid integer
  const productId = parseInt(potentialId);
  return isNaN(productId) ? null : productId; // Return null if not a valid number
}

function populatePage(product) {
  document.title = `ArtiConnect - ${product.name}`;

  // Update breadcrumb
  const categoryLink = document.getElementById("category-link");
  const breadcrumbName = document.getElementById("product-breadcrumb-name");
  if (categoryLink && product.category) {
    categoryLink.textContent = product.category;
    categoryLink.href = `products.html?category=${encodeURIComponent(
      product.category
    )}`;
  }
  if (breadcrumbName) {
    breadcrumbName.textContent = product.name;
  }

  // Titre
  const productTitle = document.getElementById("product-title");
  if (productTitle) productTitle.textContent = product.name;

  // Image
  const img = document.getElementById("main-product-image");
  if (img) {
    img.src = product.imageUrl || "../../images/placeholder.jpg";
    img.alt = product.name;
  }

  // Prix
  const productPrice = document.getElementById("product-price");
  if (productPrice) {
    productPrice.textContent = `${parseFloat(product.price)
      .toFixed(2)
      .replace(".", ",")} CAD`;
  }

  // Description courte
  const productDescription = document.getElementById("product-description");
  if (productDescription) {
    productDescription.textContent =
      product.description || "Aucune description.";
  }

  // Artisan
  const artisanName = document.getElementById("artisan-name");
  const artisanAvatar = document.getElementById("artisan-avatar");

  if (artisanName && product.artisan) {
    artisanName.textContent =
      product.artisan.nom_entreprise ||
      `${product.artisan.prenom || ""} ${product.artisan.nom || ""}`.trim() ||
      "Artisan inconnu";
    artisanName.href = `../artisan/profile.html?id=${product.artisan.id}`;
  }

  if (artisanAvatar && product.artisan) {
    artisanAvatar.src =
      product.artisan.photo_url || "../../images/placeholder.jpg";
    artisanAvatar.alt =
      product.artisan.nom_entreprise ||
      `${product.artisan.prenom || ""} ${product.artisan.nom || ""}`.trim() ||
      "Photo artisan";
  }

  // Stock
  const stockDiv = document.getElementById("product-availability");
  if (product.stock !== null && stockDiv) {
    if (product.stock > 0) {
      stockDiv.className = "product-availability in-stock";
      stockDiv.innerHTML = `<i class="fas fa-check-circle"></i> En stock (${product.stock} disponibles)`;
    } else {
      stockDiv.className = "product-availability out-of-stock";
      stockDiv.innerHTML = `<i class="fas fa-times-circle"></i> Hors stock`;
    }
  }

  // Generate thumbnails if we have product images
  const thumbnailsContainer = document.getElementById("product-thumbnails");
  if (thumbnailsContainer) {
    // Clear existing thumbnails
    thumbnailsContainer.innerHTML = "";

    // Add main image as first thumbnail
    if (product.imageUrl) {
      const mainThumbnail = document.createElement("button");
      mainThumbnail.className = "thumbnail active";
      mainThumbnail.dataset.image = product.imageUrl;
      mainThumbnail.innerHTML = `<img src="${product.imageUrl}" alt="${product.name} - Principal" />`;
      thumbnailsContainer.appendChild(mainThumbnail);
    }

    // TODO: Add additional images if the API returns them
    // For now, we're just using the main image as a single thumbnail
  }

  // Description longue dans le tab
  const descTitle = document.getElementById("descTitle");
  const descFull = document.getElementById("descFull");

  if (descTitle) descTitle.textContent = `À propos de ${product.name}`;
  if (descFull)
    descFull.innerHTML =
      product.description?.replace(/\n/g, "<br>") ||
      "Aucune description disponible.";

  // Tab Artisan
  const artisanTabContent = document.getElementById("artisan");
  if (artisanTabContent && product.artisan) {
    artisanTabContent.innerHTML = `
      <div class="artisan-content">
        <h3>${product.artisan.nom_entreprise || product.artisan.nom}</h3>
        <p>${product.artisan.bio || "Aucune biographie disponible."}</p>
      </div>
    `;
  }
}

// Galerie
function initProductGallery() {
  const mainImage = document.getElementById("main-product-image");
  const thumbnailsContainer = document.getElementById("product-thumbnails");

  if (!mainImage || !thumbnailsContainer) return;

  // Add event delegation for thumbnails
  thumbnailsContainer.addEventListener("click", function (e) {
    const thumbnail = e.target.closest(".thumbnail");
    if (!thumbnail) return;

    const imageSrc = thumbnail.dataset.image;
    if (imageSrc) {
      mainImage.src = imageSrc;

      // Update active state
      const allThumbnails = thumbnailsContainer.querySelectorAll(".thumbnail");
      allThumbnails.forEach((t) => t.classList.remove("active"));
      thumbnail.classList.add("active");
    }
  });
}

// Sélecteur de quantité
function initQuantitySelector() {
  const minusBtn = document.querySelector(".quantity-btn.minus");
  const plusBtn = document.querySelector(".quantity-btn.plus");
  const quantityInput = document.querySelector(".quantity-input");

  if (!minusBtn || !plusBtn || !quantityInput) return;

  plusBtn.addEventListener("click", () => {
    const max = parseInt(quantityInput.getAttribute("max") || "10");
    let value = parseInt(quantityInput.value) || 1;
    if (value < max) quantityInput.value = value + 1;
  });

  minusBtn.addEventListener("click", () => {
    let value = parseInt(quantityInput.value) || 1;
    if (value > 1) quantityInput.value = value - 1;
  });
}

// Onglets
function initProductTabs() {
  const tabs = document.querySelectorAll(".tab-btn");
  const contents = document.querySelectorAll(".tab-content");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => t.classList.remove("active"));
      contents.forEach((c) => c.classList.remove("active"));
      tab.classList.add("active");
      const target = document.getElementById(tab.dataset.tab);
      if (target) target.classList.add("active");
    });
  });
}

// Ajout au panier
function initAddToCart() {
  const btn = document.querySelector(".add-to-cart");
  const qtyInput = document.querySelector(".quantity-input");

  if (!btn) return;

  btn.addEventListener("click", async () => {
    console.log("Bouton Ajouter au panier cliqué");

    // Vérifier si l'utilisateur est connecté avant d'ajouter au panier
    if (!window.articonnect?.currentUser) {
      alert("Veuillez vous connecter pour ajouter des articles au panier.");
      // Optionnel : rediriger vers la page de connexion
      // window.location.href = '../auth/login.html?redirect=' + encodeURIComponent(window.location.href);
      return;
    }

    // Vérifier le produit actuel et la disponibilité du panier
    if (!window.currentProduct) {
      console.error("Produit courant non disponible.");
      alert("Impossible d'ajouter au panier pour le moment.");
      return;
    }

    const quantity = qtyInput ? parseInt(qtyInput.value) || 1 : 1;

    const item = {
      id: window.currentProduct.id,
      name: window.currentProduct.name,
      price: window.currentProduct.price,
      imageUrl:
        window.currentProduct.imageUrl || "../../images/placeholder.jpg",
      quantity,
      stock: window.currentProduct.stock,
    };

    try {
      // Utiliser la fonction addToCart depuis window.articonnect ou fallback à addToCartLocally
      if (typeof window.articonnect?.addToCart === "function") {
        console.log("Utilisation de window.articonnect.addToCart");
        await window.articonnect.addToCart(item);
      } else if (typeof addToCart === "function") {
        console.log("Utilisation de addToCart global");
        await addToCart(item);
      } else {
        // Fallback: stocker directement dans localStorage
        console.log("Fallback: stockage direct dans localStorage");
        const cartJson = localStorage.getItem("articonnect_cart");
        const cart = cartJson ? JSON.parse(cartJson) : [];

        const existingIndex = cart.findIndex((i) => i.id === item.id);
        if (existingIndex > -1) {
          cart[existingIndex].quantity += item.quantity;
        } else {
          cart.push(item);
        }

        localStorage.setItem("articonnect_cart", JSON.stringify(cart));
        // Dispatch event pour mettre à jour le nombre d'articles dans le panier
        window.dispatchEvent(new CustomEvent("cartUpdated"));
      }

      // Feedback bouton
      const original = btn.innerHTML;
      btn.innerHTML = '<i class="fas fa-check"></i> Ajouté';
      btn.disabled = true;
      setTimeout(() => {
        btn.innerHTML = original;
        btn.disabled = false;
      }, 1500);
    } catch (error) {
      console.error("Erreur lors de l'ajout au panier:", error);
      alert("Une erreur est survenue lors de l'ajout au panier.");
    }
  });
}
