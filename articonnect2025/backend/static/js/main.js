/**
 * ArtiConnect - Main JavaScript
 * Handles global functionality across the site
 */

// Define the base URL for the API on the window object for global access
window.API_BASE_URL = "/api"; // Use relative path since Flask serves both frontend and API

// Store current user state globally after session check
window.articonnect = window.articonnect || {}; // Ensure namespace exists
window.articonnect.currentUser = undefined; // Start as undefined
window.articonnect.sessionChecked = false; // Flag to signal completion

document.addEventListener("DOMContentLoaded", async function () {
  // Make async
  // Initialiser la fonctionnalité du menu mobile
  initMobileMenu();

  // Initialiser le défilement doux pour les liens d'ancrage
  initSmoothScrolling();

  // Initialiser le comportement de défilement de l'en-tête
  initHeaderScroll();

  // Vérifier la session et mettre à jour l'UI
  await checkSessionAndUpdateUI();

  // Initialize other things that might depend on login state *after* check
  // e.g., updateCartIconCount(); // If you have a cart icon count in the header
});

/**
 * Checks the server session and updates the UI accordingly.
 */
async function checkSessionAndUpdateUI() {
  const currentPagePath = window.location.pathname;
  // Define absolute paths based on Flask routes
  const clientProductsPath = "/products"; // Example, adjust if route name is different
  const artisanDashboardPath = "/artisan/dashboard"; // Example, adjust if route name is different
  const loginPath = "/login"; // Example, adjust if route name is different
  const indexPath = "/"; // Root path

  let redirectOccurred = false; // Flag to track if redirection happened

  console.log("[main.js] Starting checkSessionAndUpdateUI..."); // Added log
  try {
    console.log("[main.js] Fetching /api/check_session..."); // Added log
    const response = await fetch(`${window.API_BASE_URL}/check_session`, {
      method: "GET",
      credentials: "include",
    });
    console.log(
      `[main.js] Fetch response status: ${response.status}, ok: ${response.ok}`
    ); // Added log

    if (response.ok) {
      console.log("[main.js] Parsing response JSON..."); // Added log
      const sessionData = await response.json();
      console.log(
        "[main.js] Session check API response received:", // Modified log
        JSON.stringify(sessionData)
      );
      if (sessionData.isLoggedIn && sessionData.user) {
        console.log(
          "[main.js] User is logged in. Setting currentUser:", // Modified log
          JSON.stringify(sessionData.user)
        );
        window.articonnect.currentUser = sessionData.user;
        try {
          // Added try/catch for localStorage
          localStorage.setItem(
            "articonnect_user",
            JSON.stringify({ ...sessionData.user, type: sessionData.user.role })
          );
          console.log("[main.js] localStorage updated successfully."); // Added log
        } catch (lsError) {
          console.error("[main.js] Error setting localStorage:", lsError);
          // Decide if this error should nullify the user session
          // For now, let's assume it shouldn't, but log it.
        }
      } else {
        console.log(
          "[main.js] User is NOT logged in according to API response. Setting currentUser to null." // Modified log
        );
        window.articonnect.currentUser = null;
        localStorage.removeItem("articonnect_user");
      }
    } else {
      console.error("[main.js] Session check fetch failed:", response.status); // Modified log
      window.articonnect.currentUser = null;
      localStorage.removeItem("articonnect_user");
    }
  } catch (error) {
    console.error(
      "[main.js] Error during checkSession fetch or processing:",
      error
    ); // Modified log
    window.articonnect.currentUser = null;
    localStorage.removeItem("articonnect_user");
  } finally {
    // Perform authorization check AFTER session state is determined
    // Pass absolute paths to authorization function
    redirectOccurred = handlePageAuthorization(
      window.articonnect.currentUser,
      currentPagePath,
      clientProductsPath,
      artisanDashboardPath,
      loginPath
    );

    // Only update UI if no redirect is happening
    // Pass the determined user state to updateHeaderUI to avoid potential race conditions
    // Set flag indicating session check is done, regardless of redirect status
    window.articonnect.sessionChecked = true;
    console.log(
      "Session check complete. currentUser:",
      window.articonnect.currentUser,
      "Redirecting:",
      redirectOccurred
    ); // Debug log

    // Only update UI and potentially trigger page-specific init if no redirect is happening
    if (!redirectOccurred) {
      updateHeaderUI(window.articonnect.currentUser); // Update header

      // Check if we are on the checkout page and the user is logged in
      if (
        currentPagePath === "/checkout" && // Use the correct Flask route
        window.articonnect.currentUser
      ) {
        console.log(
          "[main.js] On checkout page and logged in. Attempting to trigger checkout init."
        );
        // Check if the checkout init function exists globally and call it
        if (typeof window.articonnect?.initializeCheckoutPage === "function") {
          console.log(
            "[main.js] Calling window.articonnect.initializeCheckoutPage()."
          );
          window.articonnect.initializeCheckoutPage();
        } else {
          console.warn(
            "[main.js] window.articonnect.initializeCheckoutPage function not found. Checkout might not initialize correctly."
          );
        }
      }
    }
  }
}

/**
 * Handles page authorization based on user role and current path.
 * Redirects if necessary.
 * @param {object|null} user - The current user object or null if logged out.
 * @param {string} currentPath - The window.location.pathname.
 * @param {string} clientRedirectPath - Absolute path for client redirection (e.g., '/products').
 * @param {string} artisanRedirectPath - Absolute path for artisan redirection (e.g., '/artisan/dashboard').
 * @param {string} loginRedirectPath - Absolute path for login page (e.g., '/login').
 * @returns {boolean} - True if a redirect occurred, false otherwise.
 */
function handlePageAuthorization(
  user,
  currentPath,
  clientRedirectPath,
  artisanRedirectPath,
  loginRedirectPath
) {
  console.log("[handlePageAuthorization] Running check..."); // Added log
  console.log("[handlePageAuthorization] Received user:", user); // Added log
  console.log("[handlePageAuthorization] Current path:", currentPath); // Added log
  // Check based on Flask route paths
  const isArtisanPage = currentPath.startsWith("/artisan/");
  const isAuthPage =
    currentPath.startsWith("/login") || currentPath.startsWith("/register");
  const isClientPage = !isArtisanPage && !isAuthPage && currentPath !== "/"; // Assume client pages are not under /artisan/ or auth pages or root

  // Define pages accessible to both roles when logged in
  const sharedLoggedInPages = [
    "/", // Allow index page (root)
    // Add other shared pages like a general profile/settings page if applicable
  ];

  // Check if the current page is one of the explicitly shared ones
  const isSharedPage = sharedLoggedInPages.some((sharedPath) =>
    currentPath.endsWith(sharedPath)
  );

  if (user) {
    // User is logged in
    console.log(
      "[handlePageAuthorization] User is logged in. Checking role/page..."
    ); // Added log
    const userRole = user.role;
    // Removed debug log

    // Redirect logged-in users away from auth pages
    if (isAuthPage) {
      console.log(
        "[handlePageAuthorization] User is on auth page. Redirecting..."
      ); // Added log
      if (userRole === "artisan") {
        window.location.href = artisanRedirectPath;
      } else {
        // Assume client
        window.location.href = clientRedirectPath;
      }
      return true; // Redirect occurred
    }

    // Redirect client from artisan pages (unless it's a shared page)
    if (isArtisanPage && userRole !== "artisan" && !isSharedPage) {
      console.log(
        "[handlePageAuthorization] Client is on artisan page. Redirecting..."
      ); // Added log
      window.location.href = clientRedirectPath; // Redirect to client home/products
      return true; // Redirect occurred
    }

    // Redirect artisan from client pages (unless it's a shared page)
    if (isClientPage && userRole !== "client" && !isSharedPage) {
      // Check for non-clients on client pages
      console.log(
        "[handlePageAuthorization] Artisan is on client page. Redirecting..."
      ); // Added log
      // Exception: Allow artisans to view product details page? Maybe.
      // For now, redirect strictly.
      // if (!currentPath.includes('product_detail.html')) { // Example exception
      window.location.href = artisanRedirectPath; // Redirect to artisan dashboard
      return true; // Redirect occurred
      // }
    }
  } else {
    // User is logged out
    console.log(
      "[handlePageAuthorization] User is logged out. Checking page protection..."
    ); // Added log
    if ((isArtisanPage || isClientPage) && !isSharedPage) {
      console.log(
        "[handlePageAuthorization] Logged out user on protected page:",
        currentPath
      ); // Added log
      // Allow access to products.html even for non-logged in users
      // Allow public access to root and product list/detail pages
      if (
        currentPath === "/" ||
        currentPath.startsWith("/products") ||
        currentPath.startsWith("/product/")
      ) {
        console.log(
          "[handlePageAuthorization] Allowing public access to products page."
        ); // Added log
        return false; // No redirect for products page
      }

      console.log(
        `[handlePageAuthorization] *** REDIRECTING logged-out user from protected page ${currentPath} to ${loginRedirectPath} ***`
      ); // Enhanced log
      window.location.href = loginRedirectPath;
      return true; // Redirect occurred
    }
  }

  console.log("[handlePageAuthorization] No redirect condition met."); // Added log
  return false; // No redirect occurred
}

/**
 * Mobile Menu Functionality
 */
function initMobileMenu() {
  const menuToggle = document.querySelector(".menu-toggle");
  const header = document.querySelector(".header");

  if (!menuToggle || !header) return;

  menuToggle.addEventListener("click", function () {
    header.classList.toggle("menu-active");

    // Basculer aria-expanded pour l'accessibilité
    const isExpanded = header.classList.contains("menu-active");
    menuToggle.setAttribute("aria-expanded", isExpanded);

    // Basculer le défilement du corps
    document.body.style.overflow = isExpanded ? "hidden" : "";
  });

  // Fermer le menu mobile en cliquant sur un lien de navigation
  const navLinks = document.querySelectorAll(".nav__link, .header .btn");
  navLinks.forEach((link) => {
    link.addEventListener("click", function () {
      if (header.classList.contains("menu-active")) {
        header.classList.remove("menu-active");
        document.body.style.overflow = "";
        menuToggle.setAttribute("aria-expanded", false);
      }
    });
  });

  // Fermer le menu en cliquant à l'extérieur
  document.addEventListener("click", function (event) {
    if (
      header.classList.contains("menu-active") &&
      !event.target.closest(".header") &&
      !event.target.closest(".menu-toggle")
    ) {
      header.classList.remove("menu-active");
      document.body.style.overflow = "";
      menuToggle.setAttribute("aria-expanded", false);
    }
  });
}

/**
 * Smooth Scrolling for Anchor Links
 */
function initSmoothScrolling() {
  const anchorLinks = document.querySelectorAll('a[href^="#"]:not([href="#"])');

  anchorLinks.forEach((anchor) => {
    anchor.addEventListener("click", function (e) {
      e.preventDefault();

      const targetId = this.getAttribute("href");
      const targetElement = document.querySelector(targetId);

      if (!targetElement) return;

      const headerHeight = document.querySelector(".header").offsetHeight;
      const targetPosition =
        targetElement.getBoundingClientRect().top + window.pageYOffset;
      const offsetPosition = targetPosition - headerHeight;

      window.scrollTo({
        top: offsetPosition,
        behavior: "smooth",
      });
    });
  });
}

/**
 * Header Scroll Behavior
 * Adds a class to the header when scrolling down
 */
function initHeaderScroll() {
  const header = document.querySelector(".header");
  const scrollThreshold = 50;

  if (!header) return;

  window.addEventListener("scroll", function () {
    if (window.scrollY > scrollThreshold) {
      header.classList.add("header--scrolled");
    } else {
      header.classList.remove("header--scrolled");
    }
  });

  // Vérification initiale au chargement de la page
  if (window.scrollY > scrollThreshold) {
    header.classList.add("header--scrolled");
  }
}

/**
 * Utility to check if an element is in viewport
 * @param {HTMLElement} element - The element to check
 * @returns {boolean} - True if element is in viewport
 */
function isInViewport(element) {
  const rect = element.getBoundingClientRect();
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <=
      (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

/**
 * Utility to add animation classes when elements come into view
 * @param {string} selector - CSS selector for elements to animate
 * @param {string} animationClass - The class to add for animation
 */
function animateOnScroll(selector, animationClass) {
  const elements = document.querySelectorAll(selector);

  if (!elements.length) return;

  function checkElements() {
    elements.forEach((element) => {
      if (
        isInViewport(element) &&
        !element.classList.contains(animationClass)
      ) {
        element.classList.add(animationClass);
      }
    });
  }

  // Vérifier au défilement
  window.addEventListener("scroll", checkElements);

  // Vérification initiale
  checkElements();
}

/**
 * Form validation utility
 * @param {HTMLFormElement} form - The form element to validate
 * @param {Object} rules - Validation rules
 * @returns {boolean} - True if form is valid
 */
function validateForm(form, rules) {
  let isValid = true;

  // Supprimer tous les messages d'erreur existants
  form.querySelectorAll(".form-error").forEach((error) => error.remove());

  // Vérifier chaque champ par rapport aux règles
  for (const fieldName in rules) {
    const field = form.querySelector(`[name="${fieldName}"]`);
    if (!field) continue;

    const fieldRules = rules[fieldName];
    let fieldValue = field.value.trim();

    // Vérification obligatoire
    if (fieldRules.required && !fieldValue) {
      addErrorMessage(field, "Ce champ est obligatoire");
      isValid = false;
      continue;
    }

    // Validation de l'email
    if (fieldRules.email && fieldValue && !isValidEmail(fieldValue)) {
      addErrorMessage(field, "Veuillez entrer une adresse email valide");
      isValid = false;
    }

    // Longueur minimale
    if (fieldRules.minLength && fieldValue.length < fieldRules.minLength) {
      addErrorMessage(
        field,
        `Ce champ doit contenir au moins ${fieldRules.minLength} caractères`
      );
      isValid = false;
    }

    // Longueur maximale
    if (fieldRules.maxLength && fieldValue.length > fieldRules.maxLength) {
      addErrorMessage(
        field,
        `Ce champ ne peut pas dépasser ${fieldRules.maxLength} caractères`
      );
      isValid = false;
    }

    // Correspondance de motif
    if (
      fieldRules.pattern &&
      fieldValue &&
      !fieldRules.pattern.test(fieldValue)
    ) {
      addErrorMessage(field, fieldRules.patternMessage || "Format invalide");
      isValid = false;
    }

    // Validation personnalisée
    if (fieldRules.custom && typeof fieldRules.custom === "function") {
      const customResult = fieldRules.custom(fieldValue, form);
      if (customResult !== true) {
        addErrorMessage(field, customResult || "Valeur invalide");
        isValid = false;
      }
    }
  }

  return isValid;
}

/**
 * Add error message to a form field
 * @param {HTMLElement} field - The form field
 * @param {string} message - Error message to display
 */
function addErrorMessage(field, message) {
  const errorElement = document.createElement("span");
  errorElement.className = "form-error";
  errorElement.textContent = message;
  field.parentNode.appendChild(errorElement);
  field.classList.add("is-invalid");
}

/**
 * Email validation utility
 * @param {string} email - Email to validate
 * @returns {boolean} - True if email is valid
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Password strength check utility
 * @param {string} password - Password to check
 * @returns {number} - Strength score (0-4)
 */
function checkPasswordStrength(password) {
  let score = 0;

  // Vérification de la longueur
  if (password.length >= 8) score++;

  // Contient des minuscules
  if (/[a-z]/.test(password)) score++;

  // Contient des majuscules
  if (/[A-Z]/.test(password)) score++;

  // Contient des chiffres
  if (/[0-9]/.test(password)) score++;

  // Contient des caractères spéciaux
  if (/[^A-Za-z0-9]/.test(password)) score++;

  return Math.min(score, 4);
}

/**
 * Get URL parameter utility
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

// --- Données d'exemple de produits (Réponse simulée du backend) ---
const sampleProducts = [
  {
    id: 1,
    name: "Table basse en chêne massif",
    category: "Travail du bois",
    artisan: "Sophie Dupont",
    price: 620.0,
    imageUrl: "../../images/product-1.jpg",
    rating: 4.5,
    ratingCount: 24,
    detailUrl: "product_detail.html?id=1",
    description:
      "Cette table basse contemporaine est fabriquée à partir de chêne français massif...",
    specs: {
      longueur: "120 cm",
      largeur: "60 cm",
      hauteur: "45 cm",
      poids: "32 kg",
      materiaux: "Chêne massif français",
      finition: "Huile naturelle écologique",
    },
    images: [
      "../../images/product-1.jpg",
      "../../images/product-1-2.jpg",
      "../../images/product-1-3.jpg",
      "../../images/product-1-4.jpg",
    ],
    stock: 3,
  },
  {
    id: 2,
    name: "Étagère murale sur mesure",
    category: "Travail du bois",
    artisan: "Lucas Morin",
    price: 345.0,
    imageUrl: "../../images/product-2.jpg",
    rating: 4.0,
    ratingCount: 18,
    detailUrl: "product_detail.html?id=2",
    description:
      "Étagère murale élégante et fonctionnelle, parfaite pour exposer vos objets préférés.",
    specs: {
      longueur: "90 cm",
      largeur: "20 cm",
      hauteur: "25 cm",
      poids: "8 kg",
      materiaux: "Noyer massif",
      finition: "Vernis satiné",
    },
    images: ["../../images/product-2.jpg"],
    stock: 5,
  },
  {
    id: 3,
    name: "Vase en céramique émaillée",
    category: "Céramique",
    artisan: "Emma Bernard",
    price: 85.0,
    imageUrl: "../../images/product-3.jpg",
    rating: 4.8,
    ratingCount: 35,
    detailUrl: "product_detail.html?id=3",
    description:
      "Vase unique tourné à la main avec un émail réactif bleu profond.",
    specs: {
      hauteur: "25 cm",
      diametre: "15 cm",
      poids: "1.5 kg",
      materiaux: "Grès",
      finition: "Émail réactif",
    },
    images: ["../../images/product-3.jpg"],
    stock: 10,
  },
  {
    id: 4,
    name: "Sac à main en cuir végétal",
    category: "Maroquinerie",
    artisan: "Thomas Petit",
    price: 210.0,
    imageUrl: "../../images/product-4.jpg",
    rating: 4.2,
    ratingCount: 15,
    detailUrl: "product_detail.html?id=4",
    description:
      "Sac à main spacieux et durable, fabriqué à partir de cuir de liège écologique.",
    specs: {
      longueur: "35 cm",
      largeur: "15 cm",
      hauteur: "28 cm",
      poids: "0.8 kg",
      materiaux: "Cuir de liège, doublure coton bio",
      finition: "Naturelle",
    },
    images: ["../../images/product-4.jpg"],
    stock: 7,
  },
  {
    id: 5,
    name: "Collier argent et pierre de lune",
    category: "Bijouterie",
    artisan: "Mylène Gagnon",
    price: 130.0,
    imageUrl: "../../images/product-5.jpg",
    rating: 4.9,
    ratingCount: 41,
    detailUrl: "product_detail.html?id=5",
    description:
      "Collier délicat en argent sterling 925 orné d'une pierre de lune véritable.",
    specs: {
      longueur_chaine: "45 cm",
      taille_pendentif: "1.5 cm",
      poids: "5 g",
      materiaux: "Argent 925, Pierre de lune",
      finition: "Poli",
    },
    images: ["../../images/product-5.jpg"],
    stock: 15,
  },
  {
    id: 6,
    name: "Planche à découper design",
    category: "Travail du bois",
    artisan: "Lucas Morin",
    price: 75.0,
    imageUrl: "../../images/product-6.jpg",
    rating: 4.6,
    ratingCount: 29,
    detailUrl: "product_detail.html?id=6",
    description:
      "Planche à découper robuste en bois de bout, idéale pour la cuisine.",
    specs: {
      longueur: "40 cm",
      largeur: "30 cm",
      epaisseur: "4 cm",
      poids: "3 kg",
      materiaux: "Érable et Noyer",
      finition: "Huile minérale alimentaire",
    },
    images: ["../../images/product-6.jpg"],
    stock: 8,
  },
  {
    id: 7,
    name: "Tasse à café unique",
    category: "Céramique",
    artisan: "Sophie Dupont",
    price: 40.0,
    imageUrl: "../../images/product-7.jpg",
    rating: 4.7,
    ratingCount: 52,
    detailUrl: "product_detail.html?id=7",
    description:
      "Tasse à café artisanale avec une anse confortable et un émail texturé.",
    specs: {
      hauteur: "10 cm",
      diametre: "8 cm",
      capacite: "300 ml",
      poids: "0.4 kg",
      materiaux: "Porcelaine",
      finition: "Émail mat",
    },
    images: ["../../images/product-7.jpg"],
    stock: 20,
  },
  {
    id: 8,
    name: "Coussin tissé main",
    category: "Textile et couture",
    artisan: "Artisan Anonyme",
    price: 95.0,
    imageUrl: "../../images/product-8.jpg",
    rating: 4.3,
    ratingCount: 11,
    detailUrl: "product_detail.html?id=8",
    description:
      "Coussin décoratif tissé à la main avec des motifs géométriques.",
    specs: {
      longueur: "45 cm",
      largeur: "45 cm",
      poids: "0.6 kg",
      materiaux: "Laine et coton, rembourrage plumes",
      finition: "Tissé main",
    },
    images: ["../../images/product-8.jpg"],
    stock: 6,
  },
];
// --- Fin des données d'exemple de produits ---

// Initialize the global articonnect object only once
window.articonnect = window.articonnect || {};

// Define these core utilities early to avoid reference errors
Object.assign(window.articonnect, {
  validateForm,
  checkPasswordStrength,
  getUrlParameter,
  isInViewport,
  animateOnScroll,
  sampleProducts, // Exposer les produits d'exemple globalement
  currentUser: null,
});

/**
 * Update Header UI based on Login Status
 */
async function updateHeaderUI(user) {
  // Accept user object as parameter
  const headerActions = document.querySelector(".header__actions");
  const mainNavList = document.querySelector(".header__nav .nav__list"); // Try to get the main nav list

  // Define absolute paths based on Flask routes
  const clientProfilePath = "/profile"; // Example, adjust if route name is different
  const artisanProfilePath = "/artisan/profile"; // Example, adjust if route name is different
  const clientProductsPath = "/products"; // Example, adjust if route name is different
  const artisanDashboardPath = "/artisan/dashboard"; // Example, adjust if route name is different
  const cartPath = "/cart"; // Example, adjust if route name is different
  const loginPath = "/login"; // Example, adjust if route name is different
  const registerPath = "/register"; // Example, adjust if route name is different
  const indexPath = "/"; // Root path

  // Logo path is now handled by url_for in the template, no JS update needed here.

  // Clear existing actions only if the container exists
  if (headerActions) {
    headerActions.innerHTML = "";
  }
  // Clear dynamic nav items only if the container exists
  if (mainNavList) {
    const dynamicItems = mainNavList.querySelectorAll(".dynamic-nav-item");
    dynamicItems.forEach((item) => item.remove());
  }

  // Use the user object passed as a parameter, no need to fetch again
  if (user && headerActions) {
    // Check if user is logged in AND headerActions exists
    // Logged-in user UI for header actions
    // Update localStorage (redundant check, but safe)
    localStorage.setItem(
      "articonnect_user",
      JSON.stringify({
        ...user,
        type: user.role, // Ajouter type basé sur role pour la compatibilité
      })
    );

    const profileUrl =
      user.role === "artisan" ? artisanProfilePath : clientProfilePath;

    // Ajouter l'icône du panier (visible pour les clients)
    if (user.role === "client") {
      const cartLink = document.createElement("a");
      cartLink.href = cartPath;
      cartLink.classList.add("header__cart-icon");
      cartLink.setAttribute("aria-label", "Panier");
      cartLink.innerHTML =
        '<i class="fas fa-shopping-cart"></i><span class="cart-count">0</span>'; // Ajouter l'élément span du compteur de panier
      headerActions.appendChild(cartLink);
      // TODO : Mettre à jour le compteur de panier dynamiquement
    }

    // Ajouter le lien Profil/Compte
    const profileLink = document.createElement("a");
    profileLink.href = profileUrl; // Utiliser le chemin dynamique
    profileLink.classList.add("btn", "btn--outline");
    profileLink.textContent = "Mon Compte";
    headerActions.appendChild(profileLink);

    // Ajouter le bouton Déconnexion
    const logoutButton = document.createElement("button");
    logoutButton.classList.add("btn", "btn--primary");
    logoutButton.textContent = "Déconnexion";
    // Passer le chemin d'index relatif correctement calculé à la fonction de déconnexion
    logoutButton.addEventListener("click", () => logout(indexPath)); // Pass root path
    headerActions.appendChild(logoutButton);
  }

  // Separately handle main navigation list updates if it exists
  if (user && mainNavList) {
    // Add "Produits" link to main nav for clients
    if (user.role === "client") {
      const productsNavItem = document.createElement("li");
      productsNavItem.className = "nav__item dynamic-nav-item"; // Add class for easy removal
      productsNavItem.innerHTML = `<a href="${clientProductsPath}" class="nav__link">Produits</a>`;
      mainNavList.appendChild(productsNavItem); // Add to main navigation
    }
    // Add "Tableau de bord" link to main nav for artisans
    else if (user.role === "artisan") {
      const dashboardNavItem = document.createElement("li");
      dashboardNavItem.className = "nav__item dynamic-nav-item"; // Add class for easy removal
      dashboardNavItem.innerHTML = `<a href="${artisanDashboardPath}" class="nav__link">Tableau de bord</a>`;
      mainNavList.appendChild(dashboardNavItem); // Add to main navigation
    }
  }

  // --- BEGIN ADDED CODE ---
  // Update dashboard sidebar user info if present on the page
  const sidebarUserName = document.querySelector(
    ".dashboard-sidebar .user-name"
  );
  const sidebarUserEmail = document.querySelector(
    ".dashboard-sidebar .user-email"
  );

  if (user && sidebarUserName && sidebarUserEmail) {
    // Use 'nom' based on the check_session API response structure
    sidebarUserName.textContent =
      `${user.prenom || ""} ${user.nom || ""}`.trim() || "Utilisateur"; // Combine prenom and nom
    sidebarUserEmail.textContent = user.email || "Email non disponible";
  } else if (!user && sidebarUserName && sidebarUserEmail) {
    // Reset to loading if user logs out and sidebar is still somehow visible
    sidebarUserName.textContent = "Chargement...";
    sidebarUserEmail.textContent = "Chargement...";
  }
  // --- END ADDED CODE ---
  else if (!user) {
    // If user is logged out
    // Session invalid - clear localStorage and show logged-out UI
    localStorage.removeItem("articonnect_user");
    // Call showLoggedOutUI only if headerActions exists, as it modifies it
    if (headerActions) {
      showLoggedOutUI(headerActions, mainNavList); // Pass both elements
    }
  }
  // Removed orphaned catch block from previous refactoring

  // Fonction helper pour afficher UI déconnecté
  function showLoggedOutUI(actionsElement, navElement) {
    // Remove dynamic nav items added for logged-in users if navElement exists
    if (navElement) {
      const dynamicItems = navElement.querySelectorAll(".dynamic-nav-item");
      dynamicItems.forEach((item) => item.remove());
    }

    // Clear existing buttons in actionsElement before adding new ones
    actionsElement.innerHTML = "";

    // Add default Login/Register buttons to actionsElement
    // Use absolute paths for login/register links
    if (!window.location.pathname.startsWith(loginPath)) {
      const loginLink = document.createElement("a");
      loginLink.href = loginPath;
      loginLink.classList.add("btn", "btn--outline");
      loginLink.textContent = "Connexion";
      actionsElement.appendChild(loginLink);
    }

    if (!window.location.pathname.startsWith(registerPath)) {
      const registerLink = document.createElement("a");
      registerLink.href = registerPath;
      registerLink.classList.add("btn", "btn--primary");
      registerLink.textContent = "Inscription";
      actionsElement.appendChild(registerLink);
    }
  }
}

/**
 * Logout Function - Accepts the correct path to index.html
 * @param {string} indexPath - The relative path to index.html from the current page.
 */
async function logout(indexPath) {
  // 1. Appeler l'API de déconnexion pour effacer la session serveur
  try {
    const response = await fetch(`${window.API_BASE_URL}/logout`, {
      method: "POST",
      credentials: "include", // Important pour que le serveur efface le cookie de session
    });

    if (!response.ok) {
      console.error("Logout API call failed:", response.status);
      // Peut-être afficher un message à l'utilisateur, mais continuer le nettoyage local
    }
  } catch (error) {
    console.error("Error during logout API call:", error);
    // Peut-être afficher un message, mais continuer le nettoyage local
  }

  // 2. Effacer l'état local (localStorage et état global)
  localStorage.removeItem("articonnect_user");
  localStorage.removeItem("articonnect_cart"); // Effacer aussi le panier local si nécessaire
  window.articonnect.currentUser = null;

  // 3. Mettre à jour l'UI immédiatement (optionnel, car redirection suit)
  // updateHeaderUI(null); // Déjà fait implicitement par la redirection/rechargement

  // 4. Rediriger vers la page d'accueil (ou de connexion)
  // Assurer que le chemin est correct, surtout si appelé depuis différents niveaux
  const targetPath = indexPath; // Use the absolute root path
  window.location.href = targetPath;
}

// Exposer updateHeaderUI globalement si nécessaire pour d'autres scripts, ou se fier à DOMContentLoaded
// Exposer les fonctions nécessaires globalement via l'objet window.articonnect
/**
 * Update Cart Icon Count - Updates the cart count in the header
 */
async function updateCartIconCount() {
  const cartCountElement = document.querySelector(".cart-count");
  if (!cartCountElement) return;

  try {
    // If getCartItemCount exists (from cart.js), use it first
    if (
      window.articonnect &&
      typeof window.articonnect.getCartItemCount === "function"
    ) {
      try {
        const serverCount = await window.articonnect.getCartItemCount();
        if (typeof serverCount === "number") {
          cartCountElement.textContent = serverCount;
          cartCountElement.style.display = serverCount > 0 ? "flex" : "none";
          return; // Exit early if we got the count from the server
        }
      } catch (error) {
        console.error("Error getting cart count:", error);
      }
    }

    // Fallback to localStorage if server count not available
    const cartJson = localStorage.getItem("articonnect_cart");
    let count = 0;

    if (cartJson) {
      try {
        const cart = JSON.parse(cartJson);
        if (Array.isArray(cart)) {
          count = cart.reduce((total, item) => total + (item.quantity || 0), 0);
        }
      } catch (e) {
        console.error("Error parsing cart from localStorage", e);
      }
    }

    // Update the UI with count
    cartCountElement.textContent = count;
    cartCountElement.style.display = count > 0 ? "flex" : "none";
  } catch (e) {
    console.error("Error updating cart icon count", e);
  }
}

// Listen for cartUpdated events from cart.js
document.addEventListener("cartUpdated", updateCartIconCount);

// Update global articonnect object with additional functions
Object.assign(window.articonnect, {
  API_BASE_URL: window.API_BASE_URL,
  checkSessionAndUpdateUI,
  updateHeaderUI,
  logout,
  updateCartIconCount,
});
