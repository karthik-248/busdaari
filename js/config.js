// Firebase web settings. These identify the project and are safe to be public; access is controlled by firestore.rules.
// Leave firebase as null to run without accounts.
self.BUSDAARI = {
  firebase: {
    apiKey: "AIzaSyDsXxO_TOTOqGeoIbnEYIsL1JH4k8oC_ng",
    authDomain: "busdaari.firebaseapp.com",
    projectId: "busdaari",
    storageBucket: "busdaari.firebasestorage.app",
    messagingSenderId: "412790887842",
    appId: "1:412790887842:web:49aa3b19695bc400d54efb"
  },
  // Phone needs the Firebase Blaze plan, Apple needs the Apple Developer Program. Set to true after setting them up (README).
  login: { phone: false, apple: false },
  repo: "karthik-248/busdaari"
};
