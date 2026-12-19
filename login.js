// Configuración de Firebase
const firebaseConfig = {
    apiKey: "AIzaSyBwwELPPJ4klVTcqTcZzAPfUR-q5A4_ZDk",
    authDomain: (location.hostname === "firmaexpresspro.vercel.app" ? "firmaexpresspro.vercel.app" : "firmaexpress-pro.firebaseapp.com"),
    projectId: "firmaexpress-pro",
    storageBucket: "firmaexpress-pro.firebasestorage.app",
    messagingSenderId: "101193300557",
    appId: "1:101193300557:web:e8d8dab3d86b6cf2caba04"
};

// Iniciar Firebase
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();

// Lógica de Login
const loginForm = document.getElementById('loginForm');
const btnLogin = document.getElementById('btnLogin');
const loginError = document.getElementById('loginError');

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    
    try {
        btnLogin.disabled = true;
        btnLogin.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Entrando...';
        loginError.style.display = 'none';
        
        await auth.signInWithEmailAndPassword(email, password);
        
        // Si todo sale bien, redirigir al panel principal
        window.location.href = 'app.html';
        
    } catch (error) {
        console.error("Error al iniciar sesión:", error);
        loginError.style.display = 'block';
        if (error.code === 'auth/invalid-credential' || error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password') {
            loginError.textContent = 'Correo o contraseña incorrectos.';
        } else {
            loginError.textContent = 'Ocurrió un error. Intente nuevamente.';
        }
        btnLogin.disabled = false;
        btnLogin.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Iniciar Sesión';
    }
});

// Verificar si ya está logueado para no pedirle la clave de nuevo
auth.onAuthStateChanged((user) => {
    if (user) {
        window.location.href = 'app.html';
    }
});

// Lógica de Temas (Sol/Luna)
const themeToggle = document.getElementById('themeToggle');
const body = document.body;
const html = document.documentElement;
const savedTheme = localStorage.getItem('theme') || 'light';

// Aplicar el tema guardado al iniciar
body.setAttribute('data-theme', savedTheme);
html.setAttribute('data-theme', savedTheme);
actualizarIconoTema(savedTheme);

if(themeToggle){
    themeToggle.addEventListener('click', () => {
        const currentTheme = body.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        body.setAttribute('data-theme', newTheme);
        html.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
        actualizarIconoTema(newTheme);
    });
}

function actualizarIconoTema(theme) {
    if(!themeToggle) return;
    if (theme === 'dark') {
        themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
    } else {
        themeToggle.innerHTML = '<i class="fa-solid fa-moon"></i>';
    }
}

// Recuperar contraseña
const btnOlvide = document.getElementById('btnOlvide');
if (btnOlvide) {
    btnOlvide.addEventListener('click', async (e) => {
        e.preventDefault();
        const msg = document.getElementById('resetMsg');
        const email = (document.getElementById('email').value || '').trim();
        msg.style.display = 'block';
        if (!email) { msg.textContent = 'Escribí tu correo arriba y tocá de nuevo.'; return; }
        try {
            await auth.sendPasswordResetEmail(email);
            msg.textContent = 'Listo: si el correo está registrado, te llega un mail para elegir una contraseña nueva (mirá también en spam).';
        } catch (err) {
            msg.textContent = 'Listo: si el correo está registrado, te llega un mail para elegir una contraseña nueva (mirá también en spam).';
        }
    });
}

// Entrar con Google
auth.getRedirectResult().catch(function (err) {
    console.error(err);
    if (loginError) { loginError.style.display = 'block'; loginError.textContent = 'No se pudo entrar con Google. Probá de nuevo.'; }
});
const btnGoogle = document.getElementById('btnGoogle');
if (btnGoogle) {
    btnGoogle.addEventListener('click', async () => {
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
            loginError.style.display = 'none';
            const movil = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
            if (movil) { await auth.signInWithRedirect(provider); return; }
            await auth.signInWithPopup(provider);
            window.location.href = 'app.html';
        } catch (err) {
            if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
                await auth.signInWithRedirect(provider);
                return;
            }
            if (err && err.code === 'auth/popup-closed-by-user') return;
            console.error(err);
            loginError.style.display = 'block';
            loginError.textContent = 'No se pudo entrar con Google. Probá de nuevo.';
        }
    });
}
