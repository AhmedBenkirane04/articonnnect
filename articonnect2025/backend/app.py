import os
import mysql.connector
from mysql.connector import errorcode
from flask import Flask, jsonify, request, session, render_template
from flask_cors import CORS
from dotenv import load_dotenv
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from flask import send_from_directory
from functools import wraps # Import wraps for decorator
import decimal # Importer decimal pour gérer les types Decimal potentiels de la BDD
import uuid # For generating unique filenames
import os # Ensure os is imported
import time # For timestamps
from flask import url_for # Import url_for for image fallback

# --- Jinja Filters ---
def format_price_filter(value):
    """Jinja filter to format a number as CAD currency."""
    try:
        # Ensure value is treated as float for formatting
        price = float(value)
        # Format with space as thousands separator and comma as decimal separator
        formatted_price = "{:,.2f}".format(price).replace(",", " ").replace(".", ",")
        return f"{formatted_price} CAD"
    except (ValueError, TypeError):
        # If conversion fails, return value as is, maybe with CAD suffix
        return f"{value} CAD"


# Charger les variables d'environnement depuis le fichier .env
load_dotenv()

# Verify that DB environment variables were loaded
db_user = os.environ.get('DB_USER')
db_password = os.environ.get('DB_PASSWORD')
db_host = os.environ.get('DB_HOST')
db_name = os.environ.get('DB_NAME')

# Initialiser l'application Flask
app = Flask(__name__)

# Register the custom Jinja filter
app.jinja_env.filters['format_price'] = format_price_filter

# Enable detailed logging
import logging
logging.basicConfig(level=logging.DEBUG)
app.logger.setLevel(logging.DEBUG)

# --- Configuration ---
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'a_very_default_and_insecure_secret_key')

# Configuration de la base de données depuis les variables d'environnement
DB_CONFIG = {
    'user': os.environ.get('DB_USER', 'glo_user'),
    'password': os.environ.get('DB_PASSWORD', '@glo2005'), # Assurez-vous que cela correspond à votre .env ou aux valeurs par défaut
    'host': os.environ.get('DB_HOST', 'localhost'),
    'database': os.environ.get('DB_NAME', 'glo2005_db'), # Assurez-vous que cela correspond au nom réel de votre BDD
    'port': os.environ.get('DB_PORT', 3306) # Port MySQL par défaut
}

# Configuration for file uploads
UPLOAD_FOLDER = os.path.join(app.root_path, 'uploads', 'product_images')
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'webp'}
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER

# Ensure upload directory exists
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

def allowed_file(filename):
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS
# --- Aide à la Connexion Base de Données ---
def get_db_connection():
    """Établit une connexion à la base de données."""
    try:
        conn = mysql.connector.connect(**DB_CONFIG)
        return conn
    except mysql.connector.Error as err:
        error_msg = str(err)
        if err.errno == errorcode.ER_ACCESS_DENIED_ERROR:
            app.logger.error(f"Database connection error: Access denied. Check username and password: {error_msg}")
        elif err.errno == errorcode.ER_BAD_DB_ERROR:
            app.logger.error(f"Database connection error: Database '{DB_CONFIG['database']}' does not exist: {error_msg}")
        else:
            app.logger.error(f"Database connection error: Unexpected error: {error_msg}")
        
        app.logger.exception("Database connection failed") # Log exception info
        
        return None # Indiquer l'échec de la connexion

# --- Configuration CORS ---
# Using * with credentials=True is not allowed - must specify exact origins
CORS(app,
     supports_credentials=True,
     resources={r"/api/*": {
         "origins": ["http://localhost:5000", "http://127.0.0.1:5000", "null", "http://localhost:8000", "http://127.0.0.1:8000"], # Added 127.0.0.1:8000
         "allow_headers": ["Content-Type", "Authorization", "Accept", "Cache-Control", "X-Requested-With"], # Added more allowed headers
         "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
         "expose_headers": ["Content-Type", "Authorization"] # Expose headers
     }})

# Configure sessions to work across all domains
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax' # Use 'Lax' for HTTP development
app.config['SESSION_COOKIE_SECURE'] = False  # For development only, should be True in production
app.config['SESSION_COOKIE_PATH'] = '/'
# app.config['SESSION_COOKIE_DOMAIN'] = 'localhost' # Explicitly set domain for consistency (Commented out - let browser handle)

def convert_decimal_fields(produits):
    """Convertit tous les champs Decimal (ex: prix) en float pour chaque produit."""
    for p in produits:
        if isinstance(p.get('price'), decimal.Decimal):
            p['price'] = float(p['price'])
    return produits

# --- Fonction d'Aide pour Convertir Ligne en Dict ---
def row_to_dict(cursor, row):
    """Convertit un tuple de ligne de base de données en dictionnaire."""
    if row is None:
        return None
    # Convertir les types Decimal en float pour la sérialisation JSON
    return {col[0]: float(value) if isinstance(value, decimal.Decimal) else value for col, value in zip(cursor.description, row)}

# --- Decorator for Role-Based Access Control ---
def role_required(allowed_roles):
    """Decorator to ensure user is logged in and has one of the allowed roles."""
    def decorator(f):
        @wraps(f)
        def decorated_function(*args, **kwargs):
            # Debug: Print session content
            session_content = {
                'user_id': session.get('user_id'),
                'role': session.get('role'),
                'all_keys': list(session.keys()),
                'session_exists': bool(session)
            }
            app.logger.debug(f"Session data in role_required: {session_content}")
            
            # 1. Check if user is logged in
            if 'user_id' not in session:
                error_msg = "Authentication required - user_id not in session"
                app.logger.warning(f"Auth error: {error_msg}")
                return jsonify({"error": error_msg, "session_info": session_content}), 401
            
            # 2. Check if role is in session
            user_role = session.get('role')
            if not user_role:
                error_msg = "User role not found in session"
                app.logger.warning(f"Role error: {error_msg}")
                return jsonify({"error": error_msg, "session_info": session_content}), 403
            
            # 3. Check if the user's role is allowed
            if user_role not in allowed_roles:
                error_msg = f"Access forbidden for role '{user_role}'. Allowed roles: {allowed_roles}"
                app.logger.warning(f"Permission error: {error_msg}")
                return jsonify({"error": error_msg, "session_info": session_content}), 403
            
            app.logger.debug(f"Role check passed for user_id: {session.get('user_id')}, role: {user_role}")
            # User is authenticated and has the required role
            return f(*args, **kwargs)
        return decorated_function
    return decorator

# --- Routes ---

@app.route('/')
def index():
    """Route pour servir la page d'accueil."""
    return render_template('index.html')

# ============================================================================
# Routes pour servir les pages HTML
# ============================================================================

@app.route('/login')
def login_page():
    """Route pour servir la page de connexion."""
    return render_template('auth/login.html')

@app.route('/register')
def register_page():
    """Route pour servir la page d'inscription."""
    return render_template('auth/register.html')
# Client Pages
@app.route('/products')
def products_page():
    """Route pour servir la page des produits client."""
    return render_template('client/products.html')

@app.route('/product/<int:product_id>') # Assuming product detail URL structure
def product_detail_page(product_id):
    """Route pour servir la page de détail d'un produit."""
    # We might pass product_id to the template later if needed
    return render_template('client/product_detail.html')

@app.route('/cart')
def cart_page():
    """Route pour servir la page du panier."""
    return render_template('client/cart.html')

@app.route('/checkout')
def checkout_page():
    """Route pour servir la page de paiement."""
    return render_template('client/checkout.html')

@app.route('/order-confirmation')
def order_confirmation_page():
    """Route pour servir la page de confirmation de commande."""
    return render_template('client/order_confirmation.html')

@app.route('/orders')
@role_required(['client'])
def orders_page():
    """Route pour servir la page des commandes client."""
    return render_template('client/orders.html')

@app.route('/order/<int:order_id>')
@role_required(['client']) # Ensure only clients can access this page route
def order_detail_page(order_id):
    """Route pour servir la page de détail d'une commande client avec les données réelles."""
    user_id = session['user_id']
    order_data = None # Initialize order_data
    error_message = None # Initialize error message

    conn = get_db_connection()
    if not conn:
        app.logger.error(f"Database connection failed for order detail page {order_id}")
        error_message = "Erreur de connexion à la base de données."
        # Render the template with an error state
        return render_template('client/order_detail.html', order=None, error=error_message)

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # 1. Fetch main order details, ensuring it belongs to the logged-in client
        # Include address fields directly by joining with Adresse table
        query_order = """
            SELECT
                c.id, c.date_commande, c.montant_total, c.statut,
                c.adresse_livraison -- Select the text address directly
            FROM Commande c
            WHERE c.id = %s AND c.id_client = %s
        """
        cursor.execute(query_order, (order_id, user_id))
        order_data = cursor.fetchone()
        
        # Debug log for order data
        app.logger.debug(f"Order data fetched for order {order_id}: {order_data}")

        if not order_data:
            app.logger.warning(f"Order {order_id} not found or not authorized for user {user_id}")
            error_message = "Commande non trouvée ou accès non autorisé."
            # Render template indicating order not found - still safe to do here
            return render_template('client/order_detail.html', order=None, error=error_message)

        # --- Start processing data ---
        # Format date if needed (assuming it's a datetime object)
        if order_data.get('date_commande') and hasattr(order_data['date_commande'], 'strftime'):
             try:
                 order_data['date_commande'] = order_data['date_commande'].strftime('%Y-%m-%d %H:%M')
             except Exception:
                 order_data['date_commande'] = order_data['date_commande'].strftime('%Y-%m-%d %H:%M') # Fallback

        # The address is now directly in order_data['adresse_livraison']

        # 2. Fetch order items
        query_items = """
            SELECT ci.id_produit, ci.quantite, ci.prix_unitaire,
                   p.titre AS nom, art.nom_entreprise AS artisan_nom
            FROM Commande_Item ci
            JOIN Produit p ON ci.id_produit = p.id
            JOIN Artisan art ON p.id_artisan = art.id
            WHERE ci.id_commande = %s
        """
        cursor.execute(query_items, (order_id,))
        items = cursor.fetchall()

        # 3. Fetch image for each item and handle Decimal conversion
        default_image_url = url_for('static', filename='images/placeholder.png')
        for item in items:
            # Convert price
            if isinstance(item.get('prix_unitaire'), decimal.Decimal):
                 item['prix_unitaire'] = float(item['prix_unitaire'])
            else:
                 try: item['prix_unitaire'] = float(item.get('prix_unitaire', 0))
                 except (ValueError, TypeError): item['prix_unitaire'] = 0.0
            # Fetch image
            try:
                image_query = "SELECT image_url FROM Produit_Image WHERE id_produit = %s ORDER BY id LIMIT 1"
                cursor.execute(image_query, (item['id_produit'],))
                image_result = cursor.fetchone()
                item['image_url'] = image_result['image_url'] if image_result and image_result.get('image_url') else default_image_url
            except Exception as img_err:
                app.logger.warning(f"Error getting image for product {item['id_produit']} in order {order_id}: {img_err}")
                item['image_url'] = default_image_url # Fallback image

        # Add items to the order data
        order_data['items'] = items

        # Convert total amount
        if isinstance(order_data.get('montant_total'), decimal.Decimal):
            order_data['montant_total'] = float(order_data['montant_total'])
        else:
            try: order_data['montant_total'] = float(order_data.get('montant_total', 0.0))
            except (ValueError, TypeError): order_data['montant_total'] = 0.0
        # --- End processing data ---

        # Render the template with the processed data INSIDE the try block
        return render_template('client/order_detail.html', order=order_data, error=None)

    except mysql.connector.Error as err:
        app.logger.error(f"Database error fetching details for order {order_id} for user {user_id}: {err}", exc_info=True)
        error_message = "Erreur lors de la récupération des détails de la commande (BDD)."
        # Render the error page
        return render_template('client/order_detail.html', order=None, error=error_message)
    except Exception as e:
         app.logger.error(f"Unexpected error fetching details for order {order_id} for user {user_id}: {e}", exc_info=True)
         error_message = "Une erreur inattendue est survenue lors de la récupération des détails."
         # Render the error page
         return render_template('client/order_detail.html', order=None, error=error_message)
    finally:
        # This block always executes
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

    # This part should ideally not be reached if logic is correct,
    # but as a fallback, render the error page.
    return render_template('client/order_detail.html', order=None, error="Une erreur serveur est survenue.")

@app.route('/profile')
def client_profile_page():
    """Route pour servir la page de profil client."""
    return render_template('client/profile.html')
# Artisan Pages
@app.route('/artisan/dashboard')
def artisan_dashboard_page():
    """Route pour servir la page du tableau de bord artisan."""
    return render_template('artisan/dashboard.html')

@app.route('/artisan/products')
def artisan_products_page():
    """Route pour servir la page des produits artisan."""
    return render_template('artisan/products.html')

@app.route('/artisan/add-product') # Using add-product for the URL
@role_required(['artisan']) # <-- Added decorator
def artisan_add_product_page():
    """Route pour servir la page d'ajout de produit artisan."""
    return render_template('artisan/add_products.html')

@app.route('/artisan/inventory')
def artisan_inventory_page():
    """Route pour servir la page d'inventaire artisan."""
    return render_template('artisan/inventory.html')

@app.route('/artisan/orders')
@role_required(['artisan']) # <-- Added decorator
def artisan_orders_page():
    """Route pour servir la page des commandes artisan."""
    return render_template('artisan/orders.html')

@app.route('/artisan/profile')
def artisan_profile_page():
    """Route pour servir la page de profil artisan."""
    return render_template('artisan/profile.html')

@app.route('/artisan/sales-report') # Using sales-report for the URL
def artisan_sales_report_page():
    """Route pour servir la page du rapport de ventes artisan."""
    return render_template('artisan/sales_report.html')

# ============================================================================
# Routes API d'Authentification
# ============================================================================
# ============================================================================
# ============================================================================

@app.route('/api/register', methods=['POST'])
def register():
    """Enregistre un nouvel utilisateur en utilisant SQL direct."""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid input"}), 400

    email = data.get('email')
    password = data.get('password')
    nom = data.get('nom')
    prenom = data.get('prenom')
    role = data.get('role', 'client') # Rôle par défaut : client

    # Combine nom et prenom si prenom existe, sinon utiliser seulement nom
    full_name = f"{prenom} {nom}" if prenom else nom

    if not email or not password or not nom:
        return jsonify({"error": "Missing required fields (email, password, nom)"}), 400

    # Validation de base du rôle (peut être étendue)
    if role not in ['client', 'artisan', 'admin']:
         return jsonify({"error": f"Invalid role specified: {role}"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Database connection error. Please check server logs."}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # Hacher le mot de passe
        hashed_password = generate_password_hash(password)

        # Étape 1 : Insérer dans Utilisateur
        insert_user = """
            INSERT INTO Utilisateur (nom, prenom, email, mot_de_passe_hash, role)
            VALUES (%s, %s, %s, %s, %s)
        """
        cursor.execute(insert_user, (nom, prenom, email, hashed_password, role)) # Utiliser nom et prenom séparément
        user_id = cursor.lastrowid

        # Étape 2 : Si artisan, ajouter ses infos dans Artisan et sa catégorie
        if role == "artisan":
            business_name = data.get("businessName")
            bio = data.get("artisanDescription")
            categorie_code = data.get("craftCategory") # Obtenir le nom de la catégorie (ex: 'bois')

            # Insérer d'abord dans la table Artisan
            insert_artisan = """
                INSERT INTO Artisan (id, nom_entreprise, bio)
                VALUES (%s, %s, %s)
            """
            cursor.execute(insert_artisan, (user_id, business_name, bio))

            # Maintenant, gérer la liaison à la catégorie via Artisan_Categorie
            if categorie_code:
                # Trouver l'ID de la catégorie
                cursor.execute("SELECT id FROM Categorie WHERE nom = %s", (categorie_code,))
                categorie_result = cursor.fetchone() # Utiliser un nom de variable différent

                if categorie_result:
                    id_categorie = categorie_result[0]
                    # Insérer le lien dans la table de jonction
                    insert_link = """
                        INSERT INTO Artisan_Categorie (id_artisan, id_categorie)
                        VALUES (%s, %s)
                    """
                    cursor.execute(insert_link, (user_id, id_categorie))
                else:
                    # Gérer optionnellement le cas où la catégorie n'existe pas
                    app.logger.warning(f"Category code '{categorie_code}' provided during registration but not found in database.")
            else:
                 app.logger.warning("No craftCategory provided during artisan registration.")

        conn.commit()
        return {"message": "Inscription réussie"}, 201

    except mysql.connector.Error as err:
        conn.rollback() # Annuler en cas d'erreur
        if err.errno == errorcode.ER_DUP_ENTRY: # Vérifier l'erreur d'entrée dupliquée
             return jsonify({"error": "Email déjà enregistré"}), 409 # Message d'erreur simplifié
        else:
             app.logger.error(f"Database error during registration: {err}", exc_info=True)
             return jsonify({"error": "Registration failed due to database issue"}), 500
    except Exception as e:
         conn.rollback()
         app.logger.error(f"Unexpected error during registration: {e}", exc_info=True)
         return jsonify({"error": "An unexpected error occurred during registration."}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/login', methods=['POST'])
def login():
    """Connecte un utilisateur en utilisant SQL direct."""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid input"}), 400

    email = data.get('email')
    password = data.get('password')

    if not email or not password:
        return jsonify({"error": "Missing email or password"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Database connection error. Please check server logs."}), 500
    cursor = None
    try:
        # Utiliser dictionary=True pour obtenir les résultats sous forme de dictionnaires
        cursor = conn.cursor(dictionary=True)

        query = "SELECT id, nom, prenom, email, role, mot_de_passe_hash FROM Utilisateur WHERE email = %s" # Utiliser email et mot_de_passe_hash
        cursor.execute(query, (email,))
        user = cursor.fetchone() # Récupérer une seule ligne

        # Support for both werkzeug hashes and direct bcrypt hashes
        password_matches = False

        if user:
            stored_hash = user['mot_de_passe_hash']
            # Use only werkzeug's check_password_hash
            try:
                password_matches = check_password_hash(stored_hash, password)
            except Exception as check_err:
                 app.logger.warning(f"Error checking password hash (likely not a werkzeug hash): {check_err}")
                 password_matches = False # Ensure it's false on error
            # Removed fallback bcrypt check and hardcoded check
        else:
             app.logger.debug(f"User with email {email} not found.")

        if user and password_matches: # Using the verified password match
            # Clear any existing session first to avoid issues
            session.clear()

            # Le mot de passe correspond, connecter l'utilisateur
            session['user_id'] = user['id']
            session['role'] = user['role'] # Le rôle est déjà une chaîne depuis la BDD
            session['nom'] = user['nom'] # Keep nom
            session['prenom'] = user.get('prenom') # Ajouter prenom s'il existe

            # Force the session to be saved
            session.modified = True

            # Ne pas renvoyer le hash du mot de passe au client
            user_info = {k: v for k, v in user.items() if k != 'mot_de_passe_hash'} # Exclure le hash

            return jsonify({
                "message": "Login successful",
                "user": user_info
            }), 200
        else:
            # Identifiants invalides
            return jsonify({"error": "Email ou mot de passe invalide"}), 401 # Non autorisé

    except mysql.connector.Error as err:
        app.logger.error(f"Database error during login: {err}", exc_info=True)
        return jsonify({"error": "Login failed due to database issue"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error during login: {e}", exc_info=True)
        return jsonify({"error": "An unexpected error occurred during login."}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

@app.route('/api/logout', methods=['POST'])
def logout():
    """Déconnecte l'utilisateur actuel."""
    session.clear() # Effacer toutes les données de session
    return jsonify({"message": "Logout successful"}), 200

@app.route('/api/check_session', methods=['GET'])
def check_session():
    """Vérifie si un utilisateur est actuellement connecté en utilisant SQL direct."""
    # Debug: Log all session keys and values
    session_content = {
        'user_id': session.get('user_id'),
        'role': session.get('role'),
        'all_keys': list(session.keys()),
        'session_exists': bool(session)
    }
    app.logger.debug(f"check_session request received - Session data: {session_content}")
    
    if 'user_id' in session:
        conn = get_db_connection()
        if not conn:
            # Impossible de vérifier la session si la BDD est hors service, traiter comme non connecté
            app.logger.error("check_session: Database connection error")
            session.clear()
            return jsonify({
                "isLoggedIn": False,
                "user": None,
                "error": "Database error checking session",
                "debug_session": session_content
            }), 500

        cursor = None
        try:
            cursor = conn.cursor(dictionary=True)
            query = "SELECT id, nom, prenom, email, role FROM Utilisateur WHERE id = %s"
            cursor.execute(query, (session['user_id'],))
            user = cursor.fetchone()

            if user:
                app.logger.debug(f"check_session: Found user in database: ID={user['id']}, role={user['role']}")
                
                # Ensure role in session matches role in database
                if user['role'] != session.get('role'):
                    app.logger.warning(f"check_session: Role mismatch - Session: {session.get('role')}, DB: {user['role']}")
                    # Fix role in session if it doesn't match
                    session['role'] = user['role']
                    session.modified = True
                    app.logger.info(f"check_session: Updated session role to {user['role']}")
                
                return jsonify({
                    "isLoggedIn": True,
                    "user": user,
                    "debug_session": session_content
                }), 200
            else:
                app.logger.warning(f"check_session: User ID {session.get('user_id')} not found in database")
                session.clear()  # Effacer la session invalide
                return jsonify({
                    "isLoggedIn": False,
                    "user": None,
                    "debug_session": session_content,
                    "error": "User not found in database"
                }), 200

        except mysql.connector.Error as err:
            app.logger.error(f"Database error checking session: {err}", exc_info=True)
            session.clear()
            return jsonify({"isLoggedIn": False, "user": None, "error": "Database error checking session"}), 500
        except Exception as e:
            app.logger.error(f"Unexpected error checking session: {e}", exc_info=True)
            session.clear()
            return jsonify({"isLoggedIn": False, "user": None, "error": "An unexpected error occurred checking session."}), 500
        finally:
            if cursor:
                cursor.close()
            if conn and conn.is_connected():
                conn.close()
    else:
        return jsonify({"isLoggedIn": False, "user": None}), 200

# ============================================================================
# Routes Produits
# ============================================================================

@app.route('/api/products/<int:product_id>', methods=['GET'])
def get_product_detail(product_id):
    """Point de terminaison pour obtenir les détails d'un seul produit en utilisant SQL direct."""
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Database connection error fetching product detail. Please check server logs."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Requête pour les détails du produit et joindre les infos artisan/utilisateur/catégorie
        query = """
            SELECT
                p.id,
                p.titre AS name,
                p.prix AS price,
                pi.image_url AS imageUrl,
                p.description,
                p.stock,
                c.nom AS category,
                a.id AS artisan_id,
                u.nom AS artisan_nom,
                u.prenom AS artisan_prenom,
                a.nom_entreprise AS artisan_nom_entreprise,
                a.bio AS artisan_bio,
                a.photo_url AS artisan_photo_url
            FROM Produit p
            JOIN Artisan a ON p.id_artisan = a.id
            JOIN Utilisateur u ON a.id = u.id
            LEFT JOIN Categorie c ON p.id_categorie = c.id
            LEFT JOIN (
                SELECT id_produit, image_url
                FROM Produit_Image
                -- Assuming only one image per product for simplicity here, or adjust logic
                LIMIT 1
            ) pi ON p.id = pi.id_produit
            WHERE p.id = %s
        """
        cursor.execute(query, (product_id,))
        product_data = cursor.fetchone()

        if not product_data:
            return jsonify({"error": "Product not found or not active"}), 404

        # Formater le résultat
        artisan_info = {
            "id": product_data['artisan_id'],
            "nom": product_data['artisan_nom'],
            "prenom": product_data['artisan_prenom'],
            "nom_entreprise": product_data['artisan_nom_entreprise'],
            "bio": product_data['artisan_bio'],
            "photo_url": product_data['artisan_photo_url']
        }

        product_detail = {
            "id": product_data['id'],
            "name": product_data['name'],
            "price": float(product_data['price']) if product_data.get('price') is not None else None,
            "imageUrl": product_data['imageUrl'] or "../images/placeholder.jpg", # Consider absolute path
            "description": product_data['description'],
            "stock": product_data['stock'],
            "category": product_data['category'],
            "artisan": artisan_info
        }

        return jsonify(product_detail)

    except mysql.connector.Error as err:
        app.logger.error(f"Database error fetching product details: {err}", exc_info=True)
        return jsonify({"error": "Failed to fetch product details due to database issue"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error fetching product details: {e}", exc_info=True)
        return jsonify({"error": "An unexpected error occurred fetching product details."}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/products', methods=['GET'])
def get_filtered_products():
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    try:
        cursor = conn.cursor(dictionary=True)

        # Récupération des filtres
        categories = request.args.getlist('category')  # Ex: ['bois', 'cuir']
        artisans = request.args.getlist('artisan')     # Ex: ['sophie-dupont']
        min_price = request.args.get('min_price', type=float)
        max_price = request.args.get('max_price', type=float)
        availability = request.args.getlist('availability')  # ['in-stock', 'custom-order']

        # Base de la requête SQL
        query = """
            SELECT ps.id, ps.titre AS name, ps.description, ps.prix AS price,
                   ps.stock, pi.image_url AS imageUrl, c.nom AS category,
                   a.nom_entreprise, a.id AS artisan_id, u.nom AS artisan_nom, u.prenom AS artisan_prenom
            FROM Produit ps
            JOIN Categorie c ON ps.id_categorie = c.id
            JOIN Artisan a ON ps.id_artisan = a.id
            JOIN Utilisateur u ON a.id = u.id
            LEFT JOIN (
                SELECT id_produit, image_url
                FROM Produit_Image
                -- Assuming only one image per product for simplicity here, or adjust logic
                LIMIT 1
            ) pi ON ps.id = pi.id_produit
            WHERE 1 = 1
        """
        params = []

        # Ajout des filtres dynamiques
        if categories:
            # Use parameterization for IN clause
            placeholders = ', '.join(['%s'] * len(categories))
            query += f" AND c.nom IN ({placeholders})"
            params.extend(categories)

        if artisans:
            # Use parameterization for IN clause
            placeholders = ', '.join(['%s'] * len(artisans))
            query += f" AND REPLACE(LOWER(u.nom), ' ', '') IN ({placeholders})"
            params.extend(artisans)

        if min_price is not None:
            query += " AND ps.prix >= %s"
            params.append(min_price)

        if max_price is not None:
            query += " AND ps.prix <= %s"
            params.append(max_price)

        if availability:
            availability_conditions = []
            if 'in-stock' in availability:
                availability_conditions.append("(ps.stock > 0)") # 'en-stock' signifie stock > 0
            if 'out-of-stock' in availability: # Changed from 'custom-order'
                availability_conditions.append("(ps.stock = 0)") # 'épuisé' signifie stock = 0
            if availability_conditions:
                 # If both 'in-stock' and 'out-of-stock' are selected, don't add a stock filter (show all)
                 # Otherwise, apply the selected filter(s)
                if not ('in-stock' in availability and 'out-of-stock' in availability):
                    query += " AND (" + " OR ".join(availability_conditions) + ")"

        # Tri (si besoin)
        sort = request.args.get('sort')  # Exemple: 'price-low', 'price-high', 'popularity'
        if sort == 'price-low':
            query += " ORDER BY ps.prix ASC"
        elif sort == 'price-high':
            query += " ORDER BY ps.prix DESC"
        elif sort == 'name-az':
            query += " ORDER BY ps.titre ASC"
        elif sort == 'name-za':
            query += " ORDER BY ps.titre DESC"
        elif sort == 'popularity':
            query += " ORDER BY ps.popularite DESC"
        else:
            query += " ORDER BY ps.id DESC"  # défaut : les plus récents

        # Exécution
        cursor.execute(query, params)
        produits = cursor.fetchall()

        produits = convert_decimal_fields(produits)
        return jsonify(produits)

    except Exception as e:
        app.logger.error(f"Error loading filtered products: {e}", exc_info=True)
        return jsonify({"error": "Une erreur est survenue lors du chargement des produits"}), 500

    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
# ============================================================================
# Routes pour la popularité des produits
# ============================================================================

@app.route('/api/products/update_popularity', methods=['POST'])
def update_product_popularity():
    """Point de terminaison pour mettre à jour les scores de popularité des produits."""
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # Appel de la procédure stockée qui met à jour la popularité de tous les produits
        cursor.callproc('mettre_a_jour_popularite_produits')

        # Valider les modifications
        conn.commit()

        return jsonify({"success": True, "message": "Les scores de popularité ont été mis à jour avec succès."}), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error updating product popularity: {err}", exc_info=True)
        return jsonify({"error": f"Erreur lors de la mise à jour des scores de popularité: {err}"}), 500

    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error updating product popularity: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue lors de la mise à jour des scores de popularité."}), 500

    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/filters', methods=['GET'])
def get_filters():
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    try:
        cursor = conn.cursor(dictionary=True)

        # Catégories avec nombre de produits
        cursor.execute("""
            SELECT c.id, c.nom, COUNT(ps.id) AS nb_produits
            FROM Categorie c
            LEFT JOIN Produit ps ON c.id = ps.id_categorie
            GROUP BY c.id, c.nom
        """)
        categories = cursor.fetchall()

        # Artisans avec nombre de produits
        cursor.execute("""
            SELECT a.id, u.nom, COUNT(ps.id) AS nb_produits
            FROM Artisan a
            JOIN Utilisateur u ON a.id = u.id
            LEFT JOIN Produit ps ON a.id = ps.id_artisan
            GROUP BY a.id, u.nom
        """)
        artisans = cursor.fetchall()

        # Disponibilités
        cursor.execute("SELECT COUNT(*) FROM Produit WHERE stock > 0")
        in_stock = cursor.fetchone()["COUNT(*)"]

        # Compter les produits avec stock = 0 comme 'épuisé'
        cursor.execute("SELECT COUNT(*) FROM Produit WHERE stock = 0") # Changed from IS NULL
        out_of_stock = cursor.fetchone()["COUNT(*)"] # Changed variable name

        return jsonify({
            "categories": categories,
            "artisans": artisans,
            "availability": {
                "in_stock": in_stock,
                "out_of_stock": out_of_stock # Changed key name
            }
        })

    except Exception as e:
        app.logger.error(f"Error loading filters: {e}", exc_info=True)
        return jsonify({"error": "Impossible de charger les filtres"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# ============================================================================
# Routes Artisan
# ============================================================================

@app.route('/api/artisan/dashboard_data', methods=['GET'])
@role_required(['artisan']) # Use decorator for auth check
def get_artisan_dashboard_data():
    """Récupère les données du tableau de bord pour l'artisan connecté."""
    artisan_id = session['user_id']
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # 1. Récupérer les statistiques de base
        dashboard_data = {
            "artisan_info": {},
            "stats": {
                "total_products": 0,
                "total_orders": 0, # Changed from recent_orders
                "total_sales": 0,  # Total des ventes en valeur
                "low_stock_products": 0 # Produits dont le stock est bas
            },
            "recent_orders": [],
            "popular_products": []
        }

        # 2. Infos de base sur l'artisan
        cursor.execute("""
            SELECT
                u.nom, u.prenom, a.nom_entreprise, a.photo_url
            FROM Artisan a
            JOIN Utilisateur u ON a.id = u.id
            WHERE a.id = %s
        """, (artisan_id,))

        artisan_info = cursor.fetchone()
        if artisan_info:
            dashboard_data["artisan_info"] = artisan_info

        # 3. Statistiques de base
        # Nombre total de produits
        cursor.execute("""
            SELECT COUNT(*) as total
            FROM Produit
            WHERE id_artisan = %s
        """, (artisan_id,))
        result = cursor.fetchone()
        dashboard_data["stats"]["total_products"] = result['total'] if result else 0

        # Nombre total de commandes
        cursor.execute("""
            SELECT COUNT(DISTINCT co.id) as total
            FROM Commande co
            JOIN Commande_Item ci ON co.id = ci.id_commande
            JOIN Produit p ON ci.id_produit = p.id
            WHERE p.id_artisan = %s
        """, (artisan_id,))
        result = cursor.fetchone()
        dashboard_data["stats"]["total_orders"] = result['total'] if result else 0 # Changed key

        # Total des ventes (valeur)
        cursor.execute("""
            SELECT SUM(ci.prix_unitaire * ci.quantite) as total
            FROM Commande co
            JOIN Commande_Item ci ON co.id = ci.id_commande
            JOIN Produit p ON ci.id_produit = p.id
            WHERE p.id_artisan = %s
        """, (artisan_id,))
        result = cursor.fetchone()
        sales_value = result['total'] if result and result['total'] else 0
        dashboard_data["stats"]["total_sales"] = float(sales_value)

        # Produits avec stock bas (moins de 5 unités)
        cursor.execute("""
            SELECT COUNT(*) as total
            FROM Produit
            WHERE id_artisan = %s AND stock < 5 AND stock IS NOT NULL
        """, (artisan_id,))
        result = cursor.fetchone()
        dashboard_data["stats"]["low_stock_products"] = result['total'] if result else 0

        # Total items sold
        cursor.execute("""
            SELECT SUM(ci.quantite) as total
            FROM Commande_Item ci
            JOIN Produit p ON ci.id_produit = p.id
            WHERE p.id_artisan = %s
        """, (artisan_id,))
        result = cursor.fetchone()
        dashboard_data["stats"]["total_items_sold"] = int(result['total']) if result and result['total'] else 0

        # 4. Commandes récentes
        cursor.execute("""
            SELECT
                co.id, co.date_commande, co.statut,
                u.nom AS client_nom, u.prenom AS client_prenom,
                SUM(ci.quantite) AS nb_items,
                SUM(ci.prix_unitaire * ci.quantite) AS montant_total,
                GROUP_CONCAT(p.titre SEPARATOR ', ') AS product_titles -- Add product titles
            FROM Commande co
            JOIN Commande_Item ci ON co.id = ci.id_commande
            JOIN Produit p ON ci.id_produit = p.id
            JOIN Utilisateur u ON co.id_client = u.id
            WHERE p.id_artisan = %s
            GROUP BY co.id, co.date_commande, co.statut, u.nom, u.prenom
            ORDER BY co.date_commande DESC
            LIMIT 5
        """, (artisan_id,))
        recent_orders = cursor.fetchall()

        # Convertir les valeurs décimales
        for order in recent_orders:
            order['montant_total'] = float(order['montant_total']) if order['montant_total'] else 0
            # Formatage de la date si nécessaire
            if 'date_commande' in order and order['date_commande']:
                order['date_commande'] = order['date_commande'].strftime('%Y-%m-%d %H:%M:%S')

        dashboard_data["recent_orders"] = recent_orders

        # 5. Produits populaires (basés sur les ventes ou la popularité)
        cursor.execute("""
            SELECT
                p.id, p.titre, p.prix, p.stock,
                pi.image_url AS photo_principale_url, -- Fetch from Produit_Image, let frontend handle null/placeholder
                SUM(ci.quantite) AS nb_vendus
            FROM Produit p
            LEFT JOIN Commande_Item ci ON p.id = ci.id_produit
            LEFT JOIN Commande co ON ci.id_commande = co.id
            LEFT JOIN Produit_Image pi ON p.id = pi.id_produit AND pi.est_principale = TRUE -- Join for primary image
            WHERE p.id_artisan = %s
            GROUP BY p.id, p.titre, p.prix, p.stock, photo_principale_url -- Group by the derived alias
            ORDER BY nb_vendus DESC
            LIMIT 5
        """, (artisan_id,))
        popular_products = cursor.fetchall()

        # Convertir les valeurs décimales
        for product in popular_products:
            product['prix'] = float(product['prix']) if product['prix'] else 0

        dashboard_data["popular_products"] = popular_products

        return jsonify(dashboard_data)

    except mysql.connector.Error as err:
        app.logger.error(f"Database error loading artisan dashboard data: {err}", exc_info=True)
        return jsonify({"error": "Impossible de charger les données du tableau de bord"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error loading artisan dashboard data: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/artisan/products', methods=['GET'])
@role_required(['artisan']) # Use decorator for auth check
def get_artisan_products():
    """Récupère les produits de l'artisan connecté."""
    artisan_id = session['user_id']
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # --- 1. Fetch Categories for Filter ---
        cursor.execute("""
            SELECT DISTINCT c.id, c.nom
            FROM Categorie c
            JOIN Produit p ON c.id = p.id_categorie
            WHERE p.id_artisan = %s
            ORDER BY c.nom
        """, (artisan_id,))
        categories = cursor.fetchall()

        # --- 2. Calculate Summary Statistics ---
        # Total Products
        cursor.execute("SELECT COUNT(*) as total FROM Produit WHERE id_artisan = %s", (artisan_id,))
        total_products = cursor.fetchone()['total'] or 0

        # Active Products (Assuming active means stock > 0 or stock IS NULL for custom orders?)
        # Let's refine this: Assume active means not explicitly marked inactive (if such a field existed)
        # For now, let's count products with stock > 0 as 'active' for simplicity
        cursor.execute("SELECT COUNT(*) as total FROM Produit WHERE id_artisan = %s AND stock > 0", (artisan_id,))
        active_products = cursor.fetchone()['total'] or 0

        # Inactive / Out of Stock Products (stock = 0)
        cursor.execute("SELECT COUNT(*) as total FROM Produit WHERE id_artisan = %s AND stock = 0", (artisan_id,))
        inactive_products = cursor.fetchone()['total'] or 0

        # Total Sales Value (for this artisan)
        cursor.execute("""
            SELECT SUM(ci.prix_unitaire * ci.quantite) as total
            FROM Commande_Item ci
            JOIN Produit p ON ci.id_produit = p.id
            WHERE p.id_artisan = %s
        """, (artisan_id,))
        total_sales_result = cursor.fetchone()
        total_sales = float(total_sales_result['total']) if total_sales_result and total_sales_result['total'] else 0.0

        summary = {
            "total_products": total_products,
            "active_products": active_products,
            "inactive_products": inactive_products,
            "total_sales": total_sales
        }

        # --- 3. Fetch Filtered/Sorted Product List ---

        # Paramètres de filtrage optionnels depuis l'URL
        category = request.args.get('category')
        search_term = request.args.get('search')
        sort_by = request.args.get('sort', 'titre_asc') # Tri par défaut: titre ascendant

        # Construction de la requête de base
        query = """
            SELECT
                p.id, p.titre, p.description, p.prix, p.stock,
                pi.image_url AS photo_principale_url, -- Fetch from Produit_Image, let frontend handle null/placeholder
                p.date_ajout, p.popularite,
                c.nom AS categorie_nom
            FROM Produit p
            LEFT JOIN Categorie c ON p.id_categorie = c.id
            LEFT JOIN Produit_Image pi ON p.id = pi.id_produit AND pi.est_principale = TRUE -- Join for primary image
            WHERE p.id_artisan = %s
        """
        params = [artisan_id]

        # Ajouter les filtres si présents
        if category:
            query += " AND c.nom = %s"
            params.append(category)

        if search_term:
            query += " AND (p.titre LIKE %s OR p.description LIKE %s)"
            search_pattern = f"%{search_term}%"
            params.append(search_pattern)
            params.append(search_pattern)

        # Ajouter le tri
        if sort_by == 'titre_asc':
            query += " ORDER BY p.titre ASC"
        elif sort_by == 'titre_desc':
            query += " ORDER BY p.titre DESC"
        elif sort_by == 'prix_asc':
            query += " ORDER BY p.prix ASC"
        elif sort_by == 'prix_desc':
            query += " ORDER BY p.prix DESC"
        elif sort_by == 'date_desc':
            query += " ORDER BY p.date_ajout DESC"
        elif sort_by == 'popularite_desc':
            query += " ORDER BY p.popularite DESC"
        else:
            query += " ORDER BY p.titre ASC" # Défaut

        cursor.execute(query, params)
        products = cursor.fetchall()

        # Convertir les Decimal en float pour JSON
        for product in products:
            if 'prix' in product and product['prix'] is not None:
                product['prix'] = float(product['prix'])
            if 'popularite' in product and product['popularite'] is not None:
                product['popularite'] = float(product['popularite'])
            # Formater la date si nécessaire
            if 'date_ajout' in product and product['date_ajout']:
                product['date_ajout'] = product['date_ajout'].strftime('%Y-%m-%d')

        # --- 4. Combine Results ---
        result_data = {
            "categories": categories,
            "summary": summary,
            "products": products
        }

        return jsonify(result_data)

    except mysql.connector.Error as err:
        app.logger.error(f"Database error loading artisan products: {err}", exc_info=True)
        return jsonify({"error": "Impossible de charger les produits"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error loading artisan products: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/artisan/inventory/update', methods=['POST'])
@role_required(['artisan']) # Use decorator for auth check
def update_artisan_inventory():
    """Met à jour le stock des produits de l'artisan connecté."""
    artisan_id = session['user_id']
    data = request.get_json()

    if not data or 'updates' not in data:
        return jsonify({"error": "Données d'inventaire manquantes"}), 400

    updates = data['updates']
    if not isinstance(updates, list) or not updates:
        return jsonify({"error": "Le format des mises à jour d'inventaire est invalide"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # Débuter une transaction
        conn.start_transaction()

        success_count = 0
        failed_products = []

        for item in updates:
            product_id = item.get('id')
            new_stock = item.get('stock')

            # Validation de base
            if not product_id or new_stock is None:
                failed_products.append({"id": product_id, "reason": "ID de produit ou stock manquant"})
                continue

            # Vérifier que le produit appartient à l'artisan
            cursor.execute("""
                SELECT id FROM Produit
                WHERE id = %s AND id_artisan = %s
            """, (product_id, artisan_id))

            if not cursor.fetchone():
                failed_products.append({"id": product_id, "reason": "Produit non trouvé ou n'appartient pas à cet artisan"})
                continue

            # Mettre à jour le stock
            cursor.execute("""
                UPDATE Produit
                SET stock = %s
                WHERE id = %s AND id_artisan = %s
            """, (new_stock, product_id, artisan_id))

            success_count += 1

        conn.commit()

        response = {
            "message": f"{success_count} produits mis à jour avec succès",
            "success_count": success_count,
            "failed_count": len(failed_products),
            "failed_products": failed_products
        }

        return jsonify(response), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error updating inventory: {err}", exc_info=True)
        return jsonify({"error": "Impossible de mettre à jour l'inventaire"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error updating inventory: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

@app.route('/api/artisan/products', methods=['POST'])
@role_required(['artisan'])
def add_artisan_product():
    """Adds a new product for the logged-in artisan."""
    artisan_id = session['user_id']

    # 2. Get Data from Form and Files
    if 'product_images' not in request.files:
        app.logger.debug("No 'product_images' found in request files.")

    # Extract text fields from request.form
    titre = request.form.get('name')
    description = request.form.get('description')
    prix_str = request.form.get('price')
    stock_str = request.form.get('stock_quantity')
    id_categorie = request.form.get('category') # Frontend sends category ID now
    materials = request.form.get('materials') # Get materials if sent

    # Get uploaded files
    uploaded_files = request.files.getlist('product_images')
    primary_image_index = int(request.form.get('primary_image_index', 0)) # Get index of primary image

    # Check for all required fields, including stock
    if not titre or not description or not prix_str or not id_categorie or stock_str is None:
        return jsonify({"error": "Missing required fields (name, description, price, category ID, stock_quantity)"}), 400

    try:
        prix = decimal.Decimal(prix_str)
        if prix <= 0:
            raise ValueError("Price must be positive")
    except (ValueError, decimal.InvalidOperation):
        return jsonify({"error": "Invalid price format"}), 400

    # Validate stock quantity (now guaranteed to be present)
    try:
        stock = int(stock_str)
        if stock < 0:
            raise ValueError("Stock cannot be negative")
    except ValueError:
        return jsonify({"error": "Invalid stock quantity format (must be a non-negative integer)"}), 400

    # Validate category ID
    try:
        id_categorie = int(id_categorie)
    except (ValueError, TypeError):
         return jsonify({"error": "Invalid category ID format"}), 400

    # 3. Database Operations
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Database connection error"}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # 4. Verify Category ID exists (already have the ID)
        cursor.execute("SELECT id FROM Categorie WHERE id = %s", (id_categorie,))
        if not cursor.fetchone():
            return jsonify({"error": f"Category with ID '{id_categorie}' not found"}), 400
        # id_categorie is already the correct integer ID

        # 5. Start Transaction - handle transaction already in progress
        try:
            conn.start_transaction()
        except mysql.connector.Error as err:
            # If there's already a transaction in progress, try to roll it back and start a new one
            if "Transaction already in progress" in str(err):
                app.logger.warning("Transaction already in progress, rolling back and starting new one.")
                conn.rollback()
                conn.start_transaction()
            else:
                raise

        # 6. Handle File Uploads and Prepare Image Data
        saved_image_paths = []
        primary_image_db_path = None
        for index, file in enumerate(uploaded_files):
            if file and allowed_file(file.filename):
                original_filename = secure_filename(file.filename)
                # Create a unique filename to avoid collisions
                ext = original_filename.rsplit('.', 1)[1].lower()
                unique_filename = f"{uuid.uuid4()}.{ext}"
                save_path = os.path.join(app.config['UPLOAD_FOLDER'], unique_filename)
                try:
                    file.save(save_path)
                    # Store path relative to the web server root for DB/URL generation
                    db_path = f"/uploads/product_images/{unique_filename}"
                    saved_image_paths.append(db_path)
                    if index == primary_image_index:
                        primary_image_db_path = db_path
                except Exception as upload_err:
                    app.logger.error(f"Failed to save uploaded image '{original_filename}': {upload_err}", exc_info=True)
                    # Decide how to handle partial upload failures - rollback? skip file?
                    conn.rollback()
                    return jsonify({"error": f"Failed to save image '{original_filename}'"}), 500
            else:
                app.logger.info(f"Skipping file upload for '{file.filename}' - not allowed or invalid.")

        # Default primary image if something went wrong or no images uploaded
        if not primary_image_db_path and saved_image_paths:
             primary_image_db_path = saved_image_paths[0]
        elif not saved_image_paths:
             primary_image_db_path = None # Or a default placeholder image path

        # 7. Insert into Produit (photo_principale_url removed, handled by Produit_Image)
        insert_product_query = """
            INSERT INTO Produit (id_artisan, id_categorie, titre, description, prix, stock, date_ajout)
            VALUES (%s, %s, %s, %s, %s, %s, NOW())
        """
        cursor.execute(insert_product_query, (artisan_id, id_categorie, titre, description, prix, stock))
        new_product_id = cursor.lastrowid

        # 8. Insert into Produit_Image (using saved paths)
        if saved_image_paths:
            insert_image_query = """
                INSERT INTO Produit_Image (id_produit, image_url, ordre, est_principale)
                VALUES (%s, %s, %s, %s)
            """
            image_data = []
            for index, db_path in enumerate(saved_image_paths):
                is_primary = (index == primary_image_index)
                image_data.append((new_product_id, db_path, index, is_primary))

            if image_data:
                cursor.executemany(insert_image_query, image_data)

        # 9. Commit Transaction
        conn.commit()

        return jsonify({"message": "Product added successfully", "product_id": new_product_id}), 201

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error adding product: {err}", exc_info=True)
        return jsonify({"error": "Failed to add product due to database issue"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error adding product: {e}", exc_info=True)
        return jsonify({"error": "An unexpected error occurred while adding the product."}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()



@app.route('/api/artisan/products/<int:product_id>/stock', methods=['PUT'])
@role_required(['artisan'])
def update_artisan_product_stock(product_id):
    """Updates the stock for a specific product for the logged-in artisan."""
    artisan_id = session['user_id']
    data = request.get_json()

    if not data or 'stock' not in data:
        return jsonify({"error": "Missing 'stock' in request body"}), 400

    try:
        # Ensure stock is an integer
        new_stock = int(data['stock'])
        if new_stock < 0:
             return jsonify({"error": "Stock cannot be negative"}), 400
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid stock value, must be an integer"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Database connection error"}), 500

    cursor = None
    try:
        cursor = conn.cursor()
        conn.start_transaction()

        # Verify product ownership before updating
        cursor.execute("SELECT id FROM Produit WHERE id = %s AND id_artisan = %s", (product_id, artisan_id))
        product = cursor.fetchone()
        if not product:
            conn.rollback() # Product not found or doesn't belong to this artisan
            return jsonify({"error": "Product not found or permission denied"}), 404

        # Update the stock
        cursor.execute("""
            UPDATE Produit
            SET stock = %s
            WHERE id = %s AND id_artisan = %s
        """, (new_stock, product_id, artisan_id))

        # Check if the update was successful (rowcount might be 0 if stock was already the target value, but that's okay)
        # The ownership check above is the main guard.

        conn.commit()
        return jsonify({"message": "Stock updated successfully", "product_id": product_id, "new_stock": new_stock}), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error updating stock for product {product_id}: {err}", exc_info=True)
        return jsonify({"error": "Failed to update stock due to database issue"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error updating stock for product {product_id}: {e}", exc_info=True)
        return jsonify({"error": "An unexpected error occurred while updating stock."}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

@app.route('/api/artisan/profile', methods=['GET'])
@role_required(['artisan'])
def get_artisan_profile():
    """Récupère les informations de profil de l'artisan connecté."""
    # Initial role check removed, relying on @role_required decorator
    
    # Create safe default profile data structure
    default_profile = {
        "id": session.get('user_id'),
        "nom": "",
        "prenom": "",
        "email": "",
        "nom_entreprise": "",
        "bio": "",
        "adresse": {
            "rue": "",
            "ville": "",
            "code_postal": "",
            "pays": ""
        },
        "telephone": "",
        "categorie_nom": "",
        "artisan_depuis": None
    }
    
    artisan_id = session.get('user_id')
    if not artisan_id:
        app.logger.error("No user_id in session")
        return jsonify(default_profile), 200  # Return default data instead of error
    
    conn = get_db_connection()
    if not conn:
        app.logger.error("Database connection error in profile")
        return jsonify(default_profile), 200  # Return default data instead of error

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        
        # First, get basic user and artisan data which should always exist
        basic_query = """
            SELECT
                u.id, u.nom, u.prenom, u.email,
                a.nom_entreprise, a.bio, a.photo_url
            FROM Utilisateur u
            JOIN Artisan a ON u.id = a.id
            WHERE u.id = %s
        """
        
        cursor.execute(basic_query, (artisan_id,))
        profile_data = cursor.fetchone()
        
        if not profile_data:
            app.logger.warning(f"Profile not found for artisan ID {artisan_id}")
            return jsonify(default_profile), 200  # Return default profile
        
        # Now try to get category data in a separate query
        try:
            category_query = """
                SELECT c.nom AS categorie_nom
                FROM Artisan_Categorie ac
                JOIN Categorie c ON ac.id_categorie = c.id
                WHERE ac.id_artisan = %s
                LIMIT 1
            """
            cursor.execute(category_query, (artisan_id,))
            category_data = cursor.fetchone()
            if category_data:
                profile_data['categorie_nom'] = category_data['categorie_nom']
            else:
                profile_data['categorie_nom'] = ""
        except Exception as cat_err:
            app.logger.error(f"Error fetching category: {cat_err}")
            profile_data['categorie_nom'] = ""
            
        # Try to get address data in a separate query
        try:
            address_query = """
                SELECT
                    rue AS adresse_rue,
                    ville AS adresse_ville,
                    code_postal AS adresse_code_postal,
                    pays AS adresse_pays
                FROM Adresse
                WHERE id_utilisateur = %s AND est_defaut = TRUE
                LIMIT 1
            """
            cursor.execute(address_query, (artisan_id,))
            address_data = cursor.fetchone() or {}
        except Exception as addr_err:
            app.logger.error(f"Error fetching address: {addr_err}")
            address_data = {}

        # Create address structure
        profile_data['adresse'] = {
            "rue": address_data.get('adresse_rue', ""),
            "ville": address_data.get('adresse_ville', ""),
            "code_postal": address_data.get('adresse_code_postal', ""),
            "pays": address_data.get('adresse_pays', "")
        }
        
        # Set telephone to empty string as it's not in the DB schema
        profile_data['telephone'] = ""
        
        # Try to get artisan_depuis in a separate query
        try:
            since_query = """
                SELECT YEAR(MIN(date_ajout)) as artisan_depuis
                FROM Produit
                WHERE id_artisan = %s
            """
            cursor.execute(since_query, (artisan_id,))
            since_data = cursor.fetchone()
            profile_data['artisan_depuis'] = since_data.get('artisan_depuis') if since_data else None
        except Exception as since_err:
            app.logger.error(f"Error fetching artisan_depuis: {since_err}")
            profile_data['artisan_depuis'] = None
        
        app.logger.info(f"Successfully fetched profile for artisan ID {artisan_id}")
        return jsonify(profile_data)

        return jsonify(profile_data)


    except mysql.connector.Error as err:
        app.logger.error(f"Database error fetching artisan profile for ID {artisan_id}: {err}", exc_info=True)
        return jsonify(default_profile), 200  # Return default profile instead of error
    except Exception as e:
        app.logger.error(f"Unexpected error fetching artisan profile for ID {artisan_id}: {e}", exc_info=True)
        return jsonify(default_profile), 200  # Return default profile instead of error
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/artisan/profile', methods=['PUT'])
@role_required(['artisan'])
def update_artisan_profile():
    """Met à jour les informations de profil de l'artisan connecté."""
    artisan_id = session['user_id']
    data = request.get_json()

    if not data:
        return jsonify({"error": "Aucune donnée fournie"}), 400

    # --- Extract Data ---
    # Basic Info
    nom = data.get('lastName')
    prenom = data.get('firstName')
    email = data.get('email')
    nom_entreprise = data.get('businessName')
    # photo_url = data.get('photoUrl') # Image upload needs separate handling
    main_category_name = data.get('mainCategory') # Category name/code like 'bois'
    # artisan_since = data.get('artisanSince') # This is derived, not stored directly

    # Bio Info
    bio = data.get('bioText')
    # specialties = data.get('specialties') # Needs parsing/handling if stored

    # Address Info (Assuming update of the default address)
    telephone = data.get('phone')
    rue = data.get('street')
    # street2 = data.get('street2') # Assuming street2 is not in DB schema
    ville = data.get('city')
    code_postal = data.get('postalCode')
    pays = data.get('country')

    # --- Identify which fields are present in the request ---
    fields_present = data.keys()
    
    # Define field groups for each section
    basic_info_keys = {'lastName', 'firstName', 'email', 'businessName', 'mainCategory'}
    address_keys = {'street', 'city', 'postalCode', 'country'}
    bio_keys = {'bioText'}
    
    # Check which sections are being updated
    is_basic_info_update = any(key in fields_present for key in basic_info_keys)
    is_address_update = any(key in fields_present for key in address_keys)
    is_bio_update = any(key in fields_present for key in bio_keys)
    
    # --- Conditional Validation ---
    # Only validate basic info fields if any basic info field is present
    if is_basic_info_update:
        missing_fields = []
        if 'lastName' in fields_present and not nom:
            missing_fields.append('lastName')
        if 'firstName' in fields_present and not prenom:
            missing_fields.append('firstName')
        if 'email' in fields_present and not email:
            missing_fields.append('email')
        if 'businessName' in fields_present and not nom_entreprise:
            missing_fields.append('businessName')
        if 'mainCategory' in fields_present and not main_category_name:
            missing_fields.append('mainCategory')
            
        if missing_fields:
            return jsonify({"error": f"Missing required basic info fields: {', '.join(missing_fields)}"}), 400
    
    # Only validate address fields if any address field is present
    if is_address_update:
        missing_fields = []
        if 'street' in fields_present and not rue:
            missing_fields.append('street')
        if 'city' in fields_present and not ville:
            missing_fields.append('city')
        if 'postalCode' in fields_present and not code_postal:
            missing_fields.append('postalCode')
        if 'country' in fields_present and not pays:
            missing_fields.append('country')
            
        if missing_fields:
            return jsonify({"error": f"Missing required address fields: {', '.join(missing_fields)}"}), 400
    
    # Add more specific validation (email format, phone format, etc.) as needed

    # --- Database Operations ---
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Database connection error"}), 500

    cursor = None
    try:
        cursor = conn.cursor()
        conn.start_transaction()

        # --- 1. Update Utilisateur table (conditionally) ---
        if is_basic_info_update:
            # Build the update query dynamically based on which fields are present
            user_fields = []
            user_values = []
            
            if 'lastName' in fields_present:
                user_fields.append("nom = %s")
                user_values.append(nom)
                
            if 'firstName' in fields_present:
                user_fields.append("prenom = %s")
                user_values.append(prenom)
                
            if 'email' in fields_present:
                user_fields.append("email = %s")
                user_values.append(email)
            
            if 'phone' in fields_present and telephone:
                user_fields.append("telephone = %s")
                user_values.append(telephone)
                
            if user_fields:  # Only execute if we have fields to update
                set_clause = ", ".join(user_fields)
                update_user_query = f"UPDATE Utilisateur SET {set_clause} WHERE id = %s"
                user_values.append(artisan_id)  # Add the WHERE parameter
                cursor.execute(update_user_query, tuple(user_values))

        # --- 2. Update Artisan table (conditionally) ---
        artisan_fields = []
        artisan_values = []
        
        if 'businessName' in fields_present:
            artisan_fields.append("nom_entreprise = %s")
            artisan_values.append(nom_entreprise)
            
        if 'bioText' in fields_present:
            artisan_fields.append("bio = %s")
            artisan_values.append(bio)
        
        if artisan_fields:  # Only execute if we have fields to update
            set_clause = ", ".join(artisan_fields)
            update_artisan_query = f"UPDATE Artisan SET {set_clause} WHERE id = %s"
            artisan_values.append(artisan_id)  # Add the WHERE parameter
            cursor.execute(update_artisan_query, tuple(artisan_values))

        # --- 3. Update Main Category (only if provided) ---
        if 'mainCategory' in fields_present and main_category_name:
            # Find category ID
            cursor.execute("SELECT id FROM Categorie WHERE nom = %s", (main_category_name,))
            category_result = cursor.fetchone()
            if not category_result:
                conn.rollback()
                return jsonify({"error": f"Category '{main_category_name}' not found"}), 400
            id_categorie = category_result[0]

            # Delete existing links for this artisan
            cursor.execute("DELETE FROM Artisan_Categorie WHERE id_artisan = %s", (artisan_id,))
            # Insert the new link
            cursor.execute("INSERT INTO Artisan_Categorie (id_artisan, id_categorie) VALUES (%s, %s)", (artisan_id, id_categorie))

        # --- 4. Update Default Address (only if address fields are present) ---
        if is_address_update:
            # Check if default address exists
            cursor.execute("SELECT id FROM Adresse WHERE id_utilisateur = %s AND est_defaut = TRUE", (artisan_id,))
            default_address = cursor.fetchone()
            
            # Get name components for the address
            if not (prenom and nom) and ('firstName' not in fields_present or 'lastName' not in fields_present):
                # Get the user's current name if not provided in this update
                cursor.execute("SELECT prenom, nom FROM Utilisateur WHERE id = %s", (artisan_id,))
                user_data = cursor.fetchone()
                if user_data:
                    if 'firstName' not in fields_present:
                        prenom = user_data[0]
                    if 'lastName' not in fields_present:
                        nom = user_data[1]
            
            address_name = f"{prenom} {nom}" if prenom and nom else "Adresse par défaut"
            
            if default_address:
                # Build the address update query dynamically
                addr_fields = []
                addr_values = []
                
                # Always include name since we constructed it from current data if needed
                addr_fields.append("nom = %s")
                addr_values.append(address_name)
                
                if 'street' in fields_present:
                    addr_fields.append("rue = %s")
                    addr_values.append(rue)
                    
                if 'city' in fields_present:
                    addr_fields.append("ville = %s")
                    addr_values.append(ville)
                    
                if 'postalCode' in fields_present:
                    addr_fields.append("code_postal = %s")
                    addr_values.append(code_postal)
                    
                if 'country' in fields_present:
                    addr_fields.append("pays = %s")
                    addr_values.append(pays)
                
                # Update the address
                set_clause = ", ".join(addr_fields)
                update_address_query = f"UPDATE Adresse SET {set_clause} WHERE id = %s"
                addr_values.append(default_address[0])  # Add the WHERE parameter
                cursor.execute(update_address_query, tuple(addr_values))
            else:
                # Only insert if all required address fields are present
                if rue and ville and code_postal and pays:
                    # Insert new default address
                    insert_address_query = """
                        INSERT INTO Adresse (id_utilisateur, nom, rue, ville, code_postal, pays, est_defaut, type)
                        VALUES (%s, %s, %s, %s, %s, %s, TRUE, 'les_deux')
                    """
                    cursor.execute(insert_address_query, (artisan_id, address_name, rue, ville, code_postal, pays))

        # --- Commit ---
        conn.commit()
        return jsonify({"message": "Profil mis à jour avec succès"}), 200

    except mysql.connector.Error as err:
        if conn: conn.rollback()
        # Handle potential duplicate email error specifically
        if err.errno == errorcode.ER_DUP_ENTRY:
             if 'email' in fields_present:
                 return jsonify({"error": "Cet email est déjà utilisé par un autre compte."}), 409
             else:
                 return jsonify({"error": "Une contrainte d'unicité a été violée."}), 409

        app.logger.error(f"Database error updating artisan profile {artisan_id}: {err}", exc_info=True)
        
        # More specific error message based on which section was being updated
        error_msg = "Impossible de mettre à jour le profil"
        if is_basic_info_update and not is_address_update and not is_bio_update:
            error_msg = "Impossible de mettre à jour les informations de base"
        elif is_address_update and not is_basic_info_update and not is_bio_update:
            error_msg = "Impossible de mettre à jour l'adresse"
        elif is_bio_update and not is_basic_info_update and not is_address_update:
            error_msg = "Impossible de mettre à jour la biographie"
            
        return jsonify({"error": error_msg}), 500
    except Exception as e:
        if conn: conn.rollback()
        app.logger.error(f"Unexpected error updating artisan profile {artisan_id}: {e}", exc_info=True)
        
        # Check if it's a validation error we're aware of
        error_msg = str(e)
        if "Missing required" in error_msg or "Category" in error_msg:
            return jsonify({"error": error_msg}), 400
        else:
            return jsonify({"error": "Une erreur inattendue est survenue lors de la mise à jour du profil"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

# ============================================================================
# Route pour gérer la photo de profil de l'artisan
# ============================================================================
@app.route('/api/artisan/profile/photo', methods=['POST', 'DELETE'])
@role_required(['artisan'])
def manage_artisan_profile_photo():
    """Handles uploading or deleting the artisan's profile photo."""
    artisan_id = session['user_id']
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()
        conn.start_transaction()

        if request.method == 'POST':
            # --- Handle Photo Upload ---
            if 'profile_photo' not in request.files:
                return jsonify({"error": "Aucun fichier photo fourni ('profile_photo')"}), 400

            file = request.files['profile_photo']
            if file.filename == '':
                 return jsonify({"error": "Nom de fichier vide"}), 400

            if file and allowed_file(file.filename):
                original_filename = secure_filename(file.filename)
                ext = original_filename.rsplit('.', 1)[1].lower()
                unique_filename = f"profile_{artisan_id}_{uuid.uuid4()}.{ext}"
                # Use the same upload folder structure as product images
                profile_upload_folder = os.path.join(app.root_path, 'uploads', 'profile_photos')
                os.makedirs(profile_upload_folder, exist_ok=True) # Ensure dir exists
                save_path = os.path.join(profile_upload_folder, unique_filename)

                try:
                    file.save(save_path)
                    # Store path relative to web server root
                    db_path = f"/uploads/profile_photos/{unique_filename}"

                    # Update Artisan table
                    cursor.execute("UPDATE Artisan SET photo_url = %s WHERE id = %s", (db_path, artisan_id))
                    conn.commit()
                    return jsonify({"message": "Photo de profil mise à jour", "photo_url": db_path}), 200

                except Exception as upload_err:
                    conn.rollback()
                    app.logger.error(f"Failed to save profile photo '{original_filename}': {upload_err}", exc_info=True)
                    return jsonify({"error": f"Échec de la sauvegarde de la photo"}), 500
            else:
                 return jsonify({"error": "Type de fichier non autorisé ou fichier invalide"}), 400

        elif request.method == 'DELETE':
            # --- Handle Photo Deletion ---
            # Set photo_url to NULL or a default placeholder path
            default_photo = None # Or '/path/to/default/avatar.png'
            cursor.execute("UPDATE Artisan SET photo_url = %s WHERE id = %s", (default_photo, artisan_id))
            conn.commit()
            return jsonify({"message": "Photo de profil supprimée"}), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error managing profile photo for artisan {artisan_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible de gérer la photo de profil"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error managing profile photo for artisan {artisan_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

@app.route('/api/artisan/inventory', methods=['GET'])
@role_required(['artisan'])
def get_artisan_inventory():
    """Récupère les données d'inventaire pour l'artisan connecté."""
    artisan_id = session['user_id']
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Récupérer les produits avec stock (ignorer ceux avec stock NULL, car ce sont des services/sur mesure)
        # Ajouter une colonne pour le seuil (à ajouter à la table Produit si nécessaire)
        query_inventory = """
            SELECT
                p.id, p.titre, p.prix, p.stock,
                pi.image_url AS photo_principale_url, -- Fetch from Produit_Image, let frontend handle null/placeholder
                c.nom AS categorie_nom
            FROM Produit p
            LEFT JOIN Categorie c ON p.id_categorie = c.id
            LEFT JOIN Produit_Image pi ON p.id = pi.id_produit AND pi.est_principale = TRUE -- Join for primary image
            WHERE p.id_artisan = %s -- Removed 'AND p.stock IS NOT NULL' to show all products
            ORDER BY p.titre ASC
        """
        cursor.execute(query_inventory, (artisan_id,))
        inventory_raw = cursor.fetchall()

        # Convertir Decimal
        inventory = []
        summary_counts = {'in_stock': 0, 'out_of_stock': 0}

        for item in inventory_raw:
            item['prix'] = float(item['prix']) if item['prix'] else 0.0
            item['stock'] = int(item['stock']) # Stock should be integer

            # Ajouter status pour l'UI
            if item['stock'] <= 0:
                item['stock_status'] = 'out_of_stock'
                summary_counts['out_of_stock'] += 1
            else:
                item['stock_status'] = 'in_stock'
                summary_counts['in_stock'] += 1

            inventory.append(item)

        # Fetch categories relevant to this artisan's inventory
        cursor.execute("""
            SELECT DISTINCT c.id, c.nom
            FROM Categorie c
            JOIN Produit p ON c.id = p.id_categorie
            WHERE p.id_artisan = %s -- Removed 'AND p.stock IS NOT NULL' for consistency
            ORDER BY c.nom
        """, (artisan_id,))
        categories = cursor.fetchall()

        # Prepare final result structure matching frontend expectations
        summary_counts['total_products'] = len(inventory) # Add total count to summary

        result = {
            "inventory": inventory,
            "summary": summary_counts, # Use 'summary' key
            "categories": categories   # Add categories
        }

        return jsonify(result)

    except mysql.connector.Error as err:
        app.logger.error(f"Database error loading artisan inventory: {err}", exc_info=True)
        return jsonify({"error": "Impossible de charger l'inventaire"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error loading artisan inventory: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

@app.route('/api/artisan/orders', methods=['GET'])
@role_required(['artisan'])
def get_artisan_orders():
    """Récupère les commandes pour l'artisan connecté."""
    artisan_id = session['user_id']
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Paramètres optionnels pour filtrer les commandes
        status = request.args.get('status')
        date_start = request.args.get('date_start')
        date_end = request.args.get('date_end')

        # Construire la requête de base
        query = """
            SELECT DISTINCT
                co.id, co.date_commande, co.statut,
                u.id AS client_id, u.nom AS client_nom, u.prenom AS client_prenom,
                co.adresse_livraison,
                (SELECT SUM(ci2.quantite * ci2.prix_unitaire)
                 FROM Commande_Item ci2
                 JOIN Produit p2 ON ci2.id_produit = p2.id
                 WHERE ci2.id_commande = co.id AND p2.id_artisan = %s)
                 AS montant_total,
                (SELECT COUNT(*)
                 FROM Commande_Item ci3
                 JOIN Produit p3 ON ci3.id_produit = p3.id
                 WHERE ci3.id_commande = co.id AND p3.id_artisan = %s)
                 AS nb_produits
            FROM Commande co
            JOIN Commande_Item ci ON co.id = ci.id_commande
            JOIN Produit p ON ci.id_produit = p.id
            JOIN Utilisateur u ON co.id_client = u.id
            WHERE p.id_artisan = %s
        """
        params = [artisan_id, artisan_id, artisan_id]

        # Ajouter les filtres si présents
        if status:
            query += " AND co.statut = %s"
            params.append(status)

        if date_start:
            query += " AND co.date_commande >= %s"
            params.append(date_start)

        if date_end:
            query += " AND co.date_commande <= %s"
            params.append(date_end)

        # Ajout du tri
        query += " ORDER BY co.date_commande DESC"

        cursor.execute(query, params)
        orders = cursor.fetchall()

        # Convertir les valeurs décimales et les dates pour JSON
        for order in orders:
            order['montant_total'] = float(order['montant_total']) if order['montant_total'] else 0
            # Formatage de la date si nécessaire
            if 'date_commande' in order and order['date_commande']:
                order['date_commande'] = order['date_commande'].strftime('%Y-%m-%d %H:%M:%S')

        return jsonify(orders)

    except mysql.connector.Error as err:
        app.logger.error(f"Database error loading artisan orders: {err}", exc_info=True)
        return jsonify({"error": "Impossible de charger les commandes"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error loading artisan orders: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

# ============================================================================
# Route pour mettre à jour le statut d'une commande
# ============================================================================
@app.route('/api/artisan/orders/<int:order_id>/status', methods=['PUT'])
@role_required(['artisan'])
def update_order_status(order_id):
    """Mise à jour du statut d'une commande pour l'artisan connecté (traiter commande)."""
    artisan_id = session['user_id']
    data = request.json
    new_status = data.get('status')
    
    if not new_status:
        return jsonify({"error": "Statut de commande requis"}), 400
    
    # Valider que le statut est valide
    valid_statuses = ['en_attente', 'confirmé']
    if new_status not in valid_statuses:
        return jsonify({"error": "Statut de commande invalide"}), 400
    
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500
    
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        
        # Vérifier que la commande appartient à l'artisan
        check_query = """
            SELECT co.id, co.statut
            FROM Commande co
            JOIN Commande_Item ci ON co.id = ci.id_commande
            JOIN Produit p ON ci.id_produit = p.id
            WHERE co.id = %s AND p.id_artisan = %s
            LIMIT 1
        """
        cursor.execute(check_query, (order_id, artisan_id))
        order = cursor.fetchone()
        
        if not order:
            return jsonify({"error": "Commande non trouvée ou accès non autorisé"}), 404
        
        # Vérifier si la commande est déjà dans le statut demandé
        if order['statut'] == new_status:
            return jsonify({
                "message": f"La commande est déjà en statut '{new_status}'",
                "order_id": order_id,
                "status": new_status
            }), 200
        
        # Mettre à jour le statut de la commande
        update_query = "UPDATE Commande SET statut = %s WHERE id = %s"
        cursor.execute(update_query, (new_status, order_id))
        
        # Si la commande est confirmée, mettre à jour le score de popularité des produits
        if new_status == 'confirmé':
            try:
                cursor.execute("CALL mettre_a_jour_popularite_produits()")
            except Exception as e:
                app.logger.error(f"Erreur lors de la mise à jour des scores de popularité: {e}", exc_info=True)
                # Non critique, continuer le traitement de la commande
        
        conn.commit()
        
        # Récupérer les informations mises à jour de la commande
        cursor.execute("""
            SELECT c.id, c.statut, c.date_commande, c.montant_total,
                   COUNT(ci.id) as total_items, u.nom as client_nom, u.prenom as client_prenom
            FROM Commande c
            JOIN Commande_Item ci ON c.id = ci.id_commande
            JOIN Utilisateur u ON c.id_client = u.id
            WHERE c.id = %s
            GROUP BY c.id, c.statut, c.date_commande, c.montant_total, u.nom, u.prenom
        """, (order_id,))
        
        updated_order = cursor.fetchone()
        
        # Convertir les valeurs décimales pour JSON
        if updated_order and 'montant_total' in updated_order and updated_order['montant_total']:
            updated_order['montant_total'] = float(updated_order['montant_total'])
        
        # Formater les dates pour JSON
        if updated_order and 'date_commande' in updated_order and updated_order['date_commande']:
            updated_order['date_commande'] = updated_order['date_commande'].strftime('%Y-%m-%d %H:%M:%S')
        
        return jsonify({
            "success": True,
            "message": f"Statut de la commande mis à jour vers '{new_status}' avec succès",
            "order": updated_order
        })
    
    except mysql.connector.Error as err:
        conn.rollback()
        return jsonify({"error": f"Erreur de base de données: {str(err)}"}), 500
    except Exception as e:
        conn.rollback()
        return jsonify({"error": f"Une erreur inattendue est survenue: {str(e)}"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

# ============================================================================
# Route pour le rapport de ventes
# ============================================================================
@app.route('/api/artisan/sales_report', methods=['GET'])
@role_required(['artisan'])
def get_artisan_sales_report():
    """Génère un rapport de ventes pour l'artisan connecté."""
    artisan_id = session['user_id']

    report_type = request.args.get('report_type', 'products') # Default to products if not specified

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Choose procedure based on report type (currently only handles 'products' via this route)
        if report_type == 'products':
            # Appeler la procédure stockée pour générer le rapport de ventes par produit
            cursor.callproc('generer_rapport_ventes', (artisan_id,))
        else:
            return jsonify({"error": f"Type de rapport non supporté par cette route: {report_type}"}), 400

        # Récupérer les résultats
        sales_report = []
        for result in cursor.stored_results():
            sales_report = result.fetchall()

        # Calculer les totaux pour le résumé
        total_revenue = sum(item['montant_total'] for item in sales_report) if sales_report else 0
        total_quantity = sum(item['quantite_vendue'] for item in sales_report) if sales_report else 0
        total_orders = max(item['nombre_commandes'] for item in sales_report) if sales_report else 0

        # Convertir les types Decimal en float pour JSON
        for item in sales_report:
            if isinstance(item.get('montant_total'), decimal.Decimal):
                item['montant_total'] = float(item['montant_total'])

        return jsonify({
            "report": sales_report,
            "summary": {
                "total_revenue": float(total_revenue),
                "total_quantity": total_quantity,
                "total_orders": total_orders
            }
        })

    except mysql.connector.Error as err:
        app.logger.error(f"Database error generating sales report: {err}", exc_info=True)
        return jsonify({"error": "Impossible de générer le rapport de ventes"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error generating sales report: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/artisan/sales_report/monthly', methods=['GET'])
@role_required(['artisan'])
def get_artisan_monthly_sales_report():
    """Génère un rapport de ventes mensuel pour l'artisan connecté."""
    artisan_id = session['user_id']

    # Récupérer l'année depuis les paramètres de requête
    year = request.args.get('year')

    # Valider l'année
    if not year:
        return jsonify({"error": "L'année est requise"}), 400

    try:
        # Vérifier que l'année est un entier
        year = int(year)
    except ValueError:
        return jsonify({"error": "Format d'année invalide. Utilisez un nombre entier"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Appeler la procédure stockée pour générer le rapport de ventes mensuel
        cursor.callproc('generer_rapport_ventes_mensuel', (year, artisan_id))

        # Récupérer les résultats
        monthly_report = []
        for result in cursor.stored_results():
            monthly_report = result.fetchall()

        # Calculer les totaux pour le résumé
        total_revenue = sum(item['montant_total'] for item in monthly_report) if monthly_report else 0
        total_quantity = sum(item['quantite_vendue'] for item in monthly_report) if monthly_report else 0
        total_orders = sum(item['nombre_commandes'] for item in monthly_report) if monthly_report else 0

        # Convertir les types Decimal en float pour JSON et ajouter les noms de mois en français
        for item in monthly_report:
            if isinstance(item.get('montant_total'), decimal.Decimal):
                item['montant_total'] = float(item['montant_total'])
                
            # Ajouter le nom du mois en français
            month_num = item.get('mois')
            if month_num is not None and 1 <= month_num <= 12:
                # Dictionnaire des noms de mois en français
                french_months = {
                    1: "Janvier", 2: "Février", 3: "Mars", 4: "Avril",
                    5: "Mai", 6: "Juin", 7: "Juillet", 8: "Août",
                    9: "Septembre", 10: "Octobre", 11: "Novembre", 12: "Décembre"
                }
                item['mois'] = french_months.get(month_num, f"Mois {month_num}")

        return jsonify({
            "report": monthly_report,
            "summary": {
                "total_revenue": float(total_revenue),
                "total_quantity": total_quantity,
                "total_orders": total_orders,
                "period": {
                    "year": year
                }
            }
        })

    except mysql.connector.Error as err:
        app.logger.error(f"Database error generating monthly sales report: {err}", exc_info=True)
        return jsonify({"error": "Impossible de générer le rapport de ventes mensuel"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error generating monthly sales report: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/artisan/sales_report/categories', methods=['GET'])
@role_required(['artisan'])
def get_artisan_categories_sales_report():
    """Génère un rapport de ventes par catégorie pour l'artisan connecté."""
    artisan_id = session['user_id']

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Appeler la procédure stockée pour générer le rapport de ventes par catégorie
        cursor.callproc('generer_rapport_ventes_par_categorie', (artisan_id,))

        # Récupérer les résultats
        categories_report = []
        for result in cursor.stored_results():
            categories_report = result.fetchall()

        # Calculer les totaux pour le résumé
        total_revenue = sum(item['montant_total'] for item in categories_report) if categories_report else 0
        total_quantity = sum(item['quantite_vendue'] for item in categories_report) if categories_report else 0
        total_orders = sum(item['nombre_commandes'] for item in categories_report) if categories_report else 0

        # Convertir les types Decimal en float pour JSON
        for item in categories_report:
            if isinstance(item.get('montant_total'), decimal.Decimal):
                item['montant_total'] = float(item['montant_total'])
            if isinstance(item.get('prix_moyen'), decimal.Decimal):
                item['prix_moyen'] = float(item['prix_moyen'])

        return jsonify({
            "report": categories_report,
            "summary": {
                "total_revenue": float(total_revenue),
                "total_quantity": total_quantity,
                "total_orders": total_orders
            }
        })

    except mysql.connector.Error as err:
        app.logger.error(f"Database error generating category sales report: {err}", exc_info=True)
        return jsonify({"error": "Impossible de générer le rapport de ventes par catégorie"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error generating category sales report: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/artisan/sales_report/comparison', methods=['GET'])
@role_required(['artisan'])
def get_artisan_sales_comparison():
    """Génère une comparaison de ventes entre deux périodes pour l'artisan connecté."""
    artisan_id = session['user_id']

    # Récupérer les dates des deux périodes à comparer
    start_date_1 = request.args.get('start_date_1')
    end_date_1 = request.args.get('end_date_1')
    start_date_2 = request.args.get('start_date_2')
    end_date_2 = request.args.get('end_date_2')

    # Valider les dates
    if not start_date_1 or not end_date_1 or not start_date_2 or not end_date_2:
        return jsonify({"error": "Toutes les dates sont requises pour la comparaison"}), 400

    try:
        # Vérifier le format des dates (YYYY-MM-DD)
        from datetime import datetime
        datetime.strptime(start_date_1, '%Y-%m-%d')
        datetime.strptime(end_date_1, '%Y-%m-%d')
        datetime.strptime(start_date_2, '%Y-%m-%d')
        datetime.strptime(end_date_2, '%Y-%m-%d')
    except ValueError:
        return jsonify({"error": "Format de date invalide. Utilisez YYYY-MM-DD"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Appeler la procédure stockée pour comparer les ventes entre deux périodes
        cursor.callproc('comparer_periodes_ventes', (start_date_1, end_date_1, start_date_2, end_date_2, artisan_id))

        # Récupérer les résultats
        comparison_report = []
        for result in cursor.stored_results():
            comparison_report = result.fetchall()

        # Convertir les types Decimal en float pour JSON
        for item in comparison_report:
            if isinstance(item.get('montant_periode_1'), decimal.Decimal):
                item['montant_periode_1'] = float(item['montant_periode_1'])
            if isinstance(item.get('montant_periode_2'), decimal.Decimal):
                item['montant_periode_2'] = float(item['montant_periode_2'])
            if isinstance(item.get('difference_montant'), decimal.Decimal):
                item['difference_montant'] = float(item['difference_montant'])

        return jsonify({
            "report": comparison_report,
            "period_1": {
                "start_date": start_date_1,
                "end_date": end_date_1
            },
            "period_2": {
                "start_date": start_date_2,
                "end_date": end_date_2
            }
        })

    except mysql.connector.Error as err:
        app.logger.error(f"Database error generating sales comparison report: {err}", exc_info=True)
        return jsonify({"error": "Impossible de générer la comparaison de ventes"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error generating sales comparison report: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/artisan/top_customers', methods=['GET']) # Added route decorator
@role_required(['artisan'])
def get_artisan_top_customers():
    """Identifie les meilleurs clients d'un artisan."""
    artisan_id = session['user_id']

    # Récupérer les paramètres
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')
    limit = request.args.get('limit', default=10, type=int)

    # Valider les paramètres
    if not start_date or not end_date:
        return jsonify({"error": "Les dates de début et de fin sont requises"}), 400

    try:
        # Vérifier le format des dates (YYYY-MM-DD)
        from datetime import datetime
        datetime.strptime(start_date, '%Y-%m-%d')
        datetime.strptime(end_date, '%Y-%m-%d')
    except ValueError:
        return jsonify({"error": "Format de date invalide. Utilisez YYYY-MM-DD"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Appeler la procédure stockée pour obtenir les meilleurs clients
        cursor.callproc('meilleurs_clients_artisan', (artisan_id, start_date, end_date, limit))

        # Récupérer les résultats
        top_customers = []
        for result in cursor.stored_results():
            top_customers = result.fetchall()

        # Convertir les types Decimal en float pour JSON
        for customer in top_customers:
            if isinstance(customer.get('montant_total'), decimal.Decimal):
                customer['montant_total'] = float(customer['montant_total'])

        return jsonify({
            "customers": top_customers,
            "period": {
                "start_date": start_date,
                "end_date": end_date
            }
        })

    except mysql.connector.Error as err:
        app.logger.error(f"Database error getting top customers: {err}", exc_info=True)
        return jsonify({"error": "Impossible de récupérer les meilleurs clients"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error getting top customers: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

# ============================================================================
# Routes Client Profile
# ============================================================================

@app.route('/api/client/profile', methods=['GET'])
@role_required(['client'])
def get_client_profile():
    """Fetches profile information for the currently logged-in client."""
    user_id = session.get('user_id')
    # Role check already done by decorator
    
    # Debug information
    session_info = {
        'user_id': session.get('user_id'),
        'role': session.get('role'),
        'session_keys': list(session.keys())
    }
    app.logger.debug(f"client/profile GET: Session info: {session_info}")

    conn = get_db_connection()
    if not conn:
        app.logger.error("client/profile GET: Database connection error")
        return jsonify({
            "error": "Database connection error",
            "debug_session": session_info
        }), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        # First verify that this is actually a client user
        verify_query = """
            SELECT id, role FROM Utilisateur WHERE id = %s
        """
        cursor.execute(verify_query, (user_id,))
        user_verify = cursor.fetchone()
        
        if not user_verify:
            app.logger.warning(f"client/profile GET: User ID {user_id} not found in database")
            session.clear()
            return jsonify({
                "error": "User not found in database",
                "debug_session": session_info
            }), 404
        
        if user_verify['role'] != 'client':
            app.logger.error(f"client/profile GET: User ID {user_id} has role {user_verify['role']}, not client")
            return jsonify({
                "error": f"User is not a client (role: {user_verify['role']})",
                "debug_session": session_info
            }), 403
        
        # Now get the full client profile
        query = """
            SELECT id, nom, prenom, email, role
            FROM Utilisateur
            WHERE id = %s
        """
        cursor.execute(query, (user_id,))
        client_data = cursor.fetchone()

        if not client_data:
            # This shouldn't happen since we already checked, but just in case
            app.logger.error(f"client/profile GET: Client data not found for user {user_id} after verification")
            session.clear()
            return jsonify({
                "error": "Client profile not found",
                "debug_session": session_info
            }), 404
        
        app.logger.debug(f"client/profile GET: Successfully retrieved profile for user {user_id}")


        # Fetch addresses (optional, but good for a profile page)
        address_query = """
            SELECT id, id_utilisateur, rue, ville, code_postal, pays, est_defaut
            FROM Adresse
            WHERE id_utilisateur = %s
            ORDER BY est_defaut DESC, id DESC
        """
        cursor.execute(address_query, (user_id,))
        addresses = cursor.fetchall()

        client_data['addresses'] = addresses

        return jsonify(client_data), 200

    except mysql.connector.Error as err:
        error_msg = str(err)
        app.logger.error(f"client/profile GET: Database error: {error_msg}", exc_info=True)
        return jsonify({
            "error": "Failed to fetch client profile due to database issue",
            "details": error_msg,
            "debug_session": session_info
        }), 500
    except Exception as e:
        error_msg = str(e)
        app.logger.error(f"client/profile GET: Unexpected error: {error_msg}", exc_info=True)
        return jsonify({
            "error": "An unexpected error occurred fetching client profile.",
            "details": error_msg,
            "debug_session": session_info
        }), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
            
@app.route('/api/client/profile/photo', methods=['POST'])
@role_required(['client'])
def client_profile_photo():
    """Handles client profile photo uploads (stub implementation)."""
    user_id = session.get('user_id')
    
    # Check if 'profile_photo' file is included in the request
    if 'profile_photo' not in request.files:
        return jsonify({"error": "No profile_photo file in request"}), 400
    
    # Since there's no avatar_url field in the schema, we'll just return a mock response
    mock_avatar_url = f"/images/user-avatar.jpg?userid={user_id}&timestamp={int(time.time())}"
    
    return jsonify({
        "message": "Photo processed successfully",
        "avatar_url": mock_avatar_url
    }), 200

@app.route('/api/client/profile', methods=['PUT'])
@role_required(['client'])
def update_client_profile():
    """Updates profile information for the currently logged-in client."""
    user_id = session.get('user_id')
    data = request.get_json()
    
    # Debug info
    session_info = {
        'user_id': session.get('user_id'),
        'role': session.get('role'),
        'session_keys': list(session.keys())
    }
    app.logger.debug(f"client/profile PUT: Session info: {session_info}")
    app.logger.debug(f"client/profile PUT: Data received: {data}")
    
    # Validate input data
    if not data:
        return jsonify({"error": "No data provided"}), 400
    
    # Only allow updating fields that exist in the schema
    allowed_fields = ['nom', 'prenom', 'email']
    update_data = {k: v for k, v in data.items() if k in allowed_fields}
    
    if not update_data:
        return jsonify({"error": "No valid fields to update"}), 400
    
    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Database connection error"}), 500
    
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        
        # Verify user exists and is a client
        cursor.execute("SELECT id, role FROM Utilisateur WHERE id = %s", (user_id,))
        user = cursor.fetchone()
        
        if not user:
            return jsonify({"error": "User not found"}), 404
        
        if user['role'] != 'client':
            return jsonify({"error": "User is not a client"}), 403
        
        # Build the update query dynamically based on the fields provided
        set_clauses = ", ".join([f"{field} = %s" for field in update_data.keys()])
        values = list(update_data.values())
        values.append(user_id)  # Add user_id for the WHERE clause
        
        update_query = f"""
            UPDATE Utilisateur
            SET {set_clauses}
            WHERE id = %s
        """
        
        cursor.execute(update_query, values)
        conn.commit()
        
        # Fetch the updated user data
        cursor.execute("SELECT id, nom, prenom, email, role FROM Utilisateur WHERE id = %s", (user_id,))
        updated_user = cursor.fetchone()
        
        return jsonify(updated_user), 200
        
    except mysql.connector.Error as err:
        conn.rollback()
        error_msg = str(err)
        app.logger.error(f"client/profile PUT: Database error: {error_msg}", exc_info=True)
        return jsonify({
            "error": "Failed to update client profile due to database issue",
            "details": error_msg
        }), 500
    except Exception as e:
        conn.rollback()
        error_msg = str(e)
        app.logger.error(f"client/profile PUT: Unexpected error: {error_msg}", exc_info=True)
        return jsonify({
            "error": "An unexpected error occurred updating client profile",
            "details": error_msg
        }), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

# ============================================================================
# Routes Panier (Cart) - Renamed comment section title for clarity
# ============================================================================
@app.route('/api/cart', methods=['GET']) # Add this route decorator
@role_required(['client'])
def get_cart():
    """Récupère le panier de l'utilisateur connecté."""
    client_id = session['user_id']

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Vérifier si l'utilisateur a déjà un panier
        cursor.execute("SELECT id FROM Panier WHERE id_client = %s LIMIT 1", (client_id,))
        cart_result = cursor.fetchone()

        if not cart_result:
            # Créer un nouveau panier si l'utilisateur n'en a pas
            cursor.execute("INSERT INTO Panier (id_client) VALUES (%s)", (client_id,))
            conn.commit()
            cart_id = cursor.lastrowid
        else:
            cart_id = cart_result['id']

        # Récupérer les éléments du panier avec les détails du produit
        query = """
            SELECT pi.id_produit, pi.quantite, p.titre AS nom, p.prix, p.stock,
                   pimg.image_url, p.id_artisan
            FROM Panier_Item pi
            JOIN Produit p ON pi.id_produit = p.id
            LEFT JOIN (
                SELECT id_produit, image_url
                FROM Produit_Image
                WHERE est_principale = TRUE
                LIMIT 1
            ) pimg ON p.id = pimg.id_produit
            WHERE pi.id_panier = %s
        """
        cursor.execute(query, (cart_id,))
        cart_items = cursor.fetchall()

        # Convertir les types Decimal en float pour JSON
        for item in cart_items:
            if isinstance(item.get('prix'), decimal.Decimal):
                item['prix'] = float(item['prix'])

        return jsonify({
            "cart_id": cart_id,
            "items": cart_items
        })

    except mysql.connector.Error as err:
        app.logger.error(f"Database error getting cart for client {client_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible de récupérer le panier"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error getting cart for client {client_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/cart', methods=['POST']) # Added route decorator for POST
@role_required(['client'])
def add_to_cart():
    """Ajoute un produit au panier de l'utilisateur."""
    client_id = session['user_id']
    data = request.get_json()

    if not data or 'product_id' not in data or 'quantity' not in data:
        return jsonify({"error": "ID du produit et quantité requis"}), 400

    product_id = data.get('product_id')
    quantity = data.get('quantity', 1)

    if quantity <= 0:
        return jsonify({"error": "La quantité doit être supérieure à 0"}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # Vérifier si le produit existe et a un stock suffisant
        cursor.execute("SELECT stock FROM Produit WHERE id = %s", (product_id,))
        product = cursor.fetchone()

        if not product:
            return jsonify({"error": "Produit non trouvé"}), 404

        stock = product[0]
        if stock is not None and quantity > stock:
            return jsonify({"error": "Stock insuffisant", "available": stock}), 400

        # Vérifier si l'utilisateur a déjà un panier
        cursor.execute("SELECT id FROM Panier WHERE id_client = %s LIMIT 1", (client_id,))
        cart_result = cursor.fetchone()

        if not cart_result:
            # Créer un nouveau panier si l'utilisateur n'en a pas
            cursor.execute("INSERT INTO Panier (id_client) VALUES (%s)", (client_id,))
            conn.commit()
            cart_id = cursor.lastrowid
        else:
            cart_id = cart_result[0]

        # Vérifier si le produit est déjà dans le panier
        cursor.execute("SELECT id, quantite FROM Panier_Item WHERE id_panier = %s AND id_produit = %s",
                     (cart_id, product_id))
        cart_item = cursor.fetchone()

        if cart_item:
            # Mettre à jour la quantité si le produit est déjà dans le panier
            new_quantity = cart_item[1] + quantity
            if stock is not None and new_quantity > stock:
                return jsonify({"error": "Stock insuffisant", "available": stock}), 400

            cursor.execute("UPDATE Panier_Item SET quantite = %s WHERE id = %s",
                         (new_quantity, cart_item[0]))
        else:
            # Ajouter le produit au panier
            cursor.execute("INSERT INTO Panier_Item (id_panier, id_produit, quantite) VALUES (%s, %s, %s)",
                         (cart_id, product_id, quantity))

        conn.commit()

        return jsonify({"message": "Produit ajouté au panier", "cart_id": cart_id}), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error adding to cart for client {client_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible d'ajouter le produit au panier"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error adding to cart for client {client_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/cart/update', methods=['PUT']) # Added route decorator for PUT
@role_required(['client'])
def update_cart_item():
    """Met à jour la quantité d'un produit dans le panier."""
    client_id = session['user_id']
    data = request.get_json()

    if not data or 'product_id' not in data or 'quantity' not in data:
        return jsonify({"error": "ID du produit et quantité requis"}), 400

    product_id = data.get('product_id')
    quantity = data.get('quantity')

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # Vérifier si le produit existe et a un stock suffisant
        cursor.execute("SELECT stock FROM Produit WHERE id = %s", (product_id,))
        product = cursor.fetchone()

        if not product:
            return jsonify({"error": "Produit non trouvé"}), 404

        stock = product[0]
        if stock is not None and quantity > stock:
            return jsonify({"error": "Stock insuffisant", "available": stock}), 400

        # Obtenir l'ID du panier de l'utilisateur
        cursor.execute("SELECT id FROM Panier WHERE id_client = %s LIMIT 1", (client_id,))
        cart_result = cursor.fetchone()

        if not cart_result:
            return jsonify({"error": "Panier non trouvé"}), 404

        cart_id = cart_result[0]

        if quantity <= 0:
            # Supprimer l'article du panier si la quantité est 0 ou négative
            cursor.execute("DELETE FROM Panier_Item WHERE id_panier = %s AND id_produit = %s",
                         (cart_id, product_id))
            message = "Produit retiré du panier"
        else:
            # Mettre à jour la quantité
            cursor.execute("""
                INSERT INTO Panier_Item (id_panier, id_produit, quantite)
                VALUES (%s, %s, %s)
                ON DUPLICATE KEY UPDATE quantite = %s
            """, (cart_id, product_id, quantity, quantity))
            message = "Panier mis à jour"

        conn.commit()

        return jsonify({"message": message}), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error updating cart for client {client_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible de mettre à jour le panier"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error updating cart for client {client_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/cart/remove/<int:product_id>', methods=['DELETE'])
@role_required(['client'])
def remove_from_cart(product_id):
    """Supprime un produit du panier."""
    client_id = session['user_id']

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # Obtenir l'ID du panier de l'utilisateur
        cursor.execute("SELECT id FROM Panier WHERE id_client = %s LIMIT 1", (client_id,))
        cart_result = cursor.fetchone()

        if not cart_result:
            return jsonify({"error": "Panier non trouvé"}), 404

        cart_id = cart_result[0]

        # Supprimer l'article du panier
        cursor.execute("DELETE FROM Panier_Item WHERE id_panier = %s AND id_produit = %s",
                     (cart_id, product_id))

        conn.commit()

        return jsonify({"message": "Produit retiré du panier"}), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error removing from cart for client {client_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible de supprimer du panier"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error removing from cart for client {client_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/cart/clear', methods=['DELETE'])
@role_required(['client'])
def clear_cart():
    """Vide complètement le panier de l'utilisateur connecté."""
    client_id = session['user_id']

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()

        # Trouver l'ID du panier du client
        cursor.execute("SELECT id FROM Panier WHERE id_client = %s LIMIT 1", (client_id,))
        cart_result = cursor.fetchone()

        if cart_result:
            cart_id = cart_result[0]
            # Supprimer tous les items de ce panier
            cursor.execute("DELETE FROM Panier_Item WHERE id_panier = %s", (cart_id,))
            conn.commit()
            return jsonify({"message": "Panier vidé avec succès"}), 200
        else:
            # L'utilisateur n'a pas de panier (ou il est déjà vide), ce n'est pas une erreur
            return jsonify({"message": "Aucun panier actif à vider"}), 200

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error clearing cart for client {client_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible de vider le panier"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error clearing cart for client {client_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/checkout', methods=['POST'])
@role_required(['client'])
def checkout():
    """Traite une commande à partir du panier de l'utilisateur en utilisant la procédure stockée 'traiter_nouvelle_commande'."""
    client_id = session['user_id']
    data = request.get_json()

    if not data or 'address_id' not in data:
        return jsonify({"error": "ID d'adresse requis"}), 400

    address_id = data.get('address_id')

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Appel de la procédure stockée pour traiter la commande
        # Cette procédure va:
        # 1. Vérifier si le client a un panier actif
        # 2. Vérifier si le panier contient des articles
        # 3. Vérifier que l'adresse est valide
        # 4. Vérifier la disponibilité du stock avant de commencer la transaction
        # 5. Créer une nouvelle commande avec l'adresse formatée
        # 6. Transférer les articles du panier vers la commande
        # 7. Mettre à jour le total de la commande
        # 8. Mettre à jour le stock des produits
        # 9. Vider le panier du client
        cursor.callproc('traiter_nouvelle_commande', (client_id, address_id))

        # Récupérer l'ID de la commande créée
        order_id = None
        for result in cursor.stored_results():
            result_data = result.fetchone()
            order_id = result_data['order_id'] if result_data else None

        conn.commit()

        if not order_id:
            return jsonify({"error": "Échec de création de la commande (pas d'ID retourné)"}), 500

        # Récupérer les détails complets de la commande pour les renvoyer au client
        query = """
            SELECT c.id, c.date_commande, c.montant_total, c.adresse_livraison,
                   c.statut, COUNT(ci.id) AS nb_items
            FROM Commande c
            LEFT JOIN Commande_Item ci ON c.id = ci.id_commande
            WHERE c.id = %s
            GROUP BY c.id
        """
        cursor.execute(query, (order_id,))
        order_details = cursor.fetchone()

        # Récupérer les produits de la commande pour information
        items_query = """
            SELECT ci.id_produit, ci.quantite, ci.prix_unitaire, p.titre, p.stock
            FROM Commande_Item ci
            JOIN Produit p ON ci.id_produit = p.id
            WHERE ci.id_commande = %s
        """
        cursor.execute(items_query, (order_id,))
        order_items = cursor.fetchall()

        # Convertir les types Decimal en float pour JSON
        if order_details and isinstance(order_details.get('montant_total'), decimal.Decimal):
            order_details['montant_total'] = float(order_details['montant_total'])
        
        for item in order_items:
            if isinstance(item.get('prix_unitaire'), decimal.Decimal):
                item['prix_unitaire'] = float(item['prix_unitaire'])

        # Ajouter les items à l'objet order_details
        order_details['items'] = order_items

        return jsonify({
            "message": "Commande traitée avec succès",
            "order": order_details
        }), 201

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"MySQL Error in checkout: {err}", exc_info=True)
        error_message = str(err)

        # Si c'est une erreur de validation depuis la procédure stockée
        if "SQLSTATE '45000'" in error_message:
            if "Le client n'a pas de panier actif" in error_message:
                return jsonify({"error": "Vous n'avez pas de panier actif"}), 400
            elif "Le panier est vide" in error_message:
                return jsonify({"error": "Votre panier est vide"}), 400
            elif "Adresse invalide" in error_message:
                return jsonify({"error": "Adresse de livraison invalide"}), 400
            elif "Stock insuffisant" in error_message:
                # Extract product name and stock info if available in the error message
                import re
                product_match = re.search(r"pour le produit: (.+?)\. Disponible: (\d+)", error_message)
                if product_match:
                    product_name = product_match.group(1)
                    available = product_match.group(2)
                    return jsonify({
                        "error": f"Stock insuffisant pour '{product_name}'. Disponible: {available}",
                        "stockError": True,
                        "product": product_name,
                        "available": int(available)
                    }), 400
                else:
                    return jsonify({
                        "error": "Stock insuffisant pour un ou plusieurs articles dans votre panier.",
                        "stockError": True
                    }), 400
            else:
                # Generic message for other user-defined errors from procedure
                return jsonify({"error": f"Erreur lors de la validation de la commande: {error_message}"}), 400

        return jsonify({"error": "Erreur lors du traitement de la commande (BDD)"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"General Exception in checkout: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue lors du checkout."}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/user/addresses', methods=['GET'])
@role_required(['client'])
def get_user_addresses():
    """Récupère les adresses de l'utilisateur connecté."""
    user_id = session['user_id']

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        query = """
            SELECT id, nom, rue, ville, region, code_postal, pays,
                   est_defaut, type
            FROM Adresse
            WHERE id_utilisateur = %s
            ORDER BY est_defaut DESC, id
        """
        cursor.execute(query, (user_id,))
        addresses = cursor.fetchall()

        return jsonify({"addresses": addresses})

    except mysql.connector.Error as err:
        app.logger.error(f"Database error getting addresses for user {user_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible de récupérer les adresses"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error getting addresses for user {user_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

@app.route('/api/user/addresses', methods=['POST'])
@role_required(['client'])
def add_user_address():
    """Ajoute une nouvelle adresse pour l'utilisateur connecté."""
    user_id = session['user_id']
    data = request.get_json()

    # Basic Validation
    required_fields = ['nom', 'rue', 'ville', 'code_postal', 'pays', 'type']
    if not data or not all(field in data and data[field] for field in required_fields):
        return jsonify({"error": "Champs obligatoires manquants ou vides."}), 400

    nom = data.get('nom')
    rue = data.get('rue')
    ville = data.get('ville')
    region = data.get('region') # Optional
    code_postal = data.get('code_postal')
    pays = data.get('pays')
    est_defaut = data.get('est_defaut', False) # Default to False if not provided
    type_adresse = data.get('type', 'les_deux') # Default type

    # Validate type
    if type_adresse not in ['livraison', 'facturation', 'les_deux']:
        return jsonify({"error": "Type d'adresse invalide."}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor()
        conn.start_transaction()

        # If setting this address as default, unset other defaults first
        if est_defaut:
            update_default_query = """
                UPDATE Adresse SET est_defaut = FALSE
                WHERE id_utilisateur = %s AND est_defaut = TRUE
            """
            cursor.execute(update_default_query, (user_id,))

        # Insert the new address
        insert_query = """
            INSERT INTO Adresse (id_utilisateur, nom, rue, ville, region, code_postal, pays, est_defaut, type)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """
        cursor.execute(insert_query, (
            user_id, nom, rue, ville, region, code_postal, pays, est_defaut, type_adresse
        ))
        new_address_id = cursor.lastrowid

        conn.commit()

        # Optionally return the newly created address ID or the address itself
        return jsonify({"message": "Adresse ajoutée avec succès", "address_id": new_address_id}), 201

    except mysql.connector.Error as err:
        conn.rollback()
        app.logger.error(f"Database error adding address for user {user_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible d'ajouter l'adresse"}), 500
    except Exception as e:
        conn.rollback()
        app.logger.error(f"Unexpected error adding address for user {user_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()
@app.route('/api/orders', methods=['GET'])
@role_required(['client'])
def get_user_orders():
    """Récupère les commandes de l'utilisateur connecté."""
    user_id = session['user_id']
    app.logger.debug(f"Fetching orders for user ID: {user_id}")

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500
        
    # First check if user has any orders in the database
    cursor = None
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM Commande WHERE id_client = %s", (user_id,))
        count = cursor.fetchone()[0]
        app.logger.debug(f"User {user_id} has {count} orders in the database")
        cursor.close()
    except Exception as e:
        app.logger.error(f"Error checking order count: {e}")
        if cursor:
            cursor.close()

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Récupérer les commandes
        query = """
            SELECT c.id, c.date_commande, c.montant_total, c.adresse_livraison,
                   c.statut, COUNT(ci.id) AS nb_items
            FROM Commande c
            LEFT JOIN Commande_Item ci ON c.id = ci.id_commande
            WHERE c.id_client = %s
            GROUP BY c.id
            ORDER BY c.date_commande DESC
        """
        app.logger.debug(f"Executing query: {query} with user_id: {user_id}")
        cursor.execute(query, (user_id,))
        orders = cursor.fetchall()
        app.logger.debug(f"Raw orders data from database: {orders}")

        # Convertir les types Decimal en float pour JSON et mapper les status
        for order in orders:
            if isinstance(order.get('montant_total'), decimal.Decimal):
                order['montant_total'] = float(order['montant_total'])
            
            # Mapper les statuts de la base de données aux statuts attendus par le frontend
            status_mapping = {
                'en_attente': 'pending',
                'confirmé': 'confirmed'
            }
            if order.get('statut') and order.get('statut') in status_mapping:
                order['statut'] = status_mapping[order.get('statut')]

        app.logger.debug(f"Processed orders for user {user_id}: {orders}")
        response = {"orders": orders}
        app.logger.debug(f"Final response: {response}")
        return jsonify(response)

    except mysql.connector.Error as err:
        app.logger.error(f"Database error getting orders for user {user_id}: {err}", exc_info=True)
        return jsonify({"error": "Impossible de récupérer les commandes"}), 500
    except Exception as e:
        app.logger.error(f"Unexpected error getting orders for user {user_id}: {e}", exc_info=True)
        return jsonify({"error": "Une erreur inattendue est survenue"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

@app.route('/api/orders/<int:order_id>', methods=['GET'])
@role_required(['client', 'artisan'])
def get_order_details(order_id):
    """
    Récupère les détails d'une commande traitée par la procédure stockée 'traiter_nouvelle_commande',
    y compris les articles, prix, et l'adresse de livraison.
    """
    user_id = session['user_id']
    user_role = session['role']

    conn = get_db_connection()
    if not conn:
        return jsonify({"error": "Erreur de connexion à la base de données."}), 500

    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)

        # Vérifier que la commande appartient à l'utilisateur ou que l'utilisateur est un artisan qui a vendu dans cette commande
        is_authorized = False
        if user_role == 'client':
            cursor.execute("SELECT COUNT(*) AS count FROM Commande WHERE id = %s AND id_client = %s",
                         (order_id, user_id))
            is_authorized = cursor.fetchone()['count'] > 0
        elif user_role == 'artisan':
            cursor.execute("""
                SELECT COUNT(*) AS count
                FROM Commande_Item ci
                JOIN Produit p ON ci.id_produit = p.id
                WHERE ci.id_commande = %s AND p.id_artisan = %s
            """, (order_id, user_id))
            is_authorized = cursor.fetchone()['count'] > 0

        if not is_authorized:
            return jsonify({"error": "Vous n'êtes pas autorisé à voir cette commande"}), 403

        # Récupérer les détails de la commande
        query = """
            SELECT c.id, c.date_commande, c.montant_total, c.adresse_livraison,
                   c.statut, u.nom AS client_nom, u.prenom AS client_prenom
            FROM Commande c
            JOIN Utilisateur u ON c.id_client = u.id
            WHERE c.id = %s
        """
        cursor.execute(query, (order_id,))
        order = cursor.fetchone()

        if not order:
            return jsonify({"error": "Commande non trouvée"}), 404

        # Récupérer les articles de la commande sans les images pour éviter les problèmes de GROUP BY
        query = """
            SELECT ci.id_produit, ci.quantite, ci.prix_unitaire,
                   p.titre, p.id_artisan, p.id_categorie, p.stock, p.description,
                   a.nom_entreprise AS artisan_nom,
                   c.nom AS categorie_nom
            FROM Commande_Item ci
            JOIN Produit p ON ci.id_produit = p.id
            JOIN Artisan a ON p.id_artisan = a.id
            LEFT JOIN Categorie c ON p.id_categorie = c.id
            WHERE ci.id_commande = %s
        """
        cursor.execute(query, (order_id,))
        items = cursor.fetchall()
        
        # Pour chaque produit, faire une requête séparée pour récupérer l'image
        for item in items:
            try:
                image_query = "SELECT image_url FROM Produit_Image WHERE id_produit = %s LIMIT 1"
                cursor.execute(image_query, (item['id_produit'],))
                image_result = cursor.fetchone()
                item['image_url'] = image_result['image_url'] if image_result else None
            except Exception as img_err:
                app.logger.warning(f"Error getting image for product {item['id_produit']} in order {order_id}: {img_err}")
                item['image_url'] = None
        
        # Convertir les types Decimal en float pour JSON
        if order and isinstance(order.get('montant_total'), decimal.Decimal):
            order['montant_total'] = float(order['montant_total'])

        for item in items:
            if isinstance(item.get('prix_unitaire'), decimal.Decimal):
                item['prix_unitaire'] = float(item['prix_unitaire'])

        # Ajouter les items à l'objet order
        order['items'] = items

        return jsonify({"order": order}), 200

    except mysql.connector.Error as err:
        app.logger.error(f"MySQL Error in get_order_details for order {order_id}: {err}", exc_info=True)
        return jsonify({"error": f"Impossible de récupérer les détails de la commande: {err}"}), 500
    except Exception as e:
        app.logger.error(f"General Exception in get_order_details for order {order_id}: {e}", exc_info=True)
        return jsonify({"error": f"Une erreur inattendue est survenue: {e}"}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()

# ============================================================================
# Route pour servir les fichiers uploadés
# ============================================================================
@app.route('/uploads/<path:filename>')
def uploaded_file(filename):
    """Serves uploaded files from the UPLOAD_FOLDER."""
    upload_dir = os.path.join(app.root_path, 'uploads')
    try:
        return send_from_directory(upload_dir, filename)
    except FileNotFoundError:
         app.logger.error(f"File not found in upload directory: {filename}")
         from flask import abort
         abort(404)


# Run the Flask app if executed directly
if __name__ == '__main__':
    # Debug mode is controlled by the FLASK_DEBUG environment variable
    app.run(debug=os.environ.get('FLASK_DEBUG', 'False').lower() == 'true')
