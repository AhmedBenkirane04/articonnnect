/**
 * ArtiConnect - Artisan Common JavaScript
 * Handles shared functionality across all artisan pages
 */

document.addEventListener("DOMContentLoaded", function () {
  // Initialize common UI components for all artisan pages
  initDashboardUI(); // Sidebar, dropdowns etc.

  // Initialize scheduled task to update product popularity every 24 hours
  initPopularityUpdateScheduler();
});

/**
 * Initialize the scheduler to update product popularity periodically
 */
function initPopularityUpdateScheduler() {
  // Check if we're on any artisan page
  if (document.querySelector(".sidebar")) {
    // Update product popularity once when page loads
    updateProductPopularity();

    // Then set a timer to update every 24 hours (86400000 ms)
    // For demo purposes, we'll use a shorter interval in real life
    setInterval(updateProductPopularity, 86400000);

    // Add a button to manually update popularity if we're on the products page
    if (document.querySelector(".products-header")) {
      const actionsContainer = document.querySelector(".page-actions");
      if (actionsContainer) {
        const updateButton = document.createElement("button");
        updateButton.className = "btn btn--secondary update-popularity-btn";
        updateButton.innerHTML =
          '<i class="fas fa-star"></i> Mettre à jour la popularité';
        updateButton.addEventListener("click", async function () {
          this.disabled = true;
          this.innerHTML =
            '<i class="fas fa-spinner fa-spin"></i> Mise à jour...';
          await updateProductPopularity();
          this.disabled = false;
          this.innerHTML = '<i class="fas fa-star"></i> Popularité mise à jour';
          setTimeout(() => {
            this.innerHTML =
              '<i class="fas fa-star"></i> Mettre à jour la popularité';
          }, 3000);
        });

        actionsContainer.appendChild(updateButton);
      }
    }
  }
}

/**
 * Function to update product popularity via API
 */
async function updateProductPopularity() {
  try {
    const response = await fetch(
      "http://localhost:5000/api/products/update_popularity",
      {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const result = await response.json();
    console.log("Popularity update result:", result);
    return result;
  } catch (error) {
    console.error("Error updating product popularity:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Initialize common dashboard UI components
 */
function initDashboardUI() {
  // Initialize sidebar toggle for mobile
  const menuToggle = document.querySelector(".menu-toggle");
  const sidebar = document.querySelector(".sidebar");

  if (menuToggle && sidebar) {
    menuToggle.addEventListener("click", function () {
      sidebar.classList.toggle("active");
    });
  }

  // Initialize dropdowns
  initDropdowns();
}

/**
 * Initialize dropdown menus
 */
function initDropdowns() {
  // User dropdown
  const userMenu = document.querySelector(".user-menu");
  const userMenuBtn = document.querySelector(".user-menu-btn");

  if (userMenu && userMenuBtn) {
    userMenuBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      userMenu.classList.toggle("active");
    });
  }

  // Close dropdowns when clicking elsewhere
  document.addEventListener("click", function (e) {
    if (!e.target.closest(".user-menu")) {
      if (userMenu) userMenu.classList.remove("active");
    }
  });
}

// Removed duplicated inventory functions (initInventoryManagement, updateProductStock, fetchArtisanInventoryData, populateInventoryTable)
// This logic now resides solely in js/artisan_inventory.js
