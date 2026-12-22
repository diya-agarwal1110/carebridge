# CareBridge AI

**Beyond Information. Towards Coordinated Care.**  
KIET · AI Fundamentals & Python Programming (MSE-2 Project)

## Running Locally in Visual Studio Code (VS Code)

1. **Extract the ZIP folder** (`CareBridge-AI-VSCode.zip`) and open the extracted folder in **VS Code** (`File -> Open Folder...`).
2. **Install dependencies** in the VS Code Integrated Terminal (`Ctrl + ~`):
   ```bash
   npm install
   ```
3. **Configure environment variables**:
   Copy `.env.example` to `.env` and add your Gemini API key:
   ```env
   GEMINI_API_KEY="your_gemini_api_key_here"
   APP_URL="http://localhost:3000"
   ```
4. **Start the application**:
   ```bash
   npm run dev
   ```
   Or press **F5** in VS Code using the included `.vscode/launch.json` configuration.
5. Open **http://localhost:3000** in your browser.

## Accounts and access

Use Node 24 or newer. See [Account setup and doctor verification](AUTHENTICATION.md) for registration, approvals, database storage and deployment. Gemini credentials are optional for authentication.

