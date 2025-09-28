# GEMINI.md

## Project Overview

This project is a Chrome extension that automatically fills out contact forms on car dealership websites. The extension allows users to save their contact information (name, email, phone, etc.) and then automatically fill in forms with a single click.

The extension is built with JavaScript and uses Chrome's extension APIs. It has a clear separation of concerns:

*   **`manifest.json`**: Defines the extension's structure, permissions, and scripts.
*   **`popup.html` and `popup.js`**: Provide the user interface for saving profile information and triggering the form filling.
*   **`background.js`**: The service worker that handles extension installation, context menus, and notifications. It also detects dealer websites and sets a badge on the extension icon.
*   **`content.js`**: Injected into every page to detect and highlight contact forms. It also listens for messages from the popup to trigger form filling.
*   **`form-filler.js`**: The core logic for filling the forms. It uses a sophisticated set of selectors and fuzzy matching to find the correct fields and fill them with the user's profile data. It also handles multi-part phone number fields.

## Building and Running

This is a Chrome extension and does not have a formal build process. To run the extension, you need to load it into Chrome as an unpacked extension.

**To run the extension:**

1.  Open Chrome and navigate to `chrome://extensions/`.
2.  Enable "Developer mode" in the top right corner.
3.  Click "Load unpacked".
4.  Select the directory containing this project.

## Development Conventions

*   The code is written in plain JavaScript.
*   The project uses `chrome.storage.local` to store the user's profile information.
*   The `form-filler.js` script is designed to be robust and handle a wide variety of form layouts and field names. It uses a combination of CSS selectors, keyword matching, and fuzzy logic to identify the correct fields.
*   The `content.js` script is responsible for detecting forms on the page and highlighting them for the user.
*   The `background.js` script handles background tasks such as creating context menus and showing notifications.
*   The `popup.js` script handles the user interface for the extension, including saving the user's profile and triggering the form filling.
