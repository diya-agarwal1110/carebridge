# CareBridge accounts

Use Node 24 or newer with built-in SQLite. Run `npm run dev` from the project root and open http://localhost:3000. The server listens on loopback. Use one hostname consistently. If APP_URL is configured it must match the browser origin exactly, including port.

The service creates a private database at `~/.carebridge-ai/carebridge.sqlite`. To change the location, set CAREBRIDGE_DATA_DIR to a directory outside the web project. Run the server and doctor commands with the same data directory. Restrict OS access to the service operator. The database contains health information and requires protected storage and backups. The old shared JSON file is preserved and is never imported into a new account.

## Academic prototype

Local `npm run dev` offers Doctor, Patient and Caregiver accounts. Doctors enter a hospital and specialty. Registration numbers are optional and self-reported. The first prototype startup activates pending, unrejected doctors without marking credentials verified. Prototype access requires patient consent and a matching workspace. Use only academic data. For a separate temporary database run `npm run dev:synthetic`.

Set CAREBRIDGE_PROTOTYPE=0 before starting dev to use the credentialed workflow. Production rejects prototype doctors and their sessions. Doctor credential verification applies outside the academic prototype. Caregiver registration requires an invitation. Each patient must independently approve the connection and choose sharing permissions.

## Patient

Create a patient account and log in. Each new patient starts with an empty chart. Passwords must have 15 to 256 characters. Patient registration does not verify ownership of an email address. Password recovery requires the server email settings below.

## Doctor

Each doctor owns one isolated hospital workspace. Editing its display name and location never grants access to another workspace. Each patient must explicitly grant access to a verified doctor. Patient grants remain bound to that doctor's workspace. No Admin login is needed.

### Resume an application

Use Doctor → Resume verification with the original email and password. Active doctors go to their dashboard. Pending, expired and rejected applicants can review their saved information, correct it and resubmit. Resubmission requires the existing password, updates the same account and starts a fresh verification window. It does not grant chart access. If a licensing decision is already available, sign in first to let CareBridge check it. Registering again cannot replace a previous application.

### Password recovery

Set APP_URL to the exact HTTPS origin in production. Configure RESEND_API_KEY and RECOVERY_FROM in the server environment with an authorized sender. Keep link and click tracking disabled for password reset emails. Restart the server. Use Forgot password from the relevant role and check the registered mailbox. Links expire in 15 minutes. Redeeming one invalidates all remaining reset links, sessions and remembered email tokens for the account. Password recovery never changes medical verification or patient permissions. The synthetic environment disables real mail delivery.

### Local development

Use `npm run dev` for the normal database. Any normal email domain is accepted. Existing clinical access requires verification.

Use `npm run dev:synthetic` instead for an isolated development run with fictional data only. It creates a fresh temporary database on each start, disables Gemini and automatically provisions a sample patient for each new doctor. Do not enter real records. Never expose this server publicly. Run `node --import tsx tests/doctor-demo.cjs` to exercise browser reopening and the enrollment workflow.

### Patient management

Under Patient Management a verified doctor can issue a private, single-use registration link. Deliver the link directly to the intended patient. It contains a secret and expires after 24 hours. The patient confirms their information, sets their own password and explicitly grants access. Existing patients can grant access in Family Care Circle. Access is checked for every chart request. Scheduling doctors can update or cancel the appointments they created. Prescription updates and stops leave a treatment history.

### Production credentialing

Use a separate production database, set NODE_ENV to production and configure a trusted independent credentialing process. Applications await review for seven days. A login after that deadline offers corrections and resubmission. Rejection never grants access. Sessions require active verification and an unexpired decision.

For signed verification, set DOCTOR_ISSUER_PUBLIC_KEY to an absolute path to the issuer's Ed25519 public PEM and DOCTOR_ATTESTATION_DIR to an absolute directory outside the web project. Only the trusted issuer should write to the directory. Keep the issuer's signing key outside CareBridge. Configuring either setting disables manual approval. No live issuer is bundled.

1. The issuer independently checks the doctor's identity, email ownership, specialization and current medical license with the licensing authority. Use `npm run doctor -- pending` in a private terminal to identify pending applications.
2. The credentialing service writes ACCOUNT_ID.json containing two strings, `payload` and `signature`. The payload is JSON text containing purpose `carebridge-doctor`, the exact stored id, email, fullName, authority, registration, specialization and reviewUntil, a nonempty reference and a validUntil timestamp. Times are Unix milliseconds. The signature is base64 Ed25519 over the exact UTF-8 payload. Resubmissions have a new reviewUntil.
3. At password login, the server verifies the signature, application binding and expiry before enabling the workspace. Invalid decisions grant no access. Expired licenses require a fresh decision.

For installations without an issuer, a trusted operator with private database access can review evidence independently and run `npm run doctor -- approve ACCOUNT_ID VERIFICATION_REFERENCE`. The reference records the external check. CareBridge cannot validate that manual check itself. Use `npm run doctor -- reject ACCOUNT_ID "Reason"` to request corrections or `npm run doctor -- revoke ACCOUNT_ID` to disable access. Use `npm run doctor -- list` to review statuses. An existing verified doctor retains the previous verification and patient grants.

## Caregiver

1. Open **Family Care Circle** or **Caregiver Invitation & Approval** in the patient dashboard. Enter the caregiver's email and generate a one-time code. Share it privately. It expires after 24 hours. A new code replaces any unused code for that patient and email.
2. New caregivers register with the invited email and code. Registration creates a pending request. Existing caregivers use **My Patients** to enter the code or send a first link request using a patient ID or registered email. Patients can find their ID in **Family Care Circle**. Both can check their request status without seeing any unapproved patient identity or chart.
3. The patient checks the name and email, then chooses **Approve** or **Reject**. Approval shares the patient's name. All medical permissions start disabled. Enable the desired permissions. Log doses, missed-dose alerts and schedule history require medicine access. Visit requests require appointment access. Recording measurements requires health access. Prescriptions and emergency details are separately controlled. Caregivers cannot edit prescriptions or dosages.
4. **Revoke access** removes this patient's grant immediately. Other approved connections remain available. Reconnecting after rejection or revocation requires a new invitation and approval. A caregiver disabled by the previous account-wide revocation system stays disabled.

Select a patient with the dashboard dropdown. The dashboard and notifications cover that selection. Dose tracking uses one daily status for each existing schedule entry. Only explicit missed statuses produce missed-dose alerts. A due reminder alone does not establish that a dose was missed. Timed reminders need a clock time. Free-text instructions are shown as entered.

Appointment requests appear on the scheduling doctor's overview for that patient. Changes to visits originally entered by a patient go to the patient for review. Requests do not book external hospital systems. Health readings are available to patients in **Family Care Circle** and to authorized doctors in **Patient Health History**. In-app alerts require the app to be open. Emergency contact links open a phone dialer.

SQLite stores the connection in `grants`, permissions, observations, appointment requests and audit entries in each patient's existing versioned chart, and caregiver notification read receipts in `care_reads`.
5. Open dashboards receive refresh notifications through server-sent events. Configure reverse proxies to pass through the event stream at `/api/connections/events` without buffering. The API checks current grants independently of these notifications.

## Sessions and operations

- Session cookies are HTTP-only and same-site. Ordinary logins expire after 30 minutes of inactivity or eight hours total. Remember me extends this to seven days of inactivity or 30 days total and allows reopening the browser. An independent opaque preference cookie remembers the email after logout. To clear the saved email, sign in without Remember me or clear the site's cookies. Use only on a private device. Run `node tests/session-restart.cjs` to check persistence across server restarts. Log out on shared devices.
- For deployment, build with `npm run build`, set NODE_ENV to production and APP_URL to the public HTTPS origin, then run `npm start` behind a trusted TLS reverse proxy on the same host. Forward the original Host. Never expose the development server publicly.
- Keep GEMINI_API_KEY only on the server. Authentication does not require it.
- Run `npm run test:auth` for integration tests. The suite uses a temporary SQLite database and ephemeral loopback port. Login throttling is per server process.
- This implementation does not provide MFA, encrypted database storage or a medical registry integration. Arrange an independent security and privacy review before real clinical use.
