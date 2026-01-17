-- ============================================================================
-- Utilisateurs et Roles
-- ============================================================================

CREATE TABLE Utilisateur (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(100) NOT NULL,
    prenom VARCHAR(100),
    email VARCHAR(255) NOT NULL UNIQUE,
    mot_de_passe_hash VARCHAR(255) NOT NULL,
    role ENUM('client', 'artisan') NOT NULL DEFAULT 'client'
);

CREATE TABLE Artisan (
    id INT PRIMARY KEY,
    nom_entreprise VARCHAR(255),
    bio TEXT,
    photo_url VARCHAR(255),
    site_web VARCHAR(255),
    FOREIGN KEY (id) REFERENCES Utilisateur(id) ON DELETE CASCADE
);

CREATE TABLE Adresse (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_utilisateur INT NOT NULL,
    nom VARCHAR(100) NOT NULL,
    rue VARCHAR(255) NOT NULL,
    ville VARCHAR(100) NOT NULL,
    region VARCHAR(100),
    code_postal VARCHAR(20) NOT NULL,
    pays VARCHAR(100) NOT NULL,
    est_defaut BOOLEAN DEFAULT FALSE,
    type ENUM('livraison', 'facturation', 'les_deux') DEFAULT 'les_deux',
    FOREIGN KEY (id_utilisateur) REFERENCES Utilisateur(id) ON DELETE CASCADE
);
-- ============================================================================
-- Produits et Categories
-- ============================================================================

CREATE TABLE Categorie (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(100) NOT NULL UNIQUE,
    description TEXT
);

CREATE TABLE Produit (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_artisan INT NOT NULL,
    id_categorie INT,
    titre VARCHAR(255) NOT NULL,
    description TEXT,
    prix DECIMAL(10,2) NOT NULL,
    stock INT DEFAULT NULL,
    date_ajout DATETIME DEFAULT CURRENT_TIMESTAMP,
    popularite FLOAT DEFAULT 0,
    FOREIGN KEY (id_artisan) REFERENCES Artisan(id) ON DELETE CASCADE,
    FOREIGN KEY (id_categorie) REFERENCES Categorie(id) ON DELETE SET NULL,
    CHECK (prix > 0)
);

CREATE TABLE Artisan_Categorie (
    id_artisan INT NOT NULL,
    id_categorie INT NOT NULL,
    PRIMARY KEY (id_artisan, id_categorie),
    FOREIGN KEY (id_artisan) REFERENCES Artisan(id) ON DELETE CASCADE,
    FOREIGN KEY (id_categorie) REFERENCES Categorie(id) ON DELETE CASCADE
);

CREATE TABLE Produit_Image (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_produit INT NOT NULL,
    image_url VARCHAR(255) NOT NULL,
    est_principale BOOLEAN DEFAULT FALSE,
    ordre INT DEFAULT 0, 
    FOREIGN KEY (id_produit) REFERENCES Produit(id) ON DELETE CASCADE
);

-- ============================================================================
-- Commandes
-- ============================================================================

CREATE TABLE Commande (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_client INT NOT NULL,
    date_commande DATETIME DEFAULT CURRENT_TIMESTAMP,
    statut ENUM('en_attente', 'confirmé') NOT NULL DEFAULT 'en_attente',
    montant_total DECIMAL(10, 2) DEFAULT 0.00,
    adresse_livraison TEXT,
    FOREIGN KEY (id_client) REFERENCES Utilisateur(id) ON DELETE RESTRICT
);

CREATE TABLE Commande_Item (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_commande INT NOT NULL,
    id_produit INT NOT NULL,
    quantite INT NOT NULL DEFAULT 1,
    prix_unitaire DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (id_commande) REFERENCES Commande(id) ON DELETE CASCADE,
    FOREIGN KEY (id_produit) REFERENCES Produit(id) ON DELETE RESTRICT,
    UNIQUE KEY uq_commande_produit (id_commande, id_produit),
    CHECK (quantite > 0)
);

CREATE TABLE Panier (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_client INT NOT NULL,
    FOREIGN KEY (id_client) REFERENCES Utilisateur(id) ON DELETE CASCADE
);

CREATE TABLE Panier_Item (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_panier INT NOT NULL,
    id_produit INT NOT NULL,
    quantite INT NOT NULL DEFAULT 1,
    FOREIGN KEY (id_panier) REFERENCES Panier(id) ON DELETE CASCADE,
    FOREIGN KEY (id_produit) REFERENCES Produit(id) ON DELETE CASCADE,
    UNIQUE KEY uq_panier_produit (id_panier, id_produit),
    CHECK (quantite > 0)
);

-- ============================================================================
-- Indexes
-- ============================================================================

-- Index pour les clés étrangères fréquemment utilisées dans les JOIN
CREATE INDEX idx_produit_artisan ON Produit(id_artisan);
CREATE INDEX idx_produit_categorie ON Produit(id_categorie);
CREATE INDEX idx_commande_client ON Commande(id_client);
CREATE INDEX idx_commande_item_commande ON Commande_Item(id_commande);
CREATE INDEX idx_commande_item_produit ON Commande_Item(id_produit);
CREATE INDEX idx_panier_client ON Panier(id_client);
CREATE INDEX idx_panier_item_panier ON Panier_Item(id_panier);
CREATE INDEX idx_panier_item_produit ON Panier_Item(id_produit);
CREATE INDEX idx_adresse_utilisateur ON Adresse(id_utilisateur);

-- Index pour les champs utilisés dans les clauses WHERE
CREATE INDEX idx_commande_statut ON Commande(statut);
CREATE INDEX idx_utilisateur_email ON Utilisateur(email);

-- Index composés pour les champs utilisés ensemble
CREATE INDEX idx_commande_client_date ON Commande(id_client, date_commande);
CREATE INDEX idx_produit_prix_popularite ON Produit(prix, popularite);
CREATE INDEX idx_produit_date_ajout ON Produit(date_ajout);
CREATE INDEX idx_adresse_default ON Adresse(id_utilisateur, est_defaut);
CREATE INDEX idx_adresse_type ON Adresse(id_utilisateur, type);

-- ============================================================================
-- Stored Procedures and Functions
-- ============================================================================

DELIMITER //

-- Procédure pour traiter une nouvelle commande
CREATE PROCEDURE traiter_nouvelle_commande(
    IN p_client_id INT,
    IN p_adresse_id INT  -- Utiliser l'ID d'adresse de la table Adresse
)
BEGIN
    DECLARE new_order_id INT;
    DECLARE client_panier_id INT;
    DECLARE address_text TEXT;
    DECLARE insufficient_stock BOOLEAN DEFAULT FALSE;
    DECLARE product_id_check INT;
    DECLARE quantity_check INT;
    DECLARE stock_check INT;
    DECLARE product_name_check VARCHAR(255);
    DECLARE done INT DEFAULT FALSE;
    DECLARE cur_stock_check CURSOR FOR
        SELECT pi.id_produit, pi.quantite, p.stock, p.titre
        FROM Panier_Item pi
        JOIN Produit p ON pi.id_produit = p.id
        WHERE pi.id_panier = client_panier_id;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
    
    -- Obtenir l'adresse formatée depuis la table Adresse
    SELECT CONCAT(nom, ', ', rue, ', ', ville, ', ',
                 IFNULL(region, ''), ' ', code_postal, ', ', pays)
    INTO address_text
    FROM Adresse
    WHERE id = p_adresse_id AND id_utilisateur = p_client_id;
    
    -- Valider l'adresse
    IF address_text IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Adresse invalide';
    END IF;
    
    -- Trouver l'ID du panier du client
    SELECT id INTO client_panier_id FROM Panier WHERE id_client = p_client_id LIMIT 1;
    
    -- Vérifications de validation
    IF client_panier_id IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Le client n\'a pas de panier actif';
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM Panier_Item WHERE id_panier = client_panier_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Le panier est vide';
    END IF;
    
    -- Vérification du stock AVANT de commencer la transaction

    OPEN cur_stock_check;
    stock_loop: LOOP
        FETCH cur_stock_check INTO product_id_check, quantity_check, stock_check, product_name_check;
        IF done THEN
            LEAVE stock_loop;
        END IF;

        IF stock_check IS NOT NULL AND quantity_check > stock_check THEN
            SET insufficient_stock = TRUE;
            -- Optionnel: Stocker le nom du produit pour un message d'erreur plus précis
            -- SET @error_message = CONCAT('Stock insuffisant pour le produit: ', product_name_check, '. Disponible: ', stock_check);
            LEAVE stock_loop; -- Sortir dès qu'un produit est en rupture
        END IF;
    END LOOP;
    CLOSE cur_stock_check;

    -- Si le stock est insuffisant pour un article, annuler
    IF insufficient_stock THEN
        -- Utiliser un message d'erreur générique ou spécifique si vous avez stocké le nom
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Stock insuffisant pour un ou plusieurs articles dans votre panier.';
    END IF;

    -- Commencer la transaction SEULEMENT si le stock est suffisant
    START TRANSACTION;

    -- Créer une nouvelle commande
    INSERT INTO Commande (id_client, adresse_livraison, statut)
    VALUES (p_client_id, address_text, 'en_attente');
    SET new_order_id = LAST_INSERT_ID();
    
    -- Transférer les articles du panier vers la commande
    INSERT INTO Commande_Item (id_commande, id_produit, quantite, prix_unitaire)
    SELECT
        new_order_id,
        pi.id_produit,
        pi.quantite,
        p.prix
    FROM
        Panier_Item pi
        JOIN Produit p ON pi.id_produit = p.id
    WHERE
        pi.id_panier = client_panier_id;
    
    -- Mettre à jour le total de la commande
    UPDATE Commande
    SET montant_total = (
        SELECT SUM(prix_unitaire * quantite)
        FROM Commande_Item
        WHERE id_commande = new_order_id
    )
    WHERE id = new_order_id;
    
    -- Mettre à jour le stock du produit
    UPDATE Produit p
    JOIN Commande_Item ci ON p.id = ci.id_produit
    SET p.stock = p.stock - ci.quantite
    WHERE ci.id_commande = new_order_id AND p.stock IS NOT NULL;
    
    -- Vider le panier du client
    DELETE FROM Panier_Item WHERE id_panier = client_panier_id;
    
    -- Valider la transaction
    COMMIT;
    
    -- Retourner le nouvel ID de commande
    SELECT new_order_id AS order_id;
END //

-- Procédure pour générer un rapport de ventes
CREATE PROCEDURE generer_rapport_ventes(
    IN p_id_artisan INT
)
BEGIN
    SELECT
        p.id AS produit_id,
        p.titre AS produit_nom,
        c.nom AS categorie,
        SUM(ci.quantite) AS quantite_vendue,
        SUM(ci.prix_unitaire * ci.quantite) AS montant_total,
        COUNT(DISTINCT co.id) AS nombre_commandes
    FROM
        Produit p
        JOIN Commande_Item ci ON p.id = ci.id_produit
        JOIN Commande co ON ci.id_commande = co.id
        LEFT JOIN Categorie c ON p.id_categorie = c.id
    WHERE
        co.statut = 'confirmé'
        AND (p_id_artisan IS NULL OR p.id_artisan = p_id_artisan)
    GROUP BY
        p.id, p.titre, c.nom
    ORDER BY
        montant_total DESC;
END //

-- Fonction pour calculer le score de popularité d'un produit
CREATE FUNCTION calculer_popularite_produit(
    p_produit_id INT
) RETURNS FLOAT
DETERMINISTIC
BEGIN
    DECLARE score FLOAT DEFAULT 0;
    DECLARE nb_commandes INT DEFAULT 0;
    DECLARE valeur_commandes DECIMAL(10,2) DEFAULT 0;
    
    -- Compter les commandes récentes (derniers 30 jours)
    SELECT
        COUNT(DISTINCT co.id),
        SUM(ci.prix_unitaire * ci.quantite)
    INTO
        nb_commandes, valeur_commandes
    FROM
        Commande_Item ci
        JOIN Commande co ON ci.id_commande = co.id
    WHERE
        ci.id_produit = p_produit_id
        AND co.date_commande >= DATE_SUB(CURRENT_DATE, INTERVAL 30 DAY)
        AND co.statut = 'confirmé';
    
    -- Calcul simple de popularité basé sur la fréquence et la valeur des commandes
    IF valeur_commandes IS NULL THEN
        SET valeur_commandes = 0;
    END IF;
    
    SET score = (nb_commandes * 2) + (valeur_commandes / 100);
    
    RETURN score;
END //

-- Procedure pour mettre à jour la popularité de tous les produits
CREATE PROCEDURE mettre_a_jour_popularite_produits()
BEGIN
    DECLARE done INT DEFAULT FALSE;
    DECLARE prod_id INT;
    DECLARE cur CURSOR FOR SELECT id FROM Produit;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
    
    OPEN cur;
    
    update_loop: LOOP
        FETCH cur INTO prod_id;
        IF done THEN
            LEAVE update_loop;
        END IF;
        
        UPDATE Produit
        SET popularite = calculer_popularite_produit(prod_id)
        WHERE id = prod_id;
    END LOOP;
    
    CLOSE cur;
END //

-- Procédure pour générer un rapport de ventes mensuel
CREATE PROCEDURE generer_rapport_ventes_mensuel(
    IN p_annee INT,
    IN p_id_artisan INT
)
BEGIN
    SELECT
        MONTH(co.date_commande) AS mois,
        MONTHNAME(co.date_commande) AS nom_mois,
        SUM(ci.quantite) AS quantite_vendue,
        SUM(ci.prix_unitaire * ci.quantite) AS montant_total,
        COUNT(DISTINCT co.id) AS nombre_commandes
    FROM
        Commande_Item ci
        JOIN Commande co ON ci.id_commande = co.id
        JOIN Produit p ON ci.id_produit = p.id
    WHERE
        YEAR(co.date_commande) = p_annee
        AND co.statut = 'confirmé'
        AND (p_id_artisan IS NULL OR p.id_artisan = p_id_artisan)
    GROUP BY
        MONTH(co.date_commande), MONTHNAME(co.date_commande)
    ORDER BY
        MONTH(co.date_commande);
END //

-- Procédure pour générer un rapport de ventes par catégorie
CREATE PROCEDURE generer_rapport_ventes_par_categorie(
    IN p_id_artisan INT
)
BEGIN
    SELECT
        c.id AS categorie_id,
        c.nom AS categorie_nom,
        COUNT(DISTINCT p.id) AS nombre_produits,
        SUM(ci.quantite) AS quantite_vendue,
        SUM(ci.prix_unitaire * ci.quantite) AS montant_total,
        COUNT(DISTINCT co.id) AS nombre_commandes,
        AVG(ci.prix_unitaire) AS prix_moyen
    FROM
        Categorie c
        JOIN Produit p ON c.id = p.id_categorie
        JOIN Commande_Item ci ON p.id = ci.id_produit
        JOIN Commande co ON ci.id_commande = co.id
    WHERE
        co.statut = 'confirmé'
        AND (p_id_artisan IS NULL OR p.id_artisan = p_id_artisan)
    GROUP BY
        c.id, c.nom
    ORDER BY
        montant_total DESC;
END //



DELIMITER ;