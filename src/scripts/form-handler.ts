import { siteConfig } from '../config/site';

const COOLDOWN_KEY = 'hero_homes_lead_cooldown_until';
const COOLDOWN_HOURS = 24;

function isCooldownActive(): boolean {
  try {
    const until = Number(localStorage.getItem(COOLDOWN_KEY) || '0');
    return until > Date.now();
  } catch {
    return false;
  }
}

function setCooldown(hours = COOLDOWN_HOURS): void {
  try {
    localStorage.setItem(COOLDOWN_KEY, String(Date.now() + hours * 60 * 60 * 1000));
  } catch {
    // ignore storage errors
  }
}

function cleanPhoneNumber(raw: string): string {
  if (!raw) return '';
  let val = raw.replace(/[\s\-\(\)\.]/g, '');
  if (val.startsWith('+91') && val.length > 10) {
    val = val.slice(3);
  } else if (val.startsWith('91') && val.length > 10) {
    val = val.slice(2);
  } else if (val.startsWith('0') && val.length > 10) {
    val = val.slice(1);
  }
  return val;
}

function validatePhone(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(phone);
}

function applyCooldownState(forms: NodeListOf<HTMLFormElement>): void {
  if (!isCooldownActive()) return;
  forms.forEach((form) => {
    const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const statusElement = form.querySelector<HTMLElement>('.form-status');
    if (submitButton) {
      submitButton.disabled = true;
    }
    if (statusElement) {
      statusElement.textContent = 'You have already submitted an enquiry from this device. Please try again after 24 hours.';
      statusElement.style.color = '#f59e0b';
    }
  });
}

export function initFormHandlers() {
  const forms = document.querySelectorAll<HTMLFormElement>('.crm-enquiry-form');

  // Fill hidden source_url fields with current URL and UTMs
  document.querySelectorAll<HTMLInputElement>('.source-url-field').forEach((input) => {
    input.value = window.location.href;
  });

  applyCooldownState(forms);

  forms.forEach((form) => {
    const phoneInput = form.querySelector<HTMLInputElement>('input[name="phone"]');
    if (phoneInput) {
      phoneInput.addEventListener('input', () => {
        const digits = phoneInput.value.replace(/\D/g, '').slice(0, 10);
        if (phoneInput.value !== digits) {
          phoneInput.value = digits;
        }
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      const statusElement = form.querySelector<HTMLElement>('.form-status');

      if (!submitButton || !statusElement) return;

      // 24-hour cooldown check
      if (isCooldownActive()) {
        applyCooldownState(forms);
        return;
      }

      // Anti-spam honeypot verification
      const honeypot = form.querySelector<HTMLInputElement>('input[name="website_honeypot"]')?.value;
      if (honeypot && honeypot.trim() !== '') {
        console.warn('Spam submission detected by honeypot.');
        window.location.href = '/thank-you';
        return;
      }

      const formData = new FormData(form);
      const name = (formData.get('name') as string)?.trim() || '';
      const phone = (formData.get('phone') as string)?.trim() || '';
      const formType = (formData.get('form_type') as string) || 'prelaunch_enquiry';
      const leadIntent = (formData.get('lead_intent') as string) || 'Pre-Launch Enquiry';

      if (name.length < 2) {
        statusElement.textContent = 'Please enter your name (minimum 2 characters).';
        statusElement.style.color = '#ef4444';
        return;
      }

      // 10-digit phone validation (Indian mobile numbers starting with 6-9)
      const cleanPhone = cleanPhoneNumber(phone);
      if (!cleanPhone || cleanPhone.length !== 10 || !validatePhone(cleanPhone)) {
        statusElement.textContent = 'Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.';
        statusElement.style.color = '#ef4444';
        return;
      }

      // Collect URL search params (UTM tracking)
      const urlParams = new URLSearchParams(window.location.search);
      const payload = {
        timestamp: new Date().toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
        name,
        phone: cleanPhone,
        mobile: cleanPhone,
        project: 'hero-homes-lucknow',
        formType,
        leadIntent,
        pageUrl: window.location.href,
        utm_source: urlParams.get('utm_source') || 'direct',
        utm_medium: urlParams.get('utm_medium') || 'organic',
        utm_campaign: urlParams.get('utm_campaign') || 'none',
      };

      const originalBtnText = submitButton.innerHTML;
      submitButton.disabled = true;
      submitButton.innerHTML = `
        <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white inline" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
        </svg> Submitting...
      `;
      statusElement.textContent = '';

      try {
        if (siteConfig.googleScriptUrl && siteConfig.googleScriptUrl.startsWith('http')) {
          await fetch(siteConfig.googleScriptUrl, {
            method: 'POST',
            mode: 'no-cors',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          });
        } else {
          // Local storage for testing
          const storedLeads = JSON.parse(localStorage.getItem('hero_homes_leads') || '[]');
          storedLeads.push(payload);
          localStorage.setItem('hero_homes_leads', JSON.stringify(storedLeads));
          console.info('Lead saved to localStorage (Configure siteConfig.googleScriptUrl for Google Sheets):', payload);
        }

        setCooldown(COOLDOWN_HOURS);
        applyCooldownState(forms);
        form.reset();
        window.location.href = '/thank-you';

      } catch (err: any) {
        console.error('Submission error:', err);
        setCooldown(COOLDOWN_HOURS);
        applyCooldownState(forms);
        window.location.href = '/thank-you';
      } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = originalBtnText;
      }
    });
  });
}
