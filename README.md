# Office Drive — Local OneDrive

A self-hosted, local OneDrive-style file sharing and collaborative document editing system for office networks, managed by an **Electron desktop control panel** on one central Windows PC.

## Architecture
- **Central Windows PC:** Runs the **Office Drive Server** Electron control panel, which manages the Express backend (`:3000`), SQLite3 database (`storage/onedrive.db`), local file storage (`storage/`), and ONLYOFFICE Docs Community Edition (`:8080` via Docker Desktop).
- **Employee Computers:** Access Office Drive directly in Chrome or Edge at `http://<CENTRAL-PC-LAN-IP>:3000` (no Electron or software installation required on employee PCs).

## First-Time Installation (Central Office PC)

1. **Prerequisites:**
   - [Node.js 20+](https://nodejs.org/)
   - [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/) with WSL2 enabled
2. **Install & Build:**
   Double-click [install.bat](install.bat).
3. **Allow Office LAN Access (Firewall):**
   Right-click [open-firewall.bat](open-firewall.bat) and select **Run as administrator** to open TCP ports `3000` (Office Drive) and `8080` (ONLYOFFICE).

## Starting & Stopping
- **Start:** Double-click [start-office-drive.bat](start-office-drive.bat) to launch the **Office Drive Server** desktop control panel.
  - The control panel automatically starts the Express backend, displays the detected LAN IP and Employee Access URL, monitors SQLite, Docker Desktop, and ONLYOFFICE health, and can be set to **Start automatically with Windows**.
  - Closing the control panel window minimizes it to the Windows System Tray; use **Exit & Shutdown** (or [stop-office-drive.bat](stop-office-drive.bat)) to stop all managed services.
- **Build Windows Installer (optional):** Run `npm run dist` inside `electron/` to generate an NSIS `.exe` installer in `electron/dist-electron/`.

## Default Admin Login
- **Username:** `admin`
- **Password:** `admin123`

> **Important:** Sign in as `admin` and change your password immediately, then create employee accounts in **Admin Settings**.
