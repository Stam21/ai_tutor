import { createAuthClient } from 'better-auth/react';
import { inferAdditionalFields } from 'better-auth/client/plugins';

// Mirrors apps/api/src/identity/auth.ts additionalFields.
export const authClient = createAuthClient({
  plugins: [
    inferAdditionalFields({
      user: {
        birthDate: { type: 'date', required: true },
        parentEmail: { type: 'string', required: false },
        schoolType: { type: 'string', required: true },
        schoolClass: { type: 'string', required: true },
        orientationGroup: { type: 'string', required: false },
        role: { type: 'string', input: false },
        consentStatus: { type: 'string', input: false },
      },
    }),
  ],
});
