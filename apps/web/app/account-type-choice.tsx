'use client';

import { el } from '@ai-tutor/i18n';

export type AccountType = 'student' | 'parent';

// Shared by /eggrafi and /sinexeia-profilou. Parent mode renders the adult checkbox; callers unmount the student fields.
export function AccountTypeChoice({
  value,
  onChange,
}: {
  value: AccountType;
  onChange: (v: AccountType) => void;
}) {
  return (
    <fieldset className="seg" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend>{el.parent.accountTypeLegend}</legend>
      {(['student', 'parent'] as const).map((v) => (
        <label key={v} className="opt segopt">
          <input
            type="radio"
            name="accountType"
            value={v}
            checked={value === v}
            onChange={() => onChange(v)}
            data-testid={`account-type-${v}`}
          />
          <span>{v === 'parent' ? el.parent.accountTypeParent : el.parent.accountTypeStudent}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function AdultConfirm() {
  return (
    <label className="opt">
      <input type="checkbox" name="adultConfirmed" required data-testid="adult-confirm" />
      <span>{el.parent.adultConfirm}</span>
    </label>
  );
}
