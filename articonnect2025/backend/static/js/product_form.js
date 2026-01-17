/**
 * ArtiConnect - Product Form JavaScript
 * Handles functionality for adding and editing products
 */

document.addEventListener("DOMContentLoaded", function () {
  // Verify authentication first
  checkAuthStatus().then((authStatus) => {
    if (authStatus.isLoggedIn && authStatus.user?.role === "artisan") {
      // Only initialize form if authenticated as artisan
      initFormTabs();
      initRichEditor();
      initImageUpload();
      populateCategoryDropdown(); // Fetch and populate categories
      initFormValidation();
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
      // Use absolute URL
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`Session check failed: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error("Error checking auth status:", error);
    return { isLoggedIn: false, user: null };
  }
}

/**
 * Displays a login prompt when the user is not authenticated or has insufficient permissions
 */
function displayLoginPrompt() {
  const mainContent =
    document.querySelector(".product-form-container") ||
    document.querySelector("main");
  if (!mainContent) return;

  const message =
    "Vous devez être connecté en tant qu'artisan pour ajouter des produits.";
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

/**
 * Fetches available product categories from the backend
 * @returns {Promise<Array>} Array of category objects or empty array on error
 */
async function fetchCategories() {
  try {
    // Using the same filters endpoint as the product listing page
    const response = await fetch("http://localhost:5000/api/filters", {
      // Changed to localhost
      credentials: "include",
    }); // Use absolute URL
    if (!response.ok) {
      throw new Error(`Failed to fetch categories: ${response.status}`);
    }
    const data = await response.json();
    // Assuming the endpoint returns an object with a 'categories' key
    return data.categories || [];
  } catch (error) {
    console.error("Error fetching categories:", error);
    // Optionally display an error message to the user
    return []; // Return empty array on error
  }
}

/**
 * Populates the category dropdown in the product form
 */
async function populateCategoryDropdown() {
  const categorySelect = document.getElementById("product-category");
  if (!categorySelect) return;

  const categories = await fetchCategories();

  if (categories.length === 0) {
    // Handle case where categories couldn't be loaded
    categorySelect.innerHTML =
      '<option value="">Erreur chargement catégories</option>';
    categorySelect.disabled = true;
    return;
  }

  // Clear existing options (except the placeholder)
  categorySelect.innerHTML =
    '<option value="">Sélectionner une catégorie</option>';

  categories.forEach((cat) => {
    const option = document.createElement("option");
    // Use the category ID as the value for submission
    option.value = cat.id;
    option.textContent = cat.nom; // Display the category name
    categorySelect.appendChild(option);
  });
}

/**
 * Initialize form tabs navigation
 */
function initFormTabs() {
  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabContents = document.querySelectorAll(".tab-content");
  const nextButtons = document.querySelectorAll(".btn-next");
  const formActions = document.querySelector(".form-actions"); // Get the final actions container

  if (!tabButtons.length || !tabContents.length || !formActions) return;

  // Add cancel button functionality for all cancel buttons
  const cancelButtons = [
    document.getElementById("cancel-product"),
    document.getElementById("cancel-product-general"),
    document.getElementById("cancel-product-images"),
    document.getElementById("cancel-product-details"),
  ];

  cancelButtons.forEach((cancelButton) => {
    if (cancelButton) {
      cancelButton.addEventListener("click", function () {
        // Redirect back to products page
        window.location.href = "/products";
      });
    }
  });

  // Function to show a specific tab and manage button visibility
  function showTab(tabId) {
    // Deactivate all tabs and content
    tabButtons.forEach((btn) => btn.classList.remove("active"));
    tabContents.forEach((content) => content.classList.remove("active"));

    // Activate the target tab button and content
    const targetButton = document.querySelector(
      `.tab-btn[data-tab="${tabId}"]`
    );
    const targetContent = document.getElementById(`${tabId}-content`);

    if (targetButton) targetButton.classList.add("active");
    if (targetContent) targetContent.classList.add("active");

    // Show/Hide final actions based on whether the last tab is active
    const lastTabId = tabButtons[tabButtons.length - 1]?.dataset.tab;
    if (tabId === lastTabId) {
      formActions.style.display = "flex"; // Show final buttons
    } else {
      formActions.style.display = "none"; // Hide final buttons
    }

    // Scroll to top of form container might be helpful
    const formContainer = document.querySelector(".product-form-container");
    if (formContainer) formContainer.scrollIntoView({ behavior: "smooth" });
  }

  // Add click listeners to tab buttons
  tabButtons.forEach((button) => {
    button.addEventListener("click", function () {
      const tabId = this.dataset.tab;
      showTab(tabId);
    });
  });

  // Add click listeners to "Next" buttons
  nextButtons.forEach((button) => {
    button.addEventListener("click", function () {
      const nextTabId = this.dataset.nextTab;
      if (nextTabId) {
        showTab(nextTabId);
      }
    });
  });

  // Initialize the view by showing the default active tab (usually the first one)
  const initialActiveTab =
    document.querySelector(".tab-btn.active")?.dataset.tab ||
    tabButtons[0]?.dataset.tab;
  if (initialActiveTab) {
    showTab(initialActiveTab);
  }
}

/**
 * Initialize rich text editor for product description
 */
function initRichEditor() {
  const richEditors = document.querySelectorAll(".rich-editor");

  if (!richEditors.length) return;

  // Dans une implémentation réelle, vous intégreriez une bibliothèque d'éditeur de texte riche comme TinyMCE, CKEditor, etc.
  // Pour cette démo, nous ajouterons simplement une barre d'outils avec des boutons de formatage de base

  richEditors.forEach((editor) => {
    // Créer la barre d'outils
    const toolbar = document.createElement("div");
    toolbar.className = "editor-toolbar";
    toolbar.innerHTML = `
            <button type="button" class="editor-btn" data-command="bold" title="Gras">
                <i class="fas fa-bold"></i>
            </button>
            <button type="button" class="editor-btn" data-command="italic" title="Italique">
                <i class="fas fa-italic"></i>
            </button>
            <button type="button" class="editor-btn" data-command="underline" title="Souligné">
                <i class="fas fa-underline"></i>
            </button>
            <span class="separator"></span>
            <button type="button" class="editor-btn" data-command="insertUnorderedList" title="Liste à puces">
                <i class="fas fa-list-ul"></i>
            </button>
            <button type="button" class="editor-btn" data-command="insertOrderedList" title="Liste numérotée">
                <i class="fas fa-list-ol"></i>
            </button>
            <span class="separator"></span>
            <button type="button" class="editor-btn" data-command="createLink" title="Lien">
                <i class="fas fa-link"></i>
            </button>
        `;

    // Insérer la barre d'outils avant l'éditeur
    editor.parentNode.insertBefore(toolbar, editor);

    // Ajouter la fonctionnalité des boutons de la barre d'outils
    const buttons = toolbar.querySelectorAll(".editor-btn");
    buttons.forEach((button) => {
      button.addEventListener("click", function () {
        const command = this.dataset.command;

        if (command === "createLink") {
          const url = prompt("Entrez l'URL du lien:", "https://");
          if (url) {
            // Mettre le focus sur l'éditeur et insérer le lien
            editor.focus();
            document.execCommand("createLink", false, url);
          }
        } else {
          // Mettre le focus sur l'éditeur et exécuter la commande
          editor.focus();
          document.execCommand(command, false, null);
        }
      });
    });
  });

  // Ajouter le CSS pour la barre d'outils de l'éditeur
  const style = document.createElement("style");
  style.textContent = `
        .editor-toolbar {
            display: flex;
            gap: 5px;
            background-color: var(--color-grey-100);
            border: 1px solid var(--color-grey-300);
            border-bottom: none;
            border-radius: var(--radius-md) var(--radius-md) 0 0;
            padding: 8px;
        }
        
        .rich-editor {
            border-top-left-radius: 0;
            border-top-right-radius: 0;
        }
        
        .editor-btn {
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            background-color: var(--color-white);
            border: 1px solid var(--color-grey-300);
            border-radius: var(--radius-sm);
            color: var(--color-grey-700);
            cursor: pointer;
            transition: all 0.2s ease;
        }
        
        .editor-btn:hover {
            background-color: var(--color-grey-200);
        }
        
        .separator {
            width: 1px;
            height: 24px;
            background-color: var(--color-grey-300);
            margin: 0 5px;
        }
    `;
  document.head.appendChild(style);
}

/**
 * Initialize image upload functionality
 */
function initImageUpload() {
  const imageDropzone = document.querySelector(".image-dropzone");
  const fileInput = document.getElementById("image-upload");
  const uploadedImagesGrid = document.getElementById("uploaded-images-grid");

  if (!imageDropzone || !fileInput || !uploadedImagesGrid) return;

  // Gérer la sélection de fichiers via l'entrée
  fileInput.addEventListener("change", function (e) {
    handleFiles(this.files);
  });

  // Gérer le glisser-déposer
  imageDropzone.addEventListener("dragover", function (e) {
    e.preventDefault();
    e.stopPropagation();
    this.classList.add("dragover");
  });

  imageDropzone.addEventListener("dragleave", function (e) {
    e.preventDefault();
    e.stopPropagation();
    this.classList.remove("dragover");
  });

  imageDropzone.addEventListener("drop", function (e) {
    e.preventDefault();
    e.stopPropagation();
    this.classList.remove("dragover");

    if (e.dataTransfer.files.length) {
      handleFiles(e.dataTransfer.files);
    }
  });

  // Gérer le clic sur la zone de dépôt pour déclencher la boîte de dialogue de fichier
  imageDropzone.addEventListener("click", function () {
    fileInput.click();
  });

  // Traiter les fichiers téléversés
  function handleFiles(files) {
    Array.from(files).forEach((file) => {
      // Valider le type de fichier
      if (!file.type.match("image.*")) {
        alert("Veuillez télécharger uniquement des images (JPG, PNG)");
        return;
      }

      // Valider la taille du fichier (max 5 Mo)
      if (file.size > 5 * 1024 * 1024) {
        alert("La taille maximale d'image est de 5 Mo");
        return;
      }

      // Créer un aperçu de l'image
      const reader = new FileReader();
      reader.onload = function (e) {
        const imagePreview = document.createElement("div");
        imagePreview.className = "uploaded-image";
        // Store the actual File object with the preview element
        imagePreview.fileData = file;
        imagePreview.innerHTML = `
                    <img src="${e.target.result}" alt="Image du produit">
                    <div class="image-actions">
                        <button type="button" class="image-action-btn primary-btn" title="Définir comme image principale">
                            <i class="fas fa-star"></i>
                        </button>
                        <button type="button" class="image-action-btn delete-btn" title="Supprimer">
                            <i class="fas fa-trash-alt"></i>
                        </button>
                    </div>
                    <div class="drag-handle" title="Déplacer">
                        <i class="fas fa-grip-lines"></i>
                    </div>
                `;

        uploadedImagesGrid.appendChild(imagePreview);

        // Initialiser le bouton de suppression
        const deleteBtn = imagePreview.querySelector(".delete-btn");
        deleteBtn.addEventListener("click", function () {
          imagePreview.classList.add("removing");
          setTimeout(() => {
            imagePreview.remove();
          }, 300);
        });

        // Initialiser le bouton d'image principale
        const primaryBtn = imagePreview.querySelector(".primary-btn");
        primaryBtn.addEventListener("click", function () {
          // Retirer la classe principale de toutes les images
          document.querySelectorAll(".uploaded-image").forEach((img) => {
            img.classList.remove("primary");
          });

          // Ajouter la classe principale à cette image
          imagePreview.classList.add("primary");
        });
      };

      reader.readAsDataURL(file);
    });
  }

  // Ajouter le CSS pour la gestion des images
  const style = document.createElement("style");
  style.textContent = `
        .image-dropzone.dragover {
            border-color: var(--color-primary);
            background-color: rgba(74, 111, 165, 0.05);
        }
        
        .uploaded-image {
            position: relative;
            width: 120px;
            height: 120px;
            border-radius: var(--radius-md);
            overflow: hidden;
            box-shadow: var(--shadow-sm);
            transition: all 0.3s ease;
        }
        
        .uploaded-image.removing {
            opacity: 0;
            transform: scale(0.8);
        }
        
        .uploaded-image.primary {
            border: 2px solid var(--color-primary);
        }
        
        .uploaded-image.primary::after {
            content: "Principale";
            position: absolute;
            bottom: 0;
            left: 0;
            right: 0;
            background-color: var(--color-primary);
            color: white;
            font-size: 12px;
            padding: 2px 0;
            text-align: center;
        }
        
        .uploaded-image img {
            width: 100%;
            height: 100%;
            object-fit: cover;
        }
        
        .image-actions {
            position: absolute;
            top: 0;
            right: 0;
            display: flex;
            flex-direction: column;
            gap: 5px;
            padding: 5px;
            opacity: 0;
            transition: opacity 0.2s ease;
        }
        
        .uploaded-image:hover .image-actions {
            opacity: 1;
        }
        
        .image-action-btn {
            width: 24px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
            background-color: rgba(255, 255, 255, 0.8);
            border: none;
            border-radius: var(--radius-full);
            cursor: pointer;
            font-size: 12px;
        }
        
        .image-action-btn.primary-btn {
            color: var(--color-warning);
        }
        
        .image-action-btn.delete-btn {
            color: var(--color-danger);
        }
        
        .drag-handle {
            position: absolute;
            top: 50%;
            left: 5px;
            transform: translateY(-50%);
            color: white;
            background-color: rgba(0, 0, 0, 0.3);
            width: 24px;
            height: 24px;
            border-radius: var(--radius-full);
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: grab;
            opacity: 0;
            transition: opacity 0.2s ease;
        }
        
        .uploaded-image:hover .drag-handle {
            opacity: 1;
        }
    `;
  document.head.appendChild(style);
}

/**
 * Initialize form validation
 */
function initFormValidation() {
  const productForm = document.getElementById("product-form");

  if (!productForm) return;

  productForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    const submitButton = this.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = "Ajout en cours...";

    // --- Use FormData for submission ---
    const submissionFormData = new FormData();

    // 1. Append text fields from the form directly
    const formElements = this.elements;
    for (let i = 0; i < formElements.length; i++) {
      const element = formElements[i];
      if (
        element.name &&
        element.type !== "file" &&
        element.type !== "submit" &&
        element.type !== "button"
      ) {
        // Handle rich text editor specially
        if (element.classList.contains("rich-editor")) {
          // Rich editors store content in innerHTML
          submissionFormData.append(
            element.name,
            element.value || element.innerHTML
          );
        } else {
          // Normal fields use value
          submissionFormData.append(element.name, element.value);
        }
      }
    }

    // 2. Append image files
    const imagePreviewElements = document.querySelectorAll(
      "#uploaded-images-grid .uploaded-image"
    );

    // Determine primary image (first one marked as primary, or just the first one)
    let primaryImageIndex = -1;
    imagePreviewElements.forEach((el, index) => {
      if (el.classList.contains("primary")) {
        primaryImageIndex = index;
      }
    });
    if (primaryImageIndex === -1 && imagePreviewElements.length > 0) {
      primaryImageIndex = 0; // Default to first image if none marked
    }

    imagePreviewElements.forEach((element, index) => {
      if (element.fileData instanceof File) {
        // Append each file. Use a consistent naming convention like 'product_images'
        // The backend will receive multiple files under this name.
        submissionFormData.append(
          "product_images",
          element.fileData,
          element.fileData.name
        );
        // Indicate which image is primary
        if (index === primaryImageIndex) {
          submissionFormData.append("primary_image_index", index.toString());
        }
      }
    });

    // 3. Send data to the backend
    try {
      // Verify authentication before submitting (already done at page load, but good practice)
      const authStatus = await checkAuthStatus();
      if (!authStatus.isLoggedIn || authStatus.user?.role !== "artisan") {
        displayLoginPrompt();
        // No need to reset button here, finally block handles it
        return;
      }

      const response = await fetch(
        `${window.API_BASE_URL}/artisan/products`, // Use window.API_BASE_URL for consistency
        {
          method: "POST",
          // No 'Content-Type' header needed for FormData; browser sets it
          credentials: "include", // Include session cookies
          body: submissionFormData, // Send the FormData object
        }
      );

      if (!response.ok) {
        let errorMsg = `Erreur HTTP: ${response.status}`;
        try {
          const result = await response.json();
          if (response.status === 403 || response.status === 401) {
            localStorage.removeItem("articonnect_user");
            displayLoginPrompt();
            return; // Exit early after showing login prompt
          }
          errorMsg = result.error || errorMsg;
        } catch (jsonError) {
          // Ignore JSON parsing error if response body is empty or not JSON
          console.warn("Could not parse error response as JSON:", jsonError);
        }
        throw new Error(errorMsg);
      }

      // 4. Handle success
      alert("Produit ajouté avec succès !");
      window.location.href = "/products"; // Redirect to products list
    } catch (error) {
      console.error("Erreur lors de l'ajout du produit:", error);
      alert(`Erreur lors de l'ajout du produit: ${error.message}`);
      // Error occurred, button state handled by finally
    } finally {
      // Ensure the button is always re-enabled
      submitButton.disabled = false;
      submitButton.textContent = "Ajouter le produit";
    }
  });
}
