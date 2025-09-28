// content.js - Injected into all web pages to detect and highlight contact forms

(function() {
    'use strict';

    // Global variables
    let isHighlighting = false;
    let highlightedElements = [];
    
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
        switch (request.action) {
            case 'detectForms':
                sendResponse(detectContactForms());
                break;
            case 'highlightForms':
                toggleFormHighlights();
                sendResponse({success: true});
                break;
            case 'fillForm':
                const result = fillContactForm(request.profile);
                sendResponse(result);
                break;
            default:
                sendResponse({error: 'Unknown action'});
        }
    }

    function detectContactForms() {
        const forms = [];
        const formElements = document.querySelectorAll('form');
        
        formElements.forEach((form, index) => {
            const inputs = form.querySelectorAll('input:not([type="hidden"]), textarea, select');
            if (inputs.length === 0) return;
            
            const fieldNames = Array.from(inputs).map(input => {
                const name = input.name || input.id || input.placeholder || '';
                return name.toLowerCase();
            }).join(' ');
            
            // Check if this looks like a contact form
            const contactKeywords = ['email', 'name', 'phone', 'contact', 'message', 'comment', 'inquiry', 'first', 'last'];
            const hasContactFields = contactKeywords.some(keyword => 
                fieldNames.includes(keyword)
            );
            
            if (hasContactFields && inputs.length >= 2) {
                let formType = 'Contact';
                let confidence = 'medium';
                
                // Determine form type and confidence
                if (fieldNames.includes('vehicle') || fieldNames.includes('model') || fieldNames.includes('make')) {
                    formType = 'Vehicle Inquiry';
                    confidence = 'high';
                } else if (fieldNames.includes('service') || fieldNames.includes('appointment') || fieldNames.includes('repair')) {
                    formType = 'Service Request';
                    confidence = 'high';
                } else if (fieldNames.includes('parts') || fieldNames.includes('part')) {
                    formType = 'Parts Request';
                    confidence = 'high';
                } else if (fieldNames.includes('financing') || fieldNames.includes('credit') || fieldNames.includes('loan')) {
                    formType = 'Finance Inquiry';
                    confidence = 'high';
                }
                
                // Check for required fields that we can fill
                const requiredFields = Array.from(inputs).filter(input => input.required || input.getAttribute('aria-required') === 'true');
                const fillableRequired = requiredFields.filter(input => canFillField(input)).length;
                
                if (fillableRequired >= 2) {
                    confidence = 'high';
                }
                
                forms.push({
                    type: formType,
                    confidence: confidence,
                    fieldsCount: inputs.length,
                    requiredFields: requiredFields.length,
                    fillableFields: Array.from(inputs).filter(input => canFillField(input)).length,
                    formIndex: index,
                    formElement: form
                });
            }
        });
        
        return forms;
    }

    function canFillField(input) {
        const name = (input.name || input.id || '').toLowerCase();
        const type = input.type ? input.type.toLowerCase() : '';
        const placeholder = (input.placeholder || '').toLowerCase();
        
        const fillablePatterns = [
            'first', 'last', 'name', 'email', 'phone', 'zip', 'postal', 
            'comment', 'message', 'inquiry', 'contact', 'vehicle', 'model'
        ];
        
        return fillablePatterns.some(pattern => 
            name.includes(pattern) || placeholder.includes(pattern)
        ) || type === 'email' || type === 'tel';
    }

    function detectAndHighlightForms() {
        const forms = detectContactForms();
        
        if (forms.length > 0) {
            // Add subtle visual indicator
            addFormIndicators(forms);
        }
    }

    function addFormIndicators(forms) {
        forms.forEach(formInfo => {
            const form = formInfo.formElement;
            
            // Create indicator
            const indicator = document.createElement('div');
            indicator.className = 'dealer-autofill-indicator';
            indicator.innerHTML = `
                <div style="
                    position: absolute;
                    top: -10px;
                    right: -10px;
                    background: #4CAF50;
                    color: white;
                    padding: 4px 8px;
                    border-radius: 12px;
                    font-size: 12px;
                    font-weight: bold;
                    z-index: 9999;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.2);
                    cursor: pointer;
                    transition: all 0.3s ease;
                " title="Click to autofill this form">
                    🚗 AutoFill
                </div>
            `;
            
            // Position relative to form
            if (form.style.position !== 'relative' && form.style.position !== 'absolute') {
                form.style.position = 'relative';
            }
            
            form.appendChild(indicator);
            
            // Add click handler
            indicator.addEventListener('click', () => {
                chrome.runtime.sendMessage({action: 'triggerAutofill'});
            });
            
            // Hover effects
            indicator.addEventListener('mouseenter', () => {
                indicator.firstElementChild.style.transform = 'scale(1.1)';
                indicator.firstElementChild.style.background = '#45a049';
            });
            
            indicator.addEventListener('mouseleave', () => {
                indicator.firstElementChild.style.transform = 'scale(1)';
                indicator.firstElementChild.style.background = '#4CAF50';
            });
        });
    }

    function toggleFormHighlights() {
        if (isHighlighting) {
            removeHighlights();
        } else {
            addHighlights();
        }
        isHighlighting = !isHighlighting;
    }

    function addHighlights() {
        const forms = detectContactForms();
        
        forms.forEach(formInfo => {
            const form = formInfo.formElement;
            
            // Highlight form
            form.style.outline = '3px solid #4CAF50';
            form.style.borderRadius = '8px';
            form.style.boxShadow = '0 0 20px rgba(76, 175, 80, 0.3)';
            
            // Add form info overlay
            const overlay = document.createElement('div');
            overlay.className = 'dealer-autofill-overlay';
            overlay.innerHTML = `
                <div style="
                    position: absolute;
                    top: -40px;
                    left: 0;
                    background: rgba(76, 175, 80, 0.9);
                    color: white;
                    padding: 8px 12px;
                    border-radius: 6px;
                    font-size: 14px;
                    font-weight: bold;
                    z-index: 10000;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                ">
                    ${formInfo.type} Form • ${formInfo.fillableFields}/${formInfo.fieldsCount} fillable fields
                </div>
            `;
            
            if (form.style.position !== 'relative' && form.style.position !== 'absolute') {
                form.style.position = 'relative';
            }
            
            form.appendChild(overlay);
            highlightedElements.push({form, overlay});
        });
    }

    function removeHighlights() {
        highlightedElements.forEach(({form, overlay}) => {
            form.style.outline = '';
            form.style.boxShadow = '';
            if (overlay && overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
        });
        highlightedElements = [];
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
        .dealer-autofill-indicator {
            pointer-events: auto;
        }
        
        .dealer-autofill-overlay {
            pointer-events: none;
        }
        
        .dealer-autofill-indicator:hover {
            transform: scale(1.05);
        }
        
        @keyframes dealer-autofill-pulse {
            0% { box-shadow: 0 0 20px rgba(76, 175, 80, 0.3); }
            50% { box-shadow: 0 0 30px rgba(76, 175, 80, 0.6); }
            100% { box-shadow: 0 0 20px rgba(76, 175, 80, 0.3); }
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