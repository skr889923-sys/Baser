import { fieldReadOnly } from './field-mode';
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://mock.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'mock-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: fieldReadOnly ? {
    fetch: (input, init) => {
      const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET');
      if (!['GET', 'HEAD'].includes(method.toUpperCase())) throw new Error('Read-only field build');
      return fetch(input, init);
    },
  } : {},
  auth: {
    persistSession: false // For anonymous reading of campus map data
  }
});
