// background.js - Service worker for Chrome extension

// Extension installation and updates
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
        console.log('Dealer AutoFill Extension installed');

        // Set default settings
        chrome.storage.local.set({
            settings: {
                autoDetectForms: true,
                showIndicators: true,
                debugMode: false
            }
        });
        
        // Open welcome page or setup
        chrome.tabs.create({
            url: chrome.runtime.getURL('popup.html')
        });
        
    } else if (details.reason === 'update') {
        console.log('Dealer AutoFill Extension updated');
    }

    registerContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
    registerContextMenu();
});

// Handle messages from content scripts and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    switch (request.action) {
        case 'triggerAutofill':
            handleTriggerAutofill(sender.tab);
            break;
            
        case 'getTabInfo':
            sendResponse({
                url: sender.tab?.url,
                title: sender.tab?.title
            });
            break;
            
        case 'logActivity':
            logActivity(request.data);
            break;
            
        default:
            console.warn('Unknown message action:', request.action);
    }
});

// Handle toolbar icon click
chrome.action.onClicked.addListener((tab) => {
    // This will open the popup, but we can add additional logic if needed
    console.log('Extension icon clicked for tab:', tab.url);
});

function registerContextMenu() {
    try {
        chrome.contextMenus.remove('autofillForm', () => {
            // ignore errors about missing menu
            chrome.runtime.lastError;
        });
    } catch (e) {
        console.warn('Context menu removal error:', e);
    }

    chrome.contextMenus.create({
        id: 'autofillForm',
        title: 'AutoFill Contact Form',
        contexts: ['page'],
        documentUrlPatterns: ['http://*/*', 'https://*/*']
    }, () => {
        if (chrome.runtime.lastError) {
            console.warn('Context menu creation skipped:', chrome.runtime.lastError.message);
        }
    });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'autofillForm') {
        handleTriggerAutofill(tab);
    }
});

// Tab updates - detect when user navigates to potential dealer sites
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.url) {
        const url = new URL(tab.url);
        
        // Check if this looks like a dealer website
        if (isDealerWebsite(url)) {
            // Update badge to indicate dealer site detected
            chrome.action.setBadgeText({
                text: '🚗',
                tabId: tabId
            });
            
            chrome.action.setBadgeBackgroundColor({
                color: '#4CAF50',
                tabId: tabId
            });
        } else {
            // Clear badge
            chrome.action.setBadgeText({
                text: '',
                tabId: tabId
            });
        }
    }
});

// Functions
async function handleTriggerAutofill(tab) {
    try {
        // Get saved profile
        const result = await chrome.storage.local.get(['customerProfile']);
        const profile = result.customerProfile;
        
        if (!profile) {
            // Show popup to set up profile
            chrome.action.openPopup();
            return;
        }
        
        // Execute autofill using new FormFiller
        const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            function: (profile) => {
                const filler = new window.FormFiller();
                return filler.fillForm(profile);
            },
            args: [profile]
        });
        
        const fillResult = results[0].result;
        
        // Surface status via console logging instead of desktop notifications
        if (fillResult.success) {
            console.log('[Dealer AutoFill] Autofill completed:', fillResult);
        } else {
            console.warn('[Dealer AutoFill] Autofill failed:', fillResult.message || 'No compatible forms found');
        }
        
        // Log activity
        logActivity({
            action: 'autofill_triggered',
            url: tab.url,
            success: fillResult.success,
            fieldsCount: fillResult.fieldsCount,
            timestamp: new Date().toISOString()
        });
        
    } catch (error) {
        console.error('Autofill trigger error:', error);
    }
}

function isDealerWebsite(url) {
    const dealerKeywords = [
        'hyundai', 'honda', 'toyota', 'nissan', 'ford', 'chevrolet', 'chevy',
        'bmw', 'mercedes', 'audi', 'lexus', 'acura', 'infiniti', 'cadillac',
        'buick', 'gmc', 'jeep', 'ram', 'dodge', 'chrysler', 'kia', 'mazda',
        'subaru', 'volkswagen', 'vw', 'volvo', 'mitsubishi', 'genesis',
        'dealer', 'dealership', 'automotive', 'motors', 'cars', 'auto'
    ];
    
    const hostname = url.hostname.toLowerCase();
    return dealerKeywords.some(keyword => hostname.includes(keyword));
}

async function logActivity(data) {
    try {
        // Get existing activity log
        const result = await chrome.storage.local.get(['activityLog']);
        let activityLog = result.activityLog || [];
        
        // Add new activity
        activityLog.unshift(data);
        
        // Keep only last 100 activities
        if (activityLog.length > 100) {
            activityLog = activityLog.slice(0, 100);
        }
        
        // Save back to storage
        await chrome.storage.local.set({ activityLog });
        
    } catch (error) {
        console.error('Failed to log activity:', error);
    }
}

// Enhanced form filling is now handled by the FormFiller class
