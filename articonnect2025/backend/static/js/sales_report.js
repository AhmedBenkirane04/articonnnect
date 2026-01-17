document.addEventListener("DOMContentLoaded", () => {
  // Load common elements like the header
  if (typeof loadArtisanHeader === "function") {
    loadArtisanHeader();
  } else {
    console.error(
      "Error: loadArtisanHeader function not found. Make sure artisan_common.js is loaded correctly."
    );
  }

  // --- Get DOM Elements ---
  // Buttons
  const productsReportBtn = document.getElementById("generate-report"); // Correct ID
  const monthlyReportBtn = document.getElementById("generate-monthly-report"); // Correct ID
  const categoriesReportBtn = document.getElementById(
    "generate-categories-report"
  ); // Correct ID

  // Inputs for Product/Category Reports
  const startDateInput = document.getElementById("start-date");
  const endDateInput = document.getElementById("end-date");
  const categoriesStartDateInput = document.getElementById(
    "categories-start-date"
  );
  const categoriesEndDateInput = document.getElementById("categories-end-date");

  // Input for Monthly Report
  const yearSelect = document.getElementById("year-select");

  // Report Display Areas
  const reportTbody = document.getElementById("report-table-body"); // Corrected ID from HTML
  const reportError = document.getElementById("report-error"); // Assuming this exists for errors
  const reportContentDiv = document.getElementById("report-content");
  const reportPeriodTextSpan = document.getElementById("period-text");

  // Summary elements
  const totalProductsSoldSpan = document.getElementById("total-quantity"); // Corrected ID from HTML
  const totalRevenueSpan = document.getElementById("total-revenue"); // Corrected ID from HTML
  const totalOrdersSpan = document.getElementById("total-orders"); // Corrected ID from HTML

  // Chart elements
  const salesChartCanvas = document.getElementById("salesChart"); // Assuming this exists
  let salesChart = null; // To hold the Chart.js instance

  // Set default dates (e.g., last 30 days)
  const today = new Date();
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(today.getDate() - 30);

  // Format dates as YYYY-MM-DD for input fields
  const formatDate = (date) => date.toISOString().split("T")[0];

  // Set default dates for product/category reports
  if (startDateInput) startDateInput.value = formatDate(thirtyDaysAgo);
  if (endDateInput) endDateInput.value = formatDate(today);
  if (categoriesStartDateInput)
    categoriesStartDateInput.value = formatDate(thirtyDaysAgo);
  if (categoriesEndDateInput) categoriesEndDateInput.value = formatDate(today);

  // --- Event Listeners ---
  if (productsReportBtn) {
    productsReportBtn.addEventListener("click", () =>
      fetchSalesReport("products")
    );
  }
  if (monthlyReportBtn) {
    monthlyReportBtn.addEventListener("click", () =>
      fetchSalesReport("monthly")
    );
  }
  if (categoriesReportBtn) {
    categoriesReportBtn.addEventListener("click", () =>
      fetchSalesReport("categories")
    );
  }

  // --- Tab Switching Logic ---
  const tabs = document.querySelectorAll(".tab-btn");
  const reportForms = document.querySelectorAll(".report-form");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      // Deactivate all tabs and forms
      tabs.forEach((t) => t.classList.remove("active"));
      reportForms.forEach((f) => f.classList.remove("active"));

      // Activate clicked tab
      tab.classList.add("active");

      // Activate corresponding form
      const reportType = tab.dataset.reportType;
      const activeForm = document.getElementById(`${reportType}-report-form`);
      if (activeForm) {
        activeForm.classList.add("active");
      }
      // Hide report content when switching tabs until new report is generated
      if (reportContentDiv) reportContentDiv.style.display = "none";
    });
  });

  /**
   * Fetches and displays the sales report based on the selected type and parameters.
   * @param {string} reportType - The type of report ('products', 'monthly', 'categories').
   */
  async function fetchSalesReport(reportType) {
    console.log(`Fetching report of type: ${reportType}`);
    let startDate, endDate, year, apiUrl;
    let periodText = ""; // Text to display report period

    // --- Parameter Validation and API URL Construction ---
    try {
      switch (reportType) {
        case "products":
          apiUrl = `/api/artisan/sales_report?report_type=products`;
          periodText = "Tous les produits";
          break;
        case "monthly":
          year = yearSelect.value;
          if (!year) throw new Error("Veuillez sélectionner une année.");
          // Calculate start and end dates for the entire year
          startDate = `${year}-01-01`; // January 1st of selected year
          endDate = `${year}-12-31`; // December 31st of selected year
          // Changed to use the dedicated monthly endpoint
          apiUrl = `/api/artisan/sales_report/monthly?year=${year}`;
          console.log("Using monthly-specific endpoint:", apiUrl);
          periodText = `Année ${year}`;
          break;
        case "categories":
          // Use the dedicated categories endpoint
          apiUrl = `/api/artisan/sales_report/categories`;
          console.log("Using categories-specific endpoint:", apiUrl);
          periodText = "Toutes les catégories";
          break;
        default:
          throw new Error("Type de rapport non valide.");
      }
    } catch (validationError) {
      displayError(validationError.message);
      return; // Stop if validation fails
    }

    // --- UI Updates: Clear previous results and show loading ---
    if (reportTbody)
      reportTbody.innerHTML =
        '<tr><td colspan="5">Chargement du rapport...</td></tr>'; // Adjusted colspan
    if (reportError) {
      reportError.style.display = "none";
      reportError.textContent = "";
    }
    if (reportContentDiv) reportContentDiv.style.display = "none"; // Hide content area while loading
    resetSummary();
    clearChart();

    // --- API Call ---
    console.log(`Requesting URL: ${apiUrl}`);
    try {
      const response = await fetch(apiUrl, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        credentials: "include", // Send cookies
      });

      console.log(`Response Status: ${response.status}`);
      console.log(`Response OK: ${response.ok}`);

      if (!response.ok) {
        let errorMsg = `Erreur HTTP ${response.status}`;
        try {
          const errorData = await response.json();
          console.error("Error response body:", errorData);
          errorMsg = errorData.error || errorData.message || errorMsg;
        } catch (jsonError) {
          console.error("Could not parse error response as JSON:", jsonError);
          // Attempt to read as text if JSON fails
          try {
            const textError = await response.text();
            console.error("Error response text:", textError);
            errorMsg = textError || errorMsg;
          } catch (textErr) {
            console.error("Could not read error response as text:", textErr);
          }
        }

        // Check for specific auth errors
        if (response.status === 401 || response.status === 403) {
          displayError(
            `Authentification requise ou accès refusé (${response.status}). Veuillez vous reconnecter.`
          );
          // Optionally redirect to login: window.location.href = '/login';
        } else {
          // Use a more generic error message for product/category reports now
          if (reportType === "products" || reportType === "categories") {
            displayError(
              `Erreur lors de la récupération du rapport: ${errorMsg}`
            );
          } else {
            // Keep the original potentially more specific message for monthly if needed
            displayError(
              `Erreur lors de la récupération du rapport: ${errorMsg}`
            );
          }
        }
        // Ensure loading state is cleared even on error before returning
        if (reportTbody)
          reportTbody.innerHTML =
            '<tr><td colspan="5">Impossible de charger le rapport.</td></tr>'; // Adjusted colspan
        resetSummary();
        clearChart();
        return; // Stop execution after handling error
      }

      console.log("Attempting to parse response JSON...");
      const reportData = await response.json();
      console.log("Successfully parsed JSON:", reportData);

      // Add debug logging for category report
      if (
        reportType === "categories" &&
        reportData &&
        reportData.report &&
        reportData.report.length > 0
      ) {
        console.log("CATEGORIES DATA STRUCTURE:");
        console.log(
          "First category item:",
          JSON.stringify(reportData.report[0])
        );
        console.log(
          "Has categorie:",
          reportData.report[0].hasOwnProperty("categorie")
        );
        console.log(
          "Has categorie_nom:",
          reportData.report[0].hasOwnProperty("categorie_nom")
        );
      }

      // Detailed examination of the report structure
      if (reportData && reportData.report && Array.isArray(reportData.report)) {
        console.log(
          `Report data received with ${reportData.report.length} items.`
        );

        // Log the first few items for detailed inspection
        if (reportData.report.length > 0) {
          console.log("DETAILED DATA STRUCTURE:");
          console.log("First item:", JSON.stringify(reportData.report[0]));
          console.log(
            "quantite_vendue type:",
            typeof reportData.report[0].quantite_vendue
          );

          if (reportData.report[0].hasOwnProperty("mois")) {
            console.log("MONTH DATA FOUND:");
            console.log("Value:", reportData.report[0].mois);
            console.log("Type:", typeof reportData.report[0].mois);
            console.log(
              "JSON string:",
              JSON.stringify(reportData.report[0].mois)
            );
          }
        }
        // --- Process Response ---
        // Update UI based on report type and data received
        updateReportUI(reportType, reportData, periodText);
      } else {
        // Handle cases where reportData might be null or missing 'report' array
        console.warn("Report data format unexpected or empty:", reportData);
        displayError("Format de données du rapport inattendu ou vide.");
        if (reportTbody)
          reportTbody.innerHTML =
            '<tr><td colspan="5">Aucune donnée trouvée pour cette période.</td></tr>'; // Adjusted colspan
        resetSummary();
        clearChart();
        if (reportContentDiv) reportContentDiv.style.display = "block"; // Show content area to display "no data" message
        updateReportPeriodDisplay(periodText); // Still show the period attempted
      }
    } catch (error) {
      console.error(
        "Erreur lors de la récupération du rapport des ventes (catch block):",
        error
      );
      displayError(
        `Une erreur réseau ou JavaScript s'est produite: ${error.message}`
      );
      // Ensure loading state is cleared in catch block as well
      if (reportTbody)
        reportTbody.innerHTML =
          '<tr><td colspan="5">Erreur de connexion ou de traitement.</td></tr>'; // Adjusted colspan
      resetSummary();
      clearChart();
    } finally {
      console.log("Fetch process finished (finally block).");
      // Optional: Could double-check if loading message is still present,
      // but the error handling above should cover it.
      // if (reportTbody.innerHTML.includes("Chargement du rapport...")) {
      //    reportTbody.innerHTML = '<tr><td colspan="6">Le chargement a échoué ou aucune donnée.</td></tr>';
      // }
    }
  }

  /**
   * Updates the report table, summary, chart, and period display based on the fetched data.
   * @param {string} reportType - The type of report generated.
   * @param {object} reportData - The data object received from the API.
   * @param {string} periodText - The text describing the report period.
   */
  function updateReportUI(reportType, reportData, periodText) {
    const data = reportData?.report || []; // Extract the actual report array

    // Update the displayed period
    updateReportPeriodDisplay(periodText);

    // Populate table based on report type
    populateReportTable(reportType, data);

    // Update summary cards (might need adjustment based on report type)
    updateSummary(reportType, data);

    // Render chart (might need adjustment based on report type)
    renderSalesChart(reportType, data);

    // Show the report content area
    if (reportContentDiv) reportContentDiv.style.display = "block";
  }

  /**
   * Updates the text displaying the report's time period.
   * @param {string} periodText
   */
  function updateReportPeriodDisplay(periodText) {
    if (reportPeriodTextSpan) {
      reportPeriodTextSpan.textContent = periodText;
      // Ensure the parent div is visible
      const periodDiv = reportPeriodTextSpan.closest(".report-period");
      if (periodDiv) {
        periodDiv.style.display = "block";
      }
    } else {
      // Fallback or handle cases where span doesn't exist
      const periodDiv = document.querySelector(".report-period");
      if (periodDiv) {
        periodDiv.textContent = periodText;
        periodDiv.style.display = "block";
      }
    }
  }

  /**
   * Populates the report table body based on the report type and data.
   * @param {string} reportType
   * @param {Array} data
   */
  function populateReportTable(reportType, data) {
    if (!reportTbody) return;
    reportTbody.innerHTML = ""; // Clear previous data or loading message

    if (!data || data.length === 0) {
      reportTbody.innerHTML = `<tr><td colspan="5">Aucune donnée disponible pour cette période/ce rapport.</td></tr>`; // Adjusted colspan
      return;
    }

    // Add debug information about the data
    console.log("Report data:", data);
    if (data.length > 0) {
      console.log("First item:", data[0]);
      console.log("Month value:", data[0].mois, "Type:", typeof data[0].mois);
    }

    // Adjust table headers based on report type (optional, but good UX)
    const tableElement = reportTbody.closest("table");
    const thead = tableElement ? tableElement.querySelector("thead tr") : null;

    // French month names for monthly report
    const frenchMonths = [
      "Janvier",
      "Février",
      "Mars",
      "Avril",
      "Mai",
      "Juin",
      "Juillet",
      "Août",
      "Septembre",
      "Octobre",
      "Novembre",
      "Décembre",
    ];
    if (thead) {
      if (reportType === "monthly") {
        thead.innerHTML = `
                <th>Mois</th>
                <th class="quantity">Quantité vendue</th>
                <th class="money">Montant total</th>
                <th class="quantity">Nombre de commandes</th>
            `;
      } else if (reportType === "categories") {
        thead.innerHTML = `
                <th>Catégorie</th>
                <th class="quantity">Quantité vendue</th>
                <th class="money">Montant total</th>
                <th class="quantity">Nombre de commandes</th>
            `;
      } else {
        // Default to products
        thead.innerHTML = `
                <th>Produit</th>
                <th>Catégorie</th>
                <th class="quantity">Quantité vendue</th>
                <th class="money">Montant total</th>
                <th class="quantity">Nombre de commandes</th>
            `;
      }
    }

    // Populate rows based on report type
    data.forEach((item) => {
      const row = reportTbody.insertRow();
      if (reportType === "monthly") {
        // Log the month value for debugging
        console.log(
          `Month for item: ${JSON.stringify(
            item.mois
          )}, Type: ${typeof item.mois}`
        );

        const monthName = getMonthName(item.mois);
        console.log(`Converted month name: ${monthName}`);

        row.innerHTML = `
            <td>${monthName}</td>
            <td class="quantity">${item.quantite_vendue || 0}</td>
            <td class="money">${(item.montant_total || 0).toFixed(2)} €</td>
            <td class="quantity">${item.nombre_commandes || 0}</td>
          `;
      } else if (reportType === "categories") {
        row.innerHTML = `
            <td>${item.categorie_nom || item.categorie || "N/A"}</td>
            <td class="quantity">${item.quantite_vendue || 0}</td>
            <td class="money">${(item.montant_total || 0).toFixed(2)} €</td>
            <td class="quantity">${item.nombre_commandes || 0}</td>
          `;
      } else {
        // Default to products
        row.innerHTML = `
            <td>${item.produit_nom || "N/A"} (${
          item.produit_id || "ID inconnu"
        })</td>
            <td>${item.categorie || "N/A"}</td>
            <td class="quantity">${item.quantite_vendue || 0}</td>
            <td class="money">${(item.montant_total || 0).toFixed(2)} €</td>
            <td class="quantity">${item.nombre_commandes || 0}</td>
          `;
      }
    });
  }

  /**
   * Updates the summary cards based on the report type and data.
   * @param {string} reportType
   * @param {Array} data
   */
  function updateSummary(reportType, data) {
    let totalProducts = 0;
    let totalRevenue = 0;
    let totalOrders = 0; // Note: This counts distinct orders *per product*. Summing might overestimate total unique orders.

    // Calculation logic might need adjustment based on how API aggregates data for monthly/category reports
    data.forEach((item) => {
      totalProducts += +(item.quantite_vendue || 0); // Convert to number with unary plus
      totalRevenue += item.montant_total || 0;
      // Summing 'nombre_commandes' might overestimate unique orders if API provides per-item counts
      totalOrders += +(item.nombre_commandes || 0); // Convert to number with unary plus
    });

    if (totalProductsSoldSpan)
      totalProductsSoldSpan.textContent = totalProducts;
    if (totalRevenueSpan)
      totalRevenueSpan.textContent = `${totalRevenue.toFixed(2)} €`;
    if (totalOrdersSpan) totalOrdersSpan.textContent = totalOrders;
  }

  function resetSummary() {
    if (totalProductsSoldSpan) totalProductsSoldSpan.textContent = "0";
    if (totalRevenueSpan) totalRevenueSpan.textContent = "0.00 €";
    if (totalOrdersSpan) totalOrdersSpan.textContent = "0";
  }

  function displayError(message) {
    if (reportError) {
      reportError.textContent = message;
      reportError.style.display = "block";
    } else {
      // Fallback if reportError element doesn't exist
      console.error("Error message:", message);
      alert(`Erreur: ${message}`);
    }
  }

  /**
   * Renders the sales chart based on the report type and data.
   * @param {string} reportType
   * @param {Array} data
   */
  function renderSalesChart(reportType, data) {
    if (!salesChartCanvas) return; // Don't proceed if canvas doesn't exist

    if (salesChart) {
      salesChart.destroy(); // Destroy previous chart instance
      salesChart = null;
    }

    if (!data || data.length === 0) {
      clearChart(); // Clear canvas if no data
      return;
    }

    let chartLabels = [];
    let chartData = [];
    let chartLabel = "Revenu (€)";
    let xAxisLabel = "Element";
    let chartType = "bar"; // Default to bar chart

    // Prepare data based on report type
    if (reportType === "monthly") {
      chartLabels = data.map((item) => getMonthName(item.mois));
      chartData = data.map((item) => (item.montant_total || 0).toFixed(2));
      chartLabel = "Revenu Mensuel (€)";
      xAxisLabel = "Mois";
      chartType = "line"; // Line chart for monthly trend
    } else if (reportType === "categories") {
      // Sort by revenue and take top N categories
      const sortedData = [...data]
        .sort((a, b) => (b.montant_total || 0) - (a.montant_total || 0))
        .slice(0, 10);
      chartLabels = sortedData.map((item) => item.categorie || "N/A");
      chartData = sortedData.map((item) =>
        (item.montant_total || 0).toFixed(2)
      );
      chartLabel = "Revenu par Catégorie (€)";
      xAxisLabel = "Catégorie";
    } else {
      // Default to products
      // Sort by revenue and take top N products
      const sortedData = [...data]
        .sort((a, b) => (b.montant_total || 0) - (a.montant_total || 0))
        .slice(0, 10);
      chartLabels = sortedData.map((item) => item.produit_nom || "N/A");
      chartData = sortedData.map((item) =>
        (item.montant_total || 0).toFixed(2)
      );
      chartLabel = "Revenu par Produit (€)";
      xAxisLabel = "Produit";
    }

    const ctx = salesChartCanvas.getContext("2d");
    salesChart = new Chart(ctx, {
      type: chartType, // Use dynamic chart type
      data: {
        labels: chartLabels,
        datasets: [
          {
            label: chartLabel,
            data: chartData,
            backgroundColor:
              chartType === "line"
                ? "rgba(75, 192, 192, 0.2)"
                : "rgba(54, 162, 235, 0.6)",
            borderColor:
              chartType === "line"
                ? "rgba(75, 192, 192, 1)"
                : "rgba(54, 162, 235, 1)",
            borderWidth: chartType === "line" ? 2 : 1,
            fill: chartType === "line" ? true : false, // Fill area under line chart
            tension: chartType === "line" ? 0.1 : 0, // Slight curve for line chart
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            title: { display: true, text: "Revenu (€)" },
          },
          x: {
            title: { display: true, text: xAxisLabel }, // Dynamic X-axis label
          },
        },
        plugins: {
          legend: { display: true },
          tooltip: {
            callbacks: {
              label: function (context) {
                let label = context.dataset.label || "";
                if (label) label += ": ";
                if (context.parsed.y !== null) {
                  label += new Intl.NumberFormat("fr-FR", {
                    style: "currency",
                    currency: "EUR",
                  }).format(context.parsed.y);
                }
                return label;
              },
            },
          },
        },
      },
    });
  }

  /**
   * Gets the French month name from a month number, handling various formats.
   * @param {any} monthValue - The month value from the backend, could be number, string, or undefined.
   * @returns {string} - The French month name or "N/A" if invalid.
   */
  function getMonthName(monthValue) {
    console.log(
      "Month value received:",
      monthValue,
      "Type:",
      typeof monthValue,
      "JSON string:",
      JSON.stringify(monthValue)
    );

    // French month names
    const frenchMonths = [
      "Janvier",
      "Février",
      "Mars",
      "Avril",
      "Mai",
      "Juin",
      "Juillet",
      "Août",
      "Septembre",
      "Octobre",
      "Novembre",
      "Décembre",
    ];

    // English month names (for conversion if needed)
    const englishMonths = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];

    if (monthValue === undefined || monthValue === null) {
      return "N/A";
    }

    // Try to convert to number
    const monthNum = parseInt(monthValue, 10);

    // Check if it's a valid month number (1-12)
    if (!isNaN(monthNum) && monthNum >= 1 && monthNum <= 12) {
      return frenchMonths[monthNum - 1];
    }

    // If it's already a French month name, return it
    if (typeof monthValue === "string" && frenchMonths.includes(monthValue)) {
      return monthValue;
    }

    // If it's an English month name, convert to French
    if (typeof monthValue === "string") {
      const englishMonthIndex = englishMonths.findIndex(
        (m) => m.toLowerCase() === monthValue.toLowerCase()
      );
      if (englishMonthIndex !== -1) {
        return frenchMonths[englishMonthIndex];
      }

      // Try to parse it as a date string
      try {
        const date = new Date(monthValue);
        if (!isNaN(date.getTime())) {
          const monthFromDate = date.getMonth(); // 0-based
          return frenchMonths[monthFromDate];
        }
      } catch (e) {
        console.log("Failed to parse as date:", e);
      }
    }

    // If we get here, it's not a valid month format
    return "N/A";
  }

  function clearChart() {
    if (!salesChartCanvas) return;

    if (salesChart) {
      salesChart.destroy();
      salesChart = null;
    }
    // Optionally clear the canvas directly
    const ctx = salesChartCanvas.getContext("2d");
    ctx.clearRect(0, 0, salesChartCanvas.width, salesChartCanvas.height);
    // Display a message on the canvas
    ctx.textAlign = "center";
    ctx.fillStyle = "#666"; // Grey color
    ctx.font = "16px Arial";
    ctx.fillText(
      "Aucune donnée à afficher pour le graphique.",
      salesChartCanvas.width / 2,
      salesChartCanvas.height / 2
    );
  }

  /**
   * Formats a date string (YYYY-MM-DD) into a more readable format (DD/MM/YYYY).
   * @param {string} dateString
   * @returns {string}
   */
  function formatDateDisplay(dateString) {
    if (!dateString) return "N/A";
    try {
      const [year, month, day] = dateString.split("-");
      return `${day}/${month}/${year}`;
    } catch (e) {
      return dateString; // Return original if parsing fails
    }
  }

  // --- Initial Load ---
  // Trigger the default report (products) on page load
  fetchSalesReport("products");
});
