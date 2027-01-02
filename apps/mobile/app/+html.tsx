import React, { type PropsWithChildren } from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

// Use the app's initial language before hydration. Automatic page translation
// can corrupt landmark names and accessibility labels before React takes over.
export default function Html({ children }: PropsWithChildren) {
  return <html lang="ar" dir="rtl" translate="no">
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
      <meta name="google" content="notranslate" />
      <ScrollViewStyleReset />
    </head>
    <body>{children}</body>
  </html>;
}
