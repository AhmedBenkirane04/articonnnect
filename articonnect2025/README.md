# ARTICONNECT2025

Pour faire marcher la base de données sur votre machine suivez les étapes suivantes:

- Téléchargez MySQL (assurez-vous d'inclure MySQL Server 8.0, MySQL Workbench et/ou MySQL Shell)

Pour MySQL Shell :

Créer une base de données et un utilisateur de cette façon:

-- Créez la base de données
CREATE DATABASE glo2005_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Créez l'utilisateur avec le mot de passe spécifié dans app.py
CREATE USER 'glo_user'@'localhost' IDENTIFIED BY '@glo2005';

-- Accordez les privilèges
GRANT ALL PRIVILEGES ON glo2005_db.\* TO 'glo_user'@'localhost';

-- Appliquez les privilèges
FLUSH PRIVILEGES;

-- Vérifiez que la base de données a été créée
SHOW DATABASES;

-- Quittez MySQL
EXIT;

Pour MySQL Workbench:

- Créez une base de données avec les paramètres suivants:
  Create Schema - nom de schema: glo2005_db - character set : utf8mb4 - collation : utf8mb4_unicode_ci

- Créez un utilisateur:
  Server --> Users and Priveleges --> Add Account - Login Name : glo_user - Authentication Type : Standard - Limit to Hosts Matching : localhost - Password : @glo2005

- Configurez les permissions:
  Users and Privelges --> Schema Priveleges --> Add Entry
  Selectionnez glo2005_db, puis dans "Schema Priveleges" cochez "ALL" dans la section "Object Rights", et enfin "Apply"

- Exécutez ensuite le script des fichiers schema.sql et insertions.sql.

- Par la suite accédez au dossier du projet et exécutez l
Okay, the `README.md` provides good instructions for setting up the database. I'll combine those with the standard steps for running a Python Flask application.

Here's a list of instructions to run the project:

**Instructions pour exécuter le projet GLO-2005**

1.  **Cloner le dépôt (si ce n'est pas déjà fait) :**
    ```bash
    git clone <URL_DU_DEPOT>
    cd ProjetGLO2005
    ```
    *(Remplacez `<URL_DU_DEPOT>` par l'URL réelle du dépôt Git)*

2.  **Installer MySQL :**
    *   Téléchargez et installez MySQL Community Server 8.0 ou une version ultérieure depuis le site officiel de MySQL.
    *   Assurez-vous d'inclure MySQL Server et un outil client comme MySQL Workbench ou MySQL Shell.

3.  **Configurer la base de données MySQL :**
    *   Pour MySQL Shell :
          Créer une base de données et un utilisateur de cette façon:
          
          -- Créez la base de données
          CREATE DATABASE glo2005_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
          
          -- Créez l'utilisateur avec le mot de passe spécifié dans app.py
          CREATE USER 'glo_user'@'localhost' IDENTIFIED BY '@glo2005';
          
          -- Accordez les privilèges
          GRANT ALL PRIVILEGES ON glo2005_db.\* TO 'glo_user'@'localhost';
          
          -- Appliquez les privilèges
          FLUSH PRIVILEGES;
          
          -- Vérifiez que la base de données a été créée
          SHOW DATABASES;
          
          -- Quittez MySQL
          EXIT;
          
          Pour MySQL Workbench:
          
          - Créez une base de données avec les paramètres suivants:
            Create Schema - nom de schema: glo2005_db - character set : utf8mb4 - collation : utf8mb4_unicode_ci
          
          - Créez un utilisateur:
            Server --> Users and Priveleges --> Add Account - Login Name : glo_user - Authentication Type : Standard - Limit to Hosts Matching : localhost - Password : @glo2005
          
          - Configurez les permissions:
            Users and Privelges --> Schema Priveleges --> Add Entry
            Selectionnez glo2005_db, puis dans "Schema Priveleges" cochez "ALL" dans la section "Object Rights", et enfin "Apply"

4.  **Créer et activer un environnement virtuel Python :**
    *   Naviguez vers le dossier `backend` :
        ```bash
        cd backend
        ```
    *   Créez un environnement virtuel (par exemple, nommé `venv`) :
        ```bash
        python -m venv venv
        ```
        *(Utilisez `python3` si `python` pointe vers Python 2)*
    *   Activez l'environnement virtuel :
        *   **Windows (Command Prompt/PowerShell) :**
            ```bash
            .\venv\Scripts\activate
            ```
        *   **macOS/Linux (Bash/Zsh) :**
            ```bash
            source venv/bin/activate
            ```

5.  **Installer les dépendances Python :**
    *   Assurez-vous que votre environnement virtuel est activé (vous devriez voir `(venv)` au début de votre invite de commande).
    *   Installez les paquets requis :
        ```bash
        pip install -r requirements.txt
        ```

6.  **Créer le schéma de la base de données :**
    *   Exécutez le script SQL pour créer les tables. Vous pouvez utiliser MySQL Shell ou MySQL Workbench pour cela.
    *   **Avec MySQL Shell :**
        ```bash
        mysql -u glo_user -p glo2005_db < ../database/schema.sql
        ```
        *(Entrez le mot de passe `@glo2005` lorsque demandé)*
    *   **Avec MySQL Workbench :** Ouvrez le fichier `database/schema.sql` et exécutez son contenu sur la connexion à votre base de données `glo2005_db`.

7.  **Insérer les données initiales :**
    *   Exécutez le script SQL pour insérer les données de base.
    *   **Avec MySQL Shell :**
        ```bash
        mysql -u glo_user -p glo2005_db < ../database/insertions.sql
        ```
        *(Entrez le mot de passe `@glo2005` lorsque demandé)*
    *   **Avec MySQL Workbench :** Ouvrez le fichier `database/insertions.sql` et exécutez son contenu sur la connexion à votre base de données `glo2005_db`.

8.  **Lancer l'application Flask :**
    *   Assurez-vous d'être toujours dans le dossier `backend` avec l'environnement virtuel activé.
    *   Définissez la variable d'environnement `FLASK_APP` (si ce n'est pas déjà fait dans le code ou un fichier `.flaskenv`) :
        *   **Windows (Command Prompt) :** `set FLASK_APP=app.py`
        *   **Windows (PowerShell) :** `$env:FLASK_APP = "app.py"`
        *   **macOS/Linux :** `export FLASK_APP=app.py`
    *   Démarrez le serveur de développement Flask :
        ```bash
        flask run
        ```
    *   L'application devrait maintenant être accessible dans votre navigateur à l'adresse indiquée (généralement `http://127.0.0.1:5000`).

