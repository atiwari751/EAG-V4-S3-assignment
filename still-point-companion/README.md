# Still Point Companion

An unpacked Chrome extension for one person. The original Still Point Agent is separate. No calendar, build step, backend or package installation.

## First run

1. In `still-point-companion`, make a copy of `manifest.template.json` named `manifest.json`. Skip this step if you already have a local manifest. Git ignores the local copy. Open `chrome://extensions` in Chrome, enable **Developer mode**, choose **Load unpacked**, and select the **still-point-companion** directory containing manifest.json. Pin **Still Point • Companion**. Disable the old version during testing to avoid overlapping reminders.
2. Click the toolbar icon on an ordinary web page to lower the watch. Click again, press Escape on the page or use × to retract it. Chrome-internal pages open Journal instead. Create `gemini-key.txt` in this folder and put your Gemini API key on one line. Git ignores this file. Reload after replacing the file. The default is [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite). Use a model supporting structured JSON and Google Search. Requests can cost money. Keep the folder private. Anyone with a copy can read the key.
3. Optional **Allow page access** enables cross-tab reading and scroll capture/restoration. Leave it off to limit access to pages granted through the toolbar. Optional mid-session nudges show a ? on the extension icon. Pin it to see badges.
4. Start a session on the page you want to keep. Use **Desk → + Current page** for each additional page. Back remembers the page where you began, even when you add or remove desk pages. For entries from the previous version the oldest remaining page is used.

## Timer and attention checks

Every focus interval triggers an attention check, including restored sessions. The check sends the intention, title, hostname and up to 4,000 characters of visible page text to Gemini. Forms and editable fields are skipped. Visible content may still be sensitive. Gmail is excluded from automatic page checks. Mid-session nudges are a separate preference.

To see the sliding reminder on other sites, use **Settings → Allow page access**. Without that permission the watch can only descend on pages Chrome allows. If the badge says END, click the toolbar watch on an ordinary web page and use **Check this page** if needed. Chrome-internal tabs cannot display the overlay. If Chrome wakes late, the check uses the active page at wake time. Without a focused window, the session waits for a manual check.

At zero, the watch highlights Continue for an aligned page or Back for a detour. Ambiguous results leave the choice open. Closing the watch leaves the session at zero. Ask and Journal stay available.

- **Break** starts a two-minute pause. Choose Resume or Finish when ready.
- **Continue** starts another interval here.
- **Back** returns to the starting page and restarts the timer. Confirm before reopening a closed page.
- **Finish** opens the editable handoff. Finish is also available before zero. Let an active errand finish or cancel it. Discard requires confirmation.

## Gmail authorization

The two Gmail tools use the actual [Gmail API](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list) via [Chrome Identity](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth). No Gmail password, OAuth client secret or refresh token goes into the project.

1. Load the extension first. Copy the extension ID from `chrome://extensions`. Register your own client for your unpacked ID. Keep the directory in place so the unpacked ID stays the same.
2. In [Google Cloud Console](https://console.cloud.google.com/apis/library/gmail.googleapis.com), create or select a project and enable Gmail API.
3. In **Google Auth Platform**, complete Branding and Audience. For a personal external app in Testing, add the Google account you use in Chrome to Test users. Add `https://www.googleapis.com/auth/gmail.readonly` under Data Access.
4. Under [Clients](https://console.cloud.google.com/auth/clients), create an OAuth client of type **Chrome Extension** using that extension ID. Copy its client ID ending in `.apps.googleusercontent.com`.
5. From the repository root, run the following with Node.js installed, replacing the example client ID with yours. The helper adds the client ID and read-only scope to your local manifest. Keep the tracked template free of account settings.

```sh
node still-point-companion/configure-gmail.mjs "YOUR_CLIENT_ID.apps.googleusercontent.com"
```

6. Reload the extension at `chrome://extensions`, reopen Settings, choose **Connect Gmail** and approve the read-only grant. Use a signed-in Chrome profile. If blocked, check that the test user, Chrome account and client extension ID match. If access expires, disconnect and reconnect. To revoke the grant completely, use [Google Account connections](https://myaccount.google.com/connections).

## Try these flows

- **Reading desk** — Ask “List my saved pages, read the most relevant one and explain how it helps with my intention.” Expand Agent activity and each step. The agent chooses its own calls. Each model turn receives the complete earlier questions, responses, calls and results for that errand.
- **Public search** — With a public intention, ask “Find the official PyTorch scaled dot product attention documentation and give me the source.” Search uses [Gemini Google Search grounding](https://ai.google.dev/gemini-api/docs/google-search). Follow the source links to verify.
- **Gmail** — Ask “Search for subject:assignment, then read the newest matching email and give me the notebook link.” Up to five hits. Plain text only, or a snippet for HTML-only messages. No attachment reading, sending or mailbox changes. A source link uses the first Gmail web account.
- Sending an errand retracts the watch. A check badge signals completion or failure. Reopen for the answer and expandable trace. One errand runs at a time. Activity is kept for the latest errand until you finish or discard. Chrome may suspend work, in which case retry.
- **Finish** — Write an optional note and enter a next step. Save opens **Journal**. Close the work tabs and choose **Restore desk**. Existing matching tabs in this window are reused. Revisiting a saved session updates the same entry on the next save.
- The timer sets an END badge and lowers the watch on the active web page if Chrome has permission. The optional ? badge offers to fetch, save a detour in Journal and return, or stay. It never blocks navigation. Scroll restoration depends on page access and loading behavior. Forms, live app state, PDF locations and unsaved edits are not captured.

## Data and boundaries

Keep this personal. Settings, page URLs (including query strings), notes, activity and results are stored unencrypted in this Chrome profile. Avoid saving sensitive URLs. Delete journal entries and remove saved links from Journal. Discard clears the active desk, not older saved entries.

Gemini receives the intention, question and tool results. Desk tools can send listed page titles, up to 6,000 characters of rendered page text per read and recent non-mail results. Gmail tools send matching message metadata and snippets and up to 5,500 characters per read. Ask selects its own tools. Public search runs before private tools. Once desk or Gmail tools run, further web searches are blocked for that errand. Do not include private data in the intention or web request. Optional mid-session nudges send the intention, host and title on supported distraction sites except Gmail. Mid-session nudges are optional.

The model chooses from four tools plus two Gmail tools when connected. Saving, loading and restoring are three additional user-controlled tools. No raw model output runs as code. The activity view shows action labels, arguments, returned data and errors. The agent stops after nine turns.

## Validation

The nine tool definitions in schemas.js include strict input and success-result schemas. The agent chooses among search_web, get_session_tabs, read_page, get_errand_history and, when connected, search_emails and read_email. Only user actions can invoke save_session, load_session or restore_workspace.

Each model turn receives a responseJsonSchema for the currently available actions. Tool calls require a name, matching args and a short purpose. The alternative final response becomes available only after a valid result. Private calls close public search. The local checker rejects unknown keys, missing fields, invalid types, out-of-range values and unsafe source URLs. It also applies string constraints not sent to the provider. The agent receives corrective errors instead of malformed tool results. Validation checks structure and consistency, not factual accuracy.

## Offline tests

```sh
node --test tests/*.mjs
```

Tests use sample API responses and require no credentials.
