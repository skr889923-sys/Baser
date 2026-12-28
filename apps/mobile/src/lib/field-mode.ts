// Dedicated web export and the isolated device pilot share the read-only transport.
export const campusWeb = process.env.EXPO_PUBLIC_CAMPUS_WEB === '1';
export const fieldReadOnly = campusWeb || process.env.EXPO_PUBLIC_FIELD_READ_ONLY === '1';
