import type { Contact } from '@katalogos/core';

export interface FillFormResult {
  filledCount: number;
  filledFields: string[];
}

/**
 * Executed inside the active browser tab via chrome.scripting.executeScript.
 * Must be completely self-contained (no outer closures).
 */
export function fillAddressFormInPage(contact: Contact): FillFormResult {
  const filledFields: string[] = [];

  const setNativeValue = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => {
    if (!value) return false;
    if (el instanceof HTMLSelectElement) {
      const target = value.trim().toLowerCase();
      const option = Array.from(el.options).find(
        (opt) =>
          opt.value.trim().toLowerCase() === target ||
          opt.text.trim().toLowerCase() === target ||
          opt.text.trim().toLowerCase().includes(target),
      );
      if (!option) return false;
      el.value = option.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };

  const getFieldHint = (el: HTMLElement): string => {
    const parts: string[] = [];
    const attrs = ['autocomplete', 'name', 'id', 'placeholder', 'aria-label', 'data-testid'];
    for (const attr of attrs) {
      const val = el.getAttribute(attr);
      if (val) parts.push(val);
    }
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label?.textContent) parts.push(label.textContent);
    }
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent) parts.push(parentLabel.textContent);
    return parts.join(' ').toLowerCase();
  };

  const displayName = contact.householdName?.trim() || contact.name.trim();
  const nameParts = displayName.split(/\s+/);
  const firstName = nameParts[0] ?? '';
  const lastName = nameParts.slice(1).join(' ');

  const isVisible = (el: HTMLElement): boolean => {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null;
  };

  const candidates = Array.from(
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]), textarea, select',
    ),
  ).filter((el) => !el.disabled && !('readOnly' in el && el.readOnly) && isVisible(el));

  const tryFill = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, key: string, val?: string) => {
    if (!val || !val.trim()) return;
    if (setNativeValue(el, val.trim())) {
      filledFields.push(key);
    }
  };

  for (const el of candidates) {
    const hint = getFieldHint(el);
    const ac = (el.getAttribute('autocomplete') ?? '').toLowerCase();

    if (ac === 'given-name' || /\b(first[\s_-]?name|forename|given[\s_-]?name)\b/.test(hint)) {
      tryFill(el, 'firstName', firstName);
    } else if (ac === 'family-name' || /\b(last[\s_-]?name|surname|family[\s_-]?name)\b/.test(hint)) {
      tryFill(el, 'lastName', lastName || firstName);
    } else if (
      ac === 'name' ||
      /\b(full[\s_-]?name|recipient[\s_-]?name|recipient)\b/.test(hint)
    ) {
      tryFill(el, 'name', displayName);
    } else if (
      ac === 'address-line1' ||
      /\b(address[\s_-]?line[\s_-]?1|address[\s_-]?1|street[\s_-]?1|street[\s_-]?address|house[\s_-]?number)\b/.test(hint)
    ) {
      tryFill(el, 'street1', contact.address.street1);
    } else if (
      ac === 'address-line2' ||
      /\b(address[\s_-]?line[\s_-]?2|address[\s_-]?2|apt|apartment|flat|suite|unit)\b/.test(hint)
    ) {
      tryFill(el, 'street2', contact.address.street2);
    } else if (
      ac === 'address-level2' ||
      /\b(town|city|locality)\b/.test(hint)
    ) {
      tryFill(el, 'city', contact.address.city);
    } else if (
      ac === 'address-level1' ||
      /\b(county|state|province|region)\b/.test(hint)
    ) {
      tryFill(el, 'state', contact.address.state);
    } else if (
      ac === 'postal-code' ||
      /\b(post[\s_-]?code|zip[\s_-]?code|zip|postal[\s_-]?code)\b/.test(hint)
    ) {
      tryFill(el, 'postalCode', contact.address.postalCode);
    } else if (
      ac === 'country' ||
      ac === 'country-name' ||
      /\bcountry\b/.test(hint)
    ) {
      tryFill(el, 'country', contact.address.country);
    } else if (ac === 'email' || (el instanceof HTMLInputElement && el.type === 'email')) {
      tryFill(el, 'email', contact.email);
    } else if (ac === 'tel' || (el instanceof HTMLInputElement && el.type === 'tel')) {
      tryFill(el, 'phone', contact.phone);
    }
  }

  return {
    filledCount: filledFields.length,
    filledFields,
  };
}

/**
 * Executed inside the active browser tab via chrome.scripting.executeScript.
 * Extracts candidate address text blocks from Moonpig or any other address book page.
 */
export function extractAddressTextFromPage(): string {
  const postcodeHint =
    /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}|[A-Z]{2}\s+\d{5}(?:-\d{4})?|[A-Z]\d[A-Z]\s*\d[A-Z]\d|\d{5}\s+[A-Za-zÀ-ÿ]+)\b/i;

  const selectors = [
    'address',
    '[data-testid*="address" i]',
    '[class*="address-card" i]',
    '[class*="addressCard" i]',
    '[class*="address-item" i]',
    '[class*="addressItem" i]',
    '[class*="saved-address" i]',
  ];

  const blocks: string[] = [];
  const seen = new Set<string>();

  for (const selector of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(selector);
    for (const node of Array.from(nodes)) {
      const text = (node.innerText || '').trim();
      if (!text || text.length < 12 || text.length > 500) continue;
      if (!postcodeHint.test(text)) continue;
      const key = text.replace(/\s+/g, ' ').toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        blocks.push(text);
      }
    }
  }

  if (blocks.length > 0) {
    return blocks.join('\n\n');
  }

  // Fallback: scan visible card-like containers that contain a postcode
  const fallbackNodes = document.querySelectorAll<HTMLElement>('li, article, section, div');
  for (const node of Array.from(fallbackNodes)) {
    if (node.children.length > 10) continue;
    const text = (node.innerText || '').trim();
    if (text.length < 15 || text.length > 350) continue;
    const lines = text.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length < 2 || lines.length > 10) continue;
    if (!postcodeHint.test(text)) continue;
    const key = text.replace(/\s+/g, ' ').toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      blocks.push(text);
    }
  }

  return blocks.length > 0 ? blocks.join('\n\n') : (document.body.innerText || '').slice(0, 12000);
}
