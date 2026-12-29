// Firebase web config for project qr-barcode-web (free Spark plan).
// This config is a public identifier, not a secret; data access is
// controlled by Firebase Authentication + firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyBor__6_czVtDG3WGxjS5y5kyDzbpyTPjM',
  authDomain: 'qr-barcode-web.firebaseapp.com',
  projectId: 'qr-barcode-web',
  storageBucket: 'qr-barcode-web.firebasestorage.app',
  messagingSenderId: '234227471246',
  appId: '1:234227471246:web:bedb5f9a9e23e8db258adf',
};
export const isConfigured = !firebaseConfig.apiKey.includes('PLACEHOLDER');
