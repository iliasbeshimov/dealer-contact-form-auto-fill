// content.js - Injected into all web pages to detect and highlight contact forms

(function() {
    'use strict';

    // Global variables
    const formFiller = new window.FormFiller();
    let detectedForms = [];

    // Initialize content script
    init();

    function init() {
        // Add visual indicators for detected forms
        detectAndHighlightForms();
        
        // Listen for messages from popup
        chrome.runtime.onMessage.addListener(handleMessage);
        
        // Monitor for dynamically loaded forms
        observeFormChanges();
    }

    function handleMessage(request, sender, sendResponse) {
        if (request.action === 'getDetectedForms') {
            sendResponse(getDetectedForms());
        } else if (request.action === 'fillForm') {
            const result = formFiller.fillForm(request.profile);
            sendResponse(result);
        } else if (request.action === 'previewForm') {
            formFiller.previewForm(request.profile);
            sendResponse({success: true});
        } else {
            sendResponse({error: 'Unknown action'});
        }
        return true; // Keep the message channel open for async response
    }

    function getDetectedForms() {
        const forms = [];
        const detectedFields = formFiller.detectAllFields();
        
        // Group fields by form
        const formsMap = new Map();
        for (const fieldType in detectedFields) {
            const field = detectedFields[fieldType];
            const form = field.form;
            if (form) {
                if (!formsMap.has(form)) {
                    formsMap.set(form, {
                        form: form,
                        fields: []
                    });
                }
                formsMap.get(form).fields.push(field);
            }
        }

        // Create form info objects
        for (const [form, formInfo] of formsMap.entries()) {
            forms.push({
                type: 'Contact Form', // Simplified form type
                fieldsCount: formInfo.fields.length,
                formElement: form
            });
        }
        
        detectedForms = forms;
        return forms;
    }

    function detectAndHighlightForms() {
        const forms = getDetectedForms();
        
        if (forms.length > 0) {
            // Add subtle visual indicator
            addFormIndicators(forms);
        }
    }

    function addFormIndicators(forms) {
        forms.forEach(formInfo => {
            const form = formInfo.formElement;
            if (!form) return;

            form.classList.add('dealer-autofill-form');

            // Remove any existing badge nodes we inserted earlier
            form.querySelectorAll('.dealer-autofill-badge').forEach(existingBadge => existingBadge.remove());

            const badge = document.createElement('button');
            badge.type = 'button';
            badge.className = 'dealer-autofill-badge';
            badge.textContent = '🚗 AutoFill';
            badge.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                chrome.runtime.sendMessage({action: 'triggerAutofill'});
            });
            form.appendChild(badge);
        });
    }

    function observeFormChanges() {
        // Watch for dynamically added forms
        const observer = new MutationObserver((mutations) => {
            let shouldRecheck = false;
            
            mutations.forEach((mutation) => {
                if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach((node) => {
                        if (node.nodeType === Node.ELEMENT_NODE) {
                            if (node.tagName === 'FORM' || node.querySelector('form')) {
                                shouldRecheck = true;
                            }
                        }
                    });
                }
            });
            
            if (shouldRecheck) {
                // Debounce recheck
                setTimeout(() => {
                    detectAndHighlightForms();
                }, 500);
            }
        });
        
        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    // Add CSS for indicators
    const style = document.createElement('style');
    style.textContent = `
        .dealer-autofill-form {
            position: relative;
            outline: 2px dashed #4CAF50;
            outline-offset: 5px;
        }
        .dealer-autofill-badge {
            position: absolute;
            top: -18px;
            right: -10px;
            background: #4CAF50;
            color: white;
            padding: 4px 12px;
            border: none;
            border-radius: 18px;
            font-size: 12px;
            font-weight: bold;
            box-shadow: 0 2px 8px rgba(0,0,0,0.2);
            cursor: pointer;
            transition: all 0.3s ease;
            z-index: 9999;
        }
        .dealer-autofill-badge:hover {
            transform: scale(1.05);
            background: #45a049;
        }
        .dealer-autofill-preview-overlay {
            position: absolute;
            background: #2c3e50;
            color: white;
            padding: 5px 10px;
            border-radius: 5px;
            font-size: 12px;
            z-index: 10000;
            pointer-events: none;
        }
        .dealer-autofill-preview-field {
            outline: 2px solid #3498db !important;
            outline-offset: 2px;
        }
    `;
    
    if (document.head) {
        document.head.appendChild(style);
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            document.head.appendChild(style);
        });
    }

})();
