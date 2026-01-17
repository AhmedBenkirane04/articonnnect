/**
 * ArtiConnect - Client Profile Page JavaScript
 * Handles functionality for the client profile page
 */

// Use the global API_BASE_URL defined in main.js
// const API_BASE_URL = window.API_BASE_URL; // Already accessible globally

document.addEventListener("DOMContentLoaded", function () {
  // Vérifier le statut de connexion et charger les données utilisateur depuis l'API
  loadAndDisplayProfileData(); // Renamed function

  // Initialiser les bascules de mode édition/vue
  initEditToggles();

  // Initialiser les soumissions de formulaire
  initProfileForms();
});

/**
 * Fetches profile data from the API and populates the page.
 */
async function loadAndDisplayProfileData() {
  // Check session first (important for security and getting user context)
  try {
    const sessionResponse = await fetch(
      `${window.API_BASE_URL}/check_session`,
      {
        method: "GET",
        credentials: "include", // Add credentials
        headers: {
          Accept: "application/json",
          "Cache-Control": "no-cache", // Prevent caching issues
        },
        credentials: "include",
      }
    );

    if (!sessionResponse.ok) {
      throw new Error(
        `Session check failed with status: ${sessionResponse.status}`
      );
    }

    const sessionData = await sessionResponse.json();

    // If not logged in or not a client, redirect appropriately
    if (!sessionData.isLoggedIn) {
      console.log("User not logged in, redirecting to login.");
      localStorage.removeItem("articonnect_user");
      window.location.href = "/login";
      return;
    }

    // Handle different user roles
    if (sessionData.user?.role !== "client") {
      console.log("User is not a client, redirecting to appropriate profile.");
      // If user is an artisan, redirect to artisan profile
      if (sessionData.user?.role === "artisan") {
        window.location.href = "/artisan/profile";
      } else {
        // For any other role, just go to home
        window.location.href = "/";
      }
      return;
    }

    // Now fetch detailed profile data for client
    const profileResponse = await fetch(
      `${window.API_BASE_URL}/client/profile`,
      {
        method: "GET",
        credentials: "include", // Add credentials
        headers: {
          Accept: "application/json",
          "Cache-Control": "no-cache", // Prevent caching issues
        },
        credentials: "include", // Send session cookie
      }
    );

    if (!profileResponse.ok) {
      // Extract detailed error information if available
      const errorData = await profileResponse.json().catch((e) => null);

      console.error("Profile API error details:", {
        status: profileResponse.status,
        errorData: errorData,
      });

      // Check specifically for database column errors
      if (
        errorData &&
        errorData.details &&
        (errorData.details.includes("Unknown column") ||
          errorData.details.includes("date_creation"))
      ) {
        console.error("Database schema issue detected:", errorData.details);
        // Continue with minimal profile data rather than throwing an error
        const fallbackProfile = {
          id: sessionData.user?.id,
          prenom: sessionData.user?.prenom || "",
          nom: sessionData.user?.nom || "",
          email: sessionData.user?.email || "",
          role: sessionData.user?.role || "client",
        };

        // Important: Actually use this fallback data
        populateProfileFields(fallbackProfile);

        // Update local storage with this fallback data
        localStorage.setItem(
          "articonnect_user",
          JSON.stringify({ ...fallbackProfile, type: fallbackProfile.role })
        );

        return; // Exit early since we've already populated fields
      }
      // Handle other database errors
      else if (
        errorData &&
        errorData.error &&
        (errorData.error.includes("database") ||
          errorData.error.includes(
            "Failed to fetch client profile due to database issue"
          ))
      ) {
        throw new Error(
          `Erreur lors du chargement de votre profil: ${
            errorData.details ||
            "Failed to fetch client profile due to database issue"
          }`
        );
      } else if (profileResponse.status === 403) {
        if (errorData && errorData.error) {
          throw new Error(`Accès refusé: ${errorData.error}`);
        } else {
          throw new Error(
            "Accès refusé. Vous n'avez pas les permissions requises."
          );
        }
      } else if (profileResponse.status === 401) {
        throw new Error(
          "Session expirée ou invalide. Veuillez vous reconnecter."
        );
      } else {
        throw new Error(
          `Erreur lors du chargement du profil: ${
            errorData?.error || profileResponse.statusText
          }`
        );
      }
    }

    try {
      const userProfile = await profileResponse.json();

      // Ensure userProfile has the minimum required fields
      if (!userProfile || !userProfile.email) {
        console.warn("Incomplete profile data received:", userProfile);

        // Create a safe profile with data from session if available
        const safeProfile = {
          id: sessionData.user?.id || userProfile?.id,
          prenom: userProfile?.prenom || sessionData.user?.prenom || "",
          nom: userProfile?.nom || sessionData.user?.nom || "",
          email: userProfile?.email || sessionData.user?.email || "",
          role: userProfile?.role || sessionData.user?.role || "client",
        };

        // Update local storage with enhanced data
        localStorage.setItem(
          "articonnect_user",
          JSON.stringify({ ...safeProfile, type: safeProfile.role })
        );

        populateProfileFields(safeProfile);
      } else {
        // Normal flow with complete data
        localStorage.setItem(
          "articonnect_user",
          JSON.stringify({ ...userProfile, type: userProfile.role })
        );

        populateProfileFields(userProfile);
      }
    } catch (parseError) {
      console.error("Error parsing profile data:", parseError);

      // Use session data as fallback
      const fallbackProfile = {
        id: sessionData.user?.id,
        prenom: sessionData.user?.prenom || "",
        nom: sessionData.user?.nom || "",
        email: sessionData.user?.email || "",
        role: sessionData.user?.role || "client",
      };

      populateProfileFields(fallbackProfile);
    }
  } catch (error) {
    console.error("Error loading profile data:", error);

    // Extract session info if it was included in the error
    let sessionInfo = "";
    if (error.sessionInfo) {
      sessionInfo = `\nSession info: ${JSON.stringify(error.sessionInfo)}`;
      console.log("Session information from error:", error.sessionInfo);
    }

    // Log additional diagnostic information
    console.log(
      "Current localStorage user data:",
      localStorage.getItem("articonnect_user")
    );

    // Show more user-friendly error message
    alert(
      `Erreur lors du chargement de votre profil: ${error.message}\nVeuillez réessayer ou vous reconnecter.`
    );

    // Don't immediately remove user data and redirect on all errors
    // Only do this for authentication/permission errors
    if (
      error.message.includes("Accès refusé") ||
      error.message.includes("Session expirée") ||
      error.message.includes("permissions") ||
      error.message.includes("403") ||
      error.message.includes("401")
    ) {
      console.log(
        "Authentication/permission error detected - redirecting to login"
      );
      localStorage.removeItem("articonnect_user");
      window.location.href = "/login";
    }
  }
}

/**
 * Populates the profile page fields with user data.
 * @param {object} user - The user profile object from the API.
 */
function populateProfileFields(user) {
  // Make sure user object exists to prevent errors
  if (!user) {
    console.error("No user data provided to populateProfileFields");
    return;
  }

  // Ensure user data is complete with fallbacks for missing fields - include ONLY fields that exist in the database
  const userData = {
    prenom: user.prenom || "",
    nom: user.nom || "",
    email: user.email || "",
  };

  // Populate sidebar user info
  const sidebarUserName = document.querySelector(
    ".dashboard-sidebar .user-name"
  );
  const sidebarUserEmail = document.querySelector(
    ".dashboard-sidebar .user-email"
  );

  // Use safe data with fallbacks
  if (sidebarUserName)
    sidebarUserName.textContent = `${userData.prenom} ${userData.nom}`.trim();
  if (sidebarUserEmail) sidebarUserEmail.textContent = userData.email || "-";

  // Populate Personal Info View Mode
  const infoView = document.querySelector(".profile-info.view-mode");
  if (infoView) {
    // Safely access DOM elements with try/catch to avoid errors
    try {
      const prenomEl = infoView.querySelector(
        ".info-group:nth-child(1) .info-value"
      );
      const nomEl = infoView.querySelector(
        ".info-group:nth-child(2) .info-value"
      );
      const emailEl = infoView.querySelector(
        ".info-group:nth-child(3) .info-value"
      );

      // Set values with fallbacks
      if (prenomEl) prenomEl.textContent = userData.prenom || "-";
      if (nomEl) nomEl.textContent = userData.nom || "-";
      if (emailEl) emailEl.textContent = userData.email || "-";
    } catch (e) {
      console.error("Error populating profile view fields:", e);
    }
  }

  // Populate Personal Info Edit Form
  const infoForm = document.getElementById("personal-info-form");
  if (infoForm) {
    try {
      const firstNameInput = infoForm.querySelector("#first-name");
      const lastNameInput = infoForm.querySelector("#last-name");
      const emailInput = infoForm.querySelector("#email");

      // Set values with fallbacks
      if (firstNameInput) firstNameInput.value = userData.prenom || "";
      if (lastNameInput) lastNameInput.value = userData.nom || "";
      if (emailInput) emailInput.value = userData.email || "";
    } catch (e) {
      console.error("Error populating profile edit form:", e);
    }
  }

  // TODO: Populate Preferences View/Edit Modes if that section is re-added and API provides data
}

/**
 * Initialize toggle functionality between view and edit modes for profile sections.
 */
function initEditToggles() {
  const profileSections = document.querySelectorAll(".profile-section");

  profileSections.forEach((section) => {
    const editBtn = section.querySelector(".edit-section-btn");
    const cancelBtn = section.querySelector(".cancel-edit-btn");
    const viewMode = section.querySelector(".view-mode");
    const editMode = section.querySelector(".edit-mode");

    if (editBtn && cancelBtn && viewMode && editMode) {
      editBtn.addEventListener("click", () => {
        viewMode.classList.add("hidden");
        editMode.classList.remove("hidden");
        editBtn.style.display = "none"; // Masquer le bouton d'édition lors de l'édition
      });

      cancelBtn.addEventListener("click", () => {
        editMode.classList.add("hidden");
        viewMode.classList.remove("hidden");
        editBtn.style.display = ""; // Afficher à nouveau le bouton d'édition
        // Optionnel : Réinitialiser les champs du formulaire aux valeurs d'origine si nécessaire
      });
    }
  });
}

/**
 * Initialize form submission handlers for profile updates.
 */
function initProfileForms() {
  const personalInfoForm = document.getElementById("personal-info-form");
  // const preferencesForm = document.getElementById("preferences-form"); // Removed as section is removed

  // --- Personal Info Form ---
  if (personalInfoForm) {
    personalInfoForm.addEventListener("submit", async function (e) {
      // Added async
      e.preventDefault();
      const saveBtn = this.querySelector(".save-btn");
      const originalBtnText = saveBtn.innerHTML;
      saveBtn.disabled = true;
      saveBtn.innerHTML =
        '<i class="fas fa-spinner fa-spin"></i> Enregistrement...';

      // Get updated values - include ONLY fields that exist in the database schema
      const payload = {
        prenom: this.querySelector("#first-name").value.trim(),
        nom: this.querySelector("#last-name").value.trim(),
        email: this.querySelector("#email").value.trim(),
      };

      try {
        const response = await fetch(`${window.API_BASE_URL}/client/profile`, {
          method: "PUT",
          credentials: "include", // Add credentials
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          credentials: "include", // Send session cookie
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(
            errorData.error || `HTTP error! status: ${response.status}`
          );
        }

        const updatedUser = await response.json();

        // Update UI with fresh data from response
        populateProfileFields(updatedUser);

        // Update localStorage (optional, but good for consistency)
        localStorage.setItem(
          "articonnect_user",
          JSON.stringify({ ...updatedUser, type: updatedUser.role })
        );

        // Switch back to view mode
        const section = this.closest(".profile-section");
        section.querySelector(".edit-mode").classList.add("hidden");
        section.querySelector(".view-mode").classList.remove("hidden");
        section.querySelector(".edit-section-btn").style.display = "";

        showNotification("Informations personnelles mises à jour.", "success"); // Use a notification function
      } catch (error) {
        console.error("Error updating personal info:", error);
        showNotification(
          `Erreur: ${error.message || "Impossible de mettre à jour."}`,
          "error"
        );
      } finally {
        // Restore button
        saveBtn.disabled = false;
        saveBtn.innerHTML = originalBtnText;
      }
    });
  }

  // --- Preferences Form (Removed) ---
}

// --- Utility Functions ---

/**
 * Formats a date object or string into a French locale string.
 * @param {Date|string} date - The date to format.
 * @returns {string} - Formatted date string or '-'.
 */
function formatDate(date) {
  if (!date) return "-";
  try {
    // Handle both Date objects and date strings (like YYYY-MM-DD)
    const dateObj = date instanceof Date ? date : new Date(date);
    // Check if the date is valid after conversion
    if (isNaN(dateObj.getTime())) return "-";
    // Adjust for potential timezone issues if the date string doesn't include timezone
    // For YYYY-MM-DD, it's often interpreted as UTC midnight. Adding timezone offset can help.
    // const adjustedDate = new Date(dateObj.getTime() + dateObj.getTimezoneOffset() * 60000);

    return dateObj.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch (e) {
    console.error("Error formatting date:", date, e);
    return "-";
  }
}

/**
 * Displays a simple notification message.
 * TODO: Replace with a more robust notification system if available.
 * @param {string} message - The message to display.
 * @param {'success'|'error'|'warning'|'info'} type - The type of notification.
 */
function showNotification(message, type = "info") {
  // Simple alert for now, replace with a better UI element
  alert(`[${type.toUpperCase()}] ${message}`);
  // Removed unreachable code that was causing an error
}
