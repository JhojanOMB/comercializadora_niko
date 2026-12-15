/* Plantilla de conexión a Firebase (Firestore) */

const FB = {
  apiKey: "TU_API_KEY",
  authDomain: "TU_PROYECTO.firebaseapp.com",
  projectId: "TU_PROYECTO",
  storageBucket: "TU_PROYECTO.appspot.com",
  messagingSenderId: "000000000",
  appId: "TU_APP_ID"
};

export const configurado = Boolean(FB.apiKey) && !FB.apiKey.startsWith("TU_");

export const db = configurado ? (firebase.initializeApp(FB), firebase.firestore()) : null;
