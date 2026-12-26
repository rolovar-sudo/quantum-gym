# Quantum · Gimnasio

App web para registrar entrenamientos de fuerza con sobrecarga progresiva, tenis/cardio y peso y composición corporal. Varios perfiles (familia) con acceso por enlace al correo.

- `sitio/` se publica tal cual (HTML estático + Firebase Auth + Firestore).
- `reglas/firestore.rules` se publica a mano desde la consola de Firebase.
- Cada push a `main` que toque `sitio/` sube los archivos por FTPS (`.github/workflows/desplegar.yml`).

## Puesta en marcha (una vez)

1. **Firebase** (console.firebase.google.com) → Crear proyecto, por ejemplo `quantum-gym` (Analytics no hace falta).
   - Authentication → Comenzar → Método de acceso → **Correo electrónico/contraseña** → activar también **Vínculo de correo electrónico (acceso sin contraseña)**.
   - Authentication → Configuración → **Dominios autorizados** → añadir `fit.quantuminnovations.group`.
   - Firestore Database → Crear base de datos (modo producción, región `europe-west`).
   - Firestore → Reglas → pegar `reglas/firestore.rules` cambiando `CORREO_ADMIN` por el correo del administrador → Publicar.
   - Configuración del proyecto → Tus apps → App web (`</>`) → copiar `firebaseConfig` en `sitio/config.js`.
2. **cPanel** → crear el subdominio y anotar su carpeta.
3. **GitHub** → Settings → Secrets and variables → Actions:
   - Secrets: `FTP_SERVIDOR`, `FTP_USUARIO`, `FTP_CLAVE` (pueden ser los mismos de Capabilus si es el mismo cPanel).
   - Variable: `FTP_CARPETA` = carpeta del subdominio terminada en `/` (por ejemplo `/fit.quantuminnovations.group/`, la que cPanel muestre como raíz del documento).
4. Push a `main` o Actions → Desplegar sitio → Run workflow.

## Acceso

- El administrador entra con su correo y recibe un enlace. Su perfil queda como administrador si coincide con `CORREO_ADMIN`.
- Ajustes → Familia y usuarios → nombre y correo → «Invitar y enviar enlace». La persona invitada abre el enlace y ya tiene su perfil.
- Cada persona ve solo lo suyo; el administrador puede ver el progreso de todos (solo lectura).

## Báscula (RunStar / Starfit)

Entrada manual en «Peso y composición» o importación de CSV en Ajustes. Imágenes de ejercicios: Free Exercise DB (Unlicense).

## Technique check (`sitio/technique/`)

Módulo aparte: la persona graba una serie (o elige un vídeo) y recibe repeticiones, medidas y correcciones.

- `engine.js` motor puro (filtro, repeticiones, medidas, informe) · `exercises.js` patrones, umbrales y `patternFor(nombre)` · `pose.js` MediaPipe · `app.js` pantallas · `embed.js` puente para la app · `review.php` segunda opinión de Claude (usa la misma clave privada).
- El vídeo se analiza en el dispositivo. La CSP de `index.html` solo permite conexiones al propio dominio y así también bloquea la telemetría de MediaPipe. No añadir dominios a `connect-src`.
- `vendor/` = @mediapipe/tasks-vision 1.5.0 (Apache 2.0). `models/` = Pose Landmarker lite (en vivo) y full (vídeo grabado).
- Pruebas: `node pruebas/tecnica.test.mjs`.
- Integración: `import { openTechnique, canCheck } from './technique/embed.js'` y `openTechnique({ exId, name, getToken, last, onResult })`. `onResult` recibe solo números; se puede guardar en `users/{uid}/technique` sin cambiar las reglas.
