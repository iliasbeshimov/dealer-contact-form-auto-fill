// popup.js - Extension popup logic

document.addEventListener('DOMContentLoaded', function() {
    // Get DOM elements
    const mainView = document.getElementById('mainView');
    const setupView = document.getElementById('setupView');
    const fillFormBtn = document.getElementById('fillFormBtn');
    const setupBtn = document.getElementById('setupBtn');
    const backBtn = document.getElementById('backBtn');
    const cancelBtn = document.getElementById('cancelBtn');
    const customerForm = document.getElementById('customerForm');
    const statusDiv = document.getElementById('statusDiv');
    const statusText = document.getElementById('statusText');
    const profileInfo = document.getElementById('profileInfo');
    const detectedForms = document.getElementById('detectedForms');
    const previewBtn = document.getElementById('previewBtn');

    // Initialize popup
    init();

    async function init() {
        // Load saved profile and UI state
        const savedProfile = await loadProfile();
        const uiState = await loadUIState();
        const draftData = await loadDraftData();
        
        if (savedProfile) {
            displayProfile(savedProfile);
            fillFormBtn.disabled = false;
            previewBtn.disabled = false;
        } else {
            showStatus('No profile found. Please set up your information first.', 'error');
            fillFormBtn.disabled = true;
            previewBtn.disabled = true;
        }

        // Restore UI state (which view was open)
        if (uiState && uiState.currentView === 'setup') {
            showSetupView();
        }

        // Restore draft form data if in setup view
        if (uiState && uiState.currentView === 'setup' && draftData) {
            restoreDraftData(draftData);
        }

        // Detect forms on current page
        detectFormsOnPage();
    }

    // Event Listeners
    fillFormBtn.addEventListener('click', handleFillForm);
    previewBtn.addEventListener('click', handlePreviewForm);
    setupBtn.addEventListener('click', showSetupView);
    backBtn.addEventListener('click', showMainView);
    cancelBtn.addEventListener('click', showMainView);
    customerForm.addEventListener('submit', handleSaveProfile);
    
    // Add auto-save for form fields (will be set up when setup view is shown)

    async function handleFillForm() {
        try {
            showStatus('Filling form...', 'info');
            
            // Get current tab
            const tabs = await chrome.tabs.query({active: true, currentWindow: true});
            const tab = tabs[0];

            // Load profile
            const profile = await loadProfile();
            if (!profile) {
                showStatus('No profile found. Please set up your information first.', 'error');
                return;
            }

            // Execute content script to fill form using the new FormFiller
            const results = await chrome.scripting.executeScript({
                target: {tabId: tab.id},
                function: (profile) => {
                    const filler = new window.FormFiller();
                    filler.setDebug(true); // Enable debug mode for troubleshooting
                    return filler.fillForm(profile);
                },
                args: [profile]
            });

            const result = results[0].result;
            if (result.success) {
                showStatus(`✅ Filled ${result.fieldsCount} fields successfully!`, 'success');
            } else {
                showStatus(`⚠️ ${result.message}`, 'error');
            }
        } catch (error) {
            console.error('Fill form error:', error);
            showStatus('Error filling form. Please try again.', 'error');
        }
    }

    async function handlePreviewForm() {
        try {
            const tabs = await chrome.tabs.query({active: true, currentWindow: true});
            const tab = tabs[0];
            const profile = await loadProfile();
            if (!profile) {
                showStatus('No profile found. Please set up your information first.', 'error');
                return;
            }
            await chrome.tabs.sendMessage(tab.id, {action: "previewForm", profile: profile});
        } catch (error) {
            console.error('Preview form error:', error);
            showStatus('Error previewing form. Please try again.', 'error');
        }
    }

    async function handleSaveProfile(event) {
        event.preventDefault();
        
        try {
            const formData = new FormData(customerForm);
            const profile = {
                firstName: document.getElementById('firstName').value,
                lastName: document.getElementById('lastName').value,
                email: document.getElementById('email').value,
                phone: document.getElementById('phone').value,
                zipCode: document.getElementById('zipCode').value,
                state: document.getElementById('state').value,
                vehicleInterest: document.getElementById('vehicleInterest').value,
                preferredContact: document.getElementById('preferredContact').value,
                message: document.getElementById('message').value,
                savedAt: new Date().toISOString()
            };

            await saveProfile(profile);
            await clearDraftData(); // Clear draft since we saved successfully
            displayProfile(profile);
            showMainView();
            showStatus('✅ Profile saved successfully!', 'success');
            fillFormBtn.disabled = false;
        } catch (error) {
            console.error('Save profile error:', error);
            showStatus('Error saving profile. Please try again.', 'error');
        }
    }

    async function detectFormsOnPage() {
        try {
            const tabs = await chrome.tabs.query({active: true, currentWindow: true});
            const tab = tabs[0];

            if (!tab || tab.status !== 'complete') {
                return;
            }

            const forms = await chrome.tabs.sendMessage(tab.id, {action: "getDetectedForms"});

            if (forms && forms.length > 0) {
                displayDetectedForms(forms);
            }
        } catch (error) {
            // Gracefully ignore missing content scripts (e.g., chrome:// pages)
            if (error && error.message && error.message.includes('Could not establish connection')) {
                console.debug('Form detection skipped: no content script for this page');
                return;
            }
            console.error('Form detection error:', error);
        }
    }

    function displayDetectedForms(forms) {
        const formsList = document.getElementById('formsList');
        formsList.innerHTML = '';
        
        forms.forEach(form => {
            const li = document.createElement('li');
            li.innerHTML = `
                ${form.type} form 
                <span class="badge">${form.fieldsCount} fields</span>
            `;
            formsList.appendChild(li);
        });
        
        detectedForms.classList.remove('hidden');
    }

    function displayProfile(profile) {
        document.getElementById('profileName').textContent = `${profile.firstName} ${profile.lastName}`;
        document.getElementById('profileEmail').textContent = profile.email;
        document.getElementById('profilePhone').textContent = profile.phone;
        profileInfo.classList.remove('hidden');

        // Populate form fields if in setup view
        if (!setupView.classList.contains('setup-form')) {
            document.getElementById('firstName').value = profile.firstName || '';
            document.getElementById('lastName').value = profile.lastName || '';
            document.getElementById('email').value = profile.email || '';
            document.getElementById('phone').value = profile.phone || '';
            document.getElementById('zipCode').value = profile.zipCode || '';
            document.getElementById('state').value = profile.state || '';
            document.getElementById('vehicleInterest').value = profile.vehicleInterest || '';
            document.getElementById('preferredContact').value = profile.preferredContact || 'Email';
            document.getElementById('message').value = profile.message || '';
        }
    }

    function showMainView() {
        mainView.style.display = 'block';
        setupView.style.display = 'none';
        saveUIState({ currentView: 'main' });
        clearDraftData(); // Clear draft when returning to main view
    }

    async function showSetupView() {
        mainView.style.display = 'none';
        setupView.style.display = 'block';
        saveUIState({ currentView: 'setup' });
        
        // Load existing profile data or draft data into form
        const draftData = await loadDraftData();
        const profile = await loadProfile();
        
        // Prioritize draft data over profile (in case user was editing)
        const dataToLoad = draftData || profile;
        
        if (dataToLoad) {
            document.getElementById('firstName').value = dataToLoad.firstName || '';
            document.getElementById('lastName').value = dataToLoad.lastName || '';
            document.getElementById('email').value = dataToLoad.email || '';
            document.getElementById('phone').value = dataToLoad.phone || '';
            document.getElementById('zipCode').value = dataToLoad.zipCode || '';
            document.getElementById('state').value = dataToLoad.state || '';
            document.getElementById('vehicleInterest').value = dataToLoad.vehicleInterest || '';
            document.getElementById('preferredContact').value = dataToLoad.preferredContact || 'Email';
            document.getElementById('message').value = dataToLoad.message || '';
        }

        // Set up auto-save listeners now that the form is visible
        setupAutoSaveListeners();
    }

    function setupAutoSaveListeners() {
        const formFields = customerForm.querySelectorAll('input, textarea, select');
        formFields.forEach(field => {
            // Remove existing listeners to avoid duplicates
            field.removeEventListener('input', saveDraftData);
            field.removeEventListener('change', saveDraftData);
            
            // Add new listeners
            field.addEventListener('input', saveDraftData);
            field.addEventListener('change', saveDraftData);
        });
    }

    function showStatus(message, type = 'info') {
        statusText.textContent = message;
        statusDiv.className = `status ${type}`;
        statusDiv.classList.remove('hidden');
        
        // Auto-hide after 3 seconds
        setTimeout(() => {
            statusDiv.classList.add('hidden');
        }, 3000);
    }

    // Storage functions
    async function saveProfile(profile) {
        return new Promise((resolve) => {
            chrome.storage.local.set({customerProfile: profile}, resolve);
        });
    }

    async function loadProfile() {
        return new Promise((resolve) => {
            chrome.storage.local.get(['customerProfile'], (result) => {
                resolve(result.customerProfile);
            });
        });
    }

    async function saveUIState(state) {
        return new Promise((resolve) => {
            chrome.storage.local.set({uiState: state}, resolve);
        });
    }

    async function loadUIState() {
        return new Promise((resolve) => {
            chrome.storage.local.get(['uiState'], (result) => {
                resolve(result.uiState);
            });
        });
    }

    async function saveDraftData() {
        const draftData = {
            firstName: document.getElementById('firstName').value,
            lastName: document.getElementById('lastName').value,
            email: document.getElementById('email').value,
            phone: document.getElementById('phone').value,
            zipCode: document.getElementById('zipCode').value,
            state: document.getElementById('state').value,
            vehicleInterest: document.getElementById('vehicleInterest').value,
            preferredContact: document.getElementById('preferredContact').value,
            message: document.getElementById('message').value,
            lastSaved: new Date().toISOString()
        };
        
        return new Promise((resolve) => {
            chrome.storage.local.set({draftData: draftData}, resolve);
        });
    }

    async function loadDraftData() {
        return new Promise((resolve) => {
            chrome.storage.local.get(['draftData'], (result) => {
                resolve(result.draftData);
            });
        });
    }

    async function clearDraftData() {
        return new Promise((resolve) => {
            chrome.storage.local.remove(['draftData'], resolve);
        });
    }

    function restoreDraftData(draftData) {
        if (draftData) {
            document.getElementById('firstName').value = draftData.firstName || '';
            document.getElementById('lastName').value = draftData.lastName || '';
            document.getElementById('email').value = draftData.email || '';
            document.getElementById('phone').value = draftData.phone || '';
            document.getElementById('zipCode').value = draftData.zipCode || '';
            document.getElementById('state').value = draftData.state || '';
            document.getElementById('vehicleInterest').value = draftData.vehicleInterest || '';
            document.getElementById('preferredContact').value = draftData.preferredContact || 'Email';
            document.getElementById('message').value = draftData.message || '';
        }
    }
});
