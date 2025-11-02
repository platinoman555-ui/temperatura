// Importa las funciones necesarias desde el SDK de Firebase
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

// Importar la instancia `auth` inicializada en `index.js`
import { auth } from "./index.js";

// --- Elementos del DOM ---
// Formularios
const loginForm = document.querySelector('#login-form');
const signupForm = document.querySelector('#signup-form');

// Enlaces para cambiar de formulario
const showSignup = document.querySelector('#show-signup');
const showLogin = document.querySelector('#show-login');

// Botón de Logout
const logout = document.querySelector('#logout-link');

// Agregar eventos para cambiar entre formularios (solo si existen)
if (showSignup) {
    showSignup.addEventListener('click', (e) => {
        e.preventDefault();
        if (loginForm) loginForm.style.display = 'none';
        if (signupForm) signupForm.style.display = 'block';
    });
}

if (showLogin) {
    showLogin.addEventListener('click', (e) => {
        e.preventDefault();
        if (loginForm) loginForm.style.display = 'block';
        if (signupForm) signupForm.style.display = 'none';
    });
}

// Mensajes de error
const errorMessage = document.querySelector('#error-message');
const signupErrorMessage = document.querySelector('#signup-error-message');

// --- Lógica de Registro (Signup) ---
if (signupForm) {
    signupForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (signupErrorMessage) signupErrorMessage.textContent = ''; // Limpiar error previo

        // Obtiene los valores del formulario de registro
        const email = signupForm['signup-email'].value;
        const password = signupForm['signup-password'].value;
        const confirmPassword = signupForm['signup-confirm-password'].value;
        const nombre = signupForm['signup-nombre'].value;
        const telefono = signupForm['signup-telefono'].value;
        const rol = signupForm['signup-rol'].value;

        // Validar que las contraseñas coincidan
        if (password !== confirmPassword) {
            if (signupErrorMessage) signupErrorMessage.textContent = 'Las contraseñas no coinciden';
            return;
        }

        // Validar que la contraseña tenga al menos 6 caracteres
        if (password.length < 6) {
            if (signupErrorMessage) signupErrorMessage.textContent = 'La contraseña debe tener al menos 6 caracteres';
            return;
        }

        // Usa la función de Firebase para crear un nuevo usuario
        createUserWithEmailAndPassword(auth, email, password)
            .then((userCredential) => {
                // El usuario se creó e inició sesión correctamente
                console.log('Usuario creado:', userCredential.user);

                // Guardar información adicional del usuario en Firestore
                const user = userCredential.user;

                // Aquí puedes guardar la información adicional del usuario en Firestore
                // Por ahora solo limpiamos el formulario
                signupForm.reset();
                signupForm.style.display = 'none';
                if (loginForm) loginForm.style.display = 'block';
            })
            .catch((error) => {
                // Si hubo un error, muéstralo
                console.error('Error en el registro:', error.message);
                if (signupErrorMessage) signupErrorMessage.textContent = error.message;
            });
    });
}

// --- Lógica de Inicio de Sesión (Login) ---
if (loginForm) {
    loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (errorMessage) errorMessage.textContent = ''; // Limpiar error previo

        // Obtiene los valores del formulario de login
        const email = loginForm['input-email'].value;
        const password = loginForm['input-password'].value;

        // Usa la función de Firebase para iniciar sesión
        signInWithEmailAndPassword(auth, email, password)
            .then((userCredential) => {
                // El usuario inició sesión correctamente
                console.log('Usuario logueado:', userCredential.user);
                loginForm.reset();
            })
            .catch((error) => {
                // Si hubo un error, muéstralo
                console.error('Error en el login:', error.message);
                if (errorMessage) errorMessage.textContent = error.message;
            });
    });
}

// --- Lógica de Cierre de Sesión (Logout) ---
if (logout) {
    logout.addEventListener('click', (e) => {
        e.preventDefault();
        signOut(auth).then(() => {
            console.log('Usuario deslogueado');
        });
    });
}

// --- Observador del Estado de Autenticación ---
// Esta función se ejecuta cada vez que el estado del usuario cambia (login/logout)
onAuthStateChanged(auth, (user) => {
    if (user) {
        // Si hay un usuario, llama a la función setupUI (de tu index.js)
        // para mostrar el contenido y ocultar los formularios.
        console.log('Usuario detectado:', user.email);
        window.setupUI(user);
        // Ocultar ambos formularios si el usuario está logueado
        loginForm.style.display = 'none';
        signupForm.style.display = 'none';
    } else {
        // Si no hay usuario, llama a setupUI(null) para ocultar el contenido
        // y asegúrate de que el formulario de login esté visible.
        console.log('No hay usuario.');
        window.setupUI(null);
        loginForm.style.display = 'block';
        signupForm.style.display = 'none';
    }
});

// Nota: los listeners para mostrar/ocultar formularios ya se añadieron arriba