/**
 * ArtiConnect - Artisan Profile Page JavaScript
 * Handles fetching, displaying, and updating artisan profile information.
 */

document.addEventListener("DOMContentLoaded", function () {
  // Verify authentication first
  checkAuthStatus().then((authStatus) => {
    console.log("Auth status check for profile page:", authStatus);
    if (authStatus.isLoggedIn && authStatus.user?.role === "artisan") {
      // Only initialize profile page if authenticated as artisan
      console.log("User authenticated as artisan, loading profile data");
      loadProfileData();
      initEditToggles();
      initFormSubmissions();
    } else {
      // Not authenticated as artisan, show login prompt
      displayLoginPrompt();
    }
  });
});

/**
 * Checks authentication status with the server
 * @returns {Promise<{isLoggedIn: boolean, user: object|null}>}
 */
async function checkAuthStatus() {
  try {
    const response = await fetch(`${window.API_BASE_URL}/check_session`, {
      // Use window.API_BASE_URL for consistency
      credentials: "include",
    });

    if (!response.ok) {
      console.error(`Session check failed: ${response.status}`);
      throw new Error(`Session check failed: ${response.status}`);
    }

    const data = await response.json();
    console.log("Auth check result:", data);
    return data;
  } catch (error) {
    console.error("Error checking auth status:", error);
    return { isLoggedIn: false, user: null };
  }
}

let currentProfileData = {}; // Store fetched data globally for easy access

/**
 * Fetches profile data from the backend and populates the view modes.
 */
async function loadProfileData() {
  // First ensure we're authenticated
  const authStatus = await checkAuthStatus();
  if (!authStatus.isLoggedIn || authStatus.user?.role !== "artisan") {
    displayLoginPrompt();
    return;
  }

  try {
    // Show loading indicator
    const mainContent = document.querySelector(".dashboard-content");
    if (mainContent) {
      const sections = mainContent.querySelectorAll(".profile-section");
      sections.forEach((section) => {
        section.classList.add("loading");
        const loadingEl = document.createElement("div");
        loadingEl.className = "loading-indicator";
        loadingEl.innerHTML =
          '<i class="fas fa-spinner fa-spin"></i> Chargement...';
        section.appendChild(loadingEl);
      });
    }

    console.log("Fetching profile data from backend...");
    const response = await fetch(`${window.API_BASE_URL}/artisan/profile`, {
      credentials: "include", // Include session cookies
    });
    console.log("Profile API response status:", response.status);

    // Remove loading indicators
    if (mainContent) {
      const sections = mainContent.querySelectorAll(".profile-section");
      sections.forEach((section) => {
        section.classList.remove("loading");
        const loadingEl = section.querySelector(".loading-indicator");
        if (loadingEl) loadingEl.remove();
      });
    }

    if (!response.ok) {
      if (response.status === 403 || response.status === 401) {
        // Session might have expired, clear localStorage as well
        console.log(
          "Authentication error detected, clearing localStorage and displaying login prompt"
        );
        localStorage.removeItem("articonnect_user");
        displayLoginPrompt();
        return;
      } else {
        const errorText = await response.text();
        console.error("Error response body:", errorText);
        throw new Error(`Erreur HTTP: ${response.status}`);
      }
    }

    currentProfileData = await response.json();
    console.log("Profile data loaded:", currentProfileData);

    // Ensure we have all the necessary fields to prevent errors
    if (!currentProfileData.telephone) {
      currentProfileData.telephone = "";
    }
    if (!currentProfileData.adresse) {
      currentProfileData.adresse = {
        rue: "",
        ville: "",
        code_postal: "",
        pays: "",
      };
    }

    // Extract specialties from bio or other relevant field if present
    if (
      !currentProfileData.specialties &&
      document.querySelector(".specialties .tags-container")
    ) {
      // Get all existing specialties from the DOM
      const tags = document.querySelectorAll(
        ".specialties .tags-container .tag"
      );
      if (tags.length > 0) {
        currentProfileData.specialties = Array.from(tags)
          .map((tag) => tag.textContent)
          .join(", ");
      }
    }

    // Populate all view sections
    populateBasicInfoView(currentProfileData);
    populateBioView(currentProfileData);
    populateAddressView(currentProfileData);
    // Portfolio functionality removed as requested
    populateProfileCategoryDropdown(); // Fetch and populate categories for the form
  } catch (error) {
    console.error("Erreur lors du chargement du profil:", error);
    // Display error message to the user
    const mainContent = document.querySelector(".dashboard-content");
    if (mainContent) {
      mainContent.innerHTML = `<p class="error-message">Impossible de charger les informations du profil. Veuillez réessayer plus tard. (${error.message})</p>`;
    }
  }
}

/**
 * Populates the Basic Info section in view mode.
 */
function populateBasicInfoView(data) {
  // Find the section containing the basic info form in a browser-compatible way
  const allSections = document.querySelectorAll(".profile-section");
  let section = null;

  for (const s of allSections) {
    if (s.querySelector("#basic-info-form")) {
      section = s;
      break;
    }
  }

  if (!section) {
    console.error("Could not find basic info section");
    return;
  }

  const viewMode = section.querySelector(".view-mode");

  // Safely access nested data
  const fullName = `${data.prenom || ""} ${data.nom || ""}`.trim();
  const businessName = data.nom_entreprise || "Non spécifié";
  const email = data.email || "Non spécifié";
  // Phone field removed as requested
  const category = data.categorie_nom || "Non spécifiée";
  const since = data.artisan_depuis || "Non spécifié";
  // Photo removed as requested
  // Find all info groups for safer targeting
  const infoGroups = viewMode.querySelectorAll(".profile-details .info-group");

  // Populate each field by finding the appropriate label
  for (let i = 0; i < infoGroups.length; i++) {
    const label = infoGroups[i].querySelector(".info-label");
    const valueElement = infoGroups[i].querySelector(".info-value");

    if (!label || !valueElement) continue;

    const labelText = label.textContent.toLowerCase();

    if (labelText.includes("nom")) {
      valueElement.textContent = fullName;
    } else if (labelText.includes("entreprise")) {
      valueElement.textContent = businessName;
    } else if (labelText.includes("email")) {
      valueElement.textContent = email;
    } else if (labelText.includes("catégorie")) {
      valueElement.textContent = category;
    } else if (labelText.includes("artisan depuis")) {
      valueElement.textContent = since;
    }
  }
}

/**
 * Populates the Bio section in view mode.
 */
function populateBioView(data) {
  // Find the section containing the bio form in a browser-compatible way
  const allSections = document.querySelectorAll(".profile-section");
  let section = null;

  for (const s of allSections) {
    if (s.querySelector("#bio-form")) {
      section = s;
      break;
    }
  }

  if (!section) {
    console.error("Could not find bio section");
    return;
  }

  const viewMode = section.querySelector(".view-mode");

  const bioText = data.bio || "Aucune description fournie.";
  const specialties = data.specialties || ""; // Get specialties if available

  viewMode.querySelector(".bio-text").textContent = bioText;

  // Populate specialties tags
  const tagsContainer = viewMode.querySelector(".specialties .tags-container");
  if (tagsContainer) {
    tagsContainer.innerHTML = ""; // Clear existing tags

    // Handle specialties as comma-separated string
    if (typeof specialties === "string" && specialties) {
      specialties.split(",").forEach((spec) => {
        const tag = document.createElement("span");
        tag.className = "tag";
        tag.textContent = spec.trim();
        tagsContainer.appendChild(tag);
      });
    }
  }
}

/**
 * Populates the Address section in view mode.
 */
function populateAddressView(data) {
  // Find the section containing the address form in a browser-compatible way
  const allSections = document.querySelectorAll(".profile-section");
  let section = null;

  for (const s of allSections) {
    if (s.querySelector("#address-form")) {
      section = s;
      break;
    }
  }

  if (!section) {
    console.error("Could not find address section");
    return;
  }

  const viewMode = section.querySelector(".view-mode");

  // Handle both formats - nested adresse object or flat structure
  const address = data.adresse || {};

  // Get all info groups for safer targeting
  const infoGroups = viewMode.querySelectorAll(".info-group");

  // Find street info group and update it
  const streetGroup = Array.from(infoGroups).find(
    (group) =>
      group.querySelector(".info-label").textContent.includes("Rue") ||
      group.querySelector(".info-label").textContent.includes("Adresse")
  );
  if (streetGroup) {
    streetGroup.querySelector(".info-value").textContent =
      address.rue || "Non spécifiée";
  }

  // Find city info group and update it
  const cityGroup = Array.from(infoGroups).find((group) =>
    group.querySelector(".info-label").textContent.includes("Ville")
  );
  if (cityGroup) {
    cityGroup.querySelector(".info-value").textContent =
      address.ville || "Non spécifiée";
  }

  // Find postal code info group and update it
  const postalGroup = Array.from(infoGroups).find(
    (group) =>
      group.querySelector(".info-label").textContent.includes("Code") ||
      group.querySelector(".info-label").textContent.includes("Postal")
  );
  if (postalGroup) {
    postalGroup.querySelector(".info-value").textContent =
      address.code_postal || "Non spécifié";
  }

  // Find country info group and update it
  const countryGroup = Array.from(infoGroups).find((group) =>
    group.querySelector(".info-label").textContent.includes("Pays")
  );
  if (countryGroup) {
    countryGroup.querySelector(".info-value").textContent =
      address.pays || "Non spécifié";
  }

  // Find phone info group and update it if it exists in the address section
  const phoneGroup = Array.from(infoGroups).find((group) =>
    group.querySelector(".info-label").textContent.includes("Téléphone")
  );
  if (phoneGroup && data.telephone) {
    phoneGroup.querySelector(".info-value").textContent = data.telephone;
  }
}

/**
 * Populates the Basic Info form in edit mode.
 */
function populateBasicInfoForm(data) {
  const form = document.getElementById("basic-info-form");
  if (!form) return;

  form.querySelector("#first-name").value = data.prenom || "";
  form.querySelector("#last-name").value = data.nom || "";
  form.querySelector("#business-name").value = data.nom_entreprise || "";
  form.querySelector("#email").value = data.email || "";
  form.querySelector("#main-category").value = data.categorie_nom || ""; // Use category name/code

  // Set the artisan-since dropdown value
  const artisanSinceSelect = form.querySelector("#artisan-since");
  if (artisanSinceSelect && data.artisan_depuis) {
    // Try to find an option with the matching value
    const option = Array.from(artisanSinceSelect.options).find(
      (opt) => opt.value === data.artisan_depuis
    );
    if (option) {
      option.selected = true;
    }
  }
}

/**
 * Populates the Bio form in edit mode.
 */
function populateBioForm(data) {
  const form = document.getElementById("bio-form");
  if (!form) return;

  form.querySelector("#bio-text").value = data.bio || "";
  form.querySelector("#specialties").value = data.specialties || "";
}

/**
 * Populates the Address form in edit mode.
 */
function populateAddressForm(data) {
  const form = document.getElementById("address-form");
  if (!form) return;
  const address = data.adresse || {};

  form.querySelector("#street").value = address.rue || "";
  form.querySelector("#city").value = address.ville || "";
  form.querySelector("#postal-code").value = address.code_postal || "";
  form.querySelector("#country").value = address.pays || "";

  // Make sure phone is populated from the current profile data
  const phoneInput = form.querySelector("#phone");
  if (phoneInput) {
    phoneInput.value = data.telephone || "";
  }
}

/**
 * Fetches available categories and populates the dropdown in the profile form.
 */
async function populateProfileCategoryDropdown() {
  const categorySelect = document.getElementById("main-category");
  if (!categorySelect) return;

  try {
    // Using the same filters endpoint as the product listing page
    const response = await fetch(`${window.API_BASE_URL}/filters`, {
      // Use API_BASE_URL
      credentials: "include",
    }); // Use absolute URL
    if (!response.ok) {
      throw new Error(`Failed to fetch categories: ${response.status}`);
    }
    const data = await response.json();
    const categories = data.categories || [];

    if (categories.length === 0) {
      categorySelect.innerHTML = '<option value="">Aucune catégorie</option>';
      return;
    }

    // Clear existing options (if any, besides a potential placeholder)
    categorySelect.innerHTML =
      '<option value="">Sélectionner une catégorie</option>';

    categories.forEach((cat) => {
      const option = document.createElement("option");
      // Use category NAME as value here, as the backend PUT expects the name
      option.value = cat.nom;
      option.textContent = cat.nom;
      // Select the option if it matches the current profile data
      if (currentProfileData && cat.nom === currentProfileData.categorie_nom) {
        option.selected = true;
      }
      categorySelect.appendChild(option);
    });
  } catch (error) {
    console.error("Error fetching/populating profile categories:", error);
    categorySelect.innerHTML = '<option value="">Erreur chargement</option>';
  }
}

/**
 * Initializes the toggle functionality between view and edit modes for each section.
 */
function initEditToggles() {
  const profileSections = document.querySelectorAll(".profile-section");

  profileSections.forEach((section) => {
    const editBtn = section.querySelector(".edit-section-btn");
    const cancelBtn = section.querySelector(".cancel-edit-btn");
    const viewMode = section.querySelector(".view-mode");
    const editMode = section.querySelector(".edit-mode");
    const form = editMode?.querySelector("form"); // Get the form inside edit mode

    if (editBtn && cancelBtn && viewMode && editMode) {
      // --- Edit Button Click ---
      editBtn.addEventListener("click", () => {
        // Populate the form before showing it
        const formId = editMode.querySelector("form")?.id;
        if (formId === "basic-info-form")
          populateBasicInfoForm(currentProfileData);
        if (formId === "bio-form") populateBioForm(currentProfileData);
        if (formId === "address-form") populateAddressForm(currentProfileData);
        // Add other forms here (security) if implemented

        viewMode.classList.add("hidden");
        editMode.classList.remove("hidden");
      });

      // --- Cancel Button Click ---
      cancelBtn.addEventListener("click", () => {
        editMode.classList.add("hidden");
        viewMode.classList.remove("hidden");
        // Optionally reset form fields to original values if needed,
        // but repopulating on edit click is usually sufficient.
      });

      // --- Specific listeners for basic-info section ---
      // Photo functionality removed as requested
    }
  });
}
// --- Photo Upload Handling ---
// Photo functionality removed as requested

/**
 * Initializes form submission handlers for each editable section.
 */
function initFormSubmissions() {
  handleFormSubmit(
    "basic-info-form",
    (formData) => {
      // Only send data relevant to the basic info form
      return {
        firstName: formData.get("firstName"),
        lastName: formData.get("lastName"),
        businessName: formData.get("businessName"),
        email: formData.get("email"),
        mainCategory: formData.get("mainCategory"),
        // artisanSince removed from template, no need to send
      };
    },
    populateBasicInfoView
  ); // Function to update view after save

  handleFormSubmit(
    "bio-form",
    (formData) => {
      // Only send data relevant to the bio form
      return {
        bioText: formData.get("bioText"),
        specialties: formData.get("specialties"),
      };
    },
    populateBioView
  );

  handleFormSubmit(
    "address-form",
    (formData) => {
      // Only send data relevant to the address form
      return {
        street: formData.get("street"),
        // street2 is not directly sent, handle if needed by backend logic
        city: formData.get("city"),
        postalCode: formData.get("postalCode"), // Use name attribute, not ID
        country: formData.get("country"),
        phone: formData.get("phone") || currentProfileData.telephone || "", // Include phone if it's part of address update
      };
    },
    populateAddressView
  );

  // Add handlers for security forms later
}

// Photo upload and delete functions removed as photo functionality is no longer needed

/**
 * Generic function to handle form submission via PUT request.
 * @param {string} formId - The ID of the form element.
 * @param {function} dataMapper - Function to map FormData to the JSON payload for the API.
 * @param {function} viewUpdater - Function to call to update the view mode after successful save.
 */
async function handleFormSubmit(formId, dataMapper, viewUpdater) {
  const form = document.getElementById(formId);
  if (!form) {
    console.error(`Form with ID ${formId} not found`);
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    console.log(`Form ${formId} submitted`);
    const section = form.closest(".profile-section");
    const viewMode = section?.querySelector(".view-mode");
    const editMode = section?.querySelector(".edit-mode");
    const saveBtn = form.querySelector(".save-btn");
    const originalBtnText = saveBtn ? saveBtn.innerHTML : "Enregistrer";

    // Create and append a status message
    const statusMsg = document.createElement("div");
    statusMsg.className = "status-message";
    if (section) {
      const existingStatus = section.querySelector(".status-message");
      if (existingStatus) existingStatus.remove();
      statusMsg.textContent = "Mise à jour en cours...";
      section.appendChild(statusMsg);
    }

    // Disable button and show spinner
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML =
        '<i class="fas fa-spinner fa-spin"></i> Sauvegarde...';
    }

    try {
      // Collect and validate form data
      const formData = new FormData(form);
      const jsonData = dataMapper(formData);

      // Validate required fields
      if (!jsonData) {
        throw new Error("Données de formulaire invalides");
      }

      console.log(`Submitting ${formId} data:`, jsonData);

      // --- Frontend Validation ---
      if (formId === "basic-info-form" && !jsonData.mainCategory) {
        alert("Veuillez sélectionner une catégorie principale.");
        // Re-enable button and remove status message
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = originalBtnText;
        }
        if (section) {
          const statusElement = section.querySelector(".status-message");
          if (statusElement) statusElement.remove();
        }
        return; // Stop submission
      }
      // --- End Frontend Validation ---

      // Verify still authenticated
      const authStatus = await checkAuthStatus();
      if (!authStatus.isLoggedIn || authStatus.user?.role !== "artisan") {
        displayLoginPrompt();
        return;
      }

      // Make API request
      console.log("Sending profile data to server:", jsonData);
      const response = await fetch(
        `${window.API_BASE_URL}/artisan/profile`, // Use API_BASE_URL
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify(jsonData),
        }
      );

      // Parse response safely
      let result;
      try {
        const responseText = await response.text();
        result = responseText ? JSON.parse(responseText) : {};
        console.log(`Response received for ${formId}:`, result);
      } catch (parseError) {
        console.error("Error parsing response:", parseError);
        result = {};
      }

      // Handle errors
      if (!response.ok) {
        console.error(`Server error (${response.status}):`, result);

        if (response.status === 403 || response.status === 401) {
          console.log("Authentication error, clearing localStorage");
          localStorage.removeItem("articonnect_user");
          displayLoginPrompt();
          return;
        }

        throw new Error(result.error || `Erreur HTTP: ${response.status}`);
      }

      // Success handling
      console.log(`Form ${formId} data saved successfully`);
      alert("Informations mises à jour avec succès !");

      // Reload data and update UI
      await loadProfileData();

      if (viewUpdater && typeof viewUpdater === "function") {
        viewUpdater(currentProfileData);
      }

      // Switch back to view mode
      if (editMode && viewMode) {
        editMode.classList.add("hidden");
        viewMode.classList.remove("hidden");
      }
    } catch (error) {
      // Handle all errors
      console.error(`Erreur lors de la mise à jour (${formId}):`, error);
      alert(`Erreur: ${error.message}`);
    } finally {
      // Always clean up
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = originalBtnText;
      }

      // Remove status message
      if (section) {
        const statusElement = section.querySelector(".status-message");
        if (statusElement) statusElement.remove();
      }
    }
  });
}

/**
 * Displays a login prompt when the user is not authenticated or has insufficient permissions
 */
function displayLoginPrompt() {
  const mainContent = document.querySelector(".dashboard-content");
  if (!mainContent) return;

  const message =
    "Vous devez être connecté en tant qu'artisan pour accéder à cette page.";
  const loginPrompt = `
    <div class="auth-prompt">
      <p>${message}</p>
      <div class="auth-actions">
        <a href="/login" class="btn btn--primary">Se connecter</a>
        <a href="/register" class="btn btn--outline">S'inscrire</a>
      </div>
    </div>
  `;

  mainContent.innerHTML = loginPrompt;

  // Add some basic styling if not already in CSS
  const style = document.createElement("style");
  style.textContent = `
    .auth-prompt {
      text-align: center;
      padding: 2rem;
      margin: 2rem auto;
      max-width: 500px;
      background-color: #f9f9f9;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    }
    .auth-prompt p {
      margin-bottom: 1.5rem;
      font-size: 1.1rem;
    }
    .auth-actions {
      display: flex;
      justify-content: center;
      gap: 1rem;
    }
  `;

  document.head.appendChild(style);
}
