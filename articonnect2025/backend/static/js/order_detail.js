/**
 * ArtiConnect - Order Detail Page JavaScript
 * Handles all interactive functionality for the order detail page.
 */

document.addEventListener("DOMContentLoaded", () => {
  console.log("[order_detail.js] Order Detail page JavaScript loaded.");

  // Initialize the page
  initOrderDetailPage();

  // Add event listeners
  setupEventListeners();
});

/**
 * Initialize the order detail page
 */
function initOrderDetailPage() {
  // Enhance status badges with appropriate icons
  enhanceStatusBadges();

  // Format dates if needed
  formatDates();

  // Add animation classes
  addAnimationClasses();
}

/**
 * Set up event listeners for interactive elements
 */
function setupEventListeners() {
  // Help button in the order actions
  const helpButton = document.querySelector(".order-actions .btn--primary");
  if (helpButton) {
    helpButton.addEventListener("click", (e) => {
      // You can add custom behavior here if needed
      console.log("[order_detail.js] Help button clicked");
    });
  }
}

/**
 * Enhance status badges with appropriate icons based on status
 */
function enhanceStatusBadges() {
  const statusBadge = document.querySelector(".status-badge");
  if (!statusBadge) return;

  const status = statusBadge.classList.toString().match(/status-([a-z-]+)/);
  if (!status) return;

  const statusClass = status[1];
  let iconClass = "fa-circle-check";

  // Choose the appropriate icon based on status
  switch (statusClass) {
    case "pending":
      iconClass = "fa-clock";
      break;
    case "confirmed":
      iconClass = "fa-circle-check";
      break;
    case "shipped":
    case "expédiée":
      iconClass = "fa-truck";
      break;
    case "delivered":
    case "livrée":
      iconClass = "fa-box-check";
      break;
    case "cancelled":
    case "annulée":
      iconClass = "fa-ban";
      break;
    default:
      iconClass = "fa-circle-info";
  }

  // Find the icon element and update its class
  const iconElement = statusBadge.querySelector("i");
  if (iconElement) {
    iconElement.className = `fas ${iconClass} me-1`;
  }
}

/**
 * Format dates to be more user-friendly
 */
function formatDates() {
  // No need to implement if using server-side date formatting with Jinja2
  // This function would be useful for dynamically loaded orders
}

/**
 * Add animation classes to various elements for a more engaging UI
 */
function addAnimationClasses() {
  // Add staggered animation to list items
  const items = document.querySelectorAll(".item");
  items.forEach((item, index) => {
    item.style.animationDelay = `${index * 0.1}s`;
  });
}

/**
 * Format price with proper currency symbol and formatting
 * @param {number|string} price - The price to format
 * @returns {string} Formatted price
 */
function formatPrice(price) {
  if (typeof price !== "number") {
    price = parseFloat(price) || 0;
  }
  return price.toFixed(2).replace(".", ",") + " CAD";
}
