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
                keywords: ['zip', 'zip code', 'zipcode', 'postal', 'postal code', 'postcode']
            },
            message: {
                keywords: ['comment', 'comments', 'message', 'questions', 'details', 'additional information', 'your message', 'inquiry', 'enquiry', 'note', 'notes', 'feedback', 'description', 'text']
            },
            preferredContact: {
                keywords: ['contact', 'preferred', 'method']
            },
            purposeOfContact: {
                keywords: ['purpose', 'department', 'send my message', 'message to', 'reason for contact']
            }
        };
    }

    async previewForm(profile) {
        this.removePreview(); // Remove any existing preview
        const detectedFields = this.detectAllFields();

        for (const fieldType in detectedFields) {
            const field = detectedFields[fieldType];
            const value = this.getValueForFieldType(fieldType, profile);

            if (value) {
                const overlay = document.createElement('div');
                overlay.className = 'dealer-autofill-preview-overlay';
                overlay.textContent = value;
                document.body.appendChild(overlay);

                const rect = field.getBoundingClientRect();
                overlay.style.top = `${window.scrollY + rect.top - overlay.offsetHeight - 5}px`;
                overlay.style.left = `${window.scrollX + rect.left}px`;

                field.classList.add('dealer-autofill-preview-field');
            }
        }

        // Remove preview after 5 seconds
        setTimeout(() => this.removePreview(), 5000);
    }

    removePreview() {
        const overlays = document.querySelectorAll('.dealer-autofill-preview-overlay');
        overlays.forEach(overlay => overlay.remove());

        const fields = document.querySelectorAll('.dealer-autofill-preview-field');
        fields.forEach(field => field.classList.remove('dealer-autofill-preview-field'));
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
        const forms = Array.from(document.querySelectorAll('form'));
        let bestResult = { detected: {}, coverageScore: 0, filledTypes: 0, visibleFields: 0 };

        for (const form of forms) {
            const result = this.detectFieldsWithinContainer(form);
            if (this.isBetterDetectionResult(result, bestResult)) {
                bestResult = result;
            }
        }

        if (bestResult.filledTypes > 0) {
            return bestResult.detected;
        }

        const fallbackResult = this.detectFieldsWithinContainer(document);
        return fallbackResult.detected;
    }

    getScoresForField(field) {
        const scores = {};
        const label = this.findLabelForField(field);
        const labelText = (label ? label.textContent : '').toLowerCase();
        const id = (field.id || '').toLowerCase();
        const name = (field.name || '').toLowerCase();
        const placeholder = (field.placeholder || '').toLowerCase();
        const ariaLabel = (field.getAttribute('aria-label') || '').toLowerCase();
        const type = (field.type || '').toLowerCase();
        const autocomplete = (field.getAttribute('autocomplete') || '').toLowerCase();
        const labelAttr = (field.getAttribute('label') || '').toLowerCase();
        const titleAttr = (field.getAttribute('title') || '').toLowerCase();
        const dataLabelAttr = (field.getAttribute('data-label') || '').toLowerCase();
        const dataNameAttr = (field.getAttribute('data-name') || '').toLowerCase();
        const dataFieldNameAttr = (field.getAttribute('data-field-name') || '').toLowerCase();
        const datasetText = this.getDatasetText(field);
        const classText = (field.className || '').toLowerCase();
        const ariaLabelledByText = this.getAssociatedText(field, 'aria-labelledby');
        const ariaDescribedByText = this.getAssociatedText(field, 'aria-describedby');
        const containerLabelText = this.getContainerLabelText(field);

        for (const fieldType in this.fieldMappings) {
            scores[fieldType] = 0;
            const keywords = this.fieldMappings[fieldType].keywords;

            const textCorpus = [
                {text: id, weight: 3},
                {text: name, weight: 3},
                {text: autocomplete, weight: 4},
                {text: type, weight: 4},
                {text: labelText, weight: 2},
                {text: ariaLabel, weight: 2},
                {text: labelAttr, weight: 2},
                {text: placeholder, weight: 1},
                {text: titleAttr, weight: 1},
                {text: dataLabelAttr, weight: 3},
                {text: dataNameAttr, weight: 3},
                {text: dataFieldNameAttr, weight: 2},
                {text: datasetText, weight: 2},
                {text: classText, weight: 1},
                {text: ariaLabelledByText, weight: 2},
                {text: ariaDescribedByText, weight: 1},
                {text: containerLabelText, weight: 2}
            ].filter(corpus => corpus.text);

            for (const corpus of textCorpus) {
                for (const keyword of keywords) {
                    if (corpus.text.includes(keyword)) {
                        scores[fieldType] += corpus.weight;
                    }
                }
            }
        }

        // Add bonus points for high-confidence attributes
        if (type === 'tel' || autocomplete.includes('tel')) {
            scores['phone'] = (scores['phone'] || 0) + 10;
        }
        if (type === 'email' || autocomplete.includes('email')) {
            scores['email'] = (scores['email'] || 0) + 10;
        }
        if (autocomplete.includes('given-name')) {
            scores['firstName'] = (scores['firstName'] || 0) + 10;
        }
        if (autocomplete.includes('family-name')) {
            scores['lastName'] = (scores['lastName'] || 0) + 10;
        }
        if (autocomplete.includes('postal-code')) {
            scores['zipCode'] = (scores['zipCode'] || 0) + 10;
        }

        return scores;
    }

    detectFieldsWithinContainer(container) {
        const selector = 'input, textarea, select';
        const allFields = container.querySelectorAll ? container.querySelectorAll(selector) : [];
        const fieldBests = new Map();
        let validFieldCount = 0;

        for (const field of allFields) {
            if (!this.isValidField(field)) continue;

            validFieldCount++;
            const scores = this.getScoresForField(field);
            let bestScore = 0;
            let bestFieldType = null;

            for (const fieldType in scores) {
                if (scores[fieldType] > bestScore) {
                    bestScore = scores[fieldType];
                    bestFieldType = fieldType;
                }
            }

            if (bestFieldType && bestScore > 0) {
                fieldBests.set(field, { bestFieldType, bestScore });
            }
        }

        const detected = {};
        const detectedScores = {};
        for (const fieldType in this.fieldMappings) {
            let bestField = null;
            let bestScore = 0;

            for (const [field, best] of fieldBests.entries()) {
                if (best.bestFieldType === fieldType && best.bestScore > bestScore) {
                    bestField = field;
                    bestScore = best.bestScore;
                }
            }

            if (bestField) {
                detected[fieldType] = bestField;
                detectedScores[fieldType] = bestScore;
            }
        }

        const detectedTypes = Object.keys(detected).length;
        const aggregateScore = Object.values(detectedScores).reduce((sum, score) => sum + score, 0);
        const coverageScore = aggregateScore + detectedTypes * 5;

        return {
            detected,
            coverageScore,
            filledTypes: detectedTypes,
            visibleFields: validFieldCount
        };
    }

    isBetterDetectionResult(candidate, current) {
        if (!candidate || candidate.filledTypes === 0) return false;
        if (!current || current.filledTypes === 0) return true;
        if (candidate.visibleFields > current.visibleFields) return true;
        if (candidate.visibleFields === current.visibleFields) {
            if (candidate.coverageScore > current.coverageScore) return true;
            if (candidate.coverageScore === current.coverageScore && candidate.filledTypes > current.filledTypes) return true;
        }
        return false;
    }

    findLabelForField(field) {
        // 1. Check for a label with a 'for' attribute that matches the field's id
        if (field.id) {
            const label = document.querySelector(`label[for="${field.id}"]`);
            if (label) return label;
        }

        // 2. Check for a parent label
        const parentLabel = field.closest('label');
        if (parentLabel) return parentLabel;

        // 3. Check for a sibling label
        const parent = field.parentElement;
        if (parent) {
            const labels = parent.querySelectorAll('label');
            if (labels.length === 1) return labels[0];
        }

        return null;
    }

    isValidField(element) {
        if (!element) return false;
        if (element.disabled || element.readOnly) return false;
        if (element.type === 'hidden' || element.type === 'submit' || element.type === 'button') return false;
        if (element.getAttribute('aria-hidden') === 'true') return false;
        if (element.hasAttribute('hidden')) return false;
        if (!element.isConnected) return false;

        const computed = window.getComputedStyle(element);
        if (computed.display === 'none' || computed.visibility === 'hidden' || computed.opacity === '0') return false;
        if (!isNaN(parseFloat(computed.opacity)) && parseFloat(computed.opacity) < 0.1) return false;
        const rect = element.getBoundingClientRect();
        if ((rect.width < 1 && rect.height < 1)) return false;
        if (!element.offsetParent && computed.position !== 'fixed') return false;
        if ((computed.position === 'absolute' || computed.position === 'fixed')) {
            const left = parseInt(computed.left, 10);
            const top = parseInt(computed.top, 10);
            if ((!isNaN(left) && left < -500) || (!isNaN(top) && top < -500)) return false;
        }

        const name = (element.name || '').toLowerCase();
        const id = (element.id || '').toLowerCase();
        const classes = (element.className || '').toLowerCase();

        const honeypotKeywords = ['honeypot', 'honey', 'trap', 'robot', 'bot', 'spam', 'leaveblank', 'leave_blank', 'fake'];
        if (honeypotKeywords.some(keyword => name.includes(keyword) || id.includes(keyword) || classes.includes(keyword))) {
            return false;
        }

        if (element.dataset) {
            const datasetValues = Object.values(element.dataset).join(' ').toLowerCase();
            if (honeypotKeywords.some(keyword => datasetValues.includes(keyword))) {
                return false;
            }
        }

        const label = this.findLabelForField(element);
        const labelText = (label ? label.textContent : '').toLowerCase();
        if (labelText.includes('leave blank') || labelText.includes('do not fill') || labelText.includes('if you are human')) {
            return false;
        }
        if (labelText.includes('do not') && (labelText.includes('fill') || labelText.includes('enter'))) {
            return false;
        }

        // Check for honeypot fields (including Gravity Forms specific cases)
        const parent = element.closest('.gfield');
        if (parent) {
            if (parent.classList.contains('gform_validation_container')) return false;
            if (window.getComputedStyle(parent).display === 'none') return false;
            const description = parent.querySelector('.gfield_description');
            if (description) {
                const descriptionText = description.textContent.toLowerCase();
                if (descriptionText.includes('validation purposes') || descriptionText.includes('leave this field')) {
                    return false;
                }
            }

            const parentText = parent.textContent.toLowerCase();
            if (honeypotKeywords.some(keyword => parentText.includes(keyword))) {
                return false;
            }
            if (parent.classList.contains('gform_hidden')) return false;
        }

        const dataPurpose = (element.getAttribute('data-purpose') || '').toLowerCase();
        const dataRole = (element.getAttribute('data-role') || '').toLowerCase();
        const dataField = (element.getAttribute('data-field') || '').toLowerCase();
        const attrConcat = `${dataPurpose} ${dataRole} ${dataField}`;
        if (honeypotKeywords.some(keyword => attrConcat.includes(keyword))) {
            return false;
        }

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

        const nameFallback = this.fillNameFieldFallbacks(profile, results);
        if (nameFallback.firstNameFilled && !results.firstName) {
            results.firstName = true;
            if (nameFallback.firstField) {
                this.filledFields.add(nameFallback.firstField);
            }
        }
        if (nameFallback.lastNameFilled && !results.lastName) {
            results.lastName = true;
            if (nameFallback.lastField) {
                this.filledFields.add(nameFallback.lastField);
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
        const lowerName = name.toLowerCase();
        const hasPhoneInName = lowerName.includes('phone');
        const hasMultiPartPattern = lowerName.includes(':1') || lowerName.includes(':2') || lowerName.includes(':3') ||
                                   lowerName.includes('_1') || lowerName.includes('_2') || lowerName.includes('_3') ||
                                   lowerName.includes('[1]') || lowerName.includes('[2]') || lowerName.includes('[3]');
        const hasShortMaxLength = field.maxLength && field.maxLength > 0 && field.maxLength <= 4;

        return hasPhoneInName && (hasMultiPartPattern || hasShortMaxLength);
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

        this.focusField(field);
        field.value = value;
        this.setCaretToEnd(field);
        this.triggerEvents(field);

        if (!this.fieldMatchesValue(field, value, fieldType)) {
            this.simulateTyping(field, value, fieldType);
        }

        return this.fieldMatchesValue(field, value, fieldType);
    }

    getValueForFieldType(fieldType, profile) {
        const mapping = {
            firstName: profile.firstName,
            lastName: profile.lastName,
            email: profile.email,
            phone: profile.phone,
            zipCode: profile.zipCode,
            message: this.buildMessage(profile),
            preferredContact: profile.preferredContact,
            purposeOfContact: profile.purposeOfContact || 'Sales'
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

        const digits = phone.replace(/\D/g, '');
        if (!field) {
            return digits;
        }

        const placeholder = (field.placeholder || '').toLowerCase();
        const maxLength = field.maxLength || 0;

        let formatted = digits;

        if (digits.length === 10) {
            if (placeholder.includes('(') || placeholder.includes(')')) {
                formatted = digits.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3');
            }
            else if (placeholder.includes('-') || maxLength === 12) {
                formatted = digits.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
            }
            else if (placeholder.includes('.')) {
                formatted = digits.replace(/(\d{3})(\d{3})(\d{4})/, '$1.$2.$3');
            }
        }

        if (field.maxLength && field.maxLength > 0 && formatted.length > field.maxLength) {
            formatted = formatted.slice(0, field.maxLength);
        }

        return formatted;
    }

    isValidEmail(email) {
        // Robustness: Simple but effective email validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }

    triggerEvents(field) {
        if (!field) return;

        this.focusField(field);

        const rawChar = field.value ? field.value[field.value.length - 1] : '0';
        const keyChar = rawChar || '0';
        const isDigit = /\d/.test(keyChar);
        const keyCode = keyChar.charCodeAt(0) || 48;
        const code = isDigit ? `Digit${keyChar}` : `Key${keyChar.toUpperCase()}`;
        ['keydown', 'keypress', 'keyup'].forEach(type => {
            this.dispatchKeyboardEvent(field, type, keyChar, code, keyCode);
        });

        try {
            this.safeDispatch(field, new InputEvent('input', {
                bubbles: true,
                cancelable: true,
                data: field.value,
                inputType: 'insertFromPaste'
            }));
        } catch (e) {
            this.log('InputEvent error:', e);
            this.safeDispatch(field, new Event('input', { bubbles: true }));
        }

        this.safeDispatch(field, new Event('change', { bubbles: true }));

        try {
            field.blur();
        } catch (e) {
            this.log('Blur error:', e);
            this.safeDispatch(field, new Event('blur', { bubbles: false }));
        }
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

    getDatasetText(field) {
        if (!field || !field.dataset) return '';
        const values = [];
        for (const value of Object.values(field.dataset)) {
            if (typeof value === 'string') {
                values.push(value.toLowerCase());
            }
        }
        return values.join(' ');
    }

    getAssociatedText(field, attribute) {
        if (!field) return '';
        const attrValue = field.getAttribute(attribute);
        if (!attrValue) return '';

        const ids = attrValue.split(/\s+/).filter(Boolean);
        if (ids.length === 0) return '';

        const fragments = [];
        ids.forEach(id => {
            const element = document.getElementById(id);
            if (element && element.textContent) {
                fragments.push(element.textContent.toLowerCase());
            }
        });

        return fragments.join(' ');
    }

    getContainerLabelText(field) {
        if (!field) return '';

        const segments = new Set();
        const labelContainerSelectors = ['.gfield_label', '.field-label', '.form-label', 'label'];
        const containers = [
            field.closest('.gfield'),
            field.closest('.form-field'),
            field.closest('[data-field-label]')
        ].filter(Boolean);

        containers.forEach(container => {
            labelContainerSelectors.forEach(selector => {
                const labelEl = container.querySelector(selector);
                if (labelEl && labelEl.textContent) {
                    segments.add(labelEl.textContent.toLowerCase());
                }
            });
        });

        return Array.from(segments).join(' ');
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

    focusField(field) {
        if (!field) return;
        try {
            field.focus({ preventScroll: true });
        } catch (e) {
            try {
                field.focus();
            } catch (focusError) {
                this.log('Focus error:', focusError);
            }
        }
    }

    setCaretToEnd(field) {
        if (!field) return;
        const valueLength = field.value.length;
        try {
            if (typeof field.setSelectionRange === 'function') {
                field.setSelectionRange(valueLength, valueLength);
            }
        } catch (e) {
            this.log('setSelectionRange error:', e);
        }
    }

    safeDispatch(field, event) {
        if (!field || !event) return;
        try {
            field.dispatchEvent(event);
        } catch (e) {
            this.log(`Event dispatch error for ${event.type}:`, e);
        }
    }

    dispatchKeyboardEvent(field, type, char, codeOverride = null, keyCodeOverride = null) {
        if (!field) return;
        const key = char || '0';
        const isDigit = /\d/.test(key);
        const keyCode = keyCodeOverride || key.charCodeAt(0) || 48;
        const code = codeOverride || (isDigit ? `Digit${key}` : `Key${key.toUpperCase()}`);
        try {
            const keyboardEvent = new KeyboardEvent(type, {
                bubbles: true,
                cancelable: true,
                key,
                code,
                charCode: keyCode,
                keyCode
            });
            field.dispatchEvent(keyboardEvent);
        } catch (e) {
            this.log(`KeyboardEvent error for ${type}:`, e);
        }
    }

    fieldMatchesValue(field, expectedValue, fieldType) {
        if (!field) return false;
        const currentValue = field.value || '';
        if (fieldType === 'phone') {
            return this.normalizePhoneValue(currentValue) === this.normalizePhoneValue(expectedValue);
        }
        return currentValue === expectedValue;
    }

    normalizePhoneValue(value) {
        return (value || '').replace(/\D/g, '');
    }

    simulateTyping(field, value, fieldType) {
        if (!field) return;
        const targetValue = value || '';
        this.focusField(field);
        field.value = '';
        this.setCaretToEnd(field);

        for (const char of targetValue.split('')) {
            this.dispatchKeyboardEvent(field, 'keydown', char);
            this.dispatchKeyboardEvent(field, 'keypress', char);
            field.value = `${field.value}${char}`;
            this.setCaretToEnd(field);
            try {
                field.dispatchEvent(new InputEvent('input', {
                    bubbles: true,
                    cancelable: true,
                    data: char,
                    inputType: 'insertText'
                }));
            } catch (e) {
                this.log('InputEvent error during simulateTyping:', e);
                field.dispatchEvent(new Event('input', { bubbles: true }));
            }
            this.dispatchKeyboardEvent(field, 'keyup', char);
        }

        // Final normalization for phone fields if formatting injected characters
        if (fieldType === 'phone' && !this.fieldMatchesValue(field, targetValue, fieldType)) {
            field.value = targetValue;
            this.setCaretToEnd(field);
        }

        this.safeDispatch(field, new Event('change', { bubbles: true }));
        try {
            field.blur();
        } catch (e) {
            this.log('Blur error during simulateTyping:', e);
            this.safeDispatch(field, new Event('blur', { bubbles: false }));
        }
    }

    fillNameFieldFallbacks(profile, results) {
        const outcome = {
            firstNameFilled: false,
            lastNameFilled: false,
            firstField: null,
            lastField: null
        };

        if (!profile) {
            return outcome;
        }

        const needFirst = !results.firstName && profile.firstName;
        const needLast = !results.lastName && profile.lastName;

        if (!needFirst && !needLast) {
            return outcome;
        }

        const containerSelectors = [
            '.ginput_container_name',
            '.ginput_container--name',
            '.name-field',
            '.name-container',
            '.contact-name-group'
        ];

        const containers = new Set();
        containerSelectors.forEach(selector => {
            document.querySelectorAll(selector).forEach(node => containers.add(node));
        });

        containers.forEach(container => {
            if (needFirst && !outcome.firstNameFilled) {
                const firstInput = container.querySelector('input[name*="first" i], input[id*="first" i], input[data-field*="first" i], input[data-name*="first" i]');
                if (firstInput && this.isValidField(firstInput)) {
                    firstInput.value = profile.firstName;
                    this.focusField(firstInput);
                    this.setCaretToEnd(firstInput);
                    this.triggerEvents(firstInput);
                    outcome.firstNameFilled = true;
                    outcome.firstField = firstInput;
                }
            }

            if (needLast && !outcome.lastNameFilled) {
                const lastInput = container.querySelector('input[name*="last" i], input[id*="last" i], input[data-field*="last" i], input[data-name*="last" i]');
                if (lastInput && this.isValidField(lastInput)) {
                    lastInput.value = profile.lastName;
                    this.focusField(lastInput);
                    this.setCaretToEnd(lastInput);
                    this.triggerEvents(lastInput);
                    outcome.lastNameFilled = true;
                    outcome.lastField = lastInput;
                }
            }
        });

        return outcome;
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
