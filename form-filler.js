// form-filler.js - Robust and optimized form filling logic

class FormFiller {
    constructor() {
        this.debug = false;
        this.fieldMappings = this.initializeFieldMappings();
        this.filledFields = new Set();
        this.errors = [];
        this.fieldCache = new Map(); // Performance: cache field lookups
    }

    initializeFieldMappings() {
        return {
            firstName: {
                keywords: ['first name', 'first', 'fname', 'given name']
            },
            lastName: {
                keywords: ['last name', 'last', 'lname', 'family name', 'surname']
            },
            email: {
                keywords: ['email', 'e-mail', 'mail']
            },
            phone: {
                keywords: ['phone', 'telephone', 'tel', 'mobile', 'cell']
            },
            zipCode: {
                keywords: ['zip', 'zipcode', 'postal', 'postcode']
            },
            message: {
                keywords: ['comment', 'comments', 'message', 'questions', 'details', 'additional information', 'your message', 'inquiry', 'note', 'notes', 'feedback', 'description', 'text']
            },
            preferredContact: {
                keywords: ['contact', 'preferred', 'method']
            }
        };
    }

    async fillForm(profile) {
        const result = {
            success: false,
            message: '',
            fieldsCount: 0,
            details: {}
        };

        try {
            this.resetState();
            this.log('Starting form fill with profile:', profile);

            // Performance: Single-pass field detection
            const detectedFields = this.detectAllFields();
            this.log('Detected fields:', detectedFields);

            if (Object.keys(detectedFields).length === 0) {
                result.message = 'No compatible form fields detected on this page';
                return result;
            }

            // Check for multi-part phone fields first, before regular field filling
            let multiPartPhoneCount = 0;
            if (profile.phone) {
                multiPartPhoneCount = await this.handleMultiPartPhone(profile.phone);
                if (multiPartPhoneCount > 0) {
                    this.log(`Multi-part phone filled ${multiPartPhoneCount} fields`);
                    // Add the multi-part fields to filledFields count
                    for (let i = 0; i < multiPartPhoneCount; i++) {
                        this.filledFields.add(`phone_part_${i}`);
                    }
                }
            }

            // Fill fields with validation and error handling
            const fillResults = await this.fillDetectedFields(detectedFields, profile);
            
            // Mark phone as filled if multi-part was successful
            if (multiPartPhoneCount > 0) {
                fillResults.phone = true;
            }
            
            // Compile results
            result.success = this.filledFields.size > 0;
            result.fieldsCount = this.filledFields.size;
            result.details = fillResults;

            if (result.success) {
                result.message = `Successfully filled ${this.filledFields.size} fields`;
                this.scrollToFirstField();
            } else {
                result.message = this.errors.length > 0 ? this.errors[0] : 'No fields could be filled';
            }

        } catch (error) {
            this.log('Form fill error:', error);
            result.message = `Error: ${error.message}`;
            this.errors.push(error.message);
        }

        this.log('Form fill result:', result);
        return result;
    }

    detectAllFields() {
        const detected = {};
        const labels = document.querySelectorAll('label');

        for (const label of labels) {
            const field = this.findFieldForLabel(label);
            if (field && !this.isFieldDetected(field, detected)) {
                const labelText = label.textContent.toLowerCase().trim();
                for (const fieldType in this.fieldMappings) {
                    const keywords = this.fieldMappings[fieldType].keywords;
                    if (keywords.some(keyword => labelText.includes(keyword))) {
                        detected[fieldType] = field;
                        break;
                    }
                }
            }
        }

        // Fallback for fields without labels
        const allFields = document.querySelectorAll('input:not([type="hidden"]), textarea, select');
        for (const field of allFields) {
            if (!this.isFieldDetected(field, detected)) {
                const placeholder = (field.placeholder || '').toLowerCase();
                const ariaLabel = (field.getAttribute('aria-label') || '').toLowerCase();

                for (const fieldType in this.fieldMappings) {
                    const keywords = this.fieldMappings[fieldType].keywords;
                    if (keywords.some(keyword => placeholder.includes(keyword) || ariaLabel.includes(keyword))) {
                        if (!detected[fieldType]) {
                            detected[fieldType] = field;
                        }
                    }
                }
            }
        }

        return detected;
    }

    findFieldForLabel(label) {
        // 1. Check for 'for' attribute
        const htmlFor = label.getAttribute('for');
        if (htmlFor) {
            const field = document.getElementById(htmlFor);
            if (field) return field;
        }

        // 2. Check for wrapped field
        const wrappedField = label.querySelector('input, textarea, select');
        if (wrappedField) return wrappedField;

        // 3. Check for sibling field
        let nextElement = label.nextElementSibling;
        while (nextElement) {
            if (nextElement.matches('input, textarea, select')) {
                return nextElement;
            }
            nextElement = nextElement.nextElementSibling;
        }

        return null;
    }

    isFieldDetected(field, detected) {
        for (const fieldType in detected) {
            if (detected[fieldType] === field) {
                return true;
            }
        }
        return false;
    }

    isValidField(element) {
        // Robustness: Comprehensive field validation
        if (!element || !element.offsetParent) return false; // Hidden elements
        if (element.disabled || element.readOnly) return false; // Disabled/readonly
        if (element.type === 'hidden' || element.type === 'submit' || element.type === 'button') return false; // Wrong types
        
        // Robustness: Check computed styles for hidden elements
        const computed = window.getComputedStyle(element);
        if (computed.display === 'none' || computed.visibility === 'hidden') return false;
        
        return true;
    }

    isVisible(element) {
        // Performance: Quick visibility check
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.top < window.innerHeight;
    }

    async fillDetectedFields(detectedFields, profile) {
        const results = {};

        // Performance: Fill fields in priority order
        const sortedFields = Object.entries(detectedFields).sort(([,a], [,b]) => {
            const aPriority = this.getFieldPriority(a);
            const bPriority = this.getFieldPriority(b);
            return bPriority - aPriority;
        });

        for (const [fieldType, field] of sortedFields) {
            try {
                const filled = await this.fillField(fieldType, field, profile);
                results[fieldType] = filled;
                if (filled) {
                    this.filledFields.add(field);
                }
            } catch (error) {
                this.log(`Error filling ${fieldType}:`, error);
                results[fieldType] = false;
                this.errors.push(`Failed to fill ${fieldType}: ${error.message}`);
            }
        }

        return results;
    }

    getFieldPriority(field) {
        // Robustness: Prioritize visible, required fields
        let priority = 0;
        if (this.isVisible(field)) priority += 10;
        if (field.required) priority += 5;
        return priority;
    }

    async fillField(fieldType, field, profile) {
        const value = this.getValueForFieldType(fieldType, profile);
        this.log(`Filling ${fieldType} with value: "${value}"`);
        
        if (!value) {
            this.log(`No value for ${fieldType}`);
            return false;
        }

        // Special handling for phone fields - check if this is part of multi-part phone
        if (fieldType === 'phone' && this.isMultiPartPhoneField(field)) {
            this.log('Detected multi-part phone field, skipping single field fill');
            return false; // Let the multi-part handler deal with this
        }

        this.log(`Proceeding to fill ${fieldType} field:`, field);

        // Robustness: Handle different field types appropriately
        try {
            let result = false;
            switch (field.tagName.toLowerCase()) {
                case 'select':
                    result = this.fillSelectField(field, value);
                    break;
                case 'textarea':
                    result = this.fillTextArea(field, value);
                    break;
                default:
                    result = this.fillInputField(field, value, fieldType);
                    break;
            }
            this.log(`Fill result for ${fieldType}: ${result}`);
            return result;
        } catch (error) {
            this.log(`Error filling field ${fieldType}:`, error);
            this.errors.push(`Failed to fill ${fieldType}: ${error.message}`);
            return false;
        }
    }

    isMultiPartPhoneField(field) {
        // Check if this field appears to be part of a multi-part phone field
        const name = field.name || field.id || '';
        const hasPhoneInName = name.toLowerCase().includes('phone');
        const hasMultiPartPattern = name.includes(':1') || name.includes(':2') || name.includes(':3') ||
                                   name.includes('_1') || name.includes('_2') || name.includes('_3');
        const hasShortMaxLength = field.maxLength && field.maxLength <= 4;
        const hasAutocomplete = field.getAttribute('autocomplete') && 
                               field.getAttribute('autocomplete').startsWith('tel-');

        return hasPhoneInName && (hasMultiPartPattern || hasShortMaxLength || hasAutocomplete);
    }

    fillSelectField(field, value) {
        const options = Array.from(field.options);
        
        // Special handling for preferredContact dropdowns
        if (field.name && (field.name.toLowerCase().includes('contact') || field.name.toLowerCase().includes('preferred'))) {
            return this.fillContactPreferenceField(field, options);
        }
        
        // Robustness: Try multiple matching strategies
        let matchedOption = options.find(option => 
            option.textContent.toLowerCase().trim() === value.toLowerCase().trim()
        );

        if (!matchedOption) {
            matchedOption = options.find(option => 
                option.textContent.toLowerCase().includes(value.toLowerCase()) ||
                value.toLowerCase().includes(option.textContent.toLowerCase())
            );
        }

        if (matchedOption) {
            field.value = matchedOption.value;
            this.triggerEvents(field);
            return true;
        }

        this.log(`No matching option found for value: ${value}`);
        return false;
    }

    fillContactPreferenceField(field, options) {
        this.log('Filling contact preference field with options:', options.map(opt => opt.textContent));
        
        // Priority order: Text > Phone > Email
        const preferences = ['text', 'sms', 'phone', 'call', 'email'];
        
        for (const pref of preferences) {
            const matchedOption = options.find(option => 
                option.textContent.toLowerCase().includes(pref) || 
                option.value.toLowerCase().includes(pref)
            );
            
            if (matchedOption) {
                this.log(`Selected contact preference: ${matchedOption.textContent} (${matchedOption.value})`);
                field.value = matchedOption.value;
                this.triggerEvents(field);
                return true;
            }
        }

        this.log('No suitable contact preference found, using first option');
        if (options.length > 1) { // Skip empty first option
            field.value = options[1].value;
            this.triggerEvents(field);
            return true;
        }

        return false;
    }

    fillTextArea(field, value) {
        field.value = value;
        field.focus();
        this.triggerEvents(field);
        return true;
    }

    fillInputField(field, value, fieldType) {
        // Robustness: Input validation
        if (field.type === 'email' && !this.isValidEmail(value)) {
            this.errors.push(`Invalid email format: ${value}`);
            return false;
        }

        // Format phone numbers for tel inputs
        if (field.type === 'tel' || fieldType === 'phone') {
            value = this.formatPhoneForField(value, field);
        }

        field.value = value;
        field.focus();
        this.triggerEvents(field);
        return true;
    }

    getValueForFieldType(fieldType, profile) {
        const mapping = {
            firstName: profile.firstName,
            lastName: profile.lastName,
            email: profile.email,
            phone: profile.phone,
            zipCode: profile.zipCode,
            message: this.buildMessage(profile),
            preferredContact: profile.preferredContact
        };

        const value = mapping[fieldType] || '';
        this.log(`Getting value for ${fieldType}: "${value}" (profile.phone: "${profile.phone}")`);
        return value;
    }

    buildMessage(profile) {
        let message = profile.message || 'Hi, I\'m interested in learning more about your inventory and current incentives. Please contact me with pricing and availability information.';
        
        if (profile.vehicleInterest) {
            message += ` I'm particularly interested in the ${profile.vehicleInterest}.`;
        }

        return message;
    }

    formatPhoneForField(phone, field) {
        if (!phone) return '';

        // Simple phone formatting - keep it basic for robustness
        const digits = phone.replace(/\D/g, '');
        if (digits.length === 10) {
            return `(${digits.slice(0,3)}) ${digits.slice(3,6)}-${digits.slice(6)}`;
        }

        return phone;
    }

    isValidEmail(email) {
        // Robustness: Simple but effective email validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }

    triggerEvents(field) {
        // Robustness: Comprehensive event triggering for form compatibility
        const events = ['input', 'change', 'blur', 'keyup', 'focus'];
        
        events.forEach(eventType => {
            try {
                field.dispatchEvent(new Event(eventType, { bubbles: true }));
            } catch (e) {
                this.log(`Event trigger error for ${eventType}:`, e);
            }
        });

        // Robustness: Modern InputEvent for better compatibility
        try {
            field.dispatchEvent(new InputEvent('input', { 
                bubbles: true, 
                cancelable: true,
                data: field.value
            }));
        } catch (e) {
            this.log('InputEvent error:', e);
        }
    }

    scrollToFirstField() {
        const firstField = this.filledFields.values().next().value;
        if (firstField) {
            firstField.scrollIntoView({ 
                behavior: 'smooth', 
                block: 'center',
                inline: 'center'
            });
            
            // Visual feedback
            this.highlightField(firstField);
        }
    }

    highlightField(field) {
        const originalOutline = field.style.outline;
        const originalTransition = field.style.transition;

        field.style.transition = 'outline 0.3s ease';
        field.style.outline = '3px solid #4CAF50';

        setTimeout(() => {
            field.style.outline = originalOutline;
            field.style.transition = originalTransition;
        }, 2000);
    }

    async handleMultiPartPhone(phone) {
        if (!phone) return 0;

        // Extract phone number parts
        const phoneMatch = phone.match(/\(?(\d{3})\)?[-.\s]?(\d{3})[-.\s]?(\d{4})/);
        if (!phoneMatch) {
            this.log('Invalid phone format for multi-part:', phone);
            return 0;
        }

        const phoneParts = [phoneMatch[1], phoneMatch[2], phoneMatch[3]];
        this.log('Attempting multi-part phone fill with parts:', phoneParts);

        // Multiple patterns for multi-part phone fields
        const patterns = [
            // Pattern 1: name with :1, :2, :3 (your specific case)
            [
                'input[name*="phone"][name*=":1"]',
                'input[name*="phone"][name*=":2"]',
                'input[name*="phone"][name*=":3"]'
            ],
            // Pattern 2: id with :1, :2, :3
            [
                'input[id*="phone"][id*=":1"]',
                'input[id*="phone"][id*=":2"]',
                'input[id*="phone"][id*=":3"]'
            ],
            // Pattern 3: autocomplete attributes (most reliable)
            [
                'input[autocomplete="tel-area-code"]',
                'input[autocomplete="tel-local-prefix"]',
                'input[autocomplete="tel-local-suffix"]'
            ],
            // Pattern 4: name with _1, _2, _3
            [
                'input[name*="phone"][name*="_1"]',
                'input[name*="phone"][name*="_2"]',
                'input[name*="phone"][name*="_3"]'
            ],
            // Pattern 5: maxlength-based detection (fields with 3,3,4 maxlength)
            this.detectPhoneFieldsByMaxLength()
        ];

        let filledCount = 0;

        for (let i = 0; i < patterns.length; i++) {
            const pattern = patterns[i];
            if (!pattern || pattern.length !== 3) {
                this.log(`Pattern ${i+1}: Invalid pattern`);
                continue;
            }

            this.log(`Trying pattern ${i+1}:`, pattern);

            const fields = pattern.map(selector => {
                try {
                    const field = document.querySelector(selector);
                    this.log(`  Selector "${selector}": ${field ? 'found' : 'not found'}`);
                    return field;
                } catch (e) {
                    this.log(`  Selector "${selector}": error -`, e);
                    return null;
                }
            }).filter(field => field && this.isValidField(field));

            this.log(`Pattern ${i+1} found ${fields.length} valid fields`);

            if (fields.length === 3) {
                this.log('Found complete multi-part phone field set:', fields.map(f => `${f.name || f.id} (maxLen:${f.maxLength})`));
                
                // Fill each part
                let successCount = 0;
                fields.forEach((field, index) => {
                    if (phoneParts[index]) {
                        // Always fill, even if field has value (in case it's partial)
                        try {
                            const oldValue = field.value;
                            field.value = phoneParts[index];
                            field.focus();
                            this.triggerEvents(field);
                            successCount++;
                            this.log(`Filled phone part ${index + 1}: "${oldValue}" -> "${phoneParts[index]}" in ${field.name || field.id}`);
                        } catch (error) {
                            this.log(`Error filling phone part ${index + 1}:`, error);
                        }
                    }
                });
                
                if (successCount > 0) {
                    filledCount = successCount;
                    this.log(`Successfully filled ${successCount} multi-part phone fields using pattern ${i+1}`);
                    break; // Stop trying other patterns if we found one that works
                }
            }
        }

        if (filledCount === 0) {
            this.log('No multi-part phone fields found or fillable');
            // Debug: list all phone-related fields on the page
            const allPhoneFields = document.querySelectorAll('input[name*="phone"], input[id*="phone"], input[autocomplete^="tel"]');
            this.log('All phone-related fields on page:', Array.from(allPhoneFields).map(f => ({
                name: f.name,
                id: f.id,
                autocomplete: f.getAttribute('autocomplete'),
                maxLength: f.maxLength,
                value: f.value
            })));
        }

        return filledCount;
    }

    detectPhoneFieldsByMaxLength() {
        // Find phone fields by looking for 3 consecutive fields with maxlength 3,3,4
        const allInputs = Array.from(document.querySelectorAll('input[type="text"]'));
        const phoneGroups = [];

        for (let i = 0; i < allInputs.length - 2; i++) {
            const field1 = allInputs[i];
            const field2 = allInputs[i + 1];
            const field3 = allInputs[i + 2];

            // Check if this looks like a phone number group
            const maxLengths = [field1.maxLength, field2.maxLength, field3.maxLength];
            const names = [field1.name, field2.name, field3.name].join(' ').toLowerCase();
            
            if (
                (maxLengths[0] === 3 && maxLengths[1] === 3 && maxLengths[2] === 4) &&
                names.includes('phone')
            ) {
                phoneGroups.push([field1, field2, field3]);
            }
        }

        // Return the first valid group found
        if (phoneGroups.length > 0) {
            const group = phoneGroups[0];
            return [
                `input[name="${group[0].name}"]`,
                `input[name="${group[1].name}"]`,
                `input[name="${group[2].name}"]`
            ];
        }

        return null;
    }

    resetState() {
        // Performance: Clear state for fresh start
        this.filledFields.clear();
        this.errors = [];
        this.fieldCache.clear();
        this.allFormElements = null;
    }

    log(...args) {
        if (this.debug) {
            console.log('[FormFiller]', ...args);
        }
    }

    setDebug(enabled) {
        this.debug = enabled;
    }
}

// Export for use in other scripts
if (typeof window !== 'undefined') {
    window.FormFiller = FormFiller;
}