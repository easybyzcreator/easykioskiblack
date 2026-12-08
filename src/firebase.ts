import { initializeApp } from "firebase/app";
import { initializeFirestore, getFirestore, Firestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getAnalytics, isSupported, Analytics } from "firebase/analytics";

// Your web app's Firebase configuration (Easy kioski Black)
const firebaseConfig = {
  apiKey: "AIzaSyCJ39XtnXHtSKCmnPqXEUQiZsiQXaHPFkc",
  authDomain: "app-easy-kioski-black.firebaseapp.com",
  projectId: "app-easy-kioski-black",
  storageBucket: "app-easy-kioski-black.firebasestorage.app",
  messagingSenderId: "1001291099542",
  appId: "1:1001291099542:web:b677c96e429836677d81b7",
  measurementId: "G-66T1DFXQXY"
};

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

// Initialize Firebase
const app = initializeApp(firebaseConfig);

let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
  });
} catch {
  firestoreDb = getFirestore(app);
}

export const db = firestoreDb;
export const auth = getAuth(app);

let analyticsInstance: Analytics | null = null;
if (typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported) {
        analyticsInstance = getAnalytics(app);
      }
    })
    .catch(() => {
      // Analytics safely skipped in restricted iframe / browser environments
    });
}

export { analyticsInstance as analytics };
