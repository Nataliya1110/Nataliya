import { initializeApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyDDNeC8m6OUDaOqjCwfomtajzZAN2eq780",
  authDomain: "green-land-b3d23.firebaseapp.com",
  databaseURL: "https://green-land-b3d23-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "green-land-b3d23",
  storageBucket: "green-land-b3d23.firebasestorage.app",
  messagingSenderId: "493458990730",
  appId: "1:493458990730:web:a3447e70fc6a36dbf6ef73",
  measurementId: "G-XRL2QYEF51"
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const auth = getAuth(app);